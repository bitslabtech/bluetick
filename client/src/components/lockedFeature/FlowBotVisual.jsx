import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Pause, Play, Wrench, MessageCircle, BellRing } from 'lucide-react';
import PhoneFrame, { ChatBubble } from './PhoneFrame';

/**
 * Locked-feature visual for FlowBot Builder.
 * 1) Build: a mini canvas draws an appointment-booking flow node by node (same look as the real builder).
 * 2) Run: a phone slides in and plays what the customer sees; each message lights its node.
 * Pure React + framer-motion (no React Flow) to stay light.
 */

const NODE_W = 130;
const STAGE_W = 500;
const STAGE_H = 410;
const PHONE_W = 190;
const PHONE_H = 390;
const COMPACT_W = 210;

// Content-space geometry. Colours/emojis match client/src/pages/FlowBot/FlowCanvas.jsx.
const NODES = [
    { id: 'trigger', x: 0, y: 170, h: 60, color: '#6366f1', icon: '⚡', title: 'Trigger', sub: 'Keyword: HI' },
    { id: 'buttons', x: 170, y: 142, h: 116, color: '#a855f7', icon: '🔘', title: 'Buttons', sub: 'How can we help?', pills: ['Book appointment', 'See prices', 'Talk to us'] },
    { id: 'list', x: 360, y: 30, h: 60, color: '#6366f1', icon: '📋', title: 'Interactive List', sub: 'Choose a service' },
    { id: 'media', x: 360, y: 170, h: 60, color: '#0ea5e9', icon: '🖼️', title: 'Send Media', sub: 'Price list image' },
    { id: 'handoff', x: 360, y: 310, h: 60, color: '#f43f5e', icon: '🙋', title: 'Human Handoff', sub: 'Assign to a person' },
    { id: 'date', x: 530, y: 30, h: 60, color: '#3b82f6', icon: '📅', title: 'Wait for Date', sub: 'Save to: visit_date' },
    { id: 'confirm', x: 700, y: 30, h: 60, color: '#3b82f6', icon: '💬', title: 'Send Message', sub: "You're booked ✅" },
    { id: 'notify', x: 870, y: 30, h: 60, color: '#ef4444', icon: '🔔', title: 'Notify Team', sub: 'To: front desk' },
];
const NODE_INDEX = Object.fromEntries(NODES.map((n, i) => [n.id, i]));
const byId = (id) => NODES[NODE_INDEX[id]];

// Edges: from a node's right side (or a button pill) to the next node's left side.
const pillY = (i) => byId('buttons').y + 36 + i * 24 + 10;
const EDGES = [
    { to: 'buttons', x1: 130, y1: 200, x2: 170, y2: 200 },
    { to: 'list', x1: 300, y1: pillY(0), x2: 360, y2: 60 },
    { to: 'media', x1: 300, y1: pillY(1), x2: 360, y2: 200 },
    { to: 'handoff', x1: 300, y1: pillY(2), x2: 360, y2: 340 },
    { to: 'date', x1: 490, y1: 60, x2: 530, y2: 60 },
    { to: 'confirm', x1: 660, y1: 60, x2: 700, y2: 60 },
    { to: 'notify', x1: 830, y1: 60, x2: 870, y2: 60 },
];
const edgePath = ({ x1, y1, x2, y2 }) => {
    const dx = Math.max(24, (x2 - x1) / 2);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
};

// Customer journey on the phone. `choice` = which button the customer taps next.
const CHAT = [
    { from: 'user', text: 'HI' },
    { from: 'bot', text: 'Hi! 👋 Welcome to Glow Salon. How can we help?', buttons: ['Book appointment', 'See prices', 'Talk to us'], choice: 0 },
    { from: 'user', text: 'Book appointment' },
    { from: 'bot', text: 'Great! Which service would you like?', buttons: ['☰  Choose a service'], choice: 0 },
    { from: 'user', text: 'Haircut & styling' },
    { from: 'bot', text: '📅 When would you like to come in?' },
    { from: 'user', text: 'Tomorrow, 5 PM' },
    { from: 'bot', text: "You're booked ✅\nHaircut & styling · Tomorrow, 5 PM\nSee you soon!" },
];

const cam = (x = 0, y = 0, s = 1) => ({ x, y, s });
const FIT = cam(10, 109, 0.48);
const BASE = { nodes: 0, cam: cam(0), phone: false, msgs: 0, active: null, phase: 'build', chip: false };
const RUN_READY = { nodes: NODES.length, cam: cam(0), phone: true, msgs: 0, active: null, phase: 'run', chip: false };
const FINAL = { nodes: NODES.length, cam: FIT, phone: true, msgs: CHAT.length, active: 'notify', phase: 'run', chip: true };

