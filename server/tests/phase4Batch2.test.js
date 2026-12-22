/**
 * Database plan, Phase 4.2: sidebar badges over the socket.
 *  - badgeEvents: events are grouped per room, sent once, after the commit, and only when a
 *    counted field changed; nothing happens when the socket server is not running.
 *  - badgeCounts.getBadges: members get chat/store/support, admins support/contact/purchases.
 * (Old vs new counts were also compared on a real Postgres: all 21 replies identical.)
 */

const mockEmitted = [];
let mockIoRunning = true;
const mockIo = {
    to: (room) => ({ emit: (ev, payload) => mockEmitted.push({ room, ev, payload }) }),
    emit: (ev, payload) => mockEmitted.push({ room: '*', ev, payload }),
};
jest.mock('../socket', () => ({ getIo: () => { if (!mockIoRunning) throw new Error('Socket.io not initialized!'); return mockIo; } }));

// Fake models: capture the mockHooks badgeEvents adds
const mockHooks = {};
const mockModel = (name, extra = {}) => ({
    name,
    addHook: (type, _n, fn) => { (mockHooks[name] = mockHooks[name] || {})[type] = fn; },
    ...extra,
});
jest.mock('../models/WaOrder', () => mockModel('WaOrder', { findByPk: jest.fn(async () => ({ storeId: 'store-1' })), count: jest.fn(async () => 2) }));
jest.mock('../models/StoreCustomer', () => mockModel('StoreCustomer', { count: jest.fn(async () => 1) }));
jest.mock('../models/WaStore', () => mockModel('WaStore', {
    findByPk: jest.fn(async () => ({ userId: 'owner-1' })),
    findAll: jest.fn(async () => [{ id: 'store-1', lastViewedOrdersAt: null, lastViewedAbandonedCartsAt: null, lastViewedCustomersAt: null }]),
}));
jest.mock('../models/Ticket', () => mockModel('Ticket', { count: jest.fn(async () => 1) }));
jest.mock('../models/RoadmapItem', () => mockModel('RoadmapItem', { count: jest.fn(async () => 4) }));
jest.mock('../models/ContactMessage', () => mockModel('ContactMessage', { count: jest.fn(async () => 3) }));
jest.mock('../models/Transaction', () => mockModel('Transaction', { count: jest.fn(async () => 5) }));
jest.mock('../models/AdminNotification', () => mockModel('AdminNotification'));
jest.mock('../models/SystemNotification', () => mockModel('SystemNotification'));
jest.mock('../models/User', () => mockModel('User', { findOne: jest.fn(async () => ({ id: 'user-9' })) }));
jest.mock('../models/Conversation', () => mockModel('Conversation', { sum: jest.fn(async () => 7) }));

const ev = require('../utils/badgeEvents');
const { getBadges } = require('../services/badgeCounts');

const row = (values, changed = []) => ({ ...values, changed: () => changed });
const tick = () => new Promise((r) => setImmediate(r));
const sent = () => {
    ev._flushForTests();
    return mockEmitted.splice(0).map((e) => `${e.room}:${e.payload.kinds.slice().sort().join('+')}`).sort();
};

// The tests send queued events themselves (sent()), so the real 1-second timer must not run: it
// would fire after this file has finished and make Jest exit with an error. tick() needs the real
// setImmediate.
beforeAll(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    ev.registerBadgeHooks();
});
afterAll(() => jest.useRealTimers());
beforeEach(() => { mockEmitted.length = 0; ev._pendingForTests.clear(); mockIoRunning = true; });

