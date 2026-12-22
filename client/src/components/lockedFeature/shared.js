import { useEffect, useState } from 'react';

/**
 * What the locked-feature visuals share: sizes, colours, the timeline format and small helpers.
 * Sizes are px and the same on every PC and laptop.
 */

export const STAGE_W = 600;
export const STAGE_H = 492;
export const PHONE_W = 234;
export const RUN_W = STAGE_W - PHONE_W - 14; // builder window once the phone is next to it

export const GREEN = '#059669';
export const EASE = [0.32, 0.72, 0, 1];

export const dots = { backgroundImage: 'radial-gradient(rgba(100,116,139,.28) 1px, transparent 1.2px)', backgroundSize: '18px 18px' };
export const windowShell = 'bg-[#f8fafc] dark:bg-[#141f29] border border-slate-200 dark:border-white/10';
export const windowShadow = '0 1px 2px rgba(15,23,42,.05), 0 14px 32px -18px rgba(15,23,42,.22)';

// A builder card. Lit up, the ring sits just outside the border, so nothing changes size.
export const cardShell = 'bg-white dark:bg-[#1d2b38] border';
export const cardStyle = (active) => ({
    borderColor: active ? GREEN : undefined,
    boxShadow: active ? `0 0 0 1px ${GREEN}, 0 0 0 5px ${GREEN}24, 0 10px 20px -8px ${GREEN}59` : '0 0 0 0 transparent, 0 0 0 0 transparent, 0 1px 2px rgba(15,23,42,.07)',
    transition: 'box-shadow .4s ease, border-color .3s ease',
});

// Everything on a phone screen that is not the mock phone: app header, toolbar, step row, tabs
const COMPACT_CHROME = 300;
// Mock phone height in the compact layout. Slightly shorter on small screens, so more of it is in view.
export const phoneHeight = (width, screenH) => Math.round(Math.min(width * 1.98, Math.max(width * 1.78, screenH - COMPACT_CHROME)));

/**
 * steps: [{ d, p }], each waits `d` ms and then applies `p` to the state.
 * states[i] is what is on screen while waiting for step i. phases are the tabs; `short` is the
 * name of a tab on phones, when `label` is too long for it.
 */
export const makeTimeline = (start, steps, phases) => ({
    steps,
    phases,
    states: steps.reduce((all, x) => [...all, { ...all[all.length - 1], ...x.p }], [start]),
    clock: steps.reduce((all, x) => [...all, all[all.length - 1] + x.d], [0]),
});

// The mock phone: its screen is laid out SCREEN_W px wide, like a real one, and then scaled down
export const SCREEN_W = 330;
export const BEZEL = 5;
// px of screen (before scaling) that fit in a phone of this size
export const scaleOf = (width) => (width - BEZEL * 2 - 2) / SCREEN_W;
export const screenHeight = (width, height) => (height - BEZEL * 2 - 2) / scaleOf(width);

// The first letters of `text`, one more every `ms`
export const useTyping = (text, ms = 85) => {
    const [n, setN] = useState(1);
    useEffect(() => {
        if (n >= text.length) return undefined;
        const t = setTimeout(() => setN(n + 1), ms);
        return () => clearTimeout(t);
    }, [n, text, ms]);
    return text.slice(0, n);
};
