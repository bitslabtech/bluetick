import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { useUI } from '../context/UIContext';
import { backgroundCss } from '../utils/splashBackground';
import { splashSeen, markSplashSeen } from '../utils/splashSeen';

// Splash screen shown while the dashboard or the landing page opens.
// Set by the Superadmin in Landing Page → Splash Screen (server: utils/splashScreen.js, GET /api/landing/splash).
//
//   <SplashGate place="dashboard" />   decides whether to show it (settings, once per session, bots)
//   <SplashScreen config={...} />      plays it once and calls onDone; also used for the admin preview
//
// Timeline: the logo eases in → waits with its effect for `duration` → the exit animation runs → onDone.
// All motion uses the Web Animations API with eased curves (transform / opacity), so it stays smooth.
// "Fly to logo + circle" flies the logo in a straight line to the first visible element marked
// data-splash-logo (sidebar / header logo), then opens the page with a circle from that spot.

const CACHE_KEY = 'splash_cfg_v1';
const BLINDS = 6; // strips in the Blinds exit
const SPEED = { slow: 1.45, normal: 1, fast: 0.65 };

// Curves
const EASE = {
    inOut: 'cubic-bezier(0.76, 0, 0.24, 1)',      // slow start, quick middle, soft landing
    reveal: 'cubic-bezier(0.7, 0, 0.2, 1)',       // circle opening
    out: 'cubic-bezier(0.16, 1, 0.3, 1)',         // fast then settles (entries)
    in: 'cubic-bezier(0.5, 0, 0.75, 0)',          // gathers speed (things leaving)
    soft: 'cubic-bezier(0.45, 0, 0.55, 1)',       // loops
};

// Durations (ms) before the speed multiplier
const T = { in: 750, textDelay: 200, textOut: 220, fly: 950, flyDelay: 120, circle: 1000, out: 850 };

const apiUrl = (u) => (u && u.startsWith('/uploads') ? `${import.meta.env.VITE_API_URL || ''}${u}` : u);

const isBot = () => {
    if (typeof navigator === 'undefined') return true;
    return !!navigator.webdriver || /bot|crawl|spider|slurp|lighthouse|headless|prerender|pagespeed/i.test(navigator.userAgent || '');
};

const prefersReducedMotion = () =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function readCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
}

// A typed --splash-r lets the browser animate the circle's radius itself (with a curve), no per-frame script
const CIRCLE_BY_CSS = (() => {
    if (typeof window === 'undefined' || !window.CSS?.registerProperty) return false;
    try {
        window.CSS.registerProperty({ name: '--splash-r', syntax: '<length>', inherits: false, initialValue: '0px' });
    } catch { /* already registered (hot reload) */ }
    return true;
})();

// Where the logo flies to: the first on-screen element marked data-splash-logo
function findTarget() {
    for (const el of document.querySelectorAll('[data-splash-logo]')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight) return r;
    }
    return { left: 24, top: 24, width: 40, height: 40 };
}

// Script fallback for the circle where typed CSS properties are missing (same curve as EASE.reveal, near enough)
const easeInOutQuart = (p) => (p < 0.5 ? 8 * p ** 4 : 1 - (-2 * p + 2) ** 4 / 2);

const KEYFRAMES = `
@keyframes splash-breathe { 0%,100% { transform: scale(1) } 50% { transform: scale(1.045) } }
@keyframes splash-halo { 0%,100% { opacity: .3; transform: scale(.88) } 50% { opacity: .9; transform: scale(1.06) } }
@keyframes splash-logo-glow { 0%,100% { filter: drop-shadow(0 0 2px var(--sg-soft)) } 50% { filter: drop-shadow(0 0 12px var(--sg-strong)) } }
@keyframes splash-shine { 0% { -webkit-mask-position: 100% 0; mask-position: 100% 0 } 60%,100% { -webkit-mask-position: 0% 0; mask-position: 0% 0 } }
@keyframes splash-ripple { 0% { opacity: 0; transform: translate(-50%,-50%) scale(.55) } 15% { opacity: .7 } 100% { opacity: 0; transform: translate(-50%,-50%) scale(1.9) } }
@keyframes splash-ambient { from { opacity: .7; transform: scale(1) } to { opacity: 1; transform: scale(1.12) } }
@keyframes splash-rotate { to { transform: rotate(360deg) } }
@keyframes splash-dash { 0% { stroke-dasharray: 1 150; stroke-dashoffset: 0 } 50% { stroke-dasharray: 90 150; stroke-dashoffset: -35 } 100% { stroke-dasharray: 90 150; stroke-dashoffset: -124 } }
`;