describe('badge events', () => {
    test('chat: an unread change goes to the account room; other fields do not', () => {
        mockHooks.Conversation.afterUpdate(row({ userId: 'owner-1' }, ['unreadCount']), {});
        mockHooks.Conversation.afterUpdate(row({ userId: 'owner-1' }, ['lastMessage']), {});
        expect(sent()).toEqual(['team_owner-1:chat']);
    });

    test('a new chat counts only when it is unread', () => {
        mockHooks.Conversation.afterCreate(row({ userId: 'owner-1', unreadCount: 0 }), {});
        expect(sent()).toEqual([]);
        mockHooks.Conversation.afterCreate(row({ userId: 'owner-1', unreadCount: 1 }), {});
        expect(sent()).toEqual(['team_owner-1:chat']);
    });

    test('inside a transaction the event waits for the commit', () => {
        let commit;
        mockHooks.Conversation.afterUpdate(row({ userId: 'owner-1' }, ['unreadCount']), { transaction: { afterCommit: (fn) => { commit = fn; } } });
        expect(sent()).toEqual([]);
        commit();
        expect(sent()).toEqual(['team_owner-1:chat']);
    });

    test('store: an order status change finds the store owner', async () => {
        mockHooks.WaOrder.afterUpdate(row({ storeId: 'store-1' }, ['status']), {});
        await tick();
        expect(sent()).toEqual(['team_owner-1:store']);
    });

    test('store: a bulk update by order id finds the store', async () => {
        mockHooks.WaOrder.afterBulkUpdate({ attributes: { status: 'confirmed' }, where: { id: 'order-1' } });
        await tick(); await tick();
        expect(sent()).toEqual(['team_owner-1:store']);
    });

    test('support: a ticket change goes to admins and to the ticket owner', () => {
        mockHooks.Ticket.afterUpdate(row({ userId: 'owner-1' }, ['hasUnreadAdminReply']), {});
        expect(sent()).toEqual(['role_admins:support', 'team_owner-1:support']);
    });

    test('admin: purchases bulk read, but not an amount-only update', () => {
        mockHooks.Transaction.afterBulkUpdate({ attributes: { amount: 2 } });
        expect(sent()).toEqual([]);
        mockHooks.Transaction.afterBulkUpdate({ attributes: { isRead: true } });
        expect(sent()).toEqual(['role_admins:purchases']);
    });

    test('notices: one email goes to that user, all users to everyone', async () => {
        mockHooks.SystemNotification.afterCreate(row({ status: 'Sent', recipient: 'a@b.com' }), {});
        await tick();
        expect(sent()).toEqual(['user-9:notifications']);
        mockHooks.SystemNotification.afterCreate(row({ status: 'Sent', recipient: 'All Users' }), {});
        expect(sent()).toEqual(['*:notifications']);
        mockHooks.SystemNotification.afterCreate(row({ status: 'Scheduled', recipient: 'All Users' }), {});
        expect(sent()).toEqual([]);
    });

    test('several changes in one second make one event per room', () => {
        mockHooks.Conversation.afterUpdate(row({ userId: 'owner-1' }, ['unreadCount']), {});
        mockHooks.Conversation.afterUpdate(row({ userId: 'owner-1' }, ['unreadCount']), {});
        mockHooks.WaStore.afterUpdate(row({ id: 'store-1', userId: 'owner-1' }, ['lastViewedOrdersAt']), {});
        expect(sent()).toEqual(['team_owner-1:chat+store']);
    });

    test('nothing happens when the socket server is not running', () => {
        mockIoRunning = false;
        mockHooks.Conversation.afterUpdate(row({ userId: 'owner-1' }, ['unreadCount']), {});
        ev.notifyAdmins('contact');
        mockIoRunning = true;
        expect(sent()).toEqual([]);
    });
});

describe('getBadges', () => {
    test('members get chat, store and support', async () => {
        const b = await getBadges({ id: 'owner-1', isAdmin: false });
        expect(b).toEqual({
            chat: 7,
            store: { orders: 2, customers: 1, abandonedCarts: 2, total: 3, stores: { 'store-1': { orders: 2, customers: 1, abandonedCarts: 2 } } },
            support: { count: 1, roadmapCount: 0 },
        });
    });

    test('admins get support (with roadmap), contact and purchases', async () => {
        const b = await getBadges({ id: 'admin-1', isAdmin: true, lastSeenRoadmapAt: null });
        expect(b).toEqual({ support: { count: 1, roadmapCount: 4 }, contact: 3, purchases: 5 });
    });
});
