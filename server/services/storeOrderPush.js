/**
 * Push a new store order to the phones of everyone in the workspace who can use the online store
 * (owner, team admins, custom members with menu_wastore). The mobile app opens the order from
 * `data`. Best-effort: never throws.
 */
const User = require('../models/User');
const { pushToWorkspace } = require('../utils/pushNotifications');
const { canUseStore } = require('../middleware/storeAccess');

async function pushNewOrder(store, order) {
    try {
        const members = await User.findAll({
            where: { parentUserId: store.userId },
            attributes: ['id', 'parentUserId', 'teamRole', 'teamPermissions', 'isAdmin'],
        });
        const userIds = [store.userId, ...members.filter((m) => canUseStore(m)).map((m) => m.id)];
        const amount = `${order.currency || ''}${Number(order.total || 0).toFixed(2)}`;
        await pushToWorkspace(store.userId, {
            title: `New order #${order.orderNumber}`,
            body: `${order.customerName || 'A customer'} · ${amount}${store.name ? ` · ${store.name}` : ''}`,
            data: { type: 'store_order', storeId: store.id, orderId: order.id },
            userIds,
        });
    } catch (err) {
        console.warn('[OrderPush] failed (non-fatal):', err.message);
    }
}

module.exports = { pushNewOrder };
