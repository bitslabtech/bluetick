// Database plan, Phase 5.2 labels release 3: the link tables are the only copy of a contact's and a chat's labels.
//
// Since release 1 (migration 0017) a trigger mirrored every write of the JSON "labels" columns on "Contacts" and
// "Conversations" into ContactLabels / ConversationLabels, and since release 2 every screen reads the links.
// Release 3 rewrote the writers (services/labelLinks.js: setLabels, addLabels, removeLabels,
// addContactLabelsByPhone), so here the triggers, their functions and both JSON columns go.
//
// After this, never redeploy a master older than this release: older code writes the dropped columns.
// Undo: `down` adds the columns back, fills them from the links ({ id, name, color } in order) and puts the
// 0017 triggers back.
const { TABLES } = require('./0017-label-link-tables');

module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });
            for (const [, owner] of TABLES) {
                const fn = `mirror_${owner.toLowerCase()}_labels`;
                await q(`DROP TRIGGER IF EXISTS ${fn}_insert ON "${owner}"`);
                await q(`DROP TRIGGER IF EXISTS ${fn}_update ON "${owner}"`);
                await q(`DROP FUNCTION IF EXISTS ${fn}()`);
                await q(`ALTER TABLE "${owner}" DROP COLUMN IF EXISTS "labels"`);
            }
        });
    },
    async down({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });
            for (const [link, owner, key] of TABLES) {
                await q(`ALTER TABLE "${owner}" ADD COLUMN IF NOT EXISTS "labels" JSON DEFAULT '[]'::json`);
                await q(`
                    UPDATE "${owner}" o
                       SET "labels" = COALESCE((
                           SELECT json_agg(json_build_object('id', l."id", 'name', l."name", 'color', l."color") ORDER BY k."position")
                             FROM "${link}" k JOIN "Labels" l ON l."id" = k."labelId"
                            WHERE k."${key}" = o."id"), '[]'::json)`);
            }
        });
        // the 0017 mirror triggers (its copy step finds every link already there)
        await require('./0017-label-link-tables').up({ context: { sequelize } });
    },
};