// Browsers play an animated image (GIF / animated WebP) only once per page: a second <img> with the same URL
// shows the last frame. So every show after the first (and every admin preview, whose settings thumbnail already
// played it) asks for the logo with its own ?play= number, which makes the browser start the animation again.
let splashShows = 0;
function replayableSrc(src, showNo, needsFreshCopy) {
    if (!src || !needsFreshCopy || !/^(https?:)?\/\//i.test(src) && !src.startsWith('/')) return src;
    const [base, hash = ''] = src.split('#');
    return `${base}${base.includes('?') ? '&' : '?'}play=${showNo}${hash ? `#${hash}` : ''}`;
}

export default function SplashScreen({ config: c, onDone, preview = false }) {
    const { publicSettings } = useUI();
    const m = SPEED[c.speed] || 1;
    const reduced = prefersReducedMotion();
    const holdMs = Math.max(300, (c.duration || 1.2) * 1000);
    const [imgFailed, setImgFailed] = useState(false);

    const overlayRef = useRef(null);
    const contentRef = useRef(null);
    const flyXRef = useRef(null);
    const flyYRef = useRef(null);
    const entryRef = useRef(null);
    const effectRef = useRef(null);
    const logoRef = useRef(null);
    const fillRef = useRef(null);
    const textRef = useRef(null);
    const progressRef = useRef(null);
    const curtainRefs = useRef([]);
    const blindRefs = useRef([]);
    const doneRef = useRef(false);

    const [showNo] = useState(() => ++splashShows);
    const logoSrc = replayableSrc(apiUrl(c.logoUrl) || publicSettings?.logoUrl || '', showNo, preview || showNo > 1);
    const appName = publicSettings?.appName || 'OneDash';
    const effect = reduced ? 'none' : c.logoEffect;
    const blinds = c.animation === 'blinds' && !reduced;
    const curtain = (c.animation === 'curtain' || blinds) && !reduced; // panels carry the background instead of the overlay
    const glowSoft = `color-mix(in srgb, ${c.backgroundColor2} 45%, transparent)`;
    const glowStrong = `color-mix(in srgb, ${c.backgroundColor2} 60%, #fff)`;

    // The whole timeline, started once
    useEffect(() => {
        const overlay = overlayRef.current;
        if (!overlay) return undefined;
        const anims = [];
        const timers = [];
        let raf = 0;
        const play = (el, keyframes, opts) => {
            if (!el?.animate) return null;
            const a = el.animate(keyframes, { fill: 'both', ...opts });
            anims.push(a);
            return a;
        };
        const at = (ms, fn) => timers.push(setTimeout(fn, ms));
        const finish = () => { if (!doneRef.current) { doneRef.current = true; onDone?.(); } };

        if (reduced) {
            play(contentRef.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
            const outAt = Math.min(holdMs, 700);
            at(outAt, () => play(overlay, [{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: 'ease' }));
            at(outAt + 280, finish);
            return () => { timers.forEach(clearTimeout); anims.forEach(a => a.cancel()); };
        }

        const inMs = T.in * m;
        // Entry: logo rises out of a soft blur; the text follows a moment later
        play(entryRef.current, [
            { opacity: 0, transform: 'scale(.84)', filter: 'blur(10px)' },
            { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
        ], { duration: inMs, easing: EASE.out });
        play(textRef.current, [
            { opacity: 0, transform: 'translateY(10px)' },
            { opacity: 0.9, transform: 'translateY(0)' },
        ], { duration: inMs * 0.8, delay: T.textDelay * m, easing: EASE.out });
        // Progress fills quickly at first, then slows, never reaching the end until the page opens
        const progress = play(progressRef.current, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(.9)' }],
            { duration: inMs + holdMs, easing: 'cubic-bezier(.25,.75,.35,1)' });
        // Colour fill: the logo colours in from left to right while it waits
        play(fillRef.current, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }],
            { duration: inMs * 0.6 + holdMs, delay: inMs * 0.4, easing: 'cubic-bezier(.45,.05,.3,1)' });

        const exitAt = inMs + holdMs;
        at(exitAt, () => {
            overlay.style.pointerEvents = 'none';
            overlay.dataset.phase = 'out';

            // Effects let go gently instead of snapping
            overlay.querySelectorAll('[data-splash-extra]').forEach(el =>
                play(el, [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 220, easing: 'ease-out' }));
            for (const el of [effectRef.current, logoRef.current]) {
                if (!el) continue;
                const cs = getComputedStyle(el);
                const from = { transform: cs.transform === 'none' ? 'scale(1)' : cs.transform, filter: cs.filter === 'none' ? 'blur(0px)' : cs.filter };
                el.style.animation = 'none';
                play(el, [from, { transform: 'scale(1)', filter: cs.filter === 'none' ? 'blur(0px)' : 'drop-shadow(0 0 0 transparent)' }], { duration: 260, easing: EASE.out });
            }
            if (progress) {
                progress.pause();
                play(progressRef.current, [{ transform: getComputedStyle(progressRef.current).transform, opacity: 0.7 }, { transform: 'scaleX(1)', opacity: 0 }],
                    { duration: 320, easing: EASE.out });
            }

            // The text always leaves first (it never flies with the logo)
            play(textRef.current, [{ opacity: 0.9, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(6px)' }],
                { duration: T.textOut * m, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)' });

            const openCircle = (cx, cy, delay) => {
                const maxR = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy)) + 4;
                const dur = T.circle * m;
                if (CIRCLE_BY_CSS) {
                    overlay.style.setProperty('--splash-x', `${cx}px`);
                    overlay.style.setProperty('--splash-y', `${cy}px`);
                    const mask = 'radial-gradient(circle at var(--splash-x) var(--splash-y), transparent var(--splash-r), #000 calc(var(--splash-r) + 1.5px))';
                    overlay.style.maskImage = mask;
                    overlay.style.webkitMaskImage = mask;
                    play(overlay, [{ '--splash-r': '0px' }, { '--splash-r': `${maxR}px` }], { duration: dur, delay, easing: EASE.reveal });
                } else {
                    at(delay, () => {
                        const start = performance.now();
                        const step = (now) => {
                            const p = Math.min(1, (now - start) / dur);
                            const r = easeInOutQuart(p) * maxR;
                            const mask = `radial-gradient(circle at ${cx}px ${cy}px, transparent ${r}px, #000 ${r + 1.5}px)`;
                            overlay.style.maskImage = mask;
                            overlay.style.webkitMaskImage = mask;
                            if (p < 1) raf = requestAnimationFrame(step);
                        };
                        raf = requestAnimationFrame(step);
                    });
                }
                return delay + dur;
            };

            let total;
            const anim = c.animation;
            if (anim === 'fly-reveal') {
                // The logo flies in a straight line (one animation for both axes) with a slow-quick-slow curve,
                // shrinking into the sidebar / header logo and fading as it lands; the circle starts opening just before.
                const from = flyXRef.current.getBoundingClientRect();
                const to = findTarget();
                const scale = Math.min(to.height / from.height, to.width / from.width) || 0.4;
                const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
                const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
                const fly = T.fly * m;
                const delay = T.flyDelay * m;
                play(flyYRef.current, [
                    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
                    { opacity: 1, offset: 0.8 },
                    { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0 },
                ], { duration: fly, delay, easing: EASE.inOut });
                total = openCircle(to.left + to.width / 2, to.top + to.height / 2, delay + fly * 0.68);
            } else if (anim === 'circle-reveal') {
                play(contentRef.current, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.9)' }],
                    { duration: 380 * m, easing: EASE.in });
                total = openCircle(window.innerWidth / 2, window.innerHeight / 2, 160 * m);
            } else if (anim === 'slide-up') {
                play(contentRef.current, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-24px)' }],
                    { duration: 420 * m, easing: EASE.in });
                play(overlay, [{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }],
                    { duration: T.out * m, delay: 100 * m, easing: EASE.inOut });
                total = (T.out + 100) * m;
            } else if (anim === 'iris-close') {
                // The splash closes like a camera iris around the centre; the logo shrinks and fades as it closes
                play(contentRef.current, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.82)' }],
                    { duration: 520 * m, easing: EASE.in });
                const maxR = Math.hypot(window.innerWidth / 2, window.innerHeight / 2) + 4;
                play(overlay, [{ clipPath: `circle(${maxR}px at 50% 50%)` }, { clipPath: 'circle(0px at 50% 50%)' }],
                    { duration: (T.circle - 100) * m, delay: 140 * m, easing: EASE.inOut });
                total = (T.circle + 40) * m;
            } else if (anim === 'diagonal-wipe') {
                // A slanted edge sweeps across and takes the splash with it
                play(contentRef.current, [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(40px)' }],
                    { duration: 420 * m, easing: EASE.in });
                play(overlay, [
                    { clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, -30% 100%)' },
                    { clipPath: 'polygon(130% 0%, 100% 0%, 100% 100%, 100% 100%)' },
                ], { duration: T.out * m, delay: 100 * m, easing: EASE.inOut });
                total = (T.out + 100) * m;
            } else if (anim === 'blinds') {
                // Horizontal strips fold shut one after another, top to bottom
                play(contentRef.current, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.94)' }],
                    { duration: 300 * m, easing: EASE.in });
                blindRefs.current.forEach((el, i) => play(el, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }],
                    { duration: 520 * m, delay: (160 + i * 75) * m, easing: EASE.inOut }));
                total = (160 + (BLINDS - 1) * 75 + 520) * m;
            } else { // curtain
                play(contentRef.current, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.94)' }],
                    { duration: 300 * m, easing: EASE.in });
                curtainRefs.current.forEach((el, i) => play(el, [
                    { transform: 'translateX(0)' }, { transform: `translateX(${i === 0 ? '-100%' : '100%'})` },
                ], { duration: (T.out + 150) * m, delay: 220 * m, easing: EASE.inOut }));
                total = (T.out + 370) * m;
            }
            at(total + 60, finish);
        });

        return () => {
            timers.forEach(clearTimeout);
            cancelAnimationFrame(raf);
            anims.forEach(a => a.cancel());
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const loop = (name, sec, easing = EASE.soft, delaySec = 0) =>
        `${name} ${(sec * m).toFixed(2)}s ${easing} ${((T.in / 1000) * m * 0.7 + delaySec).toFixed(2)}s infinite both`;

    // The logo (or the app's first letter in a coloured box when there is none / it fails to load)
    const logoArt = (extraStyle = {}, key) => (logoSrc && !imgFailed ? (
        <img key={key} src={logoSrc} alt={key ? '' : appName} aria-hidden={key ? 'true' : undefined} draggable="false"
            onError={key ? undefined : () => setImgFailed(true)}
            style={{ height: c.logoSize, maxWidth: '70vw', objectFit: 'contain', display: 'block', ...extraStyle }} />
    ) : (
        <div key={key} aria-hidden={key ? 'true' : undefined} className="flex items-center justify-center rounded-2xl bg-primary text-white font-black shadow-2xl"
            style={{ width: c.logoSize, height: c.logoSize, fontSize: c.logoSize * 0.42, ...extraStyle }}>
            {appName.trim().charAt(0).toUpperCase()}
        </div>
    ));
    const copyStyle = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

    const bg = backgroundCss(c);
    const overlayBg = curtain ? 'transparent' : (c.backgroundType === 'radial' ? c.backgroundColor : bg);

    const node = (
        <div
            ref={overlayRef}
            role="status"
            aria-live="polite"
            aria-label={`Loading ${appName}`}
            data-phase="in"
            className="fixed inset-0 flex flex-col items-center justify-center overflow-hidden select-none"
            style={{ zIndex: 2147483000, background: overlayBg, '--sg-soft': glowSoft, '--sg-strong': glowStrong }}
            onClick={preview ? () => { if (!doneRef.current) { doneRef.current = true; onDone?.(); } } : undefined}
        >
            <style>{KEYFRAMES}</style>

            {/* Centre glow that slowly breathes */}
            {!curtain && c.backgroundType === 'radial' && (
                <div className="absolute inset-0 pointer-events-none" style={{
                    background: `radial-gradient(circle at 50% 50%, ${c.backgroundColor2} 0%, transparent 62%)`,
                    animation: reduced ? undefined : `splash-ambient ${(4.5 * m).toFixed(2)}s ${EASE.soft} infinite alternate`,
                }} />
            )}

            {curtain && !blinds && ['left', 'right'].map((side, i) => (
                <div key={side} ref={el => { curtainRefs.current[i] = el; }} className="absolute top-0 h-full overflow-hidden"
                    style={{ [side]: 0, width: '50.5%' }}>
                    <div className="absolute top-0 h-full" style={{ [side]: 0, width: '100vw', background: bg }} />
                </div>
            ))}

            {blinds && Array.from({ length: BLINDS }, (_, i) => (
                <div key={i} ref={el => { blindRefs.current[i] = el; }} className="absolute left-0 w-full overflow-hidden"
                    style={{ top: `${(i * 100) / BLINDS}%`, height: `${100 / BLINDS + 0.2}%`, transformOrigin: i % 2 ? 'bottom' : 'top' }}>
                    <div className="absolute left-0 w-full" style={{ top: `-${i * 100}%`, height: `${BLINDS * 100}%`, background: bg }} />
                </div>
            ))}

            <div ref={contentRef} className="relative flex flex-col items-center">
                <div ref={flyXRef} style={{ willChange: 'transform' }}>
                    <div ref={flyYRef} style={{ willChange: 'transform, opacity' }}>
                        <div ref={entryRef}>
                            <div ref={effectRef} className="relative" style={{ animation: effect === 'pulse' ? loop('splash-breathe', 2.4) : undefined }}>
                                {effect === 'glow' && (
                                    <div data-splash-extra aria-hidden="true" className="absolute pointer-events-none" style={{
                                        inset: '-55% -30%', borderRadius: '50%',
                                        background: `radial-gradient(closest-side, ${glowStrong} 0%, ${glowSoft} 45%, transparent 100%)`,
                                        filter: 'blur(14px)', animation: loop('splash-halo', 2.8),
                                    }} />
                                )}
                                {effect === 'ripple' && [0, 1, 2].map(i => (
                                    <div key={i} data-splash-extra aria-hidden="true" className="absolute pointer-events-none rounded-full" style={{
                                        // sized from the logo's real width, so wide logos get rings that clear them
                                        left: '50%', top: '50%', width: `max(calc(100% + 36px), ${Math.round(c.logoSize * 1.6)}px)`, aspectRatio: '1 / 1',
                                        border: `2px solid ${glowStrong}`, boxShadow: `0 0 12px ${glowSoft}`,
                                        animation: loop('splash-ripple', 2.7, EASE.out, i * 0.9),
                                    }} />
                                ))}
                                <div ref={logoRef} className="relative" style={{ animation: effect === 'glow' ? loop('splash-logo-glow', 2.8) : undefined }}>
                                    {effect === 'fill'
                                        ? <>
                                            {logoArt({ filter: 'grayscale(1)', opacity: 0.35 })}
                                            <div ref={fillRef} style={copyStyle}>{logoArt({ height: '100%', width: '100%' }, 'fill')}</div>
                                        </>
                                        : logoArt()}
                                    {effect === 'shimmer' && (
                                        <div data-splash-extra aria-hidden="true" style={{
                                            ...copyStyle, opacity: 0.75,
                                            WebkitMaskImage: 'linear-gradient(105deg, transparent 42%, #000 50%, transparent 58%)',
                                            maskImage: 'linear-gradient(105deg, transparent 42%, #000 50%, transparent 58%)',
                                            WebkitMaskSize: '300% 100%', maskSize: '300% 100%',
                                            WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
                                            animation: loop('splash-shine', 2.3, EASE.inOut),
                                        }}>
                                            {/* a white copy of the logo's own shape, so the shine only lands on the logo */}
                                            {logoArt({ height: '100%', width: '100%', filter: 'brightness(0) invert(1)' }, 'shine')}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {effect === 'spinner' && (
                    <svg data-splash-extra aria-hidden="true" viewBox="0 0 50 50" width="30" height="30" className="mt-6"
                        style={{ animation: `splash-rotate ${(1.4 * m).toFixed(2)}s linear infinite` }}>
                        <circle cx="25" cy="25" r="20" fill="none" stroke={c.textColor} strokeOpacity="0.18" strokeWidth="3.5" />
                        <circle cx="25" cy="25" r="20" fill="none" stroke={c.textColor} strokeWidth="3.5" strokeLinecap="round"
                            style={{ animation: `splash-dash ${(1.5 * m).toFixed(2)}s ${EASE.soft} infinite` }} />
                    </svg>
                )}

                {c.text && (
                    <div ref={textRef} className={`text-sm font-semibold tracking-wide ${effect === 'spinner' ? 'mt-3' : 'mt-4'}`}
                        style={{ color: c.textColor, opacity: reduced ? 0.9 : 0 }}>
                        {c.text}
                    </div>
                )}
            </div>

            {c.showProgress && (
                <div ref={progressRef} data-splash-progress className="absolute bottom-0 left-0 right-0 h-[3px] origin-left"
                    style={{ background: c.textColor, opacity: 0.7, transform: 'scaleX(0)' }} />
            )}
            {preview && (
                <div className="absolute bottom-4 right-4 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-black/40 text-white/80">
                    Preview · click to close
                </div>
            )}
        </div>
    );
    return createPortal(node, document.body);
}

// Decides whether the splash plays here and now.
// place: 'dashboard' | 'landing'
export function SplashGate({ place }) {
    const [config, setConfig] = useState(null);

    const wanted = (c) => {
        if (!c?.enabled) return false;
        if (place === 'dashboard' ? !c.showOnDashboard : !c.showOnLanding) return false;
        if (c.frequency !== 'always' && splashSeen(place)) return false; // once per visit (cleared on sign-out)
        return true;
    };

    // Before the first paint: play from the saved settings, so the page never flashes first
    useLayoutEffect(() => {
        if (isBot()) return;
        const cached = readCache();
        const startedAt = Date.now();
        if (wanted(cached)) setConfig(cached);

        // Refresh the saved settings for next time. With nothing saved yet (first visit), play only if they
        // arrive quickly, so the splash does not pop up over a page the visitor is already reading.
        let cancelled = false;
        axios.get(`${import.meta.env.VITE_API_URL || ''}/api/landing/splash`)
            .then(res => {
                try { localStorage.setItem(CACHE_KEY, JSON.stringify(res.data)); } catch { /* full or blocked */ }
                if (!cancelled && !cached && Date.now() - startedAt < 500 && wanted(res.data)) setConfig(res.data);
            })
            .catch(() => { /* no splash */ });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!config) return null;
    return (
        <SplashScreen
            config={config}
            onDone={() => {
                markSplashSeen(place);
                setConfig(null);
            }}
        />
    );
}
