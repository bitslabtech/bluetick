/**
 * aiHandoff.js — an AI reply (chatbot add-on or flow AI Reply block) hands a chat to the team.
 *
 * Same effect as the inbox's take-over button (PATCH /api/chat/conversations/:id/bot-status):
 * the bot is paused on that chat, so no automation answers until a team member resumes it.
 * The caller clears any flow state it owns.
 */

const { getIo } = require('../socket');

async function handOverToTeam({ ownerId, conversation, reason = '', assignedTo = null }) {
    if (!conversation) return false;
    try {
        conversation.botStatus = 'paused';
        if (assignedTo && assignedTo !== 'unassigned') conversation.assignedTo = assignedTo;
        const line = `AI handed this chat to the team${reason ? `: ${String(reason).trim().slice(0, 200)}` : '.'}`;
        conversation.notes = conversation.notes ? `${conversation.notes}\n\n${line}` : line;
        await conversation.save();
        try {
            const io = getIo();
            io.to(ownerId).emit('conversation_bot_update', { conversationId: conversation.id, botStatus: 'paused' });
            io.to(ownerId).emit('conversation_updated', conversation);
        } catch (_e) { /* socket optional */ }
        console.log(`[AI HANDOFF] Conversation ${conversation.id} paused for the team (${reason || 'asked'})`);
        return true;
    } catch (err) {
        console.error('[AI HANDOFF] Could not pause the bot:', err.message);
        return false;
    }
}

module.exports = { handOverToTeam };
