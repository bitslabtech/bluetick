// Merge duplicate live conversations, then create the unique index 0003 had to skip (plan Phase 0).
//
// A duplicate = two or more live conversations (deletedAt IS NULL) of one account with exactly the same
// phoneNumber. Rule approved on 12 Dec 2026: keep the oldest, move everything into it, remove the newer
// ones. Production had one such pair on 13 Dec (preview: scripts/db-reports/conversation-merge-preview.sql).
//
// For each newer row:
//   - its chat messages, calls and sent-message records are moved to the kept conversation
//   - the kept row gets the latest last message, the newest inbound time, the summed unread count, all
//     labels, all notes, and the name / agent from the newer row if it had none of its own
//   - the newer row is then deleted. ChatMessages cascade on delete, which is why they are moved first.
// All of that is one transaction with the rows locked, so a message arriving at the same moment cannot
// land in a row that is about to be deleted.
//
// Afterwards the index is created with 0003's helper (CONCURRENTLY, outside the transaction). If a new
// duplicate is written in between, the index is skipped with a notice, as in 0003.
//
// Phone numbers that differ only in format (+91 vs 91) are not duplicates for the index and are left alone.
// The merge cannot be undone by `down`: restore the backup taken before the deploy if it must be reversed.
const { INDEXES, createUniqueIndexIfClean } = require('./0003-unique-indexes');

const INDEX = INDEXES.find((i) => i.table === 'Conversations');
const MOVED_TABLES = ['ChatMessages', 'Calls', 'OutboundMessages'];

const time = (v) => (v ? new Date(v).getTime() : 0);
const filled = (v) => v !== null && v !== undefined && String(v).trim() !== '';

/**
 * Values for the kept row, from the kept row and the newer rows merged into it. Pure: no database.
 * Fields not returned keep the kept row's own value (botStatus, clearedAt, createdAt).
 */
function mergedFields(keep, others) {
    const all = [keep, ...others];
    const latest = all.reduce((a, b) => (time(b.lastMessageAt) > time(a.lastMessageAt) ? b : a));
    const newestFirst = [...others].sort((a, b) => time(b.lastMessageAt) - time(a.lastMessageAt));

    const labels = [];
    const seen = new Set();
    for (const row of all) {
        for (const label of Array.isArray(row.labels) ? row.labels : []) {
            const key = JSON.stringify(label);
            if (!seen.has(key)) { seen.add(key); labels.push(label); }
        }
    }

    const notes = [];
    for (const row of all) {
        if (filled(row.notes) && !notes.includes(row.notes.trim())) notes.push(row.notes.trim());
    }

    const out = {
        lastMessage: latest.lastMessage ?? null,
        lastMessageAt: latest.lastMessageAt ?? null,
        lastInboundMessageAt: all.reduce((a, r) => (time(r.lastInboundMessageAt) > time(a) ? r.lastInboundMessageAt : a), null),
        unreadCount: all.reduce((n, r) => n + (Number(r.unreadCount) || 0), 0),
        labels,
        notes: notes.length ? notes.join('\n\n') : null,
        contactName: filled(keep.contactName) ? keep.contactName : (newestFirst.find((r) => filled(r.contactName))?.contactName ?? keep.contactName ?? null),
        assignedTo: keep.assignedTo ?? null,
        assignedToName: keep.assignedToName ?? null,
        updatedAt: all.reduce((a, r) => (time(r.updatedAt) > time(a) ? r.updatedAt : a), keep.updatedAt),
    };
    if (!keep.assignedTo) {
        const agent = newestFirst.find((r) => r.assignedTo);
        if (agent) { out.assignedTo = agent.assignedTo; out.assignedToName = agent.assignedToName ?? null; }
    }
    return out;
}

async function mergeDuplicateConversations(sequelize, log = console) {
    const SELECT = sequelize.QueryTypes.SELECT;
    const summary = { sets: 0, removed: 0, moved: { ChatMessages: 0, Calls: 0, OutboundMessages: 0 } };

    await sequelize.transaction(async (transaction) => {
        // Every live row of every duplicate set, locked, oldest first within each set
        const rows = await sequelize.query(
            `SELECT * FROM "Conversations"
             WHERE "deletedAt" IS NULL AND ("userId", "phoneNumber") IN (
                 SELECT "userId", "phoneNumber" FROM "Conversations" WHERE "deletedAt" IS NULL
                 GROUP BY "userId", "phoneNumber" HAVING count(*) > 1)
             ORDER BY "userId", "phoneNumber", "createdAt", id
             FOR UPDATE`, { type: SELECT, transaction });

        const sets = new Map();
        for (const row of rows) {
            const key = `${row.userId}\u0000${row.phoneNumber}`;
            if (!sets.has(key)) sets.set(key, []);
            sets.get(key).push(row);
        }

        for (const [keep, ...others] of sets.values()) {
            const otherIds = others.map((r) => r.id);
            for (const table of MOVED_TABLES) {
                const [, result] = await sequelize.query(
                    `UPDATE "${table}" SET "conversationId" = :keep WHERE "conversationId" IN (:otherIds)`,
                    { replacements: { keep: keep.id, otherIds }, transaction });
                summary.moved[table] += result?.rowCount ?? 0;
            }

            const f = mergedFields(keep, others);
            await sequelize.query(
                `UPDATE "Conversations" SET
                    "lastMessage" = :lastMessage, "lastMessageAt" = :lastMessageAt,
                    "lastInboundMessageAt" = :lastInboundMessageAt, "unreadCount" = :unreadCount,
                    "labels" = CAST(:labels AS json), "notes" = :notes, "contactName" = :contactName,
                    "assignedTo" = :assignedTo, "assignedToName" = :assignedToName, "updatedAt" = :updatedAt
                 WHERE id = :id`,
                { replacements: { ...f, labels: JSON.stringify(f.labels), id: keep.id }, transaction });

            await sequelize.query(`DELETE FROM "Conversations" WHERE id IN (:otherIds)`,
                { replacements: { otherIds }, transaction });
            summary.sets += 1;
            summary.removed += others.length;
        }
    });

    const m = summary.moved;
    log.info(`[MIGRATIONS] 0004: merged ${summary.sets} duplicate conversation set(s), removed ${summary.removed} row(s); ` +
        `moved ${m.ChatMessages} message(s), ${m.Calls} call(s), ${m.OutboundMessages} sent record(s).`);
    return summary;
}

module.exports = {
    mergedFields,
    mergeDuplicateConversations,
    async up({ context: { sequelize } }) {
        await mergeDuplicateConversations(sequelize);
        await createUniqueIndexIfClean(sequelize, INDEX);
    },
    async down({ context: { sequelize } }) {
        // Only the index: merged conversations cannot be split again (restore the pre-deploy backup instead).
        await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS "${INDEX.name}"`);
    },
};
