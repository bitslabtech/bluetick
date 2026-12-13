import { useEffect, useRef } from 'react';

/**
 * Run `fn` now and then every `ms`, but only while the tab is visible (database plan, Phase 4.1).
 *
 * A hidden tab sends nothing. When it becomes visible again, `fn` runs once if its last run is at
 * least `ms` old, so a quick tab switch does not cause a burst of requests. A page opened in a
 * background tab makes its first request when it is first shown.
 *
 *   enabled  false stops the polling (for example, no signed-in user yet)
 *   key      the polling restarts, with an immediate run, when this value changes (an id, a date range)
 *
 * The latest `fn` is always used, so it may close over current state without being a dependency.
 */
export default function useVisibleInterval(fn, ms, { enabled = true, key = null } = {}) {
    const fnRef = useRef(fn);
    useEffect(() => { fnRef.current = fn; });

    useEffect(() => {
        if (!enabled) return undefined;
        let last = 0;
        const run = () => {
            last = Date.now();
            try {
                const r = fnRef.current();
                if (r && typeof r.catch === 'function') r.catch(() => {});
            } catch { /* a poller never breaks the page */ }
        };
        // 10% slack, so a run on tab return and the next tick do not fire back to back
        const due = () => Date.now() - last >= ms * 0.9;
        if (!document.hidden) run();
        const timer = setInterval(() => { if (!document.hidden && due()) run(); }, ms);
        const onVisible = () => { if (!document.hidden && due()) run(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
    }, [ms, enabled, key]);
}
