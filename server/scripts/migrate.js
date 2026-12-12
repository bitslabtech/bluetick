#!/usr/bin/env node
// Database migrations from the command line (the server also runs pending ones at start-up).
//
//   npm run db:migrate                 run every pending migration
//   npm run db:migrate -- status       list applied and pending migrations
//   npm run db:migrate -- down --yes   undo the last migration (only ones that define `down`)
//   npm run db:migrate -- new add-something   create migrations/NNNN-add-something.js
//
// Uses the database in the DB_* env vars, like the server.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');

const [command = 'up', ...rest] = process.argv.slice(2);

function newMigration(name) {
    const slug = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!slug) throw new Error('Give a name: npm run db:migrate -- new add-something');
    const dir = path.join(__dirname, '..', 'migrations');
    const last = fs.readdirSync(dir).filter((f) => /^\d{4}-.*\.js$/.test(f)).sort().pop();
    const next = String((last ? parseInt(last.slice(0, 4), 10) : -1) + 1).padStart(4, '0');
    const file = path.join(dir, `${next}-${slug}.js`);
    fs.writeFileSync(file, `// ${slug.replace(/-/g, ' ')}
// Safe to run twice: use IF NOT EXISTS / guarded DO blocks.
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            await sequelize.query(\`\`, { transaction });
        });
    },
    async down({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            await sequelize.query(\`\`, { transaction });
        });
    },
};
`);
    console.log(`Created ${path.relative(process.cwd(), file)}`);
}

async function main() {
    if (command === 'new') return newMigration(rest.join(' '));

    const { sequelize } = require('../config/database');
    const { buildMigrator, runMigrations, withMigrationLock } = require('../utils/migrator');
    try {
        if (command === 'up') {
            await runMigrations(sequelize);
        } else if (command === 'status') {
            const migrator = buildMigrator(sequelize, { logger: undefined });
            const done = await migrator.executed();
            const pending = await migrator.pending();
            done.forEach((m) => console.log(`  applied  ${m.name}`));
            pending.forEach((m) => console.log(`  pending  ${m.name}`));
            if (!done.length && !pending.length) console.log('  no migrations found');
        } else if (command === 'down') {
            if (!rest.includes('--yes')) throw new Error('Undoing changes the database: add --yes to confirm.');
            await withMigrationLock(sequelize, async () => {
                const migrator = buildMigrator(sequelize);
                const [last] = (await migrator.executed()).slice(-1);
                if (!last) return console.log('Nothing to undo.');
                await migrator.down();
            });
        } else {
            throw new Error(`Unknown command "${command}". Use: up, status, down --yes, new <name>`);
        }
    } finally {
        await sequelize.close();
    }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
