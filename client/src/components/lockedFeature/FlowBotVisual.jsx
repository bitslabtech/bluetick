import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Calendar, Check, List, MessageSquare, MousePointerClick, Pause, Play, TextCursorInput, Zap } from 'lucide-react';
import PhoneFrame, { ChatBubble, ChatRow, DateChip } from './PhoneFrame';

/**
 * Locked-feature visual for FlowBot Builder. One short salon-booking flow, shown twice:
 *  1) in the builder, where blocks are dragged from the block list, joined up and published;
 *  2) on a customer's phone, where the same flow runs. Each connecting line fills in green as the chat
 *     reaches the next block, and that block's header turns green while it is running.
 *
 * Desktop is a fixed STAGE_W x STAGE_H in px on every screen; `compact` is the phone layout. Block names,
 * icons and colours come from FlowSidebar.jsx, and "Wait for Date" really does save to booking_date.
 */

export const STAGE_W = 600;
const STAGE_H = 492;
const PHONE_W = 234;
const RUN_W = STAGE_W - PHONE_W - 14; // builder window once the phone is next to it

const CARD_W = 144;
const COL = [18, 188];
const ROW = [70, 300];
const HEAD_H = 38;
const HEAD_Y = HEAD_H / 2;

const VISIT_DATE = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return [d.getDate(), d.getMonth() + 1, d.getFullYear()].map((n) => String(n).padStart(2, '0')).join('/');
})();
const OPTIONS = ['Haircut', 'Facial'];

const NODES = [
    { title: 'Trigger', icon: Zap, tint: '#6366f1', x: COL[0], y: ROW[0], h: 108, brief: 'Customer sends “Hi”' },
    { title: 'Buttons', icon: MousePointerClick, tint: '#a855f7', x: COL[1], y: ROW[0], h: 160, brief: 'Haircut or facial?' },
    { title: 'Wait for Date', icon: Calendar, tint: '#2563eb', x: COL[0], y: ROW[1], h: 134, brief: 'Which day suits you?' },
    { title: 'Send Message', icon: MessageSquare, tint: '#3b82f6', x: COL[1], y: ROW[1], h: 134, brief: 'You’re booked' },
];
const OPTION_Y = [90, 122]; // top of each reply button inside the Buttons block
const OPTION_H = 27;

// Lines between blocks. A line leaves on the right and enters on the left, as in the builder.
const optionY = (i) => ROW[0] + OPTION_Y[i] + OPTION_H / 2;
const right = (c) => COL[c] + CARD_W;
const LINES = [
    `M ${right(0)} ${ROW[0] + HEAD_Y} H ${COL[1]}`,
    // From "Haircut": out to the right, down between the rows, across, and into the block below on the left
    (() => {
        const a = optionY(0), mid = (ROW[0] + 160 + ROW[1]) / 2, b = ROW[1] + HEAD_Y, r = 7, xr = right(1) + 11, xl = 8;
        return `M ${right(1)} ${a} H ${xr - r} Q ${xr} ${a} ${xr} ${a + r} V ${mid - r} Q ${xr} ${mid} ${xr - r} ${mid} H ${xl + r} Q ${xl} ${mid} ${xl} ${mid + r} V ${b - r} Q ${xl} ${b} ${xl + r} ${b} H ${COL[0]}`;
    })(),
    `M ${right(0)} ${ROW[1] + HEAD_Y} H ${COL[1]}`,
];
const FACIAL_LINE = `M ${right(1)} ${optionY(1)} H ${right(1) + 11}`;

const CHAT = [
    { from: 'user', text: 'Hi' },
    { from: 'bot', text: 'Hi, welcome to Glow Salon 👋\nWould you like a haircut or a facial?', buttons: OPTIONS },
    { from: 'user', text: 'Haircut' },
    { from: 'bot', text: 'Which day suits you?\nReply as DD/MM/YYYY' },
    { from: 'user', text: VISIT_DATE },
    { from: 'bot', text: `You’re booked ✅\nSee you on ${VISIT_DATE}.` },
];

