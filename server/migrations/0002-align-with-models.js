// Brings production and staging in line with what the models declare. sequelize.sync({ alter }) never
// changed these on existing databases, so production, staging and a new install had drifted apart
// (found by comparing scripts/schemaSnapshot.js output, 12 December 2026).
//
// Nothing here loses data: lengths only grow, except ChatMessages.source, which is only narrowed when
// every stored value already fits. Defaults affect new rows only.
const fs = require('fs');
const path = require('path');

module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });

            // Longer values the models allow but the old columns would reject
            await q(`ALTER TABLE "DeviceTokens" ALTER COLUMN "token" TYPE character varying(512)`);
            await q(`ALTER TABLE "Settings" ALTER COLUMN "metaPhoneNumberId" TYPE character varying(500)`);
            await q(`ALTER TABLE "Settings" ALTER COLUMN "metaBusinessAccountId" TYPE character varying(500)`);
            await q(`ALTER TABLE "Users" ALTER COLUMN "metaAdsToken" TYPE text`);

            // ChatMessages.source: production has no length limit, the model says 255
            await q(`DO $$ BEGIN
                IF (SELECT character_maximum_length FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'ChatMessages' AND column_name = 'source') IS NULL THEN
                    IF COALESCE((SELECT max(length(source)) FROM "ChatMessages"), 0) <= 255 THEN
                        ALTER TABLE "ChatMessages" ALTER COLUMN "source" TYPE character varying(255);
                    ELSE
                        RAISE NOTICE 'ChatMessages.source left unlimited: a stored value is longer than 255';
                    END IF;
                END IF;
            END $$`);

            // Defaults for new rows, as the models declare them
            await q(fs.readFileSync(path.join(__dirname, 'sql', '0002-model-defaults.sql'), 'utf8'));

            // One order number per store. Production already has this; staging and new installs get it
            // here, unless duplicate order numbers exist (then it waits for the Phase 0 duplicate clean-up).
            await q(`DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'unique_store_ordernumber') THEN
                    IF NOT EXISTS (SELECT 1 FROM "WaOrders" GROUP BY "storeId", "orderNumber" HAVING count(*) > 1) THEN
                        ALTER TABLE "WaOrders" ADD CONSTRAINT unique_store_ordernumber UNIQUE ("storeId", "orderNumber");
                    ELSE
                        RAISE NOTICE 'unique_store_ordernumber not added: duplicate order numbers exist';
                    END IF;
                END IF;
            END $$`);

            // Enum types no column uses any more (both columns became plain text long ago)
            for (const type of ['enum_StoreItems_itemType', 'enum_Users_status']) {
                await q(`DO $$ BEGIN
                    IF EXISTS (SELECT 1 FROM pg_type WHERE typname = '${type}')
                       AND NOT EXISTS (SELECT 1 FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid
                                       WHERE t.typname = '${type}' AND NOT a.attisdropped) THEN
                        DROP TYPE "${type}";
                    END IF;
                END $$`);
            }
        });
    },
};
