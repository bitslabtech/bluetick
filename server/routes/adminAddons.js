const express = require('express');
const router = express.Router();
const multer = require('multer');
const admZip = require('adm-zip');
const path = require('path');
const fs = require('fs');
const AddonModel = require('../models/Addon'); // Require directly as models might not export destructured
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const logActivity = require('../utils/logger');

// Setup multer for plugin uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const dest = path.join(__dirname, '../uploads/plugins_temp');
        try {
            if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
        } catch (mkdirErr) {
            return cb(mkdirErr);
        }
        cb(null, dest);
    },
    filename: (req, file, cb) => {
        // Never use the uploaded name on disk (it could contain path parts)
        cb(null, `plugin-${Date.now()}-${require('crypto').randomBytes(6).toString('hex')}.zip`);
    }
});
const upload = multer({
    storage,
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB max
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (ext === '.zip' || file.mimetype === 'application/zip' || file.mimetype === 'application/x-zip-compressed' || file.mimetype === 'application/octet-stream') {
            cb(null, true);
        } else {
            cb(new Error('Only .zip files are allowed for plugin uploads.'));
        }
    }
});

// Image upload for banners
const imageStorage = multer.memoryStorage();
const imageUpload = multer({
    storage: imageStorage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) cb(null, true);
        else cb(new Error('Only image files allowed'));
    }
});

router.use(auth, admin);

// Currencies an add-on can be priced in (the same list the edit page offers).
const ALLOWED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AUD', 'SGD'];
const ALLOWED_INTERVALS = ['month', 'year'];
const MODULE_KEY_RE = /^[a-z0-9_]{2,40}$/;
// Plugin code ships with the app (server/plugins/addon_<key>/). An upload only registers or updates an
// add-on's details, so a zip may not carry anything the server could run.
const CODE_FILE_RE = /\.(m?js|cjs|ts|node|sh|bash|py|php|rb|pl|exe|dll|so|bat|cmd|ps1|jar|html?)$/i;

const platformCurrency = async () => {
    try {
        const adminUser = await require('../models/User').findOne({ where: { isAdmin: true }, order: [['createdAt', 'ASC']] });
        const settings = adminUser ? await require('../models/Settings').findOne({ where: { userId: adminUser.id } }) : null;
        const c = String(settings?.currency || '').toUpperCase();
        return ALLOWED_CURRENCIES.includes(c) ? c : 'INR';
    } catch { return 'INR'; }
};

