'use strict';
/**
 * Badge change events (database plan, Phase 4.2).
 *
 * When a count the sidebar shows may have changed, the browsers that show it get one small
 * `badges_changed` socket event ({ kinds: [...] }) and read GET /api/badges once, instead of
 * every open tab polling every count every 30-60 seconds.
 *
 * Kinds: chat, store, support, contact, purchases, notifications.
 * Rooms: `team_<ownerId>` (the account owner and their team members), `role_admins` (admins,
 * joined in socket.js), or everyone (a broadcast notice).
 *
 * These are hints. A missed event costs at most the client's 5-minute fallback, so nothing here
 * may ever slow down or break a save: lookups run after the save and errors are dropped.
 */

const ADMIN_ROOM = 'role_admins';
const EVERYONE = '*';
const FLUSH_MS = 1000;

const pending = new Map(); // room -> Set of kinds
let timer = null;

function io() {
    try { return require('../socket').getIo(); } catch { return null; } // not started (tests, scripts)
}

function flush() {
    timer = null;
    const server = io();
    const batch = [...pending];
    pending.clear();
    if (!server) return;
    for (const [room, kinds] of batch) {
        try {
            (room === EVERYONE ? server : server.to(room)).emit('badges_changed', { kinds: [...kinds] });
        } catch { /* hint only */ }
    }
}

/** Queue `kinds` for `room`; everything queued in the next second goes out as one event per room. */
function queue(room, kinds) {
    if (!room || !kinds.length || !io()) return;
    const key = String(room);
    if (!pending.has(key)) pending.set(key, new Set());
    for (const k of kinds) pending.get(key).add(k);
    if (!timer) {
        timer = setTimeout(flush, FLUSH_MS);
        if (typeof timer.unref === 'function') timer.unref();
    }
}

const notifyAccount = (ownerId, ...kinds) => { if (ownerId) queue(`team_${ownerId}`, kinds); };
const notifyAdmins = (...kinds) => queue(ADMIN_ROOM, kinds);
const notifyUser = (userId, ...kinds) => { if (userId) queue(String(userId), kinds); };
const notifyEveryone = (...kinds) => queue(EVERYONE, kinds);

// ── Store owner lookup (a store never changes owner, so the answer is kept) ──────────────────────
const storeOwners = new Map();
async function storeOwnerId(storeId) {
    if (!storeId) return null;
    if (storeOwners.has(storeId)) return storeOwners.get(storeId);
    const WaStore = require('../models/WaStore');
    const row = await WaStore.findByPk(storeId, { attributes: ['userId'], raw: true });
    const owner = row ? row.userId : null;
    if (owner) {
        if (storeOwners.size >= 5000) storeOwners.clear();
        storeOwners.set(storeId, owner);
    }
    return owner;
}

/** Tell a store's owner that its store counts changed. */
function notifyStore(storeId) {
    if (!storeId || !io()) return;
    storeOwnerId(storeId).then((owner) => notifyAccount(owner, 'store')).catch(() => {});
}

// ── Model hooks ──────────────────────────────────────────────────────────────────────────────────

/** Run `fn` once the save is final: after the commit when inside a transaction, else now. */
function afterFinal(options, fn) {
    const run = () => { try { fn(); } catch { /* hint only */ } };
    if (options && options.transaction && typeof options.transaction.afterCommit === 'function') {
        options.transaction.afterCommit(run);
    } else {
        run();
    }
}

const changedAny = (instance, fields) => {
    const changed = typeof instance.changed === 'function' ? instance.changed() : false;
    return Array.isArray(changed) && fields.some((f) => changed.includes(f));
};
const bulkTouches = (options, fields) => {
    const attrs = (options && options.attributes) || {};
    return fields.some((f) => Object.prototype.hasOwnProperty.call(attrs, f));
};

/**
 * Add hooks to one model.
 *   fields:     a row update matters only when one of these changed (null = any update)
 *   onCreate:   (row) => whether a new row matters (default: always)
 *   notify:     (row) => send the events for one row
 *   onBulk:     (options) => send the events for Model.update / Model.destroy (no rows given)
 */
