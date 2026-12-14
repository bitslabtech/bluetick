const axios = require('axios');
const { Op } = require('sequelize');
const User = require('../models/User');
const WaUsageDaily = require('../models/WaUsageDaily');
const SystemConfig = require('../models/SystemConfig');
const { sequelize } = require('../config/database');

const { GRAPH_URL: GRAPH } = require('../config/metaGraph');
const CHUNK_DAYS = 30;
// Meta keeps pricing_analytics for 1 year (since 2025-12-01); asking for older days fails the request.
const MAX_RANGE_DAYS = 365;
const STALE_MS = 10 * 60 * 1000;
const FREE_SERVICE_LIMIT = 1000;
// Meta's free tier (1,000 service messages per number per month) started on 1 October 2026; before that
// service messages were free without limit. Meta itself marks the free ones (pricing type FREE_CUSTOMER_SERVICE).
const FREE_TIER_FROM_MONTH = '2026-10';
const DAY_MS = 86400000;

const PAST_RANGE_TTL_MS = 6 * 60 * 60 * 1000;
const lastSync = new Map();   // `${userId}|${from}|${to}` -> { at, error, costMissing }
const inFlight = new Map();   // same key -> Promise

const CATEGORY_LABELS = {
    MARKETING: 'Promotional (marketing)',
    MARKETING_LITE: 'Promotional (lite)',
    UTILITY: 'Updates & alerts (utility)',
    AUTHENTICATION: 'OTP / login codes',
    AUTHENTICATION_INTERNATIONAL: 'OTP / login codes (international)',
    SERVICE: 'Chat replies (service)',
    REFERRAL_CONVERSION: 'Ad referral (free)'
};
const titleCase = (s) => String(s || 'Other').toLowerCase().replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

// Superadmin's Meta rate card (Plans > Meta Rates). Rates exclude GST. Used to estimate spend when
// Meta won't share COST for an account. Only the card's own country is priced (Meta charges by recipient country).
async function loadRateCard() {
    try {
        const card = (await SystemConfig.getCachedConfig())?.settings?.metaRatesCache;
        if (!card?.rates) return null;
        const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
        const r = card.rates;
        return {
            currency: card.currency || 'INR',
            countryCode: /india/i.test(card.country || 'India') ? 'IN' : null,
            gstPercent: num(card.gstPercent) ?? 18,
            updatedAt: card.updatedAt || card.persistedAt || null,
            byCategory: {
                MARKETING: num(r.marketing),
                MARKETING_LITE: num(r.marketing),
                UTILITY: num(r.utility),
                AUTHENTICATION: num(r.authentication),
                AUTHENTICATION_INTERNATIONAL: num(card.authenticationInternational),
                SERVICE: num(card.serviceAfterFree) ?? num(r.service)
            }
        };
    } catch { return null; }
}

// The WhatsApp account and number this workspace sends from: the same token and number the message
// gateway uses (services/outbound/credentials), so usage always describes the number OneDash sends from.
async function getCredentials(userId) {
    const { resolveCredentials } = require('../services/outbound/credentials');
    const c = await resolveCredentials(userId);
    if (c?.token && c.wabaId) return { token: c.token, wabaId: String(c.wabaId), phoneNumberId: c.phoneNumberId ? String(c.phoneNumberId) : null };
    // No sending number on file, or no WABA id beside it: fall back to any stored WABA (whole account).
    // (A WABA with no number has no WhatsappAccounts row, so this still reads the old columns; Phase 5a.3.)
    const settings = await require('../models/Settings').findOne({ where: { userId }, attributes: ['metaAccessToken', 'metaBusinessAccountId'] });
    if (settings?.metaAccessToken && settings?.metaBusinessAccountId) {
        return { token: settings.metaAccessToken, wabaId: String(settings.metaBusinessAccountId), phoneNumberId: null };
    }
    const user = await User.findByPk(userId, { attributes: ['id', 'fbAccessToken', 'wabaId'] });
    if (user?.fbAccessToken && user?.wabaId) return { token: user.fbAccessToken, wabaId: String(user.wabaId), phoneNumberId: null };
    return null;
}

