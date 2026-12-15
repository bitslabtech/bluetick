// Phase 3 batch 4: lists name their columns, reports add up in SQL (plan sections 2 and 7.1).
// The SQL totals were checked against the old code on real Postgres (same responses in UTC,
// Asia/Kolkata, America/New_York and Asia/Kathmandu); these tests keep the shape of the change.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('call history leaves out the SDP offer; the single-call view still returns it while ringing', () => {
    const src = read('routes/calls.js');
    expect(src).toMatch(/Call\.findAll\(\{ where, attributes: \{ exclude: \['sdpOffer'\] \}/);
    expect(src).toMatch(/if \(call\.status === 'ringing'\) out\.sdpOffer = call\.sdpOffer;/);
});

test('my add-ons leaves out the per-account config', () => {
    expect(read('routes/addons.js')).toMatch(/UserAddonModel\.findAll\(\{ where: \{ userId: ownerId \}, attributes: \{ exclude: \['config'\] \}/);
});

test('campaign list, details and live updates leave out what the screens never show', () => {
    const src = read('routes/messages.js');
    expect(src).toMatch(/attributes: \{ exclude: \['targetConfig', 'logs'\] \}/);
    expect(src).toMatch(/\{ model: Template, attributes: \['id', 'name', 'language', 'category'\] \}/);
    // the recipient list and live feed come from the ledger, whose default scope leaves the inbox card out (Phase 5e.2)
    expect(src).toMatch(/recipients'\)\.listPage\(message\.id/);
    expect(src).toMatch(/recipients\.changedSince\(message\.id/);
    expect(read('models/OutboundMessage.js')).toMatch(/defaultScope: \{ attributes: \{ exclude: \['inboxPayload'\] \} \}/);
    expect(src).not.toMatch(/const \{ count, rows: messages \} = await Message\.findAndCountAll/);
});

test('store analytics: totals, statuses and days in SQL; only item lists loaded for top products', () => {
    const src = read('routes/wastore.js');
    expect(src).toMatch(/SUM\(COALESCE\("total", "subtotal", 0\)\) FILTER \(WHERE "status" <> 'cancelled'\)/);
    expect(src).toMatch(/to_char\("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD'\)/);
    expect(src).toMatch(/where: whereClause, attributes: \['items'\], limit: 5000/);
});

test('flow stats: counts in SQL; flows without their node and edge JSON', () => {
    const src = read('routes/flows.js');
    expect(src).toMatch(/COUNT\(DISTINCT "contactId"\)::int AS "uniqueContacts"/);
    expect(src).toMatch(/json_array_length\("nodes"\)/);
    expect(src).not.toMatch(/const logs = await FlowExecutionLog\.findAll/);
});

test('vCard analytics: views per local day counted in SQL without a time-zone name', () => {
    const src = read('routes/vcards.js');
    expect(src).toMatch(/width_bucket\("viewedAt", ARRAY\[:bounds\]::timestamptz\[\]\)/);
    expect(src).not.toMatch(/AT TIME ZONE :tz/);
    expect(src).not.toMatch(/const viewLogs = await VcardViewLog\.findAll/);
});