function watch(Model, { fields = null, onCreate = () => true, notify, onBulk = null }) {
    if (!Model || typeof Model.addHook !== 'function') return;
    const name = 'badgeEvents';
    Model.addHook('afterCreate', name, (row, options) => {
        if (!io() || !onCreate(row)) return;
        afterFinal(options, () => notify(row));
    });
    Model.addHook('afterUpdate', name, (row, options) => {
        if (!io() || (fields && !changedAny(row, fields))) return;
        afterFinal(options, () => notify(row));
    });
    Model.addHook('afterDestroy', name, (row, options) => {
        if (!io()) return;
        afterFinal(options, () => notify(row));
    });
    if (onBulk) {
        Model.addHook('afterBulkUpdate', name, (options) => {
            if (!io() || (fields && !bulkTouches(options, fields))) return;
            afterFinal(options, () => onBulk(options));
        });
        Model.addHook('afterBulkDestroy', name, (options) => {
            if (!io()) return;
            afterFinal(options, () => onBulk(options));
        });
    }
}

const scalar = (v) => (typeof v === 'string' || typeof v === 'number' ? v : null);
const looksLikeEmail = (s) => typeof s === 'string' && /^[^\s@]+@[^\s@]+$/.test(s);

let registered = false;

/** Add the hooks once, at server start (index.js). Tests and scripts do not call this. */
function registerBadgeHooks() {
    if (registered) return;
    registered = true;

    // Chat: unread count of a conversation (or who it is assigned to, for see_assigned members)
    watch(require('../models/Conversation'), {
        fields: ['unreadCount', 'assignedTo'],
        onCreate: (c) => Number(c.unreadCount) > 0,
        notify: (c) => notifyAccount(c.userId, 'chat'),
    });

    // Store: pending orders and abandoned carts
    const WaOrder = require('../models/WaOrder');
    watch(WaOrder, {
        fields: ['status', 'abandonedReminderSent', 'customerPhone'],
        notify: (o) => notifyStore(o.storeId),
        onBulk: (options) => {
            const where = (options && options.where) || {};
            if (scalar(where.storeId)) return notifyStore(where.storeId);
            if (scalar(where.id)) {
                WaOrder.findByPk(where.id, { attributes: ['storeId'], raw: true, paranoid: false })
                    .then((o) => o && notifyStore(o.storeId)).catch(() => {});
            }
        },
    });

    // Store: new customers
    watch(require('../models/StoreCustomer'), {
        fields: [],
        notify: (c) => notifyStore(c.storeId),
    });

    // Store: the owner opened Orders, Abandoned carts or Customers
    watch(require('../models/WaStore'), {
        fields: ['lastViewedOrdersAt', 'lastViewedAbandonedCartsAt', 'lastViewedCustomersAt'],
        onCreate: () => false,
        notify: (s) => (s.userId ? notifyAccount(s.userId, 'store') : notifyStore(s.id)),
    });

    // Support: unread replies, both sides
    watch(require('../models/Ticket'), {
        fields: ['hasUnreadUserReply', 'hasUnreadAdminReply'],
        notify: (t) => { notifyAdmins('support'); notifyAccount(t.userId, 'support'); },
    });
    watch(require('../models/RoadmapItem'), {
        fields: [],
        notify: () => notifyAdmins('support'),
    });

    // Admin: contact-form messages and purchases
    watch(require('../models/ContactMessage'), {
        fields: ['status'],
        notify: () => notifyAdmins('contact'),
        onBulk: () => notifyAdmins('contact'),
    });
    watch(require('../models/Transaction'), {
        fields: ['status', 'isRead'],
        notify: () => notifyAdmins('purchases'),
        onBulk: () => notifyAdmins('purchases'),
    });

    // Notifications: the admin bell
    watch(require('../models/AdminNotification'), {
        notify: () => notifyAdmins('notifications'),
        onBulk: () => notifyAdmins('notifications'),
    });

    // Notifications: notices to users. A notice to one email goes to that user; a notice to all
    // users or to a plan goes to everyone connected (each reads its own list once).
    const User = require('../models/User');
    watch(require('../models/SystemNotification'), {
        fields: ['status', 'recipient', 'target', 'targetPlanId'],
        onCreate: (n) => n.status === 'Sent',
        notify: (n) => {
            if (looksLikeEmail(n.recipient)) {
                User.findOne({ where: { email: n.recipient }, attributes: ['id'], raw: true })
                    .then((u) => u && notifyUser(u.id, 'notifications')).catch(() => {});
            } else {
                notifyEveryone('notifications');
            }
        },
        onBulk: () => notifyEveryone('notifications'),
    });
}

module.exports = {
    ADMIN_ROOM,
    registerBadgeHooks,
    notifyAccount,
    notifyAdmins,
    notifyStore,
    _flushForTests: flush,
    _pendingForTests: pending,
};