// Display number (digits only) of a phone number id, to keep only that number's rows from Meta.
const displayCache = new Map(); // phoneNumberId -> { digits, at }
async function displayDigits(phoneNumberId, token) {
    const hit = displayCache.get(phoneNumberId);
    if (hit && Date.now() - hit.at < DAY_MS) return hit.digits;
    try {
        const res = await axios.get(`${GRAPH}/${phoneNumberId}`, { params: { fields: 'display_phone_number', access_token: token }, timeout: 15000 });
        const digits = String(res.data?.display_phone_number || '').replace(/\D/g, '');
        if (digits) displayCache.set(phoneNumberId, { digits, at: Date.now() });
        return digits || null;
    } catch { return null; }
}
// Meta writes numbers as digits, but be lenient about a missing or extra country code.
const sameNumber = (a, b) => {
    const x = String(a || '').replace(/\D/g, ''), y = String(b || '').replace(/\D/g, '');
    return !!x && !!y && (x === y || x.endsWith(y.slice(-10)) && y.endsWith(x.slice(-10)));
};

// Rows that belong to the connected account: this WABA and number (or saved for all its numbers),
// plus rows saved before the account was recorded.
const scopeWhere = (creds) => ({
    [Op.or]: [
        { wabaId: creds.wabaId, phoneNumberId: { [Op.in]: [creds.phoneNumberId || '', ''] } },
        { wabaId: '' }
    ]
});

const ymd = (d) => d.toISOString().slice(0, 10);
const startOfDayUtc = (s) => new Date(`${s}T00:00:00.000Z`);

// Meta marks every free message with a FREE_* pricing type (free tier, entry point, ...); REGULAR is billable.
const isFree = (row) => String(row.pricingType || '').startsWith('FREE');

async function fetchChunk(wabaId, token, startTs, endTs, withCost = true, byPhone = false) {
    const metrics = withCost ? '["COST","VOLUME"]' : '["VOLUME"]';
    const dims = byPhone ? '["PRICING_CATEGORY","PRICING_TYPE","COUNTRY","PHONE"]' : '["PRICING_CATEGORY","PRICING_TYPE","COUNTRY"]';
    const fields = `pricing_analytics.start(${startTs}).end(${endTs}).granularity(DAILY)` +
        `.metric_types(${metrics}).dimensions(${dims})`;
    const res = await axios.get(`${GRAPH}/${wabaId}`, { params: { fields, access_token: token }, timeout: 20000 });
    const blocks = res.data?.pricing_analytics?.data || [];
    return blocks.flatMap(b => b.data_points || []);
}

async function fetchCurrency(wabaId, token) {
    try {
        const res = await axios.get(`${GRAPH}/${wabaId}`, { params: { fields: 'currency', access_token: token }, timeout: 15000 });
        return res.data?.currency || null;
    } catch { return null; }
}

// Meta can refuse the COST metric for an account ("Application does not have permission for this action",
// code 10 / 200) while still returning VOLUME. Remember that per WABA for a day so we don't ask twice per sync.
const COST_DENIED_TTL_MS = 24 * 60 * 60 * 1000;
const costDenied = new Map(); // wabaId -> timestamp
const isPermissionError = (err) => [10, 200].includes(err.response?.data?.error?.code) ||
    /does not have permission/i.test(err.response?.data?.error?.message || '');
const costIsDenied = (wabaId) => {
    const at = costDenied.get(wabaId);
    if (at && Date.now() - at < COST_DENIED_TTL_MS) return true;
    costDenied.delete(wabaId);
    return false;
};

