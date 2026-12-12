// Shared status values and rules for the health monitor (pure: no DB, no network).

const STATUS = Object.freeze({
    OK: 'ok',
    DEGRADED: 'degraded',
    DOWN: 'down',
    NOT_CONFIGURED: 'not_configured',
});

const RANK = { ok: 0, not_configured: 0, degraded: 1, down: 2 };

const isBad = (status) => status === STATUS.DEGRADED || status === STATUS.DOWN;

/** The worse of two statuses (not_configured counts as ok). */
function worst(a, b) {
    return (RANK[b] || 0) > (RANK[a] || 0) ? b : a;
}

/**
 * Overall status from the latest check results.
 * DOWN if a critical check is down; DEGRADED if any other counted check is degraded or down; else OK.
 * A check with affectsOverall === false (information only) never changes the overall status.
 */
function overallStatus(results) {
    let overall = STATUS.OK;
    for (const r of results) {
        if (!r || r.affectsOverall === false) continue;
        if (r.status === STATUS.DOWN && r.critical) return STATUS.DOWN;
        if (isBad(r.status)) overall = STATUS.DEGRADED;
    }
    return overall;
}

// Strip anything that looks like a secret or connection string from an error message before it is
// stored or shown (even to admins), and keep it short.
function cleanMessage(msg, max = 300) {
    if (msg === undefined || msg === null) return '';
    let s = String(msg);
    s = s.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi, (url) => {
        try { const u = new URL(url); return `${u.protocol}//${u.hostname}`; } catch { return '[url]'; }
    });
    s = s.replace(/\b(bearer|basic)\s+[^\s"',&]+/gi, '$1 [hidden]');
    s = s.replace(/(key|token|secret|password|pass|pwd|authorization)(\s*[:=]\s*["']?)(?!(?:bearer|basic) \[hidden\])[^\s"',&]+/gi, '$1$2[hidden]');
    s = s.replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[hidden]');
    return s.length > max ? `${s.slice(0, max)}…` : s;
}

module.exports = { STATUS, isBad, worst, overallStatus, cleanMessage };