// `d` = ms to wait before applying the patch `p`.
const RUN_STEPS = [
    { d: 900, p: { msgs: 1, active: 'trigger' } },
    { d: 900, p: { msgs: 2, active: 'buttons', cam: cam(-40) } },
    { d: 1500, p: { msgs: 3 } },
    { d: 900, p: { msgs: 4, active: 'list', cam: cam(-250) } },
    { d: 1500, p: { msgs: 5 } },
    { d: 900, p: { msgs: 6, active: 'date', cam: cam(-440) } },
    { d: 1500, p: { msgs: 7 } },
    { d: 900, p: { msgs: 8, active: 'confirm', cam: cam(-610) } },
    { d: 1000, p: { active: 'notify', chip: true, cam: cam(-700) } },
];
const BUILD_STEPS = [
    { d: 300, p: { nodes: 1 } },
    { d: 800, p: { nodes: 2 } },
    { d: 800, p: { nodes: 3, cam: cam(-150) } },
    { d: 500, p: { nodes: 4 } },
    { d: 500, p: { nodes: 5 } },
    { d: 800, p: { nodes: 6, cam: cam(-330) } },
    { d: 700, p: { nodes: 7, cam: cam(-500) } },
    { d: 700, p: { nodes: 8, cam: cam(-650) } },
    { d: 900, p: { cam: FIT } },
    { d: 1800, p: { phase: 'run', phone: true, cam: cam(0) } },
];
const FULL_STEPS = [...BUILD_STEPS, ...RUN_STEPS, { d: 3000, p: BASE }];
const COMPACT_STEPS = [{ d: 600, p: RUN_READY }, ...RUN_STEPS, { d: 3000, p: RUN_READY }];

const NodeCard = ({ n, visible, active }) => (
    <motion.div
        initial={false}
        animate={{ opacity: visible ? 1 : 0, scale: visible ? 1 : 0.85 }}
        transition={{ duration: 0.35 }}
        className="absolute rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 shadow-md"
        style={{
            left: n.x, top: n.y, width: NODE_W, height: n.h,
            boxShadow: active ? `0 0 0 2px ${n.color}, 0 8px 24px ${n.color}55` : undefined,
            transition: 'box-shadow .3s',
        }}
    >
        <div className="h-1 rounded-t-xl" style={{ background: n.color }} />
        <div className="px-2 pt-1.5">
            <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-md flex items-center justify-center text-[11px] shrink-0" style={{ background: `${n.color}22` }}>{n.icon}</span>
                <span className="text-[11px] font-semibold text-slate-800 dark:text-white truncate">{n.title}</span>
            </div>
            <div className="mt-1 text-[9.5px] text-slate-500 dark:text-slate-400 truncate">{n.sub}</div>
            {n.pills && (
                <div className="mt-1.5 space-y-[4px]">
                    {n.pills.map((p) => (
                        <div key={p} className="h-5 rounded-md border text-[9.5px] font-medium flex items-center px-1.5 truncate" style={{ borderColor: `${n.color}66`, color: n.color, background: `${n.color}12` }}>{p}</div>
                    ))}
                </div>
            )}
        </div>
        {/* handles */}
        {n.id !== 'trigger' && <span className="absolute -left-1.5 top-1/2 -mt-1.5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-800" style={{ background: n.color, top: n.id === 'buttons' ? 58 : undefined }} />}
        {n.pills
            ? n.pills.map((_, i) => <span key={i} className="absolute -right-1.5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-800" style={{ background: n.color, top: 36 + i * 24 + 4 }} />)
            : n.id !== 'handoff' && n.id !== 'notify' && <span className="absolute -right-1.5 top-1/2 -mt-1.5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-800" style={{ background: n.color }} />}
    </motion.div>
);

const Canvas = ({ s }) => (
    <div className="absolute inset-0 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900">
        <div className="absolute inset-0 opacity-40" style={{ backgroundImage: 'radial-gradient(#94a3b8 1.1px, transparent 1.1px)', backgroundSize: '20px 20px' }} />
        {/* mini builder top bar */}
        <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 bg-white/90 dark:bg-slate-800/90 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1 shadow-sm">
            <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">Appointment booking</span>
            <span className={`text-[8.5px] font-bold uppercase px-1.5 py-0.5 rounded-full ${s.phase === 'run' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300'}`}>
                {s.phase === 'run' ? '● Live' : 'Draft'}
            </span>
        </div>
        <motion.div
            className="absolute top-0 left-0"
            style={{ width: 1000, height: 400, transformOrigin: '0 0' }}
            initial={false}
            animate={{ x: s.cam.x, y: s.cam.y + 20, scale: s.cam.s }}
            transition={{ duration: 0.9, ease: [0.4, 0, 0.2, 1] }}
        >
            <svg className="absolute inset-0 overflow-visible pointer-events-none" width="1000" height="400">
                <defs>
                    <marker id="fb-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="#6366f1" />
                    </marker>
                </defs>
                {EDGES.map((e) => (
                    <motion.path
                        key={e.to}
                        d={edgePath(e)}
                        fill="none"
                        stroke="#6366f1"
                        strokeWidth="2"
                        strokeDasharray="6 4"
                        markerEnd="url(#fb-arrow)"
                        initial={false}
                        animate={{ pathLength: NODE_INDEX[e.to] < s.nodes ? 1 : 0, opacity: NODE_INDEX[e.to] < s.nodes ? 1 : 0 }}
                        transition={{ duration: 0.5 }}
                    />
                ))}
            </svg>
            {NODES.map((n, i) => <NodeCard key={n.id} n={n} visible={i < s.nodes} active={s.active === n.id && s.phase === 'run'} />)}
        </motion.div>
    </div>
);