/* ---------------------------------------------------------------- timeline */

const PALETTE_X = 372;
const PALETTE = [
    { group: 'Messaging', top: 118, items: [{ title: 'Send Message', icon: MessageSquare, tint: '#3b82f6' }, { title: 'Buttons', icon: MousePointerClick, tint: '#a855f7' }, { title: 'Interactive List', icon: List, tint: '#6366f1' }] },
    { group: 'Data collection', top: 290, items: [{ title: 'Wait for Text', icon: TextCursorInput, tint: '#06b6d4' }, { title: 'Wait for Date', icon: Calendar, tint: '#2563eb' }] },
];
const ITEM_H = 40;
const itemTop = (g, i) => PALETTE[g].top + 24 + i * (ITEM_H + 6);
// Where each block comes from in the block list
const SOURCE = [null, { x: PALETTE_X + 14, y: itemTop(0, 1) }, { x: PALETTE_X + 14, y: itemTop(1, 1) }, { x: PALETTE_X + 14, y: itemTop(0, 0) }];
const GRIP = { x: 62, y: 20 }; // where on the block the pointer holds it
const pick = (i) => ({ x: SOURCE[i].x + GRIP.x, y: SOURCE[i].y + GRIP.y });
const place = (i) => ({ x: NODES[i].x + GRIP.x, y: NODES[i].y + GRIP.y });
const PUBLISH_AT = { x: STAGE_W - 44, y: 26 };
const REST_AT = { x: 330, y: 420 };

const START = { placed: 1, pointer: REST_AT, live: false, phone: false, active: -1, msgs: 0, typing: false, draft: '', pressed: false };

// Each step waits `d` ms and then applies `p`
const STEPS = [
    { d: 700, p: { pointer: pick(1) } },
    { d: 800, p: { pointer: place(1), placed: 2 } },
    { d: 950, p: { pointer: pick(2) } },
    { d: 750, p: { pointer: place(2), placed: 3 } },
    { d: 950, p: { pointer: pick(3) } },
    { d: 750, p: { pointer: place(3), placed: 4 } },
    { d: 1000, p: { pointer: PUBLISH_AT } },
    { d: 750, p: { live: true } },
    { d: 900, p: { phone: true, pointer: null } },
    { d: 1100, p: { draft: 'Hi' } },
    { d: 700, p: { draft: '', msgs: 1, active: 0 } },
    { d: 1000, p: { active: 1, typing: true } },
    { d: 1100, p: { typing: false, msgs: 2 } },
    { d: 1700, p: { pressed: true } },
    { d: 380, p: { pressed: false, msgs: 3 } },
    { d: 800, p: { active: 2, typing: true } },
    { d: 1300, p: { typing: false, msgs: 4 } },
    { d: 1000, p: { draft: VISIT_DATE } },
    { d: 1350, p: { draft: '', msgs: 5 } },
    { d: 900, p: { active: 3, typing: true } },
    { d: 1100, p: { typing: false, msgs: 6 } },
    { d: 1500, p: { active: 4 } },
    { d: 3000, p: {} }, // hold the finished chat, then start again
];
const RUN_AT = STEPS.findIndex((x) => x.p.phone);
// STATES[i] = what is on screen while waiting for step i
const STATES = STEPS.reduce((all, x) => [...all, { ...all[all.length - 1], ...x.p }], [START]);
const CLOCK = STEPS.reduce((all, x) => [...all, all[all.length - 1] + x.d], [0]);
const PHASES = [
    { label: 'Build the flow', from: 0, to: RUN_AT + 1 },
    { label: 'Customer’s chat', from: RUN_AT + 1, to: STEPS.length },
];

/* ------------------------------------------------------------------ blocks */

const GREEN = '#059669';
const EASE = [0.32, 0.72, 0, 1];
// The line fills first, then the block it reaches turns green
const LINE_S = 0.5;

const statusOf = (i, s) => {
    if (!s.phone) return 'idle';
    if (i === s.active) return 'active';
    return i < s.active ? 'done' : 'waiting';
};

