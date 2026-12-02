const axios = require('axios');
const { Op } = require('sequelize');
const User = require('../models/User');
const Settings = require('../models/Settings');
const WaUsageDaily = require('../models/WaUsageDaily');
const SystemConfig = require('../models/SystemConfig');

const GRAPH = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v25.0'}`;
const CHUNK_DAYS = 30;
// Meta keeps pricing_analytics for 1 year (since 2025-12-01); asking for older days fails the request.
const MAX_RANGE_DAYS = 365;
const STALE_MS = 10 * 60 * 1000;
const FREE_SERVICE_LIMIT = 1000;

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
        const card = (await SystemConfig.getConfig())?.settings?.metaRatesCache;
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

// Manual (key-based) connections store credentials in Settings; embedded signup stores them on User.
async function getCredentials(userId) {
    const settings = await Settings.findOne({ where: { userId }, attributes: ['metaAccessToken', 'metaBusinessAccountId'] });
    if (settings?.metaAccessToken && settings?.metaBusinessAccountId) {
        return { token: settings.metaAccessToken, wabaId: settings.metaBusinessAccountId };
    }
    const user = await User.findByPk(userId, { attributes: ['id', 'fbAccessToken', 'wabaId'] });
    if (user?.fbAccessToken && user?.wabaId) return { token: user.fbAccessToken, wabaId: user.wabaId };
    return null;
}

const ymd = (d) => d.toISOString().slice(0, 10);
const startOfDayUtc = (s) => new Date(`${s}T00:00:00.000Z`);

// costKnown=false when Meta returned no cost at all (e.g. shared partner credit line): don't call everything free.
function isFree(row, costKnown) {
    return String(row.pricingType || '').startsWith('FREE') || (costKnown && Number(row.cost) === 0);
}

async function fetchChunk(wabaId, token, startTs, endTs, withCost = true) {
    const metrics = withCost ? '["COST","VOLUME"]' : '["VOLUME"]';
    const fields = `pricing_analytics.start(${startTs}).end(${endTs}).granularity(DAILY)` +
        `.metric_types(${metrics}).dimensions(["PRICING_CATEGORY","PRICING_TYPE","COUNTRY"])`;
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
    const rows = [];
    let sawPoints = false, sawCost = false;
    let withCost = !costIsDenied(creds.wabaId);
    try {
        let cursor = startOfDayUtc(from);
        const end = startOfDayUtc(to);
        while (cursor <= end) {
            const chunkEnd = new Date(Math.min(end.getTime(), cursor.getTime() + (CHUNK_DAYS - 1) * 86400000));
            const startTs = Math.floor(cursor.getTime() / 1000);
            const endTs = Math.floor(chunkEnd.getTime() / 1000) + 86399;
            let points;
            try {
                points = await fetchChunk(creds.wabaId, creds.token, startTs, endTs, withCost);
            } catch (err) {
                if (!withCost || !isPermissionError(err)) throw err;
                // COST refused: fall back to volume-only so counts still show; the page says prices aren't shared.
                withCost = false;
                costDenied.set(creds.wabaId, Date.now());
                points = await fetchChunk(creds.wabaId, creds.token, startTs, endTs, false);
            }
            for (const p of points) {
                sawPoints = true;
                if (p.cost !== undefined && p.cost !== null) sawCost = true;
                const d = new Date((p.start || startTs) * 1000);
                rows.push({
                    userId,
                    date: ymd(d),
                    pricingCategory: String(p.pricing_category || '').toUpperCase(),
                    pricingType: String(p.pricing_type || '').toUpperCase(),
                    country: String(p.country || '').toUpperCase(),
                    volume: parseInt(p.volume || 0, 10),
                    cost: Number(p.cost || 0),
                    currency
                });
            }
            cursor = new Date(chunkEnd.getTime() + 86400000);
        }
    } catch (err) {
        const meta = err.response?.data?.error;
        const detail = meta?.message || err.message;
        console.error(`[USAGE-SYNC] user ${userId} waba ${creds.wabaId}: Meta error ${meta?.code ?? '-'}: ${detail}`);
        return { ok: false, reason: meta?.code === 190 ? 'token_expired' : 'meta_error', detail };
    }

    // Merge duplicate keys (Meta can return the same dimensions more than once per day), then replace the window.
    const merged = new Map();
    for (const r of rows) {
        const k = [r.date, r.pricingCategory, r.pricingType, r.country].join('|');
        const prev = merged.get(k);
        if (prev) { prev.volume += r.volume; prev.cost += r.cost; } else merged.set(k, { ...r });
    }
    await WaUsageDaily.destroy({ where: { userId, date: { [Op.between]: [from, to] } } });
    if (merged.size) await WaUsageDaily.bulkCreate([...merged.values()]);
    return { ok: true, rows: merged.size, currency, costMissing: !withCost || (sawPoints && !sawCost) };
}

