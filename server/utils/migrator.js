// Versioned database migrations (Umzug). Files live in server/migrations, named NNNN-what-it-does.js,
// and run in name order. Each one exports `up` (and, where it can be undone safely, `down`), both
// receiving { context: { sequelize, queryInterface } }. Applied names are recorded in "SchemaMigrations".
//
// Rules for new migrations:
//   - Never edit a migration that has run anywhere; add a new one.
//   - Write each statement so running it twice is harmless (IF NOT EXISTS, guarded DO blocks).
//   - Wrap a migration's statements in sequelize.transaction() so it applies fully or not at all,
//     except index builds on big tables: CREATE INDEX CONCURRENTLY can't run inside a transaction.
//   - Freeze SQL in the file: never read today's model definitions from inside a migration.
//   - Once DB_SCHEMA_MODE=migrations, every model change needs a migration (sync no longer runs).
const path = require('path');
const { Client } = require('pg');
const { Umzug, SequelizeStorage } = require('umzug');

const MIGRATIONS_TABLE = 'SchemaMigrations';
// Any fixed number: only one process at a time may run migrations.
const LOCK_KEY = 834201771;

function buildMigrator(sequelize, { logger = console } = {}) {
    return new Umzug({
        migrations: { glob: ['migrations/*.js', { cwd: path.join(__dirname, '..') }] },
        context: { sequelize, queryInterface: sequelize.getQueryInterface() },
        storage: new SequelizeStorage({ sequelize, tableName: MIGRATIONS_TABLE }),
        logger,
    });
}

// Holds a Postgres advisory lock on its own connection while `fn` runs, so two app processes starting
// at once don't run the same migration twice. The other process waits, then finds nothing pending.
async function withMigrationLock(sequelize, fn) {
    const cfg = sequelize.connectionManager.config;
    const client = new Client({
        user: cfg.username, password: cfg.password, host: cfg.host, port: cfg.port, database: cfg.database,
        ...(sequelize.options.dialectOptions && sequelize.options.dialectOptions.ssl ? { ssl: sequelize.options.dialectOptions.ssl } : {}),
    });
    await client.connect();
    try {
        await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
        return await fn();
    } finally {
        try { await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]); } catch (_) { /* connection closing anyway */ }
        await client.end();
    }
}

// Runs every pending migration. Throws on failure: start-up must stop rather than run on a half-changed schema.
async function runMigrations(sequelize, { logger = console } = {}) {
    return withMigrationLock(sequelize, async () => {
        const migrator = buildMigrator(sequelize, { logger: undefined });
        const pending = await migrator.pending();
        if (!pending.length) {
            logger.log('[MIGRATIONS] Up to date.');
            return [];
        }
        logger.log(`[MIGRATIONS] Running ${pending.length}: ${pending.map((m) => m.name).join(', ')}`);
        const done = await migrator.up();
        logger.log('[MIGRATIONS] Done.');
        return done;
    });
}

module.exports = { buildMigrator, runMigrations, withMigrationLock, MIGRATIONS_TABLE };