const IconTile = ({ node, status, size = 22 }) => {
    const NodeIcon = node.icon;
    const active = status === 'active';
    const done = status === 'done';
    const layer = 'absolute inset-0 flex items-center justify-center transition-opacity duration-300';
    return (
        <span
            className="relative shrink-0 transition-colors duration-300"
            style={{ width: size, height: size, borderRadius: size * 0.28, background: active ? 'rgba(255,255,255,.2)' : done ? `${GREEN}1f` : `${node.tint}1a`, color: active ? '#fff' : node.tint }}
        >
            <span className={layer} style={{ opacity: done ? 0 : 1 }}><NodeIcon size={size * 0.6} strokeWidth={2.2} /></span>
            <span className={`${layer} text-emerald-600 dark:text-emerald-400`} style={{ opacity: done ? 1 : 0 }}><Check size={size * 0.62} strokeWidth={3} /></span>
        </span>
    );
};

const ReplyOption = ({ label, chosen, className = '', style }) => (
    <span
        className={`rounded-[7px] border flex items-center px-[9px] text-[11.5px] font-medium transition-colors duration-300 ${className} ${
            chosen
                ? 'bg-emerald-50 border-emerald-600/60 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-400/50 dark:text-emerald-200'
                : 'bg-white border-slate-200 text-slate-700 dark:bg-white/5 dark:border-white/10 dark:text-slate-200'
        }`}
        style={style}
    >
        {label}
    </span>
);

// What each block is set up to do
const CardBody = ({ i, s }) => {
    const text = 'text-[11.5px] leading-[16px] text-slate-600 dark:text-slate-300';
    const field = 'h-[27px] rounded-[7px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-[9px] flex items-center text-[11.5px] font-medium';
    if (i === 0) {
        return <><div className={text}>Customer sends</div><div className={`mt-[6px] ${field} text-slate-800 dark:text-slate-100`}>Hi</div></>;
    }
    if (i === 1) {
        return (
            <>
                <div className={text}>Would you like a haircut or a facial?</div>
                {OPTIONS.map((o, k) => (
                    <ReplyOption key={o} label={o} chosen={k === 0 && s.phone && s.msgs >= 3} className="absolute left-[10px] right-[10px]" style={{ top: OPTION_Y[k] - 1, height: OPTION_H }} />
                ))}
            </>
        );
    }
    if (i === 2) {
        const saved = s.phone && s.msgs >= 5;
        return (
            <>
                <div className={text}>Which day suits you?</div>
                <div className="mt-[10px] text-[11px] leading-[14px] text-slate-500 dark:text-slate-400">Save as booking_date</div>
                <div className={`mt-[4px] relative ${field} transition-colors duration-300`}>
                    <span className="text-slate-400 dark:text-slate-500 transition-opacity duration-300" style={{ opacity: saved ? 0 : 1 }}>DD/MM/YYYY</span>
                    <span className="absolute left-[9px] text-emerald-700 dark:text-emerald-300 transition-opacity duration-300" style={{ opacity: saved ? 1 : 0 }}>{VISIT_DATE}</span>
                </div>
            </>
        );
    }
    return (
        <>
            <div className={text}>You’re booked. See you on</div>
            <span className="inline-block mt-[6px] h-[21px] px-[7px] rounded-[5px] bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[11px] leading-[21px] font-medium">booking_date</span>
        </>
    );
};

const cardShell = 'bg-white dark:bg-[#1d2b38] border';
// The ring sits just outside the border, so nothing changes size when a block lights up
const cardStyle = (active) => ({
    borderColor: active ? GREEN : undefined,
    boxShadow: active ? `0 0 0 1px ${GREEN}, 0 0 0 5px ${GREEN}24, 0 10px 20px -8px ${GREEN}59` : '0 0 0 0 transparent, 0 0 0 0 transparent, 0 1px 2px rgba(15,23,42,.07)',
    transition: 'box-shadow .4s ease, border-color .3s ease',
});
const litDelay = (i, active) => (active && i > 0 ? `${LINE_S * 0.8}s` : '0s');