const Chat = ({ msgs }) => (
    <>
        {CHAT.slice(0, msgs).map((m, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="flex flex-col">
                <ChatBubble from={m.from} buttons={m.buttons} highlight={m.buttons && msgs > i + 1 ? m.choice : undefined}>
                    {m.text}
                </ChatBubble>
            </motion.div>
        ))}
    </>
);

const FlowBotVisual = ({ compact = false }) => {
    const reduced = useReducedMotion();
    const steps = compact ? COMPACT_STEPS : FULL_STEPS;
    const [s, setS] = useState(reduced ? FINAL : compact ? RUN_READY : BASE);
    const [paused, setPaused] = useState(false);
    const idx = useRef(0);
    const wrapRef = useRef(null);
    const [scale, setScale] = useState(1);
    const stageW = compact ? COMPACT_W : STAGE_W;
    const stageH = compact ? PHONE_H + 10 : STAGE_H;

    // Fit the fixed-size stage to the available width.
    useEffect(() => {
        const el = wrapRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / stageW)));
        ro.observe(el);
        return () => ro.disconnect();
    }, [stageW]);

    // Timeline runner. Pausing stops the timer; resuming continues from the next step.
    useEffect(() => {
        if (reduced || paused) return undefined;
        let timer;
        const next = () => {
            const step = steps[idx.current];
            timer = setTimeout(() => {
                setS((prev) => ({ ...prev, ...step.p }));
                idx.current = (idx.current + 1) % steps.length;
                next();
            }, step.d);
        };
        next();
        return () => clearTimeout(timer);
    }, [paused, reduced, steps]);

    const activeNode = s.active ? byId(s.active) : null;

    return (
        <div className="w-full max-w-[520px] mx-auto">
            <div ref={wrapRef} className="w-full" style={{ height: stageH * scale }}>
                <div className={`relative ${compact ? 'mx-auto' : ''}`} style={{ width: stageW, height: stageH, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
                    {!compact && <Canvas s={s} />}

                    {/* Phone slides in over the canvas */}
                    <motion.div
                        className="absolute"
                        style={compact ? { left: 0, top: 5 } : { left: STAGE_W - PHONE_W - 4, top: (STAGE_H - PHONE_H) / 2 }}
                        initial={false}
                        animate={{ x: s.phone ? 0 : 260, opacity: s.phone ? 1 : 0 }}
                        transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                    >
                        <PhoneFrame width={compact ? COMPACT_W : PHONE_W} height={PHONE_H}>
                            <Chat msgs={s.msgs} />
                        </PhoneFrame>
                    </motion.div>

                    {/* End-of-journey chip */}
                    <motion.div
                        initial={false}
                        animate={{ opacity: s.chip ? 1 : 0, y: s.chip ? 0 : 10 }}
                        className={`absolute z-20 flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-500/30 rounded-full shadow-lg px-3 py-1.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300 ${compact ? 'left-1/2 -translate-x-1/2 bottom-14 whitespace-nowrap' : 'left-3 bottom-3'}`}
                    >
                        <BellRing className="w-3.5 h-3.5" /> Lead saved · team notified
                    </motion.div>
                </div>
            </div>

            {/* Caption: phase + control */}
            <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                    {!compact && (
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border transition-colors ${s.phase === 'build' ? 'bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-500/15 dark:border-indigo-500/30 dark:text-indigo-300' : 'border-slate-200 dark:border-white/10 text-slate-400'}`}>
                            <Wrench className="w-3 h-3" /> 1 · You build it
                        </span>
                    )}
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border transition-colors ${s.phase === 'run' ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300' : 'border-slate-200 dark:border-white/10 text-slate-400'}`}>
                        <MessageCircle className="w-3 h-3" /> {compact ? 'What your customer sees' : '2 · Customers chat 24/7'}
                    </span>
                </div>
                {!reduced && (
                    <button
                        type="button"
                        onClick={() => setPaused((p) => !p)}
                        aria-label={paused ? 'Play animation' : 'Pause animation'}
                        className="w-7 h-7 rounded-full border border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center"
                    >
                        {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    </button>
                )}
            </div>
            {compact && activeNode && (
                <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                    Runs block: <span className="font-semibold text-slate-700 dark:text-slate-200">{activeNode.icon} {activeNode.title}</span>
                </div>
            )}
        </div>
    );
};

export default FlowBotVisual;