// Sync only when this range's snapshot is stale; concurrent callers share one run.
async function ensureFresh(userId, from, to, { force = false } = {}) {
    const key = `${userId}|${from}|${to}`;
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

async function getUsageSummary(userId, rawFrom, rawTo, opts = {}) {
    if (!(await getCredentials(userId))) return { connected: false };

    const { from, to } = clampRange(rawFrom, rawTo);
    // Sync from the 1st of the month so the 1,000 free service messages can be counted from the start.
    // ...but never earlier than Meta's 1-year window, or Meta rejects the whole request.
    const rangeMonthStart = from.slice(0, 8) + '01';
    const syncFrom = rangeMonthStart < oldestDay() ? oldestDay() : rangeMonthStart;
    const sync = await ensureFresh(userId, syncFrom, to, { force: !!opts.force });

    const rows = await WaUsageDaily.findAll({ where: { userId, date: { [Op.between]: [from, to] } }, raw: true });
    const currency = rows.find(r => r.currency)?.currency || null;

    const costKnown = !sync?.costMissing;
    // Meta withheld COST: estimate from the rate card when it is in the account's currency.
    const card = costKnown ? null : await loadRateCard();
    const estimate = !!card && (!currency || currency === card.currency);
    let unpricedVolume = 0;

    // Free allowance: first 1,000 service messages per number per calendar month, applied chronologically.
    // A row that Meta priced at 0 is entirely free; a priced row is free only for the part still inside the allowance.
    const svcRows = await WaUsageDaily.findAll({
        where: { userId, pricingCategory: 'SERVICE', date: { [Op.between]: [from.slice(0, 8) + '01', to] } }, raw: true
    });
    svcRows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const freePart = new Map();
    const usedByMonth = {};
    for (const r of svcRows) {
        if (String(r.pricingType).startsWith('FREE')) continue;
        const month = String(r.date).slice(0, 7);
        const used = usedByMonth[month] || 0;
        const vol = Number(r.volume);
        const remaining = Math.max(0, FREE_SERVICE_LIMIT - used);
        freePart.set(r.id, (costKnown && Number(r.cost) === 0) ? vol : Math.min(vol, remaining));
        usedByMonth[month] = used + vol;
    }
    let spend = 0, volume = 0, paid = 0, free = 0;
    const byCategory = new Map();
    const daily = new Map();
    for (const r of rows) {
        const vol = Number(r.volume);
        const freeVol = freePart.has(r.id) ? freePart.get(r.id) : (isFree(r, costKnown) ? vol : 0);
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

        const catKey = String(r.pricingType).startsWith('FREE') ? 'FREE' : (r.pricingCategory || 'OTHER');
        const c = byCategory.get(catKey) || { key: catKey, volume: 0, cost: 0 };
        c.volume += vol; c.cost += cost; byCategory.set(catKey, c);

        const d = daily.get(r.date) || { date: r.date, cost: 0, volume: 0 };
        d.cost += cost; d.volume += vol; daily.set(r.date, d);
    }

    // Free allowance: first 1,000 service messages per number per calendar month.
    const monthStart = ymd(new Date()).slice(0, 8) + '01';
    const monthRows = await WaUsageDaily.findAll({
        where: { userId, date: { [Op.gte]: monthStart }, pricingCategory: 'SERVICE' }, raw: true
    });
    const serviceThisMonth = monthRows
        .filter(r => !String(r.pricingType).startsWith('FREE'))
        .reduce((s, r) => s + Number(r.volume), 0);

    // By feature (message counts only, from our own per-message records).
    const fromDate = startOfDayUtc(from);
    const toDate = new Date(startOfDayUtc(to).getTime() + 86399999);
    // By feature: delivered counts from the outbound ledger (every feature goes through the gateway;
    // messages Meta reports that we never sent show as "Sent outside Bluetick")
    const { byFeature, loggedDelivered } = await require('../services/outbound/metrics')
        .byFeature({ ownerId: userId, start: fromDate, end: new Date(toDate.getTime() + 1), includePlatform: true });

    const costSource = costKnown ? 'meta' : (estimate ? 'rate_card' : 'none');
    // Meta's rates and COST exclude tax; Facebook India adds GST (18%) to INR invoices.
    const gstPercent = (currency || card?.currency) === 'INR' && costSource !== 'none' ? (card?.gstPercent ?? (await loadRateCard())?.gstPercent ?? 18) : 0;
    const gst = spend * gstPercent / 100;

    return {
        connected: true,
        currency: currency || (estimate ? card.currency : null),
        range: { from, to },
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
        freeAllowance: { limit: FREE_SERVICE_LIMIT, used: Math.min(serviceThisMonth, FREE_SERVICE_LIMIT), serviceThisMonth },
        byFeature,
        loggedDelivered
    };
}

module.exports = { getUsageSummary, ensureFresh, syncRange, clampRange, ymd, MAX_RANGE_DAYS };