const Handle = ({ side, top, lit }) => (
    <span
        className="absolute w-[9px] h-[9px] rounded-full border-2 border-white dark:border-[#1d2b38] transition-colors duration-300"
        style={{ [side]: -5.5, top: top - 5.5, background: lit ? GREEN : '#94a3b8' }}
    />
);

const FlowCard = ({ i, s }) => {
    const n = NODES[i];
    const status = statusOf(i, s);
    const active = status === 'active';
    const placed = i < s.placed;
    const reached = s.phone && s.active >= i;
    const left = s.phone && s.active > i;
    const src = SOURCE[i];

    return (
        <motion.div
            className="absolute"
            style={{ left: n.x, top: n.y, width: CARD_W, height: n.h }}
            initial={false}
            animate={placed ? { x: 0, y: 0, opacity: 1 } : { x: src.x - n.x, y: src.y - n.y, opacity: 0 }}
            transition={placed ? { duration: 0.6, ease: EASE, opacity: { duration: 0.12 } } : { duration: 0, delay: 0.3, opacity: { duration: 0.25 } }}
        >
            <div
                className={`relative w-full h-full rounded-[11px] border-slate-200 dark:border-white/12 ${cardShell}`}
                style={{ ...cardStyle(active), transitionDelay: litDelay(i, active) }}
            >
                <div
                    className={`flex items-center gap-[7px] px-[9px] rounded-t-[10px] border-b transition-colors duration-300 ${active ? 'border-transparent' : 'border-slate-100 dark:border-white/8'}`}
                    style={{ height: HEAD_H - 1, background: active ? GREEN : 'transparent', transitionDelay: litDelay(i, active) }}
                >
                    <IconTile node={n} status={status} />
                    <span className={`text-[12.5px] font-semibold whitespace-nowrap transition-colors duration-300 ${active ? 'text-white' : status === 'waiting' ? 'text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-white'}`} style={{ transitionDelay: litDelay(i, active) }}>{n.title}</span>
                </div>
                <div className="px-[10px] pt-[9px] transition-opacity duration-300" style={{ opacity: status === 'waiting' ? 0.55 : 1 }}><CardBody i={i} s={s} /></div>

                {i > 0 && <Handle side="left" top={HEAD_Y} lit={reached} />}
                {i === 1 && OPTION_Y.map((y, k) => <Handle key={y} side="right" top={y + OPTION_H / 2} lit={left && k === 0} />)}
                {(i === 0 || i === 2) && <Handle side="right" top={HEAD_Y} lit={left} />}
            </div>
        </motion.div>
    );
};

const Line = ({ d, shown, filled, fill = LINE_S }) => (
    <g fill="none" strokeLinecap="round">
        <motion.path d={d} className="stroke-slate-300 dark:stroke-slate-600" strokeWidth="1.75" initial={false} animate={{ pathLength: shown ? 1 : 0, opacity: shown ? 1 : 0 }} transition={shown ? { duration: 0.35, delay: 0.55 } : { duration: 0.2 }} />
        <motion.path d={d} stroke={GREEN} strokeWidth="2.5" initial={false} animate={{ pathLength: filled ? 1 : 0, opacity: filled ? 1 : 0 }} transition={filled ? { duration: fill, ease: [0.45, 0, 0.3, 1], opacity: { duration: 0.05 } } : { duration: 0, delay: 0.3, opacity: { duration: 0.25 } }} />
    </g>
);

const dots = { backgroundImage: 'radial-gradient(rgba(100,116,139,.28) 1px, transparent 1.2px)', backgroundSize: '18px 18px' };
const windowShell = 'bg-[#f8fafc] dark:bg-[#141f29] border border-slate-200 dark:border-white/10';