// Pull [from, to] (YYYY-MM-DD) from Meta and replace our stored snapshot for that window.
async function syncRange(userId, from, to) {
    const creds = await getCredentials(userId);
    if (!creds) return { ok: false, reason: 'not_connected' };

    const currency = await fetchCurrency(creds.wabaId, creds.token);
    // Only the number OneDash sends from: other numbers in the same WhatsApp account are not ours to show.
    const ourNumber = creds.phoneNumberId ? await displayDigits(creds.phoneNumberId, creds.token) : null;
    const byPhone = !!ourNumber;
    const rows = [];
    const seen = new Set();
    let sawPoints = false, sawCost = false;
    let withCost = !costIsDenied(creds.wabaId);
    try {
        let cursor = startOfDayUtc(from);
        const end = startOfDayUtc(to);
        while (cursor <= end) {
            const chunkEnd = new Date(Math.min(end.getTime(), cursor.getTime() + (CHUNK_DAYS - 1) * DAY_MS));
            const startTs = Math.floor(cursor.getTime() / 1000);
            const endTs = Math.floor(chunkEnd.getTime() / 1000) + 86399;
            let points;
            try {
                points = await fetchChunk(creds.wabaId, creds.token, startTs, endTs, withCost, byPhone);
            } catch (err) {
                if (!withCost || !isPermissionError(err)) throw err;
                // COST refused: fall back to volume-only so counts still show; the page says prices aren't shared.
                withCost = false;
                costDenied.set(creds.wabaId, Date.now());
                points = await fetchChunk(creds.wabaId, creds.token, startTs, endTs, false, byPhone);
            }
            for (const p of points) {
                if (byPhone && p.phone_number && !sameNumber(p.phone_number, ourNumber)) continue;
                const start = Number(p.start || startTs);
                const pricingCategory = String(p.pricing_category || '').toUpperCase();
                const pricingType = String(p.pricing_type || '').toUpperCase();
                const country = String(p.country || '').toUpperCase();
                // Meta's day need not start at UTC midnight, so the day that spans two requests can come back
                // in both: the same bucket is one set of messages, count it once.
                const bucketKey = [start, p.phone_number || '', pricingCategory, pricingType, country].join('|');
                if (seen.has(bucketKey)) continue;
                seen.add(bucketKey);
                const date = ymd(new Date(start * 1000));
                if (date < from || date > to) continue; // a bucket that began before the window belongs to an earlier day
                sawPoints = true;
                if (p.cost !== undefined && p.cost !== null) sawCost = true;
                rows.push({
                    userId, wabaId: creds.wabaId, phoneNumberId: byPhone ? creds.phoneNumberId : '',
                    date, periodStart: new Date(start * 1000),
                    pricingCategory, pricingType, country,
                    volume: parseInt(p.volume || 0, 10),
                    cost: Number(p.cost || 0),
                    currency
                });
            }
            cursor = new Date(chunkEnd.getTime() + DAY_MS);
        }
    } catch (err) {
        const meta = err.response?.data?.error;
        const detail = meta?.message || err.message;
        console.error(`[USAGE-SYNC] user ${userId} waba ${creds.wabaId}: Meta error ${meta?.code ?? '-'}: ${detail}`);
        return { ok: false, reason: meta?.code === 190 ? 'token_expired' : 'meta_error', detail };
    }

    // Different buckets that fall on the same date (e.g. a short bucket at a range edge) add up.
    const merged = new Map();
    for (const r of rows) {
        const k = [r.date, r.pricingCategory, r.pricingType, r.country].join('|');
        const prev = merged.get(k);
        if (prev) {
            prev.volume += r.volume; prev.cost += r.cost;
            if (r.periodStart < prev.periodStart) prev.periodStart = r.periodStart;
        } else merged.set(k, { ...r });
    }
    // Replace the window in one transaction. The advisory lock makes overlapping syncs for the same
    // workspace (6-hourly job, page refresh, another date range) wait their turn instead of colliding.
    await sequelize.transaction(async (transaction) => {
        await sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:key))', { replacements: { key: `wa_usage:${userId}` }, transaction });
        await WaUsageDaily.destroy({ where: { userId, date: { [Op.between]: [from, to] }, ...scopeWhere(creds) }, transaction });
        if (merged.size) await WaUsageDaily.bulkCreate([...merged.values()], { transaction });
    });
    return { ok: true, rows: merged.size, currency, costMissing: !withCost || (sawPoints && !sawCost), account: `${creds.wabaId}|${creds.phoneNumberId || ''}` };
}

