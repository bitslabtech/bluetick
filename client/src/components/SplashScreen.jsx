import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { useUI } from '../context/UIContext';
import { backgroundCss } from '../utils/splashBackground';

// Splash screen shown while the dashboard or the landing page opens.
// Set by the Superadmin in Landing Page → Splash Screen (server: utils/splashScreen.js, GET /api/landing/splash).
//
//   <SplashGate place="dashboard" />   decides whether to show it (settings, once per session, bots)
//   <SplashScreen config={...} />      plays it once and calls onDone; also used for the admin preview
//
// The "fly to the corner" animation flies the logo to the first visible element marked data-splash-logo
// (sidebar / header logo), then opens the page with a circle from that spot.

const CACHE_KEY = 'splash_cfg_v1';
const SPEED = { slow: 1.5, normal: 1, fast: 0.6 };
const IN_MS = 450;    // logo entry
const OUT_MS = 750;   // exit animation
const FLY_MS = 500;   // logo flight before the circle opens (fly-reveal)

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


// Where the logo flies to: the first on-screen element marked data-splash-logo
function findTarget() {
    for (const el of document.querySelectorAll('[data-splash-logo]')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight) return r;
    }
    return { left: 24, top: 24, width: 40, height: 40 };
}

const KEYFRAMES = `
@keyframes splash-logo-in { from { opacity: 0; transform: scale(.6) } to { opacity: 1; transform: scale(1) } }
@keyframes splash-text-in { from { opacity: 0; transform: translateY(6px) } to { opacity: .85; transform: none } }
@keyframes splash-pulse { 0%,100% { transform: scale(1) } 50% { transform: scale(1.08) } }
@keyframes splash-spin { to { transform: rotate(360deg) } }
@keyframes splash-bounce { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-14%) } }
@keyframes splash-glow { 0%,100% { filter: drop-shadow(0 0 0 var(--splash-glow)) } 50% { filter: drop-shadow(0 0 22px var(--splash-glow)) } }
@keyframes splash-progress { from { transform: scaleX(0) } to { transform: scaleX(1) } }
`;