const Toolbar = ({ live }) => (
    <div className="absolute inset-x-0 top-0 h-[46px] px-[16px] flex items-center justify-between bg-white dark:bg-[#1a2733] border-b border-slate-200 dark:border-white/10 z-[2]">
        <span className="flex items-center gap-[9px] whitespace-nowrap">
            <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white">Salon booking</span>
            <span className="flex items-center gap-[5px] text-[12px] text-slate-500 dark:text-slate-400">
                <span className="w-[7px] h-[7px] rounded-full transition-colors duration-300" style={{ background: live ? '#10b981' : '#cbd5e1' }} />
                {live ? 'Live' : 'Draft'}
            </span>
        </span>
        <span
            className={`h-[28px] px-[12px] rounded-[7px] text-[12px] leading-[28px] font-semibold transition-all duration-300 ${live ? 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300' : 'bg-indigo-600 text-white'}`}
        >
            {live ? 'Published' : 'Publish'}
        </span>
    </div>
);

/* --------------------------------------------------------------- the phone */

const CustomerPhone = ({ s, width, height }) => (
    <PhoneFrame width={width} height={height} typing={s.typing} draft={s.draft}>
        <ChatRow open><DateChip>Today</DateChip></ChatRow>
        {CHAT.map((m, i) => (
            <ChatRow key={i} open={i < s.msgs}>
                <ChatBubble from={m.from} buttons={m.buttons} pressed={m.buttons && s.pressed ? 0 : undefined} read={s.typing || s.msgs > i + 1}>{m.text}</ChatBubble>
            </ChatRow>
        ))}
    </PhoneFrame>
);

/* ----------------------------------------------------------------- desktop */

const BlockList = ({ hidden }) => (
    <motion.div
        className="absolute bottom-0 bg-white dark:bg-[#1a2733] border-l border-slate-200 dark:border-white/10"
        style={{ left: PALETTE_X, top: 46, width: STAGE_W - PALETTE_X }}
        initial={false}
        animate={{ opacity: hidden ? 0 : 1 }}
        transition={{ duration: 0.25 }}
    >
        <div className="px-[14px] pt-[14px]">
            <div className="text-[13.5px] font-semibold text-slate-900 dark:text-white">Blocks</div>
            <div className="text-[12px] text-slate-500 dark:text-slate-400 mt-[2px]">Drag and drop to build flow</div>
        </div>
        {PALETTE.map((g, gi) => (
            <React.Fragment key={g.group}>
                <div className="absolute left-[14px] text-[12px] font-medium text-slate-500 dark:text-slate-400" style={{ top: g.top - 46 }}>{g.group}</div>
                {g.items.map((it, k) => {
                    const ItemIcon = it.icon;
                    return (
                        <div key={it.title} className="absolute left-[14px] right-[14px] rounded-[9px] border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 flex items-center gap-[9px] px-[9px] text-[12.5px] font-medium text-slate-800 dark:text-slate-100" style={{ top: itemTop(gi, k) - 46, height: ITEM_H }}>
                            <span className="w-[24px] h-[24px] rounded-[7px] flex items-center justify-center" style={{ background: `${it.tint}1a`, color: it.tint }}><ItemIcon size={14} strokeWidth={2.2} /></span>
                            {it.title}
                        </div>
                    );
                })}
            </React.Fragment>
        ))}
    </motion.div>
);

const Pointer = ({ at, down }) => (
    <motion.div
        className="absolute left-0 top-0 z-20 pointer-events-none"
        initial={false}
        animate={at ? { x: at.x, y: at.y, opacity: 1 } : { opacity: 0 }}
        transition={{ duration: 0.6, ease: EASE, opacity: { duration: 0.2 } }}
    >
        <svg width="20" height="22" viewBox="0 0 20 22" style={{ filter: 'drop-shadow(0 1px 1.5px rgba(0,0,0,.35))', transform: `scale(${down ? 0.86 : 1})`, transformOrigin: '2px 2px', transition: 'transform .15s' }}>
            <path d="M2 1.500v15.200l3.900-3.600 2.500 5.900 2.900-1.200-2.500-5.800h5.300z" fill="#111" stroke="#fff" strokeWidth="1.400" strokeLinejoin="round" />
        </svg>
    </motion.div>
);

