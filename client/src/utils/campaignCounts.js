// One breakdown of a broadcast's recipients, used by Broadcast History and the broadcast page so
// both show the same numbers. Every recipient is in exactly one of the groups below, so they add
// up to `total` (the contacts targeted when the broadcast was created).
//
//   delivered   delivered, read or clicked (includes read)  — same as the ✓✓ ticks in WhatsApp
//   read        read or clicked
//   unread      delivered, not read yet                        (delivered - read)
//   awaiting    accepted by WhatsApp, no delivery report yet
//   failed      rejected by WhatsApp
//   retrying    WhatsApp's marketing limit for that person was hit; a retry is scheduled
//   notSent     never sent: plan limit reached, removed before sending, or still queued
//
//   total = unread + read + awaiting + failed + retrying + notSent
const ACTIVE = ['sending', 'active', 'queued', 'scheduled'];

export function campaignBreakdown(c = {}) {
    const n = (v) => Math.max(0, Number(v) || 0);
    const sent = n(c.sentCount), delivered = n(c.deliveredCount), read = n(c.readCount);
    const failed = n(c.failedCount), retrying = n(c.retryPendingCount), blocked = n(c.blockedCount);
    const awaiting = c.pendingCount != null ? n(c.pendingCount) : Math.max(0, sent - delivered);
    const accounted = sent + failed + retrying + blocked;
    const total = Math.max(n(c.recipientCount), accounted);
    const status = String(c.status || '').toLowerCase();
    return {
        total,
        delivered,
        read,
        unread: Math.max(0, delivered - read),
        awaiting,
        failed,
        retrying,
        blocked,
        notSent: blocked + (total - accounted),
        // While the broadcast is still going out, recipients not reached yet are queued, not "not sent"
        notSentLabel: ACTIVE.includes(status) && blocked === 0 ? 'Queued' : 'Not sent'
    };
}
