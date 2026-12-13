// Phase 3 batch 5: bulk writes as single statements (plan section 7.1, step 9).
// Each was compared with the old code on real Postgres (same rows and same replies for bulk tags,
// label rename and delete, bulk order status, category reorder); these tests keep the shape.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('bulk tag: one UPDATE, contacts that already have the tag left alone', () => {
    const src = read('routes/contacts.js');
    expect(src).toMatch(/UPDATE "Contacts" SET "tags" = array_append\(/);
    expect(src).toMatch(/NOT \(COALESCE\("tags", ARRAY\[\]::varchar\[\]\) @> ARRAY\[CAST\(:tag AS varchar\)\]\)/);
    expect(src).not.toMatch(/await Promise\.all\(updates\);/);
});

test('label rename and delete: one UPDATE per table, not a save per contact', () => {
    const src = read('routes/labels.js');
    expect(src).toMatch(/for \(const table of \['Contacts', 'Conversations'\]\)/);
    expect(src).toMatch(/WITH ORDINALITY/);
    expect(src).not.toMatch(/forEachBatch/);
    expect(src).toMatch(/await rewriteLabels\(ownerId, label\.id, updated\);/);
    expect(src).toMatch(/await rewriteLabels\(ownerId, labelId, null\);/);
});

test('bulk order status: one UPDATE; notifications only for orders whose status changed', () => {
    const src = read('routes/wastore.js');
    expect(src).toMatch(/UPDATE "WaOrders" SET "status" = :status, "updatedAt" = NOW\(\)\s+WHERE "id" IN \(:orderIds\) AND "storeId" = :storeId AND "status" IS DISTINCT FROM :status\s+RETURNING "id"/);
    expect(src).toMatch(/if \(changedIds\.has\(order\.id\)\) \{/);
});

test('category reorder and delete: only moved categories, in one statement', () => {
    const src = read('services/storeCategoryEdits.js');
    expect(src).toMatch(/UPDATE "WaCategories" SET "position" = CASE "id"::text/);
    expect(src.match(/await setPositions\(storeId, /g)).toHaveLength(2);
    expect(src).not.toMatch(/WaCategory\.update\(\{ position: i \}/);
});

test('plan expiry: one guarded UPDATE; follow-up work only for accounts it flipped', () => {
    const src = read('utils/scheduler.js');
    expect(src).toMatch(/const \[, flipped\] = await User\.update\(\s+\{ planStatus: 'Expired' \}/);
    expect(src).toMatch(/if \(!flippedIds\.has\(expUser\.id\)\) continue;/);
    expect(src).not.toMatch(/expUser\.planStatus = 'Expired';/);
});
