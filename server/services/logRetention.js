/**
 * Configurable log retention (#28): trim operational/usage logs that otherwise grow forever, for
 * ALL accounts (not just deleted ones — that is handled separately by AccountDeletion.purgeExpiredLogs).
 *
 * Retention window defaults to 180 days (LOG_RETENTION_DAYS), decided with the owner.
 *
 * What is pruned by default (pure operational / audit / analytics logs — safe to drop):
 *   ActivityLogs, ApiUsageLogs, FlowExecutionLogs, VcardViewLogs.
 * What is NEVER pruned here (billing / accounting ledgers): AiTokenLogs, OutboundUsage, Transactions.
 * MessageLogs (WhatsApp delivery records) is the biggest-growing table but is billing-relevant and
 * carries a legal ~180-day retention expectation, so it is OPT-IN: set LOG_RETENTION_PRUNE_MESSAGELOGS=true
 * to enable it (its window is floored at 180 days regardless of LOG_RETENTION_DAYS).
 *
 * Deletes are batched to avoid holding a long lock on a large table.
 */
const { sequelize } = require('../config/database');

const DEFAULT_DAYS = Math.max(1, parseInt(process.env.LOG_RETENTION_DAYS || '180', 10) || 180);
const BATCH = Math.max(100, parseInt(process.env.LOG_RETENTION_BATCH || '5000', 10) || 5000);
const MAX_BATCHES_PER_RUN = 200; // safety cap: at most ~1M rows per table per run

function messageLogsEnabled() {
    return String(process.env.LOG_RETENTION_PRUNE_MESSAGELOGS || '').toLowerCase() === 'true';
}

// Each policy names the MODEL (to resolve the real table name) + its date column + retention days.
function buildPolicies() {
    return [
        { model: 'ActivityLog', dateColumn: 'createdAt', days: DEFAULT_DAYS, enabled: true },
        { model: 'ApiUsageLog', dateColumn: 'createdAt', days: DEFAULT_DAYS, enabled: true },
        { model: 'FlowExecutionLog', dateColumn: 'createdAt', days: DEFAULT_DAYS, enabled: true },
        { model: 'VcardViewLog', dateColumn: 'viewedAt', days: DEFAULT_DAYS, enabled: true },
        // Billing/legal-sensitive + biggest table — opt-in, never shorter than 180 days.
        { model: 'MessageLog', dateColumn: 'createdAt', days: Math.max(DEFAULT_DAYS, 180), enabled: messageLogsEnabled() },
    ];
}

function tableNameOf(modelName) {
    const Model = require(`../models/${modelName}`);
    const t = Model.getTableName();
    return typeof t === 'string' ? t : t.tableName;
}

// Identifiers (table/column) come only from the trusted policy list / model definitions, never user
// input, so interpolating them is safe. The cutoff and batch size are bound parameters.
async function pruneTable(table, dateColumn, days) {
    const cutoff = new Date(Date.now() - days * 86400 * 1000);
    let total = 0;
    for (let i = 0; i < MAX_BATCHES_PER_RUN; i++) {
        const rows = await sequelize.query(
            `WITH del AS (
                 DELETE FROM "${table}"
                 WHERE ctid IN (SELECT ctid FROM "${table}" WHERE "${dateColumn}" < :cutoff LIMIT :batch)
                 RETURNING 1
             ) SELECT count(*)::int AS n FROM del`,
            { replacements: { cutoff, batch: BATCH }, type: sequelize.QueryTypes.SELECT },
        );
        const n = (rows && rows[0] && rows[0].n) || 0;
        total += n;
        if (n < BATCH) break; // drained
    }
    return total;
}

async function pruneOldLogs() {
    const summary = {};
    for (const policy of buildPolicies()) {
        if (!policy.enabled) continue;
        let table;
        try {
            table = tableNameOf(policy.model);
        } catch (e) {
            continue; // model/table not present — skip silently
        }
        try {
            const deleted = await pruneTable(table, policy.dateColumn, policy.days);
            if (deleted) summary[table] = deleted;
        } catch (e) {
            console.error(`[LOG-RETENTION] Could not prune ${table}:`, e.message);
        }
    }
    const total = Object.values(summary).reduce((a, b) => a + b, 0);
    if (total) console.log(`[LOG-RETENTION] Pruned ${total} old log row(s):`, summary);
    return { total, summary };
}

module.exports = { pruneOldLogs, buildPolicies, DEFAULT_DAYS };