const DesktopStage = ({ s }) => (
    <div className="relative" style={{ width: STAGE_W, height: STAGE_H }}>
        <motion.div
            className={`absolute left-0 top-0 rounded-[14px] overflow-hidden ${windowShell}`}
            style={{ height: STAGE_H, boxShadow: '0 1px 2px rgba(15,23,42,.05), 0 14px 32px -18px rgba(15,23,42,.22)' }}
            initial={false}
            animate={{ width: s.phone ? RUN_W : STAGE_W }}
            transition={{ duration: 0.65, ease: EASE }}
        >
            <div className="absolute inset-0" style={dots} />
            <Toolbar live={s.live} />
            <BlockList hidden={s.phone} />
            {/* -1px: the window's own border */}
            <div className="absolute -left-px -top-px" style={{ width: STAGE_W, height: STAGE_H }}>
                <svg className="absolute inset-0" width={STAGE_W} height={STAGE_H}>
                    <Line d={FACIAL_LINE} shown={s.placed > 2} filled={false} />
                    {LINES.map((d, k) => <Line key={d} d={d} shown={s.placed > k + 1} filled={s.phone && s.active > k} />)}
                </svg>
                {NODES.map((n, i) => <FlowCard key={n.title} i={i} s={s} />)}
            </div>
        </motion.div>

        <motion.div
            className="absolute right-0 top-0"
            initial={false}
            animate={{ x: s.phone ? 0 : 36, opacity: s.phone ? 1 : 0 }}
            transition={s.phone ? { duration: 0.6, delay: 0.22, ease: EASE } : { duration: 0.25 }}
        >
            <CustomerPhone s={s} width={PHONE_W} height={STAGE_H} />
        </motion.div>

        <Pointer at={s.pointer} down={s.live} />
    </div>
);

/* ------------------------------------------------------------------ mobile */

const M_HEIGHTS = [60, 104, 60, 60];
// Spread the blocks evenly over the canvas, keeping the lines between them at a sensible length
const compactSlots = (canvasH) => {
    const cards = M_HEIGHTS.reduce((a, b) => a + b, 0);
    const gap = Math.min(58, (canvasH - cards - 40) / 3);
    let y = (canvasH - cards - gap * 3) / 2;
    return M_HEIGHTS.map((h) => { const slot = { y, h }; y += h + gap; return slot; });
};
// Everything on a phone screen that is not the mock phone: app header, toolbar, step row, tabs
const COMPACT_CHROME = 300;

