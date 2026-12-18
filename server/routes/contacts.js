const express = require('express');
const router = require('express').Router();
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const Contact = require('../models/Contact');
const { withLabels, hasLabelWhere, setLabels, addContactLabelsByPhone } = require('../services/labelLinks');
const { countTags } = require('../utils/contactTags');
const auth = require('../middleware/auth');
const logActivity = require('../utils/logger');
const { getUserPlanLimits, checkLimit, getContactCount } = require('../utils/planLimits');
const { applyPrivacyMask } = require('../utils/privacy');
const SystemConfig = require('../models/SystemConfig');
const Group = require('../models/Group');
const crypto = require('crypto');
const { normalizePhone, phoneVariants } = require('../utils/normalizePhone');

// Short-lived in-memory store for Google contacts pending relay to frontend
// Token → { contacts, expiresAt }
const pendingGoogleContacts = new Map();

// Auto-cleanup expired tokens every 5 minutes
setInterval(() => {
    const now = Date.now();
    for (const [token, data] of pendingGoogleContacts.entries()) {
        if (data.expiresAt < now) pendingGoogleContacts.delete(token);
    }
}, 5 * 60 * 1000);

// GET /api/contacts/google/pending/:token — relay page fetches contacts by token (no auth, one-time use)
router.get('/google/pending/:token', (req, res) => {
    const data = pendingGoogleContacts.get(req.params.token);
    if (!data || data.expiresAt < Date.now()) {
        return res.status(404).json({ error: 'Token expired or not found' });
    }
    pendingGoogleContacts.delete(req.params.token); // One-time use
    res.json({ contacts: data.contacts });
});


// GET /api/contacts/google/callback
// Google redirects here after user grants consent. No auth middleware (Google hits this directly).
router.get('/google/callback', async (req, res) => {
    console.log('[GOOGLE OAUTH] ===== CALLBACK HIT =====');
    console.log('[GOOGLE OAUTH] Query params:', JSON.stringify(req.query));
    console.log('[GOOGLE OAUTH] FRONTEND_URL env:', process.env.FRONTEND_URL || '(not set)');
    try {
        const { code, state: userId } = req.query;
        console.log('[GOOGLE OAUTH] Step 1 - code present:', !!code, '| userId from state:', userId);
        if (!code || !userId) {
            console.error('[GOOGLE OAUTH] MISSING code or userId - aborting');
            return res.redirect(`${process.env.FRONTEND_URL || ''}/contacts?import=google&error=missing_params`);
        }

        const config = await SystemConfig.getCachedConfig();
        const g = config.integrations?.google || {};
        console.log('[GOOGLE OAUTH] Step 2 - Config: enabled=', g.enabled, '| hasClientId=', !!g.clientId, '| hasSecret=', !!g.clientSecret, '| redirectUri=', g.redirectUri);

        if (!g.clientId || !g.clientSecret || !g.redirectUri) {
            console.error('[GOOGLE OAUTH] Google OAuth NOT configured in admin panel');
            return res.redirect(`${process.env.FRONTEND_URL || ''}/contacts?import=google&error=not_configured`);
        }

        const { google } = require('googleapis');
        const oauth2Client = new google.auth.OAuth2(g.clientId, g.clientSecret, g.redirectUri);
        console.log('[GOOGLE OAUTH] Step 3 - Exchanging code for tokens...');
        const { tokens } = await oauth2Client.getToken(code);
        oauth2Client.setCredentials(tokens);
        console.log('[GOOGLE OAUTH] Step 3 OK - hasAccessToken:', !!tokens.access_token);

        const people = google.people({ version: 'v1', auth: oauth2Client });
        let allConnections = [];
        let pageToken;
        let pageNum = 0;
        console.log('[GOOGLE OAUTH] Step 4 - Fetching contacts from Google People API...');

        // Paginate through all contacts (Google returns max 1000/page)
        do {
            const result = await people.people.connections.list({
                resourceName: 'people/me',
                pageSize: 1000,
                pageToken,
                personFields: 'names,phoneNumbers,emailAddresses'
            });
            const batch = result.data.connections || [];
            allConnections = allConnections.concat(batch);
            pageToken = result.data.nextPageToken;
            pageNum++;
            console.log(`[GOOGLE OAUTH] Step 4 - Page ${pageNum}: ${batch.length} contacts fetched (running total: ${allConnections.length})`);
        } while (pageToken);
        console.log(`[GOOGLE OAUTH] Step 4 OK - Total raw contacts: ${allConnections.length}`);

        // Normalise to Contact schema
        const contactsToImport = allConnections
            .filter(p => p.phoneNumbers?.length)
            .map(p => ({
                name: p.names?.[0]?.displayName || 'Unknown',
                phone: (p.phoneNumbers[0].value || '').replace(/[\s\-\(\)]/g, ''),
                email: p.emailAddresses?.[0]?.value || '',
                userId
            }))
            .filter(c => c.phone);
        console.log(`[GOOGLE OAUTH] Step 5 - Contacts with valid phone numbers: ${contactsToImport.length}`);

        console.log(`[GOOGLE OAUTH] SUCCESS - Fetched ${contactsToImport.length} contacts. Storing for relay.`);

        // Store contacts in memory with a one-time token (expires in 5 minutes)
        const token = crypto.randomUUID();
        pendingGoogleContacts.set(token, {
            contacts: contactsToImport,
            expiresAt: Date.now() + 5 * 60 * 1000
        });

        // Redirect the popup to the frontend relay page (same origin as opener = window.close() works!)
        const relayUrl = `${process.env.FRONTEND_URL || ''}/google-relay?token=${token}`;
        console.log(`[GOOGLE OAUTH] Redirecting popup to relay: ${relayUrl}`);
        res.redirect(relayUrl);

    } catch (err) {
        console.error('[GOOGLE OAUTH] FATAL ERROR:', err.message);
        console.error('[GOOGLE OAUTH] Stack:', err.stack);
        
        const errorHtml = `
        <!DOCTYPE html>
        <html>
        <head><title>Error</title></head>
        <body>
            <p>An error occurred: ${err.message}</p>
            <script>
                if (window.opener) {
                    window.opener.postMessage({
                        type: 'GOOGLE_CONTACTS_ERROR',
                        error: "${err.message.replace(/"/g, '\\"')}"
                    }, '*');
                    setTimeout(() => window.close(), 3000);
                }
            </script>
        </body>
        </html>
        `;
        res.send(errorHtml);
    }
});

