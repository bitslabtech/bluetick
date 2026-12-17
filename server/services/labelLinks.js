// Labels (shown as "Tags" in the app) of contacts and conversations: the link tables ContactLabels and
// ConversationLabels (migration 0017) are the only place they are kept (release 3, migration 0021 dropped the JSON
// "labels" columns). A link row holds owner, label and position; name and colour come from "Labels", so a renamed
// label shows its new name everywhere at once, and deleting a label removes its links (foreign key cascade).
//
// Replies keep the shape the client has always had: `labels` is a list of { id, name, color } in the saved order.
// Writers go through setLabels / addLabels / removeLabels / addContactLabelsByPhone: only labels of the owner row's
// own account are kept (the same rule the 0017 trigger applied).
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const KINDS = {
    contact: { table: 'ContactLabels', key: 'contactId', owner: 'Contacts' },
    conversation: { table: 'ConversationLabels', key: 'conversationId', owner: 'Conversations' },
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


// Label ids from a list of { id, ... } objects or id strings: real UUIDs only, each once, in the given order.
function labelIdsOf(labels) {
    const out = [];
    for (const l of Array.isArray(labels) ? labels : []) {
        const id = typeof l === 'string' ? l : (l && typeof l === 'object' ? l.id : null);
        if (typeof id === 'string' && UUID.test(id) && !out.includes(id.toLowerCase())) out.push(id.toLowerCase());
    }
    return out;
}

// The given labels that belong to the owner row's account, with their place in the list (1, 2, ...).
function wantedSql(owner) {
    return `SELECT l."id" AS "labelId", e.ord::int AS "position"
              FROM json_array_elements_text(CAST(:ids AS json)) WITH ORDINALITY AS e(id, ord)
              JOIN "Labels" l ON l."id"::text = e.id
              JOIN "${owner}" o ON o."id" = :ownerId AND o."userId" = l."userId"`;
}

// Replace an owner's labels with this list (objects or ids), in this order. Labels of another account and ids
// that are not labels are left out. Returns nothing; read back with labelsByOwner.
async function setLabels(kind, ownerId, labels, { transaction } = {}) {
    const { table, key, owner } = kindOf(kind);
    if (typeof ownerId !== 'string' || !UUID.test(ownerId)) return;
    const ids = JSON.stringify(labelIdsOf(labels));
    await sequelize.query(
        `WITH wanted AS (${wantedSql(owner)}),
              gone AS (DELETE FROM "${table}" k
                        WHERE k."${key}" = :ownerId
                          AND NOT EXISTS (SELECT 1 FROM wanted w WHERE w."labelId" = k."labelId"))
         INSERT INTO "${table}" ("${key}", "labelId", "position", "createdAt")
         SELECT :ownerId, w."labelId", w."position", NOW() FROM wanted w
         ON CONFLICT ("${key}", "labelId") DO UPDATE SET "position" = EXCLUDED."position"`,
        { replacements: { ownerId, ids }, transaction });
}

// Add labels at the end of an owner's list; ones it already has keep their place.
async function addLabels(kind, ownerId, labels, { transaction } = {}) {
    const { table, key, owner } = kindOf(kind);
    if (typeof ownerId !== 'string' || !UUID.test(ownerId)) return;
    const ids = JSON.stringify(labelIdsOf(labels));
    await sequelize.query(
        `INSERT INTO "${table}" ("${key}", "labelId", "position", "createdAt")
         SELECT :ownerId, w."labelId",
                w."position" + (SELECT COALESCE(MAX(k."position"), 0) FROM "${table}" k WHERE k."${key}" = :ownerId), NOW()
           FROM (${wantedSql(owner)}) w
         ON CONFLICT ("${key}", "labelId") DO NOTHING`,
        { replacements: { ownerId, ids }, transaction });
}

// Take labels off an owner.
async function removeLabels(kind, ownerId, labels, { transaction } = {}) {
    const { table, key } = kindOf(kind);
    if (typeof ownerId !== 'string' || !UUID.test(ownerId)) return;
    const ids = labelIdsOf(labels);
    if (!ids.length) return;
    await sequelize.query(
        `DELETE FROM "${table}" WHERE "${key}" = :ownerId AND "labelId"::text IN (:ids)`,
        { replacements: { ownerId, ids }, transaction });
}

// Contact import: add labels to the account's contacts found by phone. rows = [{ phone, labels }]; only labels of
// that account are kept. One statement for the whole batch.
async function addContactLabelsByPhone(userId, rows, { transaction } = {}) {
    const items = [];
    for (const r of Array.isArray(rows) ? rows : []) {
        if (!r || !r.phone) continue;
        labelIdsOf(r.labels).forEach((labelId, i) => items.push({ phone: String(r.phone), labelId, pos: i + 1 }));
    }
    if (!items.length || typeof userId !== 'string' || !UUID.test(userId)) return;
    await sequelize.query(
        `INSERT INTO "ContactLabels" ("contactId", "labelId", "position", "createdAt")
         SELECT c."id", l."id", MIN(v.pos), NOW()
           FROM json_to_recordset(CAST(:items AS json)) AS v(phone text, "labelId" text, pos int)
           JOIN "Contacts" c ON c."userId" = :userId AND c."phone" = v.phone
           JOIN "Labels" l ON l."id"::text = v."labelId" AND l."userId" = :userId
          GROUP BY c."id", l."id"
         ON CONFLICT ("contactId", "labelId") DO NOTHING`,
        { replacements: { userId, items: JSON.stringify(items) }, transaction });
}

module.exports = { labelsByOwner, withLabels, hasLabelWhere, setLabels, addLabels, removeLabels, addContactLabelsByPhone, labelIdsOf, UUID };
