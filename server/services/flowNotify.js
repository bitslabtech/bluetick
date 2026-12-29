/**
 * FlowBot "Notify Team" block.
 *
 * Alerts people in the flow owner's own team (the account owner and its team members), never anyone
 * outside the account. Each chosen person gets:
 *   - a notification in OneDash (the bell), as a SystemNotification addressed to their email;
 *   - a push on the OneDash mobile app, when they use it;
 *   - an email, when the account has its own Email SMTP set up (Settings -> Email SMTP).
 *
 * Block data: `recipientIds` = ids of the chosen team members; empty means the whole team.
 * Blocks saved before this change hold `recipient` (or `emails`): a typed list of email addresses.
 * Only the addresses that belong to someone in the team are used; any other address is ignored, so a
 * flow can no longer put notifications into another OneDash account.
 */
const { Op } = require('sequelize');

const MAX_TITLE = 250; // SystemNotification.title is a STRING(255)

/** The team members who get the alert (pure: `team` = [{ id, name, email }], owner included). */
function pickRecipients(team, data = {}) {
    const ids = Array.isArray(data.recipientIds) ? data.recipientIds.filter(Boolean) : [];
    if (ids.length) return team.filter((u) => ids.includes(u.id));

    const typed = String(data.recipient || data.emails || '').trim();
    if (typed && typed.toLowerCase() !== 'all users') {
        const emails = typed.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
        return team.filter((u) => u.email && emails.includes(String(u.email).toLowerCase()));
    }
    return team;
}

/** Owner + active team members of the account `userId` belongs to. */
async function teamOf(userId) {
    const User = require('../models/User');
    const me = await User.findByPk(userId, { attributes: ['id', 'parentUserId'] });
    if (!me) return { ownerId: null, team: [] };
    const ownerId = me.parentUserId || me.id;
    const team = await User.findAll({
        where: {
            [Op.or]: [
                { id: ownerId },
                { parentUserId: ownerId, status: { [Op.ne]: 'deleted' } },
            ],
        },
        attributes: ['id', 'name', 'email'],
    });
    return { ownerId, team: team.map((u) => (u.toJSON ? u.toJSON() : u)) };
}

/** Email through the account's own SMTP. Returns true when sent, false when there is no SMTP set up. */
async function emailTeam(ownerId, people, subject, message) {
    const Settings = require('../models/Settings');
    const settings = await Settings.findOne({ where: { userId: ownerId } });
    const smtp = settings?.smtpConfig;
    if (!smtp || !smtp.host || !smtp.user || !smtp.pass) return false;
    const to = people.map((u) => u.email).filter(Boolean);
    if (!to.length) return false;

    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: Number(smtp.port || 587),
        secure: smtp.secure || false,
        auth: { user: smtp.user, pass: smtp.pass },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
    });
    const fromEmail = smtp.fromEmail || smtp.user;
    await transporter.sendMail({
        from: smtp.fromName ? `"${String(smtp.fromName).replace(/"/g, '')}" <${fromEmail}>` : fromEmail,
        to: to.join(', '),
        subject,
        text: message, // plain text: the message can hold values typed by the customer
    });
    return true;
}

/**
 * Sends the alert. The bell notifications are saved before this returns; the push and the email run in
 * the background (`extras`), so a slow mail server never holds up the rest of the flow.
 */
async function notifyTeam(userId, data, { subject, message, conversationId = null }) {
    const { ownerId, team } = await teamOf(userId);
    const people = pickRecipients(team, data);
    if (!people.length) {
        console.warn(`[FLOW NOTIFY] No team member to notify for account ${ownerId || userId}; nothing sent`);
        return { sent: 0, extras: Promise.resolve([]) };
    }

    const title = String(subject || 'FlowBot Notification').slice(0, MAX_TITLE);
    const body = String(message || 'A flow node was triggered.');

    const SystemNotification = require('../models/SystemNotification');
    const { getIo } = require('../socket');
    for (const u of people) {
        await SystemNotification.create({
            recipient: u.email,
            type: 'Info',
            title,
            message: body,
            target: `User: ${u.name || u.email} (${u.email})`,
            status: 'Sent',
        });
        try { getIo().to(u.id).emit('notification_update'); } catch (_) { /* socket not ready */ }
    }

    const { pushToWorkspace } = require('../utils/pushNotifications');
    const extras = Promise.allSettled([
        pushToWorkspace(ownerId, {
            title,
            body,
            data: { type: 'flow_notify', conversationId },
            userIds: people.map((u) => u.id),
        }),
        emailTeam(ownerId, people, title, body).catch((err) => {
            console.error('[FLOW NOTIFY] Email failed:', err.message);
            return false;
        }),
    ]);

    console.log(`[FLOW NOTIFY] "${title}" sent to ${people.length} team member(s)`);
    return { sent: people.length, extras };
}

module.exports = { notifyTeam, pickRecipients, teamOf, emailTeam };
