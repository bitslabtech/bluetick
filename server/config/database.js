const { Sequelize } = require('sequelize');
const { Client } = require('pg');

const DB_NAME = process.env.DB_NAME || 'whatsapp_saas';
const DB_USER = process.env.DB_USER || 'postgres';
const DB_HOST = process.env.DB_HOST || 'localhost';
// Honour a custom port (previously ignored — always used Postgres' default 5432). (#30)
const DB_PORT = parseInt(process.env.DB_PORT || '5432', 10);

// (#30) No insecure built-in password default. In production a real DB_PASS is required — the app
// refuses to start without one rather than silently trying the well-known literal 'password'.
// (A live Postgres would reject 'password' anyway, so this never breaks a deployment that works
// today.) Outside production we fall back to 'password' for local dev convenience, with a warning.
function resolveDbPassword() {
    const pass = process.env.DB_PASS;
    if (pass && String(pass).length > 0) return String(pass);
    if (process.env.NODE_ENV === 'production') {
        throw new Error('[DB] DB_PASS is not set. Refusing to start in production without a database password.');
    }
    console.warn('[DB] DB_PASS is not set — falling back to the dev default. Set DB_PASS for any real database.');
    return 'password';
}
const DB_PASS = resolveDbPassword();

// (#30) Opt-in TLS for the database connection. Off by default so an internal/private network
// deployment (e.g. Coolify's internal link) keeps working unchanged. Set DB_SSL=true for a managed
// Postgres that requires TLS; set DB_SSL_REJECT_UNAUTHORIZED=false only if it uses a self-signed cert.
function buildSslOption() {
    if (String(process.env.DB_SSL || '').toLowerCase() !== 'true') return false;
    return { require: true, rejectUnauthorized: String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'true').toLowerCase() !== 'false' };
}
const DB_SSL = buildSslOption();

async function createDbIfNotExists() {
    const client = new Client({
        user: DB_USER,
        password: DB_PASS,
        host: DB_HOST,
        port: DB_PORT,
        database: 'postgres', // Connect to default DB to create new one
        ...(DB_SSL ? { ssl: DB_SSL } : {}),
    });

    try {
        await client.connect();
        const res = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME]);
        if (res.rowCount === 0) {
            console.log(`Database ${DB_NAME} not found. Creating...`);
            // Sanitize DB_NAME to prevent SQL injection in CREATE DATABASE (which doesn't support parameters)
            const safeDbName = DB_NAME.replace(/[^a-zA-Z0-9_]/g, '');
            await client.query(`CREATE DATABASE "${safeDbName}"`);
            console.log(`Database ${safeDbName} created successfully.`);
        } else {
            console.log(`Database ${DB_NAME} already exists.`);
        }
    } catch (err) {
        console.error('Error checking/creating database:', err);
    } finally {
        await client.end();
    }
}

const sequelize = new Sequelize(DB_NAME, DB_USER, DB_PASS, {
    host: DB_HOST,
    port: DB_PORT,
    dialect: 'postgres',
    logging: false,
    // (#30) Bounded connection pool so bursts don't exhaust Postgres connections.
    pool: {
        max: parseInt(process.env.DB_POOL_MAX || '10', 10),
        min: parseInt(process.env.DB_POOL_MIN || '0', 10),
        acquire: parseInt(process.env.DB_POOL_ACQUIRE || '30000', 10),
        idle: parseInt(process.env.DB_POOL_IDLE || '10000', 10),
    },
    ...(DB_SSL ? { dialectOptions: { ssl: DB_SSL } } : {}),
});

module.exports = { sequelize, createDbIfNotExists };
