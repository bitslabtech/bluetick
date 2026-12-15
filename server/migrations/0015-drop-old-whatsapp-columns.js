// Database plan, Phase 5a last step, part 2: drop the old WhatsApp columns from Users and Settings.
//
// Since the previous release the WhatsApp account (number, WABA, token, number status) lives only in
// WhatsappAccounts (services/whatsappAccounts.js); nothing reads or writes these columns, and the models no
// longer list them. Dropping a column only changes the catalog (no table rewrite). The two indexes on the
// Settings columns go with them.
//
// Kept on purpose: Settings.webhookVerifyToken and Users.metaBusinessId.
//
// Take a Coolify backup first: the values in these columns are not copied anywhere else.
// Undo: `down` adds the columns back (empty) and the two indexes; the values come back only from a backup.
const USER_COLUMNS = [
    ['fbAccessToken', 'text'], ['wabaId', 'character varying(255)'], ['metaPhoneNumberId', 'character varying(255)'],
    ['metaDisplayPhoneNumber', 'character varying(255)'], ['metaQualityRating', 'character varying(255)'],
    ['metaTier', 'character varying(255)'], ['metaVerifiedName', 'character varying(255)'],
    ['metaNameStatus', 'character varying(255)'], ['metaAccountAlert', 'json'], ['metaConversations24h', 'integer'],
    ['metaConversationsFetchedAt', 'timestamp with time zone'],
];
const SETTINGS_COLUMNS = [
    ['metaPhoneNumberId', "character varying(500) DEFAULT ''::character varying"],
    ['metaAccessToken', "text DEFAULT ''::text"],
    ['metaBusinessAccountId', "character varying(500) DEFAULT ''::character varying"],
];

module.exports = {
    USER_COLUMNS, SETTINGS_COLUMNS,
    async up({ context: { sequelize } }, log = console) {
        await sequelize.transaction(async (t) => {
            const q = (sql) => sequelize.query(sql, { transaction: t });
            await q(`ALTER TABLE "Users" ${USER_COLUMNS.map(([c]) => `DROP COLUMN IF EXISTS "${c}"`).join(', ')}`);
            await q(`ALTER TABLE "Settings" ${SETTINGS_COLUMNS.map(([c]) => `DROP COLUMN IF EXISTS "${c}"`).join(', ')}`);
        });
        log.log?.('[MIGRATIONS] Old WhatsApp columns dropped from Users and Settings.');
    },
    async down({ context: { sequelize } }) {
        await sequelize.transaction(async (t) => {
            const q = (sql) => sequelize.query(sql, { transaction: t });
            await q(`ALTER TABLE "Users" ${USER_COLUMNS.map(([c, type]) => `ADD COLUMN IF NOT EXISTS "${c}" ${type}`).join(', ')}`);
            await q(`ALTER TABLE "Settings" ${SETTINGS_COLUMNS.map(([c, type]) => `ADD COLUMN IF NOT EXISTS "${c}" ${type}`).join(', ')}`);
            await q(`CREATE INDEX IF NOT EXISTS settings_meta_business_account_id ON "Settings" USING btree ("metaBusinessAccountId")`);
            await q(`CREATE INDEX IF NOT EXISTS settings_meta_phone_number_id ON "Settings" USING btree ("metaPhoneNumberId")`);
        });
    },
};