// Sync only when this range's snapshot is stale; concurrent callers share one run.
async function ensureFresh(userId, from, to, { force = false, account = '' } = {}) {
    const key = `${userId}|${account}|${from}|${to}`;
    const ttl = to < ymd(new Date()) ? PAST_RANGE_TTL_MS : STALE_MS;
    const prev = lastSync.get(key);
    if (!force && prev && !prev.error && Date.now() - prev.at < ttl) return prev;
    if (inFlight.has(key)) return inFlight.get(key);

    const run = (async () => {
        const result = await syncRange(userId, from, to);
        const state = {
            at: Date.now(),
            error: result.ok ? null : (result.reason || 'meta_error'),
            detail: result.detail || null,
            costMissing: !!result.costMissing
        };
        if (lastSync.size > 500) lastSync.delete(lastSync.keys().next().value);
        lastSync.set(key, state);
        return state;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, run);
    return run;
}

const oldestDay = () => ymd(new Date(Date.now() - MAX_RANGE_DAYS * 86400000));

function clampRange(from, to) {
    const today = ymd(new Date());
    let end = to && to <= today ? to : today;
    let start = from || end.slice(0, 8) + '01';
    const min = oldestDay();
    if (start < min) start = min;
    if (start > end) start = end;
    return { from: start, to: end };
}

// Meta's days start at a fixed offset from UTC midnight (often Pacific midnight). Read it from the stored
// buckets so our own per-message counts cover exactly the same hours as Meta's figures.
function metaDayOffsetMs(rows) {
    // The most common offset wins (a short bucket at a range edge can start at another hour).
    const counts = new Map();
    for (const r of rows) {
        if (!r.periodStart) continue;
        const off = new Date(r.periodStart).getTime() - startOfDayUtc(String(r.date)).getTime();
        if (Math.abs(off) < DAY_MS) counts.set(off, (counts.get(off) || 0) + 1);
    }
    let best = 0, n = 0;
    for (const [off, c] of counts) if (c > n) { best = off; n = c; }
    return best;
}

const monthEnd = (month) => { const [y, m] = month.split('-').map(Number); return ymd(new Date(Date.UTC(y, m, 0))); };

async function getUsageSummary(userId, rawFrom, rawTo, opts = {}) {
    const creds = await getCredentials(userId);
    if (!creds) return { connected: false };

    const { from, to } = clampRange(rawFrom, rawTo);
    // Also sync the start of the last month in the range, for the free-tier bar (never before Meta's 1-year window).
    const allowanceMonth = to.slice(0, 7);
    const wanted = from < `${allowanceMonth}-01` ? from : `${allowanceMonth}-01`;
    const syncFrom = wanted < oldestDay() ? oldestDay() : wanted;
    const sync = await ensureFresh(userId, syncFrom, to, { force: !!opts.force, account: `${creds.wabaId}|${creds.phoneNumberId || ''}` });

    const scope = scopeWhere(creds);
    const rows = await WaUsageDaily.findAll({ where: { userId, date: { [Op.between]: [from, to] }, ...scope }, raw: true });
    const currency = rows.find(r => r.currency)?.currency || null;

    const costKnown = !sync?.costMissing;
    // Meta withheld COST: estimate from the rate card when it is in the account's currency.
    const card = costKnown ? null : await loadRateCard();
    const estimate = !!card && (!currency || currency === card.currency);
    let unpricedVolume = 0;

    // Free vs paid is exactly what Meta reports (it already applies the 1,000 free service messages).
    let spend = 0, volume = 0, paid = 0, free = 0;
    const byCategory = new Map();
    const daily = new Map();
    for (const r of rows) {
        const vol = Number(r.volume);
        const freeVol = isFree(r) ? vol : 0;
        let cost = Number(r.cost);
        if (estimate) {
            cost = 0;
            const paidVol = vol - freeVol;
            const rate = card.byCategory[r.pricingCategory];
            if (paidVol > 0) {
                if (rate === null || rate === undefined || r.country !== card.countryCode) unpricedVolume += paidVol;
                else cost = paidVol * rate;
            }
        }
        spend += cost; volume += vol;
        free += freeVol; paid += vol - freeVol;

        const catKey = isFree(r) ? 'FREE' : (r.pricingCategory || 'OTHER');
        const c = byCategory.get(catKey) || { key: catKey, volume: 0, cost: 0 };
        c.volume += vol; c.cost += cost; byCategory.set(catKey, c);

        const d = daily.get(r.date) || { date: r.date, cost: 0, volume: 0 };
        d.cost += cost; d.volume += vol; daily.set(r.date, d);
    }

    // Free tier bar for the last month in the range: Meta's own free and charged service messages.
    let freeAllowance = null;
    if (allowanceMonth >= FREE_TIER_FROM_MONTH) {
        const svc = await WaUsageDaily.findAll({
            where: { userId, pricingCategory: 'SERVICE', date: { [Op.between]: [`${allowanceMonth}-01`, monthEnd(allowanceMonth)] }, ...scope },
            raw: true
        });
        const freeUsed = svc.filter(r => r.pricingType === 'FREE_CUSTOMER_SERVICE').reduce((t, r) => t + Number(r.volume), 0);
        const charged = svc.filter(r => !isFree(r)).reduce((t, r) => t + Number(r.volume), 0);
        freeAllowance = { month: allowanceMonth, limit: FREE_SERVICE_LIMIT, used: Math.min(freeUsed, FREE_SERVICE_LIMIT), charged };
    }

    // By feature: delivered counts from the outbound ledger over the same hours as Meta's days
    // (messages Meta reports that we never sent show as "Sent outside Onedash").
    const offset = metaDayOffsetMs(rows);
    const windowStart = new Date(startOfDayUtc(from).getTime() + offset);
    const windowEnd = new Date(startOfDayUtc(to).getTime() + offset + DAY_MS);
    const { byFeature, loggedDelivered } = await require('../services/outbound/metrics')
        .byFeature({ ownerId: userId, start: windowStart, end: windowEnd, includePlatform: true });

    const { getWabaPaymentMethod } = require('./wabaPaymentMethod');
    const { hasPaymentMethod } = await getWabaPaymentMethod(creds.wabaId, creds.token, { force: !!opts.force });

    const costSource = costKnown ? 'meta' : (estimate ? 'rate_card' : 'none');
    // Meta's rates and COST exclude tax; Facebook India adds GST (18%) to INR invoices.
    const gstPercent = (currency || card?.currency) === 'INR' && costSource !== 'none' ? (card?.gstPercent ?? (await loadRateCard())?.gstPercent ?? 18) : 0;
    const gst = spend * gstPercent / 100;

    return {
        connected: true,
        currency: currency || (estimate ? card.currency : null),
        range: { from, to },
        // Meta's day starts this many minutes after UTC midnight (e.g. 420 = Pacific midnight in summer)
        dayOffsetMinutes: Math.round(offset / 60000),
        onlyConnectedNumber: !!creds.phoneNumberId,
        // true / false from Meta (primary_funding_id on the WhatsApp account), null when it could not be read
        hasPaymentMethod,
        syncedAt: sync?.at ? new Date(sync.at).toISOString() : null,
        syncError: sync?.error || null,
        costAvailable: costSource !== 'none',
        costSource,
        rateCardUpdatedAt: estimate ? card.updatedAt : null,
        unpricedVolume,
        gstPercent,
        totals: { spend, gst, payable: spend + gst, volume, paid, free },
        byCategory: [...byCategory.values()]
            .map(c => ({ ...c, label: c.key === 'FREE' ? 'Free messages' : (CATEGORY_LABELS[c.key] || titleCase(c.key)) }))
            .sort((a, b) => b.cost - a.cost || b.volume - a.volume),
        daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
        freeAllowance,
        byFeature,
        loggedDelivered
    };
}

module.exports = { getUsageSummary, getCredentials, ensureFresh, syncRange, clampRange, ymd, metaDayOffsetMs, MAX_RANGE_DAYS };