const CompactCard = ({ i, s, width, slot }) => {
    const n = NODES[i];
    const placed = i < s.placed;
    return (
        <motion.div
            className={`absolute rounded-[12px] border-slate-200 dark:border-white/12 px-[13px] ${cardShell}`}
            style={{ left: 16, width: width - 34, top: slot.y, height: slot.h, boxShadow: '0 1px 2px rgba(15,23,42,.07)' }}
            initial={false}
            animate={placed ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
            transition={placed ? { duration: 0.45, ease: EASE } : { duration: 0.2 }}
        >
            <div className="h-[58px] flex items-center gap-[11px]">
                <IconTile node={n} status="idle" size={32} />
                <div className="min-w-0">
                    <div className="text-[14.5px] leading-[19px] font-semibold text-slate-900 dark:text-white">{n.title}</div>
                    <div className="text-[13px] leading-[18px] text-slate-600 dark:text-slate-300 truncate">{n.brief}</div>
                </div>
            </div>
            {i === 1 && (
                <div className="flex gap-[8px]">
                    {OPTIONS.map((o) => <ReplyOption key={o} label={o} className="flex-1 h-[32px] justify-center text-[13px]" />)}
                </div>
            )}
        </motion.div>
    );
};

const CompactStage = ({ s, width }) => {
    const phoneW = Math.min(width - 40, 272);
    // Slightly shorter on small screens, so more of it is in view. Read once: the browser's address bar
    // changes the window height while scrolling.
    const [screenH] = useState(() => window.innerHeight);
    const phoneH = Math.round(Math.min(phoneW * 1.98, Math.max(phoneW * 1.78, screenH - COMPACT_CHROME)));
    const canvasH = phoneH + 36;
    const slots = compactSlots(canvasH);
    const now = s.phone ? Math.max(0, Math.min(s.active, 3)) : s.placed - 1;
    const tile = width < 300 ? 36 : 40;

    return (
        <div className={`relative rounded-[16px] overflow-hidden ${windowShell}`}>
            <div className="relative h-[46px]"><Toolbar live={s.live} /></div>

            {/* The flow in one row: shows which block the chat has reached */}
            <div className="relative z-[2] bg-white dark:bg-[#1a2733] border-b border-slate-200 dark:border-white/10 px-[16px] pt-[14px] pb-[12px]">
                <div className="flex items-center">
                    {NODES.map((n, i) => {
                        const status = statusOf(i, s);
                        const active = status === 'active';
                        const NodeIcon = n.icon;
                        const built = i < s.placed;
                        return (
                            <React.Fragment key={n.title}>
                                {i > 0 && (
                                    <span className="relative flex-1 h-[2px] mx-[6px] rounded-full bg-slate-200 dark:bg-white/12 overflow-hidden">
                                        <span className="absolute inset-0" style={{ background: GREEN, transform: `scaleX(${s.phone && s.active >= i ? 1 : 0})`, transformOrigin: '0 0', transition: `transform ${LINE_S}s cubic-bezier(.45,0,.3,1)` }} />
                                    </span>
                                )}
                                <span
                                    className="relative shrink-0 flex items-center justify-center"
                                    style={{
                                        width: tile, height: tile, borderRadius: 11,
                                        color: active ? '#fff' : status === 'done' ? GREEN : built ? n.tint : '#94a3b8',
                                        background: active ? GREEN : status === 'done' ? `${GREEN}1f` : built ? `${n.tint}1a` : 'rgba(148,163,184,.14)',
                                        boxShadow: active ? `0 0 0 4px ${GREEN}2e` : '0 0 0 0 transparent',
                                        transition: `background-color .3s, color .3s, box-shadow .4s`,
                                        transitionDelay: litDelay(i, active),
                                    }}
                                >
                                    <span className="absolute transition-opacity duration-300" style={{ opacity: status === 'done' ? 0 : 1 }}><NodeIcon size={19} strokeWidth={2} /></span>
                                    <span className="absolute transition-opacity duration-300" style={{ opacity: status === 'done' ? 1 : 0 }}><Check size={19} strokeWidth={2.6} /></span>
                                </span>
                            </React.Fragment>
                        );
                    })}
                </div>
                <div className="relative mt-[11px] h-[19px] text-[13.5px] leading-[19px]">
                    {NODES.map((n, i) => (
                        <span key={n.title} className="absolute inset-0 truncate text-slate-600 dark:text-slate-300 transition-opacity duration-300" style={{ opacity: i === now ? 1 : 0 }}>
                            <span className="font-semibold text-slate-900 dark:text-white">{n.title}</span>&nbsp; {n.brief}
                        </span>
                    ))}
                </div>
            </div>

            <div className="relative overflow-hidden" style={{ height: canvasH, ...dots }}>
                <motion.div className="absolute inset-0" initial={false} animate={{ opacity: s.phone ? 0 : 1 }} transition={{ duration: 0.3 }}>
                    <svg className="absolute inset-0 w-full h-full">
                        {slots.slice(1).map((m, k) => <Line key={m.y} d={`M ${width / 2} ${slots[k].y + slots[k].h} V ${m.y}`} shown={s.placed > k + 1} filled={false} />)}
                    </svg>
                    {NODES.map((n, i) => <CompactCard key={n.title} i={i} s={s} width={width} slot={slots[i]} />)}
                </motion.div>
                <motion.div
                    className="absolute inset-x-0 top-[16px] flex justify-center"
                    initial={false}
                    animate={{ y: s.phone ? 0 : 48, opacity: s.phone ? 1 : 0 }}
                    transition={s.phone ? { duration: 0.6, delay: 0.12, ease: EASE } : { duration: 0.25 }}
                >
                    <CustomerPhone s={s} width={phoneW} height={phoneH} />
                </motion.div>
            </div>
        </div>
    );
};

/* ---------------------------------------------------------------- controls */

const PhaseTab = ({ phase, pos, paused, onClick }) => {
    const on = pos.i >= phase.from && pos.i < phase.to;
    const at = (i) => (CLOCK[i] - CLOCK[phase.from]) / (CLOCK[phase.to] - CLOCK[phase.from]);
    const passed = pos.i >= phase.to;
    return (
        <button type="button" onClick={onClick} aria-pressed={on} className="group flex-1 min-w-0 text-left py-[6px]">
            <span className="relative block h-[3px] rounded-full bg-slate-200 dark:bg-white/12 overflow-hidden">
                <motion.span
                    key={`${pos.run}-${on}`}
                    className="absolute inset-0 rounded-full bg-slate-800 dark:bg-slate-200"
                    style={{ transformOrigin: '0 0' }}
                    initial={{ scaleX: on ? at(pos.i) : passed ? 1 : 0 }}
                    animate={{ scaleX: on ? at(paused ? pos.i : pos.i + 1) : passed ? 1 : 0 }}
                    transition={{ duration: on && !paused ? STEPS[pos.i].d / 1000 : 0.2, ease: 'linear' }}
                />
            </span>
            <span className={`block mt-[8px] text-[13px] leading-[18px] font-medium whitespace-nowrap transition-colors duration-300 ${on ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200'}`}>{phase.label}</span>
        </button>
    );
};

/** `width` is only used by the compact layout: the px available to it. */
const FlowBotVisual = ({ compact = false, width = 340 }) => {
    const reduced = useReducedMotion();
    // i = the step being waited for; run changes on every restart or jump, so the progress bars start afresh
    const [pos, setPos] = useState(() => ({ i: reduced ? STEPS.length - 1 : 0, run: 0 }));
    const [paused, setPaused] = useState(false);
    const s = STATES[pos.i];
    const still = reduced || paused;

    useEffect(() => {
        if (still) return undefined;
        const t = setTimeout(() => setPos(({ i, run }) => (i + 1 < STEPS.length ? { i: i + 1, run } : { i: 0, run: run + 1 })), STEPS[pos.i].d);
        return () => clearTimeout(t);
    }, [pos, still]);

    // With reduced motion the tabs switch between the two finished pictures instead of playing
    const jump = (k) => {
        setPaused(false);
        setPos(({ run }) => ({ i: reduced ? PHASES[k].to - 1 : PHASES[k].from, run: run + 1 }));
    };

    return (
        <div
            role="group"
            aria-label="Example FlowBot. A customer sends Hi, picks a haircut, gives a date and gets a booking confirmation, all answered by the flow."
            style={{ '--spacing': '4px', width: compact ? '100%' : STAGE_W }}
        >
            <div aria-hidden="true">{compact ? <CompactStage s={s} width={width} /> : <DesktopStage s={s} />}</div>
            <div className="mt-[14px] flex items-start gap-[14px]">
                {PHASES.map((p, k) => <PhaseTab key={p.label} phase={p} pos={pos} paused={still} onClick={() => jump(k)} />)}
                {!reduced && (
                    <button
                        type="button"
                        onClick={() => setPaused((p) => !p)}
                        aria-label={paused ? 'Play animation' : 'Pause animation'}
                        className={`${compact ? 'w-[44px] h-[44px] -mr-[8px]' : 'w-[34px] h-[34px]'} shrink-0 rounded-[9px] text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/10 hover:text-slate-800 dark:hover:text-white flex items-center justify-center transition-colors`}
                    >
                        {paused ? <Play size={17} /> : <Pause size={17} />}
                    </button>
                )}
            </div>
        </div>
    );
};

export default FlowBotVisual;