// Apply auth middleware to all other routes
router.use(auth);

// GET existing phone numbers for duplicate preview check
router.get('/existing-phones', async (req, res) => {
    try {
        const contacts = await Contact.findAll({
            attributes: ['phone'],
            where: { userId: req.user.id },
            raw: true
        });
        const phones = contacts
            .map(c => (c.phone || '').replace(/\D/g, ''))
            .filter(Boolean);
        res.json({ phones });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET unique groups (tags)
router.get('/groups', async (req, res) => {
    try {
        const rows = await countTags(Contact, req.user.id);
        res.json(rows.map(r => r.tag).sort());
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});


// GET campaign selection summary (groups with counts + total contacts)
router.get('/campaign-summary', async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;

        // Count excluded contacts (for UI display in campaign creator)
        const optedOutCount = await Contact.count({
            where: { userId: ownerId, status: 'Opted Out' }
        });
        const notOnWhatsAppCount = await Contact.count({
            where: { userId: ownerId, status: 'Not on WhatsApp' }
        });

        // Sendable contacts = exclude 'Not on WhatsApp' + 'Opted Out'
        const totalContacts = await Contact.count({
            where: { userId: ownerId, status: { [Op.notIn]: ['Not on WhatsApp', 'Opted Out'] } }
        });

        // 1. Tag counts, computed in the database
        const tagCounts = {};
        const optedOutTagCounts = {};
        for (const row of await countTags(Contact, ownerId)) {
            if (row.sendable) tagCounts[row.tag] = row.sendable;
            if (row.optedOut) optedOutTagCounts[row.tag] = row.optedOut;
        }

        // 2. Fetch all defined groups for this user
        const definedGroups = await Group.findAll({
            where: { userId: ownerId },
            raw: true
        });

        // 3. Merge them: defined groups + implicit tags
        const mergedGroupsMap = {};
        for (const g of definedGroups) {
            mergedGroupsMap[g.name] = {
                id: g.name,
                name: g.name,
                count: (tagCounts[g.name] || 0).toString(),
                optedOutCount: optedOutTagCounts[g.name] || 0,
                updated: 'Just now'
            };
        }
        for (const tag of Object.keys(tagCounts)) {
            if (!mergedGroupsMap[tag]) {
                mergedGroupsMap[tag] = {
                    id: tag,
                    name: tag,
                    count: tagCounts[tag].toString(),
                    optedOutCount: optedOutTagCounts[tag] || 0,
                    updated: 'Just now'
                };
            }
        }
        for (const tag of Object.keys(optedOutTagCounts)) {
            if (!mergedGroupsMap[tag]) {
                mergedGroupsMap[tag] = {
                    id: tag,
                    name: tag,
                    count: "0",
                    optedOutCount: optedOutTagCounts[tag],
                    updated: 'Just now'
                };
            }
        }

        const groups = Object.values(mergedGroupsMap).sort((a, b) => a.name.localeCompare(b.name));

        console.log(`[DEBUG] campaign-summary for ${ownerId}: ${totalContacts} sendable, ${optedOutCount} opted-out, ${notOnWhatsAppCount} not-on-wa`);

        res.json({
            totalContacts: totalContacts.toString(),
            groups,
            // Exclusion counts for UI display
            optedOutCount,
            notOnWhatsAppCount,
            totalExcluded: optedOutCount + notOnWhatsAppCount
        });
    } catch (err) {
        console.error('[DEBUG] campaign-summary error:', err);
        res.status(500).json({ error: err.message });
    }
});

// POST /api/contacts/field-coverage
// Returns how many contacts in the selected audience are missing a dynamic field.
// Used by the campaign wizard to show "X contacts have no email — will use fallback" warnings.
router.post('/field-coverage', async (req, res) => {
    try {
        const { recipients, field } = req.body;
        const userId = req.user.parentUserId || req.user.id;

        const validFields = ['name', 'first_name', 'phone', 'email', 'tags'];
        if (!validFields.includes(field)) {
            return res.json({ total: 0, missing: 0 });
        }

        // phone is always present — short-circuit
        if (field === 'phone') {
            const total = await Contact.count({
                where: { userId, status: { [Op.notIn]: ['Not on WhatsApp', 'Opted Out'] } }
            });
            return res.json({ total, missing: 0 });
        }

        // Selected audience, then how many of it lack the field: two counts, no rows loaded
        const audience = [{ userId, status: { [Op.notIn]: ['Not on WhatsApp', 'Opted Out'] } }];
        if (Array.isArray(recipients) && !recipients.includes('all') && recipients.length > 0) {
            audience.push({ tags: { [Op.overlap]: recipients.map(String) } });
        }

        const column = field === 'email' ? 'email' : field === 'tags' ? 'tags' : 'name';
        const isBlank = column === 'tags'
            ? { [Op.or]: [{ [Op.is]: null }, { [Op.eq]: [] }] }
            : { [Op.or]: [{ [Op.is]: null }, { [Op.regexp]: '^\\s*$' }] };

        const [total, missing] = await Promise.all([
            Contact.count({ where: { [Op.and]: audience } }),
            Contact.count({ where: { [Op.and]: [...audience, { [column]: isBlank }] } }),
        ]);

        res.json({ total, missing });
    } catch (err) {
        console.error('[field-coverage] error:', err);
        res.status(500).json({ error: err.message });
    }
});



// GET contact by phone number
router.get('/by-phone/:phone', async (req, res) => {
    try {
        const cleanPhone = req.params.phone.replace(/\D/g, '');
        const contact = await Contact.findOne({
            where: { phone: cleanPhone, userId: req.user.id }
        });
        if (!contact) {
            return res.status(404).json({ error: 'Contact not found' });
        }
        res.json(applyPrivacyMask(await withLabels('contact', contact), req.user));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET all contacts for logged in user (Paginated)
// The filters of the contacts list (search, status, group, label), shared by the list and the
// "all matching contacts" bulk actions so both pick exactly the same contacts.
const buildContactWhere = (userId, { search = '', status = 'All', group = 'All', label = 'All' } = {}) => {
    const whereClause = { userId };

    if (search) {
        whereClause[Op.or] = [
            { name: { [Op.iLike]: `%${search}%` } },
            { phone: { [Op.iLike]: `%${search}%` } },
            { email: { [Op.iLike]: `%${search}%` } }
        ];
    }

    if (status && status !== 'All') {
        whereClause.status = status;
    }

    if (group && group !== 'All') {
        whereClause.tags = { [Op.contains]: [group] };
    }

    // Label ("Tag") filter: a lookup in the link table (plan 5.2 release 2); it was a text match on the JSON copy
    if (label && label !== 'All') {
        whereClause[Op.and] = whereClause[Op.and] || [];
        whereClause[Op.and].push(hasLabelWhere('contact', label, Contact.name));
    }

    return whereClause;
};

const MAX_PAGE_SIZE = 500;

router.get('/', async (req, res) => {
    try {
        const { page = 1, limit = 50 } = req.query;
        let pageNum = Math.max(1, parseInt(page) || 1);
        const limitNum = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(limit) || 50));

        const whereClause = buildContactWhere(req.user.id, req.query);

        let { count, rows } = await Contact.findAndCountAll({
            where: whereClause,
            order: [['createdAt', 'DESC']],
            limit: limitNum,
            offset: (pageNum - 1) * limitNum
        });

        // Past the last page (e.g. the contacts on the last page were just deleted): send the last
        // page that still has contacts, so the screen does not show an empty list.
        const lastPage = Math.max(1, Math.ceil(count / limitNum));
        if (rows.length === 0 && count > 0 && pageNum > lastPage) {
            pageNum = lastPage;
            rows = await Contact.findAll({
                where: whereClause,
                order: [['createdAt', 'DESC']],
                limit: limitNum,
                offset: (pageNum - 1) * limitNum
            });
        }

        // Account-wide counts for the stat cards (whatever the filter). The page used to count the
        // contacts on the current page only, so "Not on WhatsApp" and "Opted Out" were wrong (plan bug 5.15).
        const [statusRows] = await sequelize.query(
            `SELECT COUNT(*)::int AS total,
                    (COUNT(*) FILTER (WHERE "status" = 'Not on WhatsApp'))::int AS "notOnWhatsApp",
                    (COUNT(*) FILTER (WHERE "status" = 'Opted Out'))::int AS "optedOut"
               FROM "${Contact.getTableName()}" WHERE "userId" = :userId`,
            { replacements: { userId: req.user.id } }
        );

        res.json({
            contacts: applyPrivacyMask(await withLabels('contact', rows), req.user),
            total: count,
            totalPages: Math.ceil(count / limitNum),
            currentPage: pageNum,
            statusCounts: statusRows[0] || { total: 0, notOnWhatsApp: 0, optedOut: 0 }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// IMPORT contacts (Bulk Create)
router.post('/import', async (req, res) => {
    try {
        const { contacts } = req.body; // Expects array of { name, phone, email, tags }

        if (!Array.isArray(contacts)) {
            return res.status(400).json({ error: 'Contacts must be an array' });
        }

        // Check if user is ALREADY at or over the limit
        const limits = await getUserPlanLimits(req.user.id);
        const currentCount = await getContactCount(req.user.id);

        // If they are already at the limit, block everything.
        if (limits.contactLimit !== -1 && currentCount >= limits.contactLimit) {
            return res.status(429).json({
                error: `Contact limit reached (${currentCount}/${limits.contactLimit}). Upgrade your plan to add more contacts.`,
                code: 'CONTACT_LIMIT_REACHED',
                used: currentCount,
                limit: limits.contactLimit
            });
        }

        // If they have space (even 1 slot), allow the ENTIRE batch (Overflow Batch)
        // This is the "Grace Period" requested by the user.
        let allowedContacts = contacts;

        // Add userId to each contact and clean phone
        const contactsWithUser = allowedContacts.map(c => ({
            ...c,
            phone: c.phone ? String(c.phone).replace(/\D/g, '') : '',
            userId: req.user.id,
            status: 'New' // All newly imported contacts start as 'New'
        }));

        // Break into chunks of 1000 to prevent database query limits / timeouts
        const CHUNK_SIZE = 1000;
        let totalCreated = 0;

        // Sync tags to groups
        const allTags = contactsWithUser.flatMap(c => c.tags || []);
        const uniqueGroups = [...new Set(allTags)].filter(t => t && t.trim());
        
        if (uniqueGroups.length > 0) {
            const groupRecords = uniqueGroups.map(name => ({
                name: name.trim(),
                userId: req.user.id
            }));
            await Group.bulkCreate(groupRecords, { ignoreDuplicates: true });
        }

        // Build a set of ALL existing phone variants for this user so we can
        // detect duplicates across format differences (with/without country code).
        // This runs once per import, not per contact, so it's efficient.
        const existingContactPhones = await Contact.findAll({
            where: { userId: req.user.id },
            attributes: ['phone'],
            raw: true
        });
        const existingVariantSet = new Set(
            existingContactPhones.flatMap(c => phoneVariants(c.phone))
        );

        for (let i = 0; i < contactsWithUser.length; i += CHUNK_SIZE) {
            const chunk = contactsWithUser.slice(i, i + CHUNK_SIZE);

            // Filter out contacts whose phone (or any variant) already exists in DB.
            // This prevents duplicates when the same number is stored in different formats.
            const dedupedChunk = chunk.filter(c => {
                const vars = phoneVariants(c.phone);
                return !vars.some(v => existingVariantSet.has(v));
            });

            if (dedupedChunk.length === 0) continue;

            // Tags (labels) live in ContactLabels: strip them from the rows, link them by phone afterwards
            const withTags = dedupedChunk.filter(c => Array.isArray(c.labels) && c.labels.length);
            const created = await Contact.bulkCreate(dedupedChunk.map(({ labels, ...c }) => c), {
                ignoreDuplicates: true,
                validate: true
            });
            if (withTags.length) {
                // Only phones that were new before this chunk (dedupedChunk); a phone twice in the file keeps the first row's tags
                const seen = new Set();
                await addContactLabelsByPhone(req.user.id, withTags.filter(c => !seen.has(c.phone) && seen.add(c.phone)));
            }
            // Add newly created phones to the set so later chunks in this same
            // import batch also see them as duplicates.
            created.forEach(c => {
                if (c.phone) phoneVariants(c.phone).forEach(v => existingVariantSet.add(v));
            });
            totalCreated += created.length;
        }

        const overflow = (currentCount + totalCreated) > limits.contactLimit && limits.contactLimit !== -1;
        const message = overflow
            ? `Imported ${totalCreated} contacts. You have reached your plan's contact limit (${limits.contactLimit}). Some contacts will be locked.`
            : `Successfully imported ${totalCreated} contacts`;

        res.json({ message, count: totalCreated, overflow });

        // Log Activity
        if (totalCreated > 0) {
            await logActivity(req, 'Contacts Imported', `Imported ${totalCreated} contacts`);
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ADD contact
router.post('/', async (req, res) => {
    try {
        const { name, phone, email, tags, labels } = req.body;

        // 1. Validations
        if (!name || !phone) {
            return res.status(400).json({ error: 'Name and Phone are required' });
        }

        // 2. Check contact limit (dynamic — reads from Plan in DB)
        const limits = await getUserPlanLimits(req.user.id);
        const currentCount = await getContactCount(req.user.id);

        if (limits.contactLimit !== -1 && currentCount >= limits.contactLimit) {
            return res.status(429).json({
                error: `Contact limit reached (${currentCount}/${limits.contactLimit}). Upgrade your plan to add more contacts.`,
                code: 'CONTACT_LIMIT_REACHED',
                used: currentCount,
                limit: limits.contactLimit
            });
        }

        const cleanPhone = String(phone).replace(/\D/g, '');

        // 3. Bidirectional duplicate check — works regardless of whether the stored contact
        //    has the country code or not, and regardless of which format is being added.
        //
        //    Strategy: fetch all phones for this user, compute variants of each stored phone,
        //    then check if the new number (or any of its variants) overlaps.
        //
        //    Example — stored "919003169699", adding "9003169699":
        //      storedVariants("919003169699") includes "9003169699" → MATCH → blocked ✅
        //    Example — stored "9003169699", adding "919003169699":
        //      newVariants("919003169699") includes "9003169699" → stored phone found → blocked ✅
        const newVariants = phoneVariants(cleanPhone);

        // First try the fast path: does any stored phone directly match a variant of the new number?
        const directMatch = await Contact.findOne({
            where: { phone: { [Op.in]: newVariants }, userId: req.user.id }
        });

        if (directMatch) {
            return res.status(400).json({ error: 'Contact with this phone number already exists in your list.' });
        }

        // Reverse path: does the new number appear as a variant of any stored phone?
        // (Catches case: stored "919003169699", adding "9003169699")
        const allStoredPhones = await Contact.findAll({
            where: { userId: req.user.id },
            attributes: ['phone'],
            raw: true
        });
        const storedVariantSet = new Set(allStoredPhones.flatMap(c => phoneVariants(c.phone)));
        const reverseMatch = newVariants.some(v => storedVariantSet.has(v));

        if (reverseMatch) {
            return res.status(400).json({ error: 'Contact with this phone number already exists in your list.' });
        }

        // 4. Create
        const newContact = await Contact.create({
            name,
            phone: cleanPhone,
            email,
            tags,
            userId: req.user.id,
            createdById: req.user.realId || req.user.id,
            status: 'New' // New contacts always start as 'New'
        });
        // The tag picked in "Add contact" (before 17 Dec 2026 it was dropped here)
        if (Array.isArray(labels) && labels.length) await setLabels('contact', newContact.id, labels);

        // Sync tags to groups
        if (tags && tags.length > 0) {
            const groupRecords = tags.filter(t => t && t.trim()).map(name => ({
                name: name.trim(),
                userId: req.user.id
            }));
            if (groupRecords.length > 0) {
                await Group.bulkCreate(groupRecords, { ignoreDuplicates: true });
            }
        }

        // Log Activity
        await logActivity(req, 'Contact Created', `Added contact ${name} (${cleanPhone})`);

        res.json(newContact);
    } catch (err) {
        console.error("Create Contact Error:", err);
        if (err.name === 'SequelizeUniqueConstraintError') {
            const constraintName = err.parent?.constraint || 'unknown';
            // The same number added by a simultaneous request (unique index from migration 0003)
            if (constraintName === 'contacts_user_id_phone_unique') {
                return res.status(400).json({ error: 'Contact with this phone number already exists in your list.' });
            }
            console.log("Violated Constraint:", constraintName);
            return res.status(400).json({ error: `Database error: Unique constraint violated (${constraintName})` });
        }
        res.status(400).json({ error: err.message });
    }
});

// UPDATE contact
router.put('/:id', async (req, res) => {
    try {
        const { name, phone, email, tags, labels } = req.body;
        const contact = await Contact.findOne({
            where: { id: req.params.id, userId: req.user.id }
        });

        if (!contact) {
            return res.status(404).json({ error: 'Contact not found' });
        }

        let cleanPhone = undefined;
        // Check phone overlap if phone is changed
        if (phone) {
            cleanPhone = String(phone).replace(/\D/g, '');
            // Safeguard: If the phone looks like a mask (e.g. starts with ****), skip updating it.
            // This prevents restricted users from accidentally overwriting real numbers with masks.
            if (phone.toString().startsWith('****')) {
                cleanPhone = contact.phone; // Keep original
            } else if (cleanPhone !== contact.phone) {
                const existing = await Contact.findOne({
                    where: { phone: cleanPhone, userId: req.user.id }
                });
                if (existing && existing.id !== contact.id) {
                    return res.status(400).json({ error: 'Another contact with this phone number already exists.' });
                }
            }
        }

        await contact.update({
            name: name !== undefined ? name : contact.name,
            phone: cleanPhone !== undefined ? cleanPhone : contact.phone,
            email: email !== undefined ? email : contact.email,
            tags: tags !== undefined ? tags : contact.tags
        });
        if (labels !== undefined) await setLabels('contact', contact.id, labels);

        // Sync tags to groups
        if (tags && tags.length > 0) {
            const groupRecords = tags.filter(t => t && t.trim()).map(tagName => ({
                name: tagName.trim(),
                userId: req.user.id
            }));
            if (groupRecords.length > 0) {
                await Group.bulkCreate(groupRecords, { ignoreDuplicates: true });
            }
        }

        // Log Activity
        await logActivity(req, 'Contact Updated', `Updated contact ID: ${contact.id}`);

        res.json(await withLabels('contact', contact));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE contact
router.delete('/:id', async (req, res) => {
    try {
        const result = await Contact.destroy({
            where: { id: req.params.id, userId: req.user.id }
        });
        if (!result) return res.status(404).json({ error: 'Contact not found' });

        // Log Activity
        await logActivity(req, 'Contact Deleted', `Deleted contact ID: ${req.params.id}`);

        res.json({ message: 'Contact deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// The contacts a bulk action applies to: either the listed ids, or every contact matching the
// list filters ({ all: true, filters }), so "select all" covers every page, not only the one shown.
const bulkTargetWhere = (req) => {
    const { ids, all, filters } = req.body || {};
    if (all === true) return buildContactWhere(req.user.id, filters || {});
    if (Array.isArray(ids) && ids.length > 0) return { id: ids, userId: req.user.id };
    return null;
};

// BULK DELETE
router.post('/bulk-delete', async (req, res) => {
    try {
        const where = bulkTargetWhere(req);
        if (!where) {
            return res.status(400).json({ error: 'No IDs provided' });
        }
        const deleted = await Contact.destroy({ where });

        // Log Activity
        await logActivity(req, 'Contacts Bulk Deleted', `Deleted ${deleted} contacts`);

        res.json({ message: 'Contacts deleted successfully', deleted });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// BULK TAG (Add to Group)
router.post('/bulk-tag', async (req, res) => {
    try {
        const { tag } = req.body;
        const where = bulkTargetWhere(req);
        if (!where || !tag) {
            return res.status(400).json({ error: 'Invalid request' });
        }

        const ids = req.body.all === true
            ? (await Contact.findAll({ where, attributes: ['id'], raw: true })).map(r => r.id)
            : req.body.ids;

        // One UPDATE per chunk of contacts, not a read plus one save per contact (plan 7.1, Phase 3).
        // Contacts that already have the tag are left alone, as before.
        const CHUNK = 5000;
        for (let i = 0; i < ids.length; i += CHUNK) {
            await sequelize.query(`
                UPDATE "Contacts" SET "tags" = array_append(COALESCE("tags", ARRAY[]::varchar[]), CAST(:tag AS varchar)),
                       "updatedAt" = NOW()
                 WHERE "id" IN (:ids) AND "userId" = :userId
                   AND NOT (COALESCE("tags", ARRAY[]::varchar[]) @> ARRAY[CAST(:tag AS varchar)])`,
                { replacements: { ids: ids.slice(i, i + CHUNK), userId: req.user.id, tag: String(tag) } });
        }

        // Log Activity
        await logActivity(req, 'Contacts Bulk Tagged', `Added tag "${tag}" to ${ids.length} contacts`);

        res.json({ message: 'Contacts updated successfully', count: ids.length });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Google OAuth Contact Import ──────────────────────────────────

// GET /api/contacts/google/auth-url
// Returns the Google OAuth consent URL. Credentials come from SystemConfig.
router.get('/google/auth-url', async (req, res) => {
    try {
        const config = await SystemConfig.getCachedConfig();
        const g = config.integrations?.google || {};

        if (!g.enabled || !g.clientId || !g.clientSecret || !g.redirectUri) {
            return res.status(503).json({ error: 'Google OAuth is not configured. Enable it in Admin → System Controls → Integrations.' });
        }

        const { google } = require('googleapis');
        const oauth2Client = new google.auth.OAuth2(g.clientId, g.clientSecret, g.redirectUri);

        const url = oauth2Client.generateAuthUrl({
            access_type: 'offline',
            scope: ['https://www.googleapis.com/auth/contacts.readonly'],
            state: req.user.id // pass userId through so callback knows who to import for
        });

        res.json({ url });
    } catch (err) {
        console.error('Google auth-url error:', err);
        res.status(500).json({ error: err.message });
    }
});
module.exports = router;
