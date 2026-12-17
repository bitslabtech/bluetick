#!/usr/bin/env node
// Prints a database's structure (no rows) as sorted plain text, one fact per line, so two databases
// can be compared with `diff`. Read-only: it only queries the system catalogs.
//
//   npm run db:snapshot                                  # the database in DB_* env vars
//   node scripts/schemaSnapshot.js "postgres://user:pass@host:5432/db"
//   node scripts/schemaSnapshot.js <url> > before.txt && ... && diff before.txt after.txt
//   npm run db:check-schema                              # compare with migrations/expected-schema.txt
//
// migrations/expected-schema.txt is the structure the migrations build. Regenerate it whenever a migration is
// added: run the migrations on an empty database and save this script's output there.
//
// Covers the public schema: enum types and their values, tables, columns (type, null, default),
// indexes, constraints and sequences. Column comments and the migration bookkeeping table are left out.
require('dotenv').config({ quiet: true });
const { Client } = require('pg');

const MIGRATIONS_TABLE = 'SchemaMigrations';

const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const EXPECTED = require('path').join(__dirname, '..', 'migrations', 'expected-schema.txt');

function clientFromArgs() {
    const url = args.find((a) => !a.startsWith('--'));
    if (url) return new Client({ connectionString: url });
    return new Client({
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASS,
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432', 10),
        database: process.env.DB_NAME || 'whatsapp_saas',
    });
}

async function snapshot(client) {
    const lines = [];
    const skip = (t) => t === MIGRATIONS_TABLE;

    const enums = await client.query(`
        SELECT t.typname AS name, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS labels
        FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public' GROUP BY t.typname`);
    for (const r of enums.rows) lines.push(`enum ${r.name} = ${r.labels}`);

    const cols = await client.query(`
        SELECT c.relname AS tbl, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS type,
               a.attnotnull AS notnull, pg_get_expr(d.adbin, d.adrelid) AS def
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
        LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped`);
    for (const r of cols.rows) {
        if (skip(r.tbl)) continue;
        lines.push(`table ${r.tbl}`);
        lines.push(`column ${r.tbl}.${r.col} ${r.type}${r.notnull ? ' NOT NULL' : ''}${r.def ? ` DEFAULT ${r.def}` : ''}`);
    }

    const idx = await client.query(`
        SELECT tablename AS tbl, indexname AS name, indexdef AS def FROM pg_indexes WHERE schemaname = 'public'`);
    for (const r of idx.rows) {
        if (skip(r.tbl)) continue;
        lines.push(`index ${r.tbl}: ${r.def.replace(/ ON public\./, ' ON ').replace(/^CREATE (UNIQUE )?INDEX \S+ /, (m, u) => `CREATE ${u || ''}INDEX `)} [${r.name}]`);
    }

    const cons = await client.query(`
        SELECT c.relname AS tbl, k.conname AS name, k.contype AS type, pg_get_constraintdef(k.oid) AS def
        FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND k.contype IN ('p', 'u', 'f', 'c', 'x')`);
    for (const r of cons.rows) {
        if (skip(r.tbl)) continue;
        lines.push(`constraint ${r.tbl}: ${r.type} ${r.def.replace(/REFERENCES public\./, 'REFERENCES ')} [${r.name}]`);
    }

    const seqs = await client.query(`SELECT sequencename AS name, data_type AS type FROM pg_sequences WHERE schemaname = 'public'`);
    for (const r of seqs.rows) lines.push(`sequence ${r.name} ${r.type}`);

    // Triggers written by migrations (0017 label mirror). The function body is not compared, only that the trigger
    // exists on the right table and event.
    const trigs = await client.query(`
        SELECT c.relname AS tbl, t.tgname AS name, pg_get_triggerdef(t.oid) AS def
        FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND NOT t.tgisinternal`);
    for (const r of trigs.rows) {
        if (skip(r.tbl)) continue;
        lines.push(`trigger ${r.tbl}: ${r.def.replace(/ ON public\./, ' ON ').replace(/^CREATE TRIGGER \S+ /, 'CREATE TRIGGER ')} [${r.name}]`);
    }

    return [...new Set(lines)].sort();
}

if (require.main === module) {
    const client = clientFromArgs();
    client.connect()
        .then(() => snapshot(client))
        .then(async (lines) => {
            await client.end();
            if (!CHECK) return process.stdout.write(lines.join('\n') + '\n');
            const expected = require('fs').readFileSync(EXPECTED, 'utf8').split('\n').filter(Boolean);
            const have = new Set(lines);
            const want = new Set(expected);
            const missing = expected.filter((l) => !have.has(l));
            const extra = lines.filter((l) => !want.has(l));
            if (!missing.length && !extra.length) {
                console.log(`MATCH: this database has exactly the structure the migrations build (${lines.length} items).`);
                return;
            }
            console.log(`DIFFERENT from the migrations: ${missing.length} missing, ${extra.length} extra.`);
            missing.forEach((l) => console.log(`  missing  ${l.slice(0, 200)}`));
            extra.forEach((l) => console.log(`  extra    ${l.slice(0, 200)}`));
            process.exitCode = 2;
        })
        .catch((err) => { console.error('schemaSnapshot failed:', err.message); process.exit(1); });
}

module.exports = { snapshot };
