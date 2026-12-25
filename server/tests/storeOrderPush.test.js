/**
 * B2 — a new store order is pushed to the owner and to members who can use the store,
 * with the data the mobile app needs to open it. Never throws.
 */
const mockPushes = [];
let mockMembers = [];
jest.mock('../models/User', () => ({ findAll: async () => mockMembers }));
jest.mock('../utils/pushNotifications', () => ({
    pushToWorkspace: async (ownerId, msg) => { mockPushes.push({ ownerId, ...msg }); },
}));
const { pushNewOrder } = require('../services/storeOrderPush');

const store = { id: 'store-1', userId: 'owner-1', name: 'Kicks' };
const order = { id: 'order-9', orderNumber: 'ORD-1009', customerName: 'Asha', currency: '₹', total: 1250 };

beforeEach(() => { mockPushes.length = 0; });

test('sends to the owner and members with store access only', async () => {
    mockMembers = [
        { id: 'admin-1', parentUserId: 'owner-1', teamRole: 'admin', teamPermissions: [] },
        { id: 'sales-1', parentUserId: 'owner-1', teamRole: 'custom', teamPermissions: ['menu_wastore'] },
        { id: 'chat-1', parentUserId: 'owner-1', teamRole: 'custom', teamPermissions: ['menu_chats'] },
    ];
    await pushNewOrder(store, order);
    expect(mockPushes).toEqual([{
        ownerId: 'owner-1',
        title: 'New order #ORD-1009',
        body: 'Asha · ₹1250.00 · Kicks',
        data: { type: 'store_order', storeId: 'store-1', orderId: 'order-9' },
        userIds: ['owner-1', 'admin-1', 'sales-1'],
    }]);
});

test('a failure is swallowed', async () => {
    mockMembers = null; // .filter throws
    const spy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(pushNewOrder(store, order)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
});