export default function SplashScreen({ config: c, onDone, preview = false }) {
    const { publicSettings } = useUI();
    const m = SPEED[c.speed] || 1;
    const reduced = prefersReducedMotion();
    const holdMs = Math.max(300, (c.duration || 1.2) * 1000);
    const [phase, setPhase] = useState('in'); // in → hold → (fly) → out
    const [imgFailed, setImgFailed] = useState(false);
    const overlayRef = useRef(null);
    const logoRef = useRef(null);
    const doneRef = useRef(false);

    const logoSrc = apiUrl(c.logoUrl) || publicSettings?.logoUrl || '';
    const appName = publicSettings?.appName || 'OneDash';
    const finish = () => { if (!doneRef.current) { doneRef.current = true; onDone?.(); } };

    // Timeline
    useEffect(() => {
        const t = [];
        if (reduced) {
            t.push(setTimeout(() => setPhase('out'), Math.min(holdMs, 600)));
            t.push(setTimeout(finish, Math.min(holdMs, 600) + 250));
            return () => t.forEach(clearTimeout);
        }
        t.push(setTimeout(() => setPhase('hold'), IN_MS * m));
        const outAt = IN_MS * m + holdMs;
        if (c.animation === 'fly-reveal') {
            t.push(setTimeout(() => setPhase('fly'), outAt));
            t.push(setTimeout(() => setPhase('out'), outAt + FLY_MS * m));
            t.push(setTimeout(finish, outAt + (FLY_MS + OUT_MS) * m + 50));
        } else {
            t.push(setTimeout(() => setPhase('out'), outAt));
            t.push(setTimeout(finish, outAt + OUT_MS * m + 50));
        }
        return () => t.forEach(clearTimeout);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Logo flight to the sidebar / header logo
    useLayoutEffect(() => {
        if (phase !== 'fly' || !logoRef.current) return;
        const el = logoRef.current;
        const from = el.getBoundingClientRect();
        const to = findTarget();
        const scale = Math.min(to.height / from.height, to.width / from.width) || 0.4;
        const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
        const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
        el.style.transition = `transform ${FLY_MS * m}ms cubic-bezier(.65,0,.35,1)`;
        el.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
        el.dataset.cx = String(to.left + to.width / 2);
        el.dataset.cy = String(to.top + to.height / 2);
    }, [phase, m]);

    // Circle opening (circle-reveal from the centre, fly-reveal from the logo's new spot)
    useEffect(() => {
        if (phase !== 'out' || reduced) return;
        if (c.animation !== 'circle-reveal' && c.animation !== 'fly-reveal') return;
        const el = overlayRef.current;
        if (!el) return;
        const cx = c.animation === 'fly-reveal' ? Number(logoRef.current?.dataset.cx ?? 24) : window.innerWidth / 2;
        const cy = c.animation === 'fly-reveal' ? Number(logoRef.current?.dataset.cy ?? 24) : window.innerHeight / 2;
        const maxR = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy));
        const total = OUT_MS * m;
        const start = performance.now();
        let raf;
        const step = (now) => {
            const p = Math.min(1, (now - start) / total);
            const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; // ease-in-out cubic
            const r = e * maxR;
            const mask = `radial-gradient(circle at ${cx}px ${cy}px, transparent ${r}px, #000 ${r + 1}px)`;
            el.style.maskImage = mask;
            el.style.webkitMaskImage = mask;
            if (p < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
    }, [phase, c.animation, m, reduced]);

    const outMs = (reduced ? 250 : OUT_MS * m);
    const bg = backgroundCss(c);
    const leaving = phase === 'out';

    // Exit styles per animation (circle ones are drawn by the mask above)
    let overlayStyle = { background: bg };
    if (leaving) {
        const tr = `opacity ${outMs}ms ease, transform ${outMs}ms cubic-bezier(.65,0,.35,1)`;
        if (reduced || c.animation === 'fade') overlayStyle = { ...overlayStyle, opacity: 0, transition: tr };
        else if (c.animation === 'zoom-out') overlayStyle = { ...overlayStyle, opacity: 0, transform: 'scale(1.25)', transition: tr };
        else if (c.animation === 'slide-up') overlayStyle = { ...overlayStyle, transform: 'translateY(-100%)', transition: tr };
    }
    const curtain = c.animation === 'curtain' && !reduced;
    if (curtain) overlayStyle = { background: 'transparent' };

    const effect = phase === 'hold' && !reduced ? {
        pulse: `splash-pulse ${1.2 * m}s ease-in-out infinite`,
        spin: `splash-spin ${1.4 * m}s linear infinite`,
        bounce: `splash-bounce ${0.9 * m}s ease-in-out infinite`,
        glow: `splash-glow ${1.6 * m}s ease-in-out infinite`,
    }[c.logoEffect] : undefined;

    const contentHidden = leaving && c.animation !== 'fly-reveal';

    const node = (
        <div
            ref={overlayRef}
            role="status"
            data-phase={phase}
            aria-live="polite"
            aria-label={`Loading ${appName}`}
            className="fixed inset-0 flex flex-col items-center justify-center overflow-hidden select-none"
            style={{ zIndex: 2147483000, ...overlayStyle, pointerEvents: leaving ? 'none' : 'auto', '--splash-glow': c.backgroundColor2 }}
            onClick={preview ? finish : undefined}
        >
            <style>{KEYFRAMES}</style>

            {curtain && ['left', 'right'].map(side => (
                <div key={side} className="absolute top-0 h-full overflow-hidden" style={{
                    [side]: 0, width: '50%',
                    transform: leaving ? `translateX(${side === 'left' ? '-100%' : '100%'})` : 'none',
                    transition: `transform ${outMs}ms cubic-bezier(.65,0,.35,1)`,
                }}>
                    <div className="absolute top-0 h-full" style={{ [side]: 0, width: '100vw', background: bg }} />
                </div>
            ))}

            <div className="relative flex flex-col items-center gap-3" style={{
                opacity: contentHidden ? 0 : 1,
                transition: `opacity ${Math.min(outMs, 300)}ms ease`,
            }}>
                <div ref={logoRef} style={{ willChange: 'transform' }}>
                    <div style={{ animation: reduced ? undefined : `splash-logo-in ${IN_MS * m}ms cubic-bezier(.2,.9,.3,1.2) both` }}>
                        <div style={{ animation: effect }}>
                            {logoSrc && !imgFailed ? (
                                <img src={logoSrc} alt={appName} draggable="false" onError={() => setImgFailed(true)}
                                    style={{ height: c.logoSize, maxWidth: '70vw', objectFit: 'contain', display: 'block' }} />
                            ) : (
                                <div className="flex items-center justify-center rounded-2xl bg-primary text-white font-black shadow-2xl"
                                    style={{ width: c.logoSize, height: c.logoSize, fontSize: c.logoSize * 0.42 }}>
                                    {appName.trim().charAt(0).toUpperCase()}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
                {c.text && (
                    <div className="text-sm font-semibold tracking-wide" style={{
                        color: c.textColor,
                        opacity: phase === 'fly' ? 0 : undefined,
                        transition: 'opacity 200ms ease',
                        animation: reduced ? undefined : `splash-text-in ${IN_MS * m}ms ease ${IN_MS * m * 0.4}ms both`,
                    }}>{c.text}</div>
                )}
            </div>

            {c.showProgress && !leaving && (
                <div className="absolute bottom-0 left-0 right-0 h-1 origin-left" style={{
                    background: c.textColor, opacity: 0.7,
                    animation: `splash-progress ${IN_MS * m + holdMs}ms linear both`,
                }} />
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
        if (c.frequency !== 'always') {
            try { if (sessionStorage.getItem(`splash_seen_${place}`)) return false; } catch { /* private mode */ }
        }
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
                try { sessionStorage.setItem(`splash_seen_${place}`, '1'); } catch { /* private mode */ }
                setConfig(null);
            }}
        />
    );
}
