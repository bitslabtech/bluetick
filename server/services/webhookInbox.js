/**
 * Durable webhook inbox (#10): record each incoming event before acking, process it, mark it done,
 * and reprocess anything left PENDING (crash/restart recovery) with bounded retries.
 *
 * Reprocessing is safe because the WhatsApp handler is idempotent: inbound messages are
 * deduplicated by messageId and every side-effect (auto-reply, flows, outbound sends, socket emit)
 * runs only when the message was newly created.
 */
const crypto = require('crypto');
const { Op } = require('sequelize');
const WebhookEvent = require('../models/WebhookEvent');

const MAX_ATTEMPTS = 6;          // after this many failed tries the event is parked as FAILED
const RETRY_BATCH = 50;          // events reprocessed per sweeper tick
const STALE_MS = 30 * 1000;      // only reprocess a PENDING event this old (lets in-flight ones finish)
const DONE_PRUNE_DAYS = 3;       // keep DONE rows this long (dedup window), then delete
const FAILED_PRUNE_DAYS = 30;    // keep FAILED rows this long for debugging, then delete

function hashBody(body) {
    return crypto.createHash('sha256').update(JSON.stringify(body || {})).digest('hex');
}

/**
 * Persist an incoming event idempotently (deduplicated by the body hash).
 * Returns { event, isNew, alreadyDone }. Best-effort: on a DB error returns null so the caller
 * still acks and processes in-process (degrades to the old behaviour rather than dropping the event).
 */
async function recordInboundEvent({ source = 'whatsapp', routeUserId = null, body }) {
    try {
        const eventHash = hashBody(body);
        const [event, isNew] = await WebhookEvent.findOrCreate({
            where: { eventHash },
            defaults: { source, routeUserId, payload: body, status: 'PENDING', attempts: 0 },
        });
        return { event, isNew, alreadyDone: event.status === 'DONE' };
    } catch (e) {
        console.error('[WEBHOOK-INBOX] Could not record inbound event:', e.message);
        return null;
    }
}

async function markDone(eventId) {
    try {
        // Clear the payload (PII) once done — we never reprocess a DONE event.
        await WebhookEvent.update(
            { status: 'DONE', processedAt: new Date(), payload: null, lastError: null },
            { where: { id: eventId } },
        );
    } catch (e) {
        console.error('[WEBHOOK-INBOX] Could not mark event done:', e.message);
    }
}

async function markFailed(eventId, err) {
    try {
        const event = await WebhookEvent.findByPk(eventId);
        if (!event) return;
        const attempts = (event.attempts || 0) + 1;
        const status = attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING';
        await event.update({ attempts, status, lastError: String(err && err.message ? err.message : err).slice(0, 1000) });
        if (status === 'FAILED') {
            console.error(`[WEBHOOK-INBOX] Event ${eventId} parked FAILED after ${attempts} attempts.`);
        }
    } catch (e) {
        console.error('[WEBHOOK-INBOX] Could not mark event failed:', e.message);
    }
}

/**
 * Run one processing attempt for an event, updating its status. The processor is required lazily to
 * avoid a circular import (routes/webhook.js requires this service to record events).
 */
async function runEvent(event) {
    const { processWhatsAppWebhook } = require('../routes/webhook');
    try {
        await processWhatsAppWebhook(event.payload, event.routeUserId);
        await markDone(event.id);
        return true;
    } catch (err) {
        console.error(`[WEBHOOK-INBOX] Processing failed for event ${event.id}:`, err.message);
        await markFailed(event.id, err);
        return false;
    }
}

/** Sweeper: reprocess PENDING events (crash recovery + retries), then prune old rows. */
async function processPendingEvents() {
    let processed = 0;
    try {
        const cutoff = new Date(Date.now() - STALE_MS);
        const pending = await WebhookEvent.findAll({
            where: { status: 'PENDING', attempts: { [Op.lt]: MAX_ATTEMPTS }, createdAt: { [Op.lte]: cutoff } },
            order: [['createdAt', 'ASC']],
            limit: RETRY_BATCH,
        });
        for (const event of pending) {
            await runEvent(event);
            processed += 1;
        }
    } catch (e) {
        console.error('[WEBHOOK-INBOX] Sweeper error:', e.message);
    }
    await pruneOldEvents();
    if (processed) console.log(`[WEBHOOK-INBOX] Reprocessed ${processed} pending event(s).`);
    return processed;
}

async function pruneOldEvents() {
    try {
        const doneCutoff = new Date(Date.now() - DONE_PRUNE_DAYS * 86400 * 1000);
        const failedCutoff = new Date(Date.now() - FAILED_PRUNE_DAYS * 86400 * 1000);
        await WebhookEvent.destroy({ where: { status: 'DONE', processedAt: { [Op.lte]: doneCutoff } } });
        await WebhookEvent.destroy({ where: { status: 'FAILED', updatedAt: { [Op.lte]: failedCutoff } } });
    } catch (e) {
        console.error('[WEBHOOK-INBOX] Prune error:', e.message);
    }
}

module.exports = {
    hashBody,
    recordInboundEvent,
    markDone,
    markFailed,
    runEvent,
    processPendingEvents,
    pruneOldEvents,
    MAX_ATTEMPTS,
};
