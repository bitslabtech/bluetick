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

// How long one statement may wait for a table another session is using. Without a limit, a change
// such as ALTER TABLE waits for ever behind a long open transaction (an "idle in transaction" psql
// window, a long job), and while it waits, the live app's queries on that table queue up behind it.
// With the limit the migration gives up, is rolled back (each one is a transaction or safe to repeat),
// and is tried again a few times. If the table stays busy, start-up stops, so the deploy fails and the
// running version keeps serving.
const LOCK_TIMEOUT_MS = parseInt(process.env.MIGRATION_LOCK_TIMEOUT_MS || '5000', 10);
const LOCK_ATTEMPTS = parseInt(process.env.MIGRATION_LOCK_ATTEMPTS || '5', 10);
const LOCK_RETRY_WAIT_MS = 3000;

function isLockTimeout(err) {
    for (let e = err, depth = 0; e && depth < 5; e = e.cause || e.original || e.parent, depth++) {
        if (e.code === '55P03' || /lock timeout/i.test(e.message || '')) return true;
    }
    return false;
}

// A separate connection pool for the migrations, with lock_timeout set, so the app's own pool is unchanged.
function migrationConnection(sequelize) {
    const { Sequelize } = require('sequelize');
    const cfg = sequelize.connectionManager.config;
    return new Sequelize(cfg.database, cfg.username, cfg.password, {
        host: cfg.host,
        port: cfg.port,
        dialect: 'postgres',
        logging: false,
        pool: { max: 2, min: 0 },
        dialectOptions: { ...(sequelize.options.dialectOptions || {}), lock_timeout: LOCK_TIMEOUT_MS },
    });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs every pending migration. Throws on failure: start-up must stop rather than run on a half-changed schema.
async function runMigrations(sequelize, { logger = console, connection, retryWaitMs = LOCK_RETRY_WAIT_MS } = {}) {
    return withMigrationLock(sequelize, async () => {
        const db = connection || migrationConnection(sequelize);
        try {
            const migrator = buildMigrator(db, { logger: undefined });
            const pending = await migrator.pending();
            if (!pending.length) {
                logger.log('[MIGRATIONS] Up to date.');
                return [];
            }
            logger.log(`[MIGRATIONS] Running ${pending.length}: ${pending.map((m) => m.name).join(', ')}`);
            const done = [];
            for (let attempt = 1; ; attempt++) {
                try {
                    done.push(...await migrator.up());
                    break;
                } catch (err) {
                    if (!isLockTimeout(err)) throw err;
                    if (attempt >= LOCK_ATTEMPTS) {
                        throw new Error(`[MIGRATIONS] Gave up after ${attempt} tries: a table is held by another database session `
                            + `(lock timeout ${LOCK_TIMEOUT_MS} ms). Find it with: SELECT pid, state, now() - xact_start, query `
                            + `FROM pg_stat_activity WHERE xact_start IS NOT NULL ORDER BY xact_start; ${err.message}`);
                    }
                    logger.warn(`[MIGRATIONS] A table is busy (try ${attempt} of ${LOCK_ATTEMPTS}), trying again: ${err.message}`);
                    await sleep(retryWaitMs);
                }
            }
            logger.log('[MIGRATIONS] Done.');
            return done;
        } finally {
            if (!connection) await db.close();
        }
    });
}

module.exports = { buildMigrator, runMigrations, withMigrationLock, isLockTimeout, MIGRATIONS_TABLE };
