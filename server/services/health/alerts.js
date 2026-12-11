// Decides when a check's status change is worth an alert (pure: the monitor does the sending).
//  - A check must be bad (degraded/down) for CONFIRM_RUNS runs in a row before it alerts.
//  - After an alert, the same check stays quiet for COOLDOWN_MS, unless it gets worse (degraded → down).
//  - When an alerted check is ok again, one "recovered" event is emitted.

const { STATUS, isBad } = require('./status');

const CONFIRM_RUNS = 2;
const COOLDOWN_MS = 30 * 60 * 1000;

class AlertTracker {
    constructor({ confirmRuns = CONFIRM_RUNS, cooldownMs = COOLDOWN_MS } = {}) {
        this.confirmRuns = confirmRuns;
        this.cooldownMs = cooldownMs;
        this.state = new Map();
    }

    /** Feed one check result. Returns null, or { type: 'down'|'recovered', ... } to send. */
    observe(id, status, now = Date.now()) {
        let s = this.state.get(id);
        if (!s) { s = { badRuns: 0, badSince: null, alerted: false, alertedStatus: null, alertedAt: null }; this.state.set(id, s); }

        if (isBad(status)) {
            s.badRuns += 1;
            if (!s.badSince) s.badSince = now;
            if (s.badRuns < this.confirmRuns) return null;
            const worse = s.alerted && s.alertedStatus === STATUS.DEGRADED && status === STATUS.DOWN;
            const cooled = s.alertedAt === null || now - s.alertedAt >= this.cooldownMs;
            if ((!s.alerted && cooled) || worse) {
                s.alerted = true; s.alertedStatus = status; s.alertedAt = now;
                return { type: 'down', status, since: s.badSince };
            }
            return null;
        }

        const wasAlerted = s.alerted;
        const since = s.badSince;
        s.badRuns = 0; s.badSince = null; s.alerted = false; s.alertedStatus = null;
        if (wasAlerted) return { type: 'recovered', since, durationMs: now - since };
        return null;
    }
}

module.exports = { AlertTracker, CONFIRM_RUNS, COOLDOWN_MS };
