const { Op } = require('sequelize');

// Safety ceiling for callers that send no paging params (old cached web bundles).
const MAX_UNPAGED = 5000;
const MAX_WINDOW = 1000;

/**
 * Message history for one conversation (#48). Always returns the NEWEST matching messages,
 * ordered oldest→newest, and hides anything before "Clear chat" (rows stay for billing counts).
 *   { before, limit }    older page: up to `limit` messages before the cursor
 *   { sinceDays, limit } first load: the last N days, or the latest `limit` if the chat is quiet
 * Returns { rows, hasMore }.
 */
async function loadHistory(ChatMessage, conversation, { before, sinceDays, limit } = {}, now = Date.now()) {
    const base = {
        conversationId: conversation.id,
        ...(conversation.clearedAt ? { createdAt: { [Op.gt]: conversation.clearedAt } } : {}),
    };
    const newest = async (where, max) => {
        const found = await ChatMessage.findAll({ where, order: [['timestamp', 'DESC']], limit: max + 1 });
        return { rows: found.slice(0, max).reverse(), hasMore: found.length > max };
    };
    const pageSize = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

    if (before) {
        return newest({ ...base, timestamp: { [Op.lt]: new Date(before) } }, pageSize);
    }
    if (!sinceDays) return newest(base, MAX_UNPAGED);

    const days = Math.min(Math.max(parseInt(sinceDays, 10) || 7, 1), 365);
    const since = new Date(now - days * 24 * 60 * 60 * 1000);
    const window = await newest({ ...base, timestamp: { [Op.gte]: since } }, MAX_WINDOW);
    if (window.rows.length === 0) return newest(base, pageSize);
    if (!window.hasMore) {
        window.hasMore = !!(await ChatMessage.findOne({
            where: { ...base, timestamp: { [Op.lt]: window.rows[0].timestamp } }, attributes: ['id'],
        }));
    }
    return window;
}

module.exports = { loadHistory, MAX_UNPAGED, MAX_WINDOW };
