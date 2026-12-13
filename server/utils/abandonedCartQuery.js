/**
 * Which unpaid store orders the abandoned-cart job looks at (plan bug 5.19).
 *
 * Before: every pending order without a reminder was read on every run, then skipped one by one when its
 * store had reminders off or no template, so those orders were re-read for ever (production, 13 Dec
 * 2026: 28 such orders, the oldest 189 days). Now the database only returns orders that can still get a
 * reminder: from stores with reminders on and a template chosen, placed at least an hour ago (the
 * shortest delay) and within REMINDER_WINDOW_DAYS (the longest delay an owner can pick is 72 hours, so
 * an order older than that has had its chance; a reminder weeks later would be spam).
 */
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');

const REMINDER_WINDOW_DAYS = 7;
const HOUR_MS = 60 * 60 * 1000;

// Stores whose owner switched reminders on and chose a template (abandonedCartConfig is a json column)
const STORES_WITH_REMINDERS = `(SELECT id FROM "WaStores"
    WHERE ("abandonedCartConfig"->>'enabled') = 'true'
      AND COALESCE("abandonedCartConfig"->>'templateName', '') <> '')`;

function dueAbandonedCartWhere(now = new Date()) {
    return {
        status: 'pending',
        abandonedReminderSent: false,
        customerPhone: { [Op.not]: null },
        createdAt: {
            [Op.lte]: new Date(now.getTime() - HOUR_MS),
            [Op.gte]: new Date(now.getTime() - REMINDER_WINDOW_DAYS * 24 * HOUR_MS),
        },
        storeId: { [Op.in]: sequelize.literal(STORES_WITH_REMINDERS) },
    };
}

module.exports = { dueAbandonedCartWhere, REMINDER_WINDOW_DAYS, STORES_WITH_REMINDERS };
