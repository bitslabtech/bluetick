'use strict';
/**
 * Sidebar badge counts (database plan, Phase 4.2).
 *
 * One place for the unread counts the web app shows, used by GET /api/badges and by the older
 * single-count endpoints, so the two can never disagree. Each function takes the signed-in
 * user as the auth middleware leaves it on req.user (team members carry the owner's id in `id`
 * and their own in `realId`).
 */
const { Op } = require('sequelize');

// Models are loaded on first use, so tests that stub some of them can still load this module.
const m = (name) => require(`../models/${name}`);

/** Unread WhatsApp messages across the account's chats (team members: their visibility rule). */
async function chatUnread(user) {
    const ownerId = user.parentUserId || user.id;
    const where = { userId: ownerId, unreadCount: { [Op.gt]: 0 } };
    if (user.parentUserId) {
        const visibility = user.teamPolicy?.inboxVisibility || 'see_all';
        if (visibility === 'see_assigned') where.assignedTo = user.realId;
    }
    return (await m('Conversation').sum('unreadCount', { where })) || 0;
}

/**
 * New store activity since the owner last looked: pending orders, abandoned carts and new
 * customers, per store and in total. `total` is orders + customers (abandoned carts have their
 * own badge inside the store), as the sidebar has always shown it.
 */
async function storeUnread(userId, storeId = null) {
    const WaStore = m('WaStore');
    const WaOrder = m('WaOrder');
    const StoreCustomer = m('StoreCustomer');
    const where = storeId ? { id: storeId, userId } : { userId };
    const storesList = await WaStore.findAll({
        where,
        attributes: ['id', 'lastViewedOrdersAt', 'lastViewedAbandonedCartsAt', 'lastViewedCustomersAt'],
    });

    const out = { orders: 0, customers: 0, abandonedCarts: 0, total: 0, stores: {} };
    for (const st of storesList) {
        // Orders: pending and created after lastViewedOrdersAt
        const orderWhere = { storeId: st.id, status: 'pending' };
        if (st.lastViewedOrdersAt) orderWhere.createdAt = { [Op.gt]: st.lastViewedOrdersAt };

        // Abandoned carts: pending, no reminder yet, has a phone, created after lastViewedAbandonedCartsAt
        const abandonedWhere = { storeId: st.id, status: 'pending', abandonedReminderSent: false, customerPhone: { [Op.not]: null } };
        if (st.lastViewedAbandonedCartsAt) abandonedWhere.createdAt = { [Op.gt]: st.lastViewedAbandonedCartsAt };

        // Customers: created after lastViewedCustomersAt, or in the last 24 hours if never viewed
        const custWhere = { storeId: st.id };
        custWhere.createdAt = st.lastViewedCustomersAt
            ? { [Op.gt]: st.lastViewedCustomersAt }
            : { [Op.gte]: new Date(Date.now() - 24 * 60 * 60 * 1000) };

        const [orders, abandonedCarts, customers] = await Promise.all([
            WaOrder.count({ where: orderWhere }),
            WaOrder.count({ where: abandonedWhere }),
            StoreCustomer.count({ where: custWhere }),
        ]);
        out.stores[st.id] = { orders, customers, abandonedCarts };
        out.orders += orders;
        out.abandonedCarts += abandonedCarts;
        out.customers += customers;
    }
    out.total = out.orders + out.customers;
    return out;
}

/**
 * Support: for admins, tickets with an unread user reply plus roadmap items they have not seen;
 * for everyone else, their tickets with an unread admin reply.
 */
async function supportUnread(user) {
    const where = user.isAdmin ? { hasUnreadUserReply: true } : { userId: user.id, hasUnreadAdminReply: true };
    let roadmapCount = 0;
    if (user.isAdmin) {
        const roadmapWhere = {};
        if (user.lastSeenRoadmapAt) roadmapWhere.createdAt = { [Op.gt]: user.lastSeenRoadmapAt };
        roadmapCount = await m('RoadmapItem').count({ where: roadmapWhere });
    }
    const count = await m('Ticket').count({ where });
    return { count, roadmapCount };
}

/** Admin: unread contact-form messages. */
async function contactUnread() {
    return m('ContactMessage').count({ where: { status: 'unread' } });
}

/** Admin: purchases not yet opened. */
async function purchasesUnread() {
    return m('Transaction').count({ where: { isRead: false, status: ['COMPLETED', 'PENDING_APPROVAL'] } });
}

/**
 * Every badge the sidebar shows for this user, in one reply. Admins get support, contact and
 * purchases; everyone else gets chat, store and support.
 */
async function getBadges(user) {
    if (user.isAdmin) {
        const [support, contact, purchases] = await Promise.all([supportUnread(user), contactUnread(), purchasesUnread()]);
        return { support, contact, purchases };
    }
    const [chat, store, support] = await Promise.all([chatUnread(user), storeUnread(user.id), supportUnread(user)]);
    return { chat, store, support };
}

module.exports = { chatUnread, storeUnread, supportUnread, contactUnread, purchasesUnread, getBadges };
