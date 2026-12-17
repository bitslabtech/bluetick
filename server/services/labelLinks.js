// Labels (shown as "Tags" in the app) of contacts and conversations, read from the link tables (database plan, Phase 5.2
// release 2). The link rows (migration 0017) hold only owner, label and position; name and colour come from "Labels",
// so a renamed label shows its new name everywhere at once.
//
// Replies keep the shape the client has always had: `labels` is a list of { id, name, color } in the saved order.
// The JSON copies in "Contacts"/"Conversations"."labels" are still written (and mirrored into the links by the 0017
// trigger) until release 3; nothing should read them for display any more, except the socket payloads, which carry
// the conversation row as it is.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const KINDS = {
    contact: { table: 'ContactLabels', key: 'contactId' },
    conversation: { table: 'ConversationLabels', key: 'conversationId' },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function kindOf(kind) {
    const k = KINDS[kind];
    if (!k) throw new Error(`labelLinks: unknown kind "${kind}"`);
    return k;
}

// Map of owner id -> [{ id, name, color }] in list order. Ids with no labels are absent from the map.
async function labelsByOwner(kind, ids, { transaction } = {}) {
    const { table, key } = kindOf(kind);
    const list = [...new Set((ids || []).filter((id) => typeof id === 'string' && UUID.test(id)))];
    const map = new Map();
    if (list.length === 0) return map;
    const rows = await sequelize.query(
        `SELECT k."${key}" AS "ownerId", l."id", l."name", l."color"
           FROM "${table}" k JOIN "Labels" l ON l."id" = k."labelId"
          WHERE k."${key}" IN (:ids)
          ORDER BY k."${key}", k."position"`,
        { replacements: { ids: list }, type: QueryTypes.SELECT, transaction });
    for (const r of rows) {
        if (!map.has(r.ownerId)) map.set(r.ownerId, []);
        map.get(r.ownerId).push({ id: r.id, name: r.name, color: r.color });
    }
    return map;
}

// Plain copies of the rows (Sequelize instances or plain objects) with `labels` read from the links.
// Accepts one row or a list and returns the same.
async function withLabels(kind, rows, options) {
    const one = !Array.isArray(rows);
    const list = (one ? [rows] : rows).filter(Boolean)
        .map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : { ...r }));
    const map = await labelsByOwner(kind, list.map((r) => r.id), options);
    for (const r of list) r.labels = map.get(r.id) || [];
    return one ? (list[0] || rows) : list;
}

// A WHERE condition (Sequelize literal) for "carries this label". A value that is not a label id matches nothing.
function hasLabelWhere(kind, labelId, ownerAlias) {
    const { table, key } = kindOf(kind);
    if (typeof labelId !== 'string' || !UUID.test(labelId)) return sequelize.literal('FALSE');
    const owner = ownerAlias ? `"${ownerAlias}"."id"` : `"id"`;
    return sequelize.literal(
        `EXISTS (SELECT 1 FROM "${table}" k WHERE k."${key}" = ${owner} AND k."labelId" = ${sequelize.escape(labelId)})`);
}

module.exports = { labelsByOwner, withLabels, hasLabelWhere, UUID };
