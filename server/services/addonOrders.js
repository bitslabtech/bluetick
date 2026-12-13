// Completing add-on orders: shared by the browser's verify call and the recovery job, so a paid
// order is switched on exactly once whichever of the two gets there first.

const { Op } = require('sequelize');
const Addon = require('../models/Addon');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const PaymentService = require('./PaymentService');
const { grantPeriod } = require('../utils/addonAccess');

const ITEM_PREFIX = 'addon:';
const itemRefFor = (addon) => `${ITEM_PREFIX}${addon.id}`;
const addonIdFromRef = (ref) => (ref && ref.startsWith(ITEM_PREFIX) ? ref.slice(ITEM_PREFIX.length) : null);

/**
 * The order must already be proven paid. Moves it FAILED -> PROCESSING atomically (the lock), grants the
 * period, then marks it COMPLETED. Returns { done: true } or { already: true } when someone else got there.
 * If granting fails after the lock, the order goes back to FAILED so the recovery job can retry it.
 */
async function completeAddonOrder(orderRecord, { payload = {}, onDone } = {}) {
    const [locked] = await Transaction.update(
        { status: 'PROCESSING' },
        { where: { id: orderRecord.id, status: 'FAILED' } }
    );
    if (locked === 0) return { already: true };

    let addon, buyer, completed;
    try {
        addon = await Addon.findByPk(addonIdFromRef(orderRecord.itemRef));
        if (!addon) throw new Error(`Add-on for order ${orderRecord.id} no longer exists`);
        buyer = await User.findByPk(orderRecord.userId);
        await grantPeriod(orderRecord.userId, addon);
        completed = await orderRecord.update({
            status: 'COMPLETED',
            razorpayOrderId: payload.razorpay_order_id || orderRecord.razorpayOrderId || null,
            razorpayPaymentId: payload.razorpay_payment_id || orderRecord.razorpayPaymentId || null,
            userName: buyer?.name || orderRecord.userName || null,
            userEmail: buyer?.email || orderRecord.userEmail || null,
            userPhone: buyer?.phone || orderRecord.userPhone || null
        });
    } catch (err) {
        await Transaction.update({ status: 'FAILED' }, { where: { id: orderRecord.id, status: 'PROCESSING' } }).catch(() => {});
        throw err;
    }

    // Side effects never undo the activation.
    try {
        await require('./InvoiceService').generateAndDeliverInvoice(completed.id);
    } catch (e) { console.error('[INVOICE] Addon invoice generation error:', e.message); }
    try {
        const { sendAdminAlert } = require('./systemMessenger');
        await sendAdminAlert('addon_installed', `${buyer?.name || buyer?.email} installed ${addon.name}`, {
            name: buyer?.name || buyer?.email || 'A customer',
            addonName: addon.name
        });
    } catch (e) { console.error('[WA ALERT] addon_installed failed:', e.message); }
    if (onDone) await Promise.resolve(onDone(addon)).catch(() => {});
    return { done: true, addon };
}

/**
 * Recovery for "charged but not switched on": add-on orders still FAILED between 10 minutes and 48 hours
 * after they were created are checked with the gateway; paid ones are completed. Runs from the scheduler.
 */
async function reconcilePendingAddonOrders({ now = new Date() } = {}) {
    const orders = await Transaction.findAll({
        where: {
            status: 'FAILED',
            itemRef: { [Op.like]: `${ITEM_PREFIX}%` },
            transactionReference: { [Op.ne]: null },
            createdAt: { [Op.between]: [new Date(now - 48 * 3600000), new Date(now - 10 * 60000)] }
        },
        limit: 50,
        order: [['createdAt', 'ASC']]
    });
    let completed = 0;
    for (const order of orders) {
        if (!(await PaymentService.isOrderPaid(order.paymentGateway, order.transactionReference))) continue;
        try {
            const r = await completeAddonOrder(order);
            if (r.done) {
                completed++;
                console.log(`[ADDON-RECOVERY] Completed paid order ${order.id} (${order.planName}) for user ${order.userId}`);
            }
        } catch (err) {
            console.error(`[ADDON-RECOVERY] Order ${order.id} failed:`, err.message);
        }
    }
    return { checked: orders.length, completed };
}