// GET all addons
router.get('/', async (req, res) => {
    try {
        const addons = await AddonModel.findAll();
        // Buyers with an active add-on, counted in the database
        const counts = new Map();
        try {
            const { sequelize } = require('../config/database');
            const rows = await require('../models/UserAddon').findAll({
                where: { status: 'active' },
                attributes: ['addonId', [sequelize.fn('COUNT', sequelize.col('id')), 'n']],
                group: ['addonId'],
                raw: true
            });
            for (const r of rows) counts.set(r.addonId, Number(r.n));
        } catch (e) { console.error("Could not count user addons", e); }

        const addonsWithCount = addons.map(addon => ({ ...addon.toJSON(), usersCount: counts.get(addon.id) || 0 }));

        res.json(addonsWithCount);
    } catch (err) {
        console.error("GET Addons Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// POST Deploy a new addon via Zip
router.post('/upload', (req, res) => {
    upload.single('pluginZip')(req, res, async (err) => {
        if (err) {
            console.error("Multer Exception:", err.message, err.stack);
            return res.status(500).json({ error: 'Upload failed: ' + err.message });
        }
        try {
            if (!req.file) {
                return res.status(400).json({ error: 'No zip file uploaded' });
            }

            const zipPath = req.file.path;
            const cleanup = () => { try { fs.unlinkSync(zipPath); } catch (e) { /* ignore */ } };
            const zip = new admZip(zipPath);
            const zipEntries = zip.getEntries();

            const codeFiles = zipEntries.filter(e => !e.isDirectory && CODE_FILE_RE.test(e.entryName)).map(e => e.entryName);
            if (codeFiles.length) {
                cleanup();
                return res.status(400).json({
                    error: `This package contains code (${codeFiles.slice(0, 3).join(', ')}${codeFiles.length > 3 ? '…' : ''}). Plugin code ships with the app; upload a zip with only manifest.json.`
                });
            }

            let manifest = null;
            const manifestEntry = zipEntries.find(e => e.entryName === 'manifest.json');
            if (manifestEntry) {
                try { manifest = JSON.parse(zip.readAsText(manifestEntry)); } catch { manifest = null; }
            }
            cleanup();

            if (!manifest || !manifest.module_key || !manifest.name) {
                return res.status(400).json({ error: 'Invalid plugin package: missing or invalid manifest.json' });
            }
            const moduleKey = String(manifest.module_key);
            if (!MODULE_KEY_RE.test(moduleKey)) {
                return res.status(400).json({ error: 'module_key may only use lowercase letters, digits and _ (2–40 characters).' });
            }

            // Only the manifest is written; existing plugin code in the folder is left as it is.
            const pluginsRoot = path.join(__dirname, '../plugins');
            const extractPath = path.join(pluginsRoot, `addon_${moduleKey}`);
            if (!extractPath.startsWith(pluginsRoot + path.sep)) {
                return res.status(400).json({ error: 'Invalid module_key.' });
            }
            fs.mkdirSync(extractPath, { recursive: true });
            fs.writeFileSync(path.join(extractPath, 'manifest.json'), JSON.stringify(manifest, null, 2));

            // Check if addon already exists in DB
            let addon = await AddonModel.findOne({ where: { module_key: moduleKey } });

            if (addon) {
                // Keep pricing from the database; just note that the package changed
                try {
                    addon.moduleHash = Date.now().toString();
                    await addon.save();
                } catch (saveErr) {
                    console.warn('Could not save moduleHash, might need DB alter:', saveErr.message);
                }
            } else {
                const bodyCurrency = String(req.body.currency || '').toUpperCase();
                const interval = req.body.recurringInterval || manifest.recurring_interval || 'month';
                addon = await AddonModel.create({
                    name: manifest.name,
                    description: manifest.description || '',
                    module_key: moduleKey,
                    price: Math.max(0, parseFloat(req.body.price || manifest.default_price || 0) || 0),
                    currency: ALLOWED_CURRENCIES.includes(bodyCurrency) ? bodyCurrency : await platformCurrency(),
                    isRecurring: req.body.isRecurring === 'true' || !!manifest.is_recurring,
                    recurringInterval: ALLOWED_INTERVALS.includes(interval) ? interval : 'month',
                    isActive: true,
                    features: Array.isArray(manifest.features) ? manifest.features : []
                });
            }

            await logActivity(req, 'Plugin Uploaded', `Admin uploaded/updated plugin: ${manifest.name}`);
            return res.json({ message: 'Plugin deployed successfully', addon });
        } catch (err) {
            console.error("Plugin Upload Error:", err);
            return res.status(500).json({ error: 'Server Error during deployment: ' + err.message });
        }
    }); // End multer wrapper
});

// PUT Update addon metadata/pricing
router.put('/:id', async (req, res) => {
    try {
        const addon = await AddonModel.findByPk(req.params.id);
        if (!addon) return res.status(404).json({ error: 'Addon not found' });

        const { name, slug, description, shortDescription, longDescription, price, currency, isActive, isRecurring, recurringInterval, features, bannerUrl, demoVideoUrl, badge } = req.body;

        if (currency !== undefined && !ALLOWED_CURRENCIES.includes(String(currency).toUpperCase())) {
            return res.status(400).json({ error: `Currency must be one of ${ALLOWED_CURRENCIES.join(', ')}.` });
        }
        if (recurringInterval !== undefined && recurringInterval !== null && !ALLOWED_INTERVALS.includes(recurringInterval)) {
            return res.status(400).json({ error: 'Billing interval must be month or year.' });
        }
        if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) < 0)) {
            return res.status(400).json({ error: 'Price must be 0 or more.' });
        }

        if (name !== undefined) addon.name = name;
        if (slug !== undefined) addon.slug = slug === '' ? null : slug;
        if (description !== undefined) addon.description = description;
        if (shortDescription !== undefined) addon.shortDescription = shortDescription;
        if (longDescription !== undefined) addon.longDescription = longDescription;
        if (price !== undefined) addon.price = Number(price);
        if (currency !== undefined) addon.currency = String(currency).toUpperCase();
        if (isActive !== undefined) addon.isActive = isActive;
        if (isRecurring !== undefined) addon.isRecurring = isRecurring;
        if (recurringInterval !== undefined) addon.recurringInterval = recurringInterval;
        if (features !== undefined) addon.features = features;
        if (bannerUrl !== undefined) addon.bannerUrl = bannerUrl;
        if (demoVideoUrl !== undefined) addon.demoVideoUrl = demoVideoUrl;
        if (badge !== undefined) addon.badge = badge;

        // NOTE: If Stripe integration was fully active, changing price here would need to create a new Stripe Price object.

        await addon.save();
        await logActivity(req, 'Addon Updated', `Admin updated configuration for addon: ${addon.name}`);
        res.json(addon);
    } catch (err) {
        console.error("Update Addon Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// POST Upload banner image for addon
const storageProvider = require('../utils/storageProvider');

router.post('/:id/upload-banner', storageProvider('addon_banners', { fileFilter: storageProvider.generalImageFilter }).single('banner'), async (req, res) => {
    try {
        const addon = await AddonModel.findByPk(req.params.id);
        if (!addon) return res.status(404).json({ error: 'Addon not found' });
        if (!req.file) return res.status(400).json({ error: 'No image file uploaded' });

        // Delete old banner file if it was a local upload
        if (addon.bannerUrl && addon.bannerUrl.startsWith('/uploads/')) {
            try {
                const oldPath = path.join(__dirname, '..', 'public', addon.bannerUrl);
                if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
            } catch (e) { }
        }

        addon.bannerUrl = req.file.publicUrl;
        await addon.save();

        res.json({ bannerUrl: addon.bannerUrl });
    } catch (err) {
        console.error("Banner Upload Error:", err);
        res.status(500).json({ error: 'Server Error: ' + err.message });
    }
});

// POST Upload demo video for addon
router.post('/:id/upload-video', storageProvider('addon_videos', { fileFilter: storageProvider.videoFilter }).single('video'), async (req, res) => {
    try {
        const addon = await AddonModel.findByPk(req.params.id);
        if (!addon) return res.status(404).json({ error: 'Addon not found' });
        if (!req.file) return res.status(400).json({ error: 'No video file uploaded' });

        addon.demoVideoUrl = req.file.publicUrl;
        await addon.save();

        res.json({ demoVideoUrl: addon.demoVideoUrl });
    } catch (err) {
        console.error("Video Upload Error:", err);
        res.status(500).json({ error: 'Server Error: ' + err.message });
    }
});

// DELETE Addon
router.delete('/:id', async (req, res) => {
    try {
        const addon = await AddonModel.findByPk(req.params.id);
        if (!addon) return res.status(404).json({ error: 'Addon not found' });

        // Never erase customers' purchases: refuse while anyone has it active or a plan includes it.
        // (Turning the add-on off hides it from new buyers and keeps it working for existing ones.)
        const UserAddon = require('../models/UserAddon');
        const activeCount = await UserAddon.count({ where: { addonId: addon.id, status: 'active' } });
        const Plan = require('../models/Plan');
        const plans = await Plan.findAll({ attributes: ['name', 'includedAddons'] });
        const inPlans = plans.filter(p => Array.isArray(p.includedAddons) && p.includedAddons.includes(addon.module_key)).map(p => p.name);
        if (activeCount > 0 || inPlans.length) {
            const reasons = [];
            if (activeCount) reasons.push(`${activeCount} customer(s) have it active`);
            if (inPlans.length) reasons.push(`it is included in plan(s): ${inPlans.join(', ')}`);
            return res.status(409).json({ error: `Cannot delete ${addon.name}: ${reasons.join('; ')}. Turn it off to stop new sales instead.` });
        }

        // Remove leftover expired / settings-only rows (keeps the foreign key happy)
        try {
            await UserAddon.destroy({ where: { addonId: addon.id } });
        } catch (e) { console.error("Could not cascade delete UserAddons", e); }

        await addon.destroy();

        // The plugin folder (server/plugins/addon_<key>) is part of the app and is left in place.

        await logActivity(req, 'Addon Deleted', `Admin deleted addon: ${addon.name}`);
        res.json({ message: 'Addon deleted' });
    } catch (err) {
        console.error("Delete Addon Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

module.exports = router;
