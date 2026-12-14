import { useEffect, useSyncExternalStore } from 'react';
import axios from 'axios';

/**
 * Sidebar badge counts, shared by every component that shows one (database plan, Phase 4.2).
 *
 * One GET /api/badges for the whole page: when the first component mounts, when the server says
 * a count changed (socket `badges_changed`, re-sent as a window event by SocketContext), and every
 * 5 minutes as a fallback while the tab is visible. A change that arrives while the tab is hidden
 * is read once when the tab is shown again.
 *
 * Shape: { chat, store: { orders, customers, abandonedCarts, total, stores: { [id]: {...} } },
 *          support: { count, roadmapCount }, contact, purchases }
 */

const FALLBACK_MS = 5 * 60 * 1000;
const DEBOUNCE_MS = 300;

const EMPTY = Object.freeze({
    chat: 0,
    store: { orders: 0, customers: 0, abandonedCarts: 0, total: 0, stores: {} },
    support: { count: 0, roadmapCount: 0 },
    contact: 0,
    purchases: 0,
});

let state = EMPTY;
let account = null;      // the signed-in account the counts belong to
let users = 0;           // mounted components using the counts
let lastLoad = 0;
let stale = false;       // a change arrived while the tab was hidden
let inflight = null;
let again = false;
let debounce = null;
let timer = null;
const listeners = new Set();

function publish(next) {
    state = next;
    for (const l of listeners) l();
}

function load() {
    if (inflight) { again = true; return; }
    const forAccount = account;
    lastLoad = Date.now();
    stale = false;
    inflight = axios.get(`${import.meta.env.VITE_API_URL}/api/badges`)
        .then((res) => {
            if (forAccount !== account || !res.data) return;
            publish({ ...EMPTY, ...res.data, store: { ...EMPTY.store, ...(res.data.store || {}) }, support: { ...EMPTY.support, ...(res.data.support || {}) } });
        })
        .catch(() => { })
        .finally(() => {
            inflight = null;
            if (again) { again = false; requestLoad(); }
        });
}

/** Read the counts soon (several changes close together make one request). */
function requestLoad(delay = DEBOUNCE_MS) {
    if (!users) return;
    if (document.hidden) { stale = true; return; }
    if (debounce) return;
    debounce = setTimeout(() => { debounce = null; if (document.hidden) stale = true; else load(); }, delay);
}

const due = () => Date.now() - lastLoad >= FALLBACK_MS * 0.9;

function onBadgesChanged(e) {
    const kinds = e?.detail?.kinds;
    // 'notifications' alone is the bell, which NotificationContext reads itself
    if (Array.isArray(kinds) && kinds.length && kinds.every((k) => k === 'notifications')) return;
    requestLoad();
}

function onVisibility() {
    if (!document.hidden && users && (stale || due())) requestLoad(0);
}

function start() {
    window.addEventListener('badges_changed', onBadgesChanged);
    document.addEventListener('visibilitychange', onVisibility);
    timer = setInterval(() => { if (!document.hidden && due()) load(); }, FALLBACK_MS);
    if (!document.hidden) load(); else stale = true;
}

function stop() {
    window.removeEventListener('badges_changed', onBadgesChanged);
    document.removeEventListener('visibilitychange', onVisibility);
    clearInterval(timer);
    clearTimeout(debounce);
    timer = null;
    debounce = null;
}

function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}
const getSnapshot = () => state;

/** The account key every caller passes, so they all share one set of counts. */
export const badgeKey = (user) => (user ? `${user.id}|${user.isAdmin ? 1 : 0}` : null);

/** Ask for fresh counts now, e.g. after the page marked something as read. */
export function refreshBadges() {
    requestLoad(0);
}

/**
 * The current counts. `accountKey` identifies the signed-in account (null when signed out);
 * when it changes the counts are cleared and read again.
 */
export default function useBadges(accountKey) {
    useEffect(() => {
        if (!accountKey) return undefined;
        if (account !== accountKey) {
            account = accountKey;
            publish(EMPTY);
            lastLoad = 0;
            if (users) load();
        }
        users += 1;
        if (users === 1) start();
        return () => {
            users -= 1;
            if (users === 0) stop();
        };
    }, [accountKey]);
    return useSyncExternalStore(subscribe, getSnapshot);
}