// ── Expiry: reminders and status ──────────────────────────────────────────────────────────────

async function notifyOwner(userId, { title, message, type, addon }) {
    const SystemNotification = require('../models/SystemNotification');
    const owner = await User.findByPk(userId, { attributes: ['id', 'name', 'email'] });
    if (!owner?.email) return;
    await SystemNotification.create({
        title, message, type,
        recipient: owner.email,
        target: `User: ${owner.name} (${owner.email})`,
        buttonName: 'Renew add-on',
        buttonUrl: `/marketplace/${encodeURIComponent(addon.slug || addon.id)}`,
        status: 'Sent'
    });
    try { require('../socket').getIo().to(String(owner.id)).emit('notification_update'); } catch { /* socket not up */ }
}

const REMIND_BEFORE_DAYS = 3;

/**
 * Bought add-ons: remind the owner 3 days before the period ends, then mark ended periods 'expired' and
 * tell the owner. Each message is sent once per period (UserAddon.reminderState). Runs from the scheduler.
 */
async function processAddonExpiry({ now = new Date() } = {}) {
    const UserAddon = require('../models/UserAddon');
    let reminded = 0, expired = 0;

    // Only the columns the reminder and the notice use: not the per-user config JSON or the add-on's long
    // descriptions, which were loaded every minute (plan section 4)
    const UA_COLS = ['id', 'userId', 'addonId', 'currentPeriodEnd', 'reminderState', 'status'];
    const ADDON_COLS = ['id', 'name', 'slug'];
    const soon = await UserAddon.findAll({
        attributes: UA_COLS,
        where: { status: 'active', currentPeriodEnd: { [Op.gt]: now, [Op.lte]: new Date(now.getTime() + REMIND_BEFORE_DAYS * 86400000) } },
        include: [{ model: Addon, attributes: ADDON_COLS }]
    });
    for (const ua of soon) {
        const key = `${new Date(ua.currentPeriodEnd).toISOString()}|soon`;
        if (ua.reminderState === key || !ua.Addon) continue;
        await notifyOwner(ua.userId, {
            type: 'Warning', addon: ua.Addon,
            title: `${ua.Addon.name} ends soon`,
            message: `Your ${ua.Addon.name} add-on ends on ${new Date(ua.currentPeriodEnd).toDateString()}. Renew now to keep it running; the new period starts after the current one ends.`
        }).catch(e => console.error('[ADDON-EXPIRY] reminder failed:', e.message));
        await ua.update({ reminderState: key });
        reminded++;
    }

    const ended = await UserAddon.findAll({
        attributes: UA_COLS,
        where: { status: 'active', currentPeriodEnd: { [Op.lte]: now } },
        include: [{ model: Addon, attributes: ADDON_COLS }]
    });
    for (const ua of ended) {
        const key = `${new Date(ua.currentPeriodEnd).toISOString()}|expired`;
        const [changed] = await UserAddon.update(
            { status: 'expired', reminderState: key },
            { where: { id: ua.id, status: 'active' } }
        );
        if (!changed) continue;
        expired++;
        if (ua.Addon) {
            await notifyOwner(ua.userId, {
                type: 'Error', addon: ua.Addon,
                title: `${ua.Addon.name} has expired`,
                message: `Your ${ua.Addon.name} add-on expired on ${new Date(ua.currentPeriodEnd).toDateString()}. Renew it to switch it back on.`
            }).catch(e => console.error('[ADDON-EXPIRY] expiry notice failed:', e.message));
        }
    }
    return { reminded, expired };
}

module.exports = { completeAddonOrder, reconcilePendingAddonOrders, processAddonExpiry, itemRefFor, addonIdFromRef };
