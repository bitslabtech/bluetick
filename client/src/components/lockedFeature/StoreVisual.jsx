import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Boxes, Check, ClipboardList, ExternalLink, Link as LinkIcon, Save, ScanBarcode } from 'lucide-react';
import { StorePhone } from './StoreScreens';
import { InventoryPanel, ManagerSection, OrdersPanel, PosPanel, StockSum } from './StoreOwnerScreens';
import { FORM_H, PRODUCTS, SECTIONS, STORE_PATH } from './storeSample';
import { EASE, GREEN, PHONE_W, RUN_W, STAGE_H, STAGE_W, makeTimeline, phoneHeight, windowShadow, windowShell } from './shared';
import { Pointer, VisualPlayer } from './visualKit';

/**
 * Locked-feature visual for Online Store. One clothing store and one shirt, from start to end:
 *  1) the owner builds the store next to its live preview;
 *  2) two customers open it, from WhatsApp and from Instagram. Their phones join into one while the shopping is
 *     the same, and part again to show the two ways to pay;
 *  3) the owner gets both orders, ships one, and sells the same shirt at the shop counter from the same stock.
 *
 * Desktop is a fixed STAGE_W x STAGE_H in px on every screen; `compact` is the phone layout.
 */

const HEADER_H = 54;

/* --------------------------------------------------------------- the story */

// Where the pointer goes, in px on the desktop stage
const AT = {
    rest: { x: 250, y: 440 },
    products: { x: 58, y: 136 },
    video: { x: 56, y: 272 },
    promo: { x: 100, y: 368 },
    mode: { x: 84, y: 458 },
    save: { x: STAGE_W - 64, y: 30 },
    ship: { x: 186, y: 246 },
    posShirt: { x: 346, y: 106 },
    posPay: { x: 500, y: 372 },
};

// What a phone shows at first. The preview starts empty and fills up as the store is built.
const PHONE = {
    app: 'store', live: false, items: 0, clip: false, bar: false, scroll: 'top', tap: null,
    page: 'home', video: 0, size: false, added: false, cart: false, promo: '', pay: false, method: false,
    msgs: 0, typing: false, draft: '', time: '6:12',
};
const FULL = { live: true, items: PRODUCTS.length, clip: true, bar: true };

// A = the phone that stays (from Instagram, pays online), B = the second one (from WhatsApp, orders there)
const START = {
    scene: 'build', pointer: AT.rest, press: false, tap: null,
    items: 0, clip: false, promo: 0, mode: 'whatsapp', saved: false, // the store manager
    A: { ...PHONE, who: 'online' },
    B: { ...PHONE, ...FULL, who: 'whatsapp', app: 'chat' },
    half: null, halves: [], // in a split: the half to look at, and the finished ones
    orders: 0, shipped: false, stock: 12, sum: 0, pos: 0, // the owner's side
    lit: null, used: [], note: '',
};

// Each step waits `d` ms and then applies `p`. A and B change only the named things on that phone;
// a press or a tap lasts for one step.
const SCRIPT = [
    // Build the store
    { d: 600, p: { pointer: AT.products } },
    { d: 650, p: { press: true, items: 1 }, A: { items: 1, scroll: 'products' } },
    { d: 300, p: { items: 2 }, A: { items: 2 } },
    { d: 300, p: { items: 3 }, A: { items: 3 } },
    { d: 300, p: { items: 4 }, A: { items: 4 } },
    { d: 1100, p: { pointer: AT.video }, A: { scroll: 'top' } },
    { d: 700, p: { press: true, clip: true }, A: { clip: true } },
    { d: 1100, p: { pointer: AT.promo } },
    { d: 600, p: { press: true, promo: 1 } },
    { d: 900, p: { promo: 2 }, A: { bar: true } },
    { d: 900, p: { pointer: AT.mode } },
    { d: 650, p: { press: true, mode: 'online' } },
    { d: 800, p: { pointer: AT.save } },
    { d: 700, p: { press: true, saved: true } },

    // Two customers, two ways in
    { d: 1300, p: { scene: 'arrive', pointer: null }, A: { live: true, app: 'instagram' } },
    { d: 700, p: { half: 'B' }, B: { msgs: 1 } },
    { d: 1700, B: { tap: 'shopNow' } },
    { d: 320, p: { half: 'A', halves: ['B'] }, B: { app: 'store' } },
    { d: 1100, A: { tap: 'link' } },
    { d: 320, p: { half: null, halves: ['A', 'B'] }, A: { app: 'store' } },

    // The same store for both, so one phone from here
    { d: 1000, p: { scene: 'shop' } },
    { d: 1100, A: { tap: 'clip' } },
    { d: 320, p: { lit: 'videos', note: 'Playing' }, A: { video: 1 } },
    { d: 1900, A: { video: 2 } },
    { d: 1500, A: { tap: 'clipProduct' } },
    { d: 320, p: { lit: 'products', used: ['videos'], note: 'Viewing the shirt' }, A: { video: 0, page: 'product' } },
    { d: 1000, A: { tap: 'size' } },
    { d: 260, A: { size: true } },
    { d: 600, A: { tap: 'add' } },
    { d: 320, p: { note: 'Added to cart' }, A: { added: true, cart: true } },
    { d: 1300, A: { tap: 'checkout' } },
    { d: 320, p: { lit: 'promo', used: ['videos', 'products'], note: 'Entering code' }, A: { cart: false, page: 'checkout', time: '6:17' } },
    { d: 900, A: { promo: 'typing' } },
    { d: 850, A: { promo: 'typed', tap: 'apply' } },
    { d: 320, p: { note: 'Discount applied' }, A: { promo: 'applied' }, B: { page: 'checkout', promo: 'applied', size: true, added: true, time: '6:17' } },
    { d: 1600, p: { lit: 'checkout', used: ['videos', 'products', 'promo'], note: 'Two ways to pay' } },

    // Two ways to pay
    { d: 1100, p: { scene: 'pay', halves: [], lit: null } },
    { d: 900, p: { half: 'B' }, B: { tap: 'place' } },
    { d: 320, B: { page: 'done' } },
    { d: 1100, B: { tap: 'send' } },
    { d: 320, B: { app: 'chat', draft: 'New Order Request', time: '6:18' } },
    { d: 850, B: { tap: 'sendOrder' } },
    { d: 220, B: { draft: '', msgs: 2 } },
    { d: 800, B: { typing: true } },
    { d: 950, B: { typing: false, msgs: 3 } },
    { d: 1700, p: { half: 'A', halves: ['B'] }, A: { tap: 'place' } },
    { d: 320, A: { pay: true, time: '6:18' } },
    { d: 1000, A: { tap: 'upi' } },
    { d: 260, A: { method: true } },
    { d: 700, A: { tap: 'payNow' } },
    { d: 380, A: { pay: false, page: 'done' } },
    { d: 1500, p: { half: null, halves: ['A', 'B'] } },

    // The owner gets both orders and ships one
    { d: 1100, p: { scene: 'orders', used: [] }, A: { app: 'chat', time: '6:19' } },
    { d: 800, p: { orders: 1, lit: 'whatsapp' } },
    { d: 1100, p: { orders: 2, lit: 'online' }, A: { msgs: 1 } },
    { d: 1300, p: { pointer: AT.ship } },
    { d: 650, p: { press: true, tap: 'ship' } },
    { d: 260, p: { shipped: true }, A: { time: '6:40' } },
    { d: 650, A: { msgs: 2 } },

    // One stock for the store and the shop counter
    { d: 2700, p: { scene: 'stock', pointer: null, lit: null, used: ['orders'] } },
    { d: 1000, p: { stock: 10, sum: 1, lit: 'inventory' } },
    { d: 1500, p: { pointer: AT.posShirt, lit: 'pos' } },
    { d: 650, p: { press: true, tap: 'posAdd' } },
    { d: 200, p: { pos: 1 } },
    { d: 900, p: { pointer: AT.posPay } },
    { d: 650, p: { press: true, tap: 'posPay' } },
    { d: 200, p: { pos: 2 } },
    { d: 700, p: { stock: 9, sum: 2, lit: 'inventory', pointer: null } },
    { d: 3400, p: {} }, // hold, then start again
];

let last = START;
const STEPS = SCRIPT.map(({ d, p, A, B }) => {
    const next = { press: false, tap: null, ...p, A: { ...last.A, tap: null, ...A }, B: { ...last.B, tap: null, ...B } };
    last = { ...last, ...next };
    return { d, p: next };
});
const sceneAt = (name) => STEPS.findIndex((x) => x.p.scene === name) + 1;

const TIMELINE = makeTimeline(START, STEPS, [
    { label: 'Build the store', short: 'Build', from: 0, to: sceneAt('arrive') },
    { label: 'Customers buy', short: 'Sell', from: sceneAt('arrive'), to: sceneAt('orders') },
    { label: 'You run it', short: 'Manage', from: sceneAt('orders'), to: STEPS.length },
]);

const statusOf = (id, s) => {
    if (s.scene === 'build') return 'idle';
    if (id === s.lit) return 'active';
    return s.used.includes(id) ? 'done' : 'waiting';
};

const isSplit = (s) => s.scene === 'arrive' || s.scene === 'pay';
const halfTitles = (s) => (s.scene === 'pay' || s.scene === 'shop'
    ? { B: 'Order on WhatsApp', A: 'Pay online' }
    : { B: 'From a WhatsApp offer', A: 'From your Instagram' });

/* ------------------------------------------------------------ shared parts */

const Title = ({ text, status }) => {
    const active = status === 'active';
    const done = status === 'done';
    return (
        <span
            className={`h-[26px] px-[12px] rounded-full inline-flex items-center text-[13px] font-semibold whitespace-nowrap ${active ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}
            style={{ background: active ? GREEN : 'rgba(100,116,139,.13)', transition: 'background-color .3s ease, color .3s ease' }}
        >
            <span className="overflow-hidden text-emerald-600 dark:text-emerald-400" style={{ width: done ? 19 : 0, opacity: done ? 1 : 0, transition: 'width .3s ease, opacity .3s ease' }}><Check size={14} strokeWidth={3.2} /></span>
            {text}
        </span>
    );
};
const halfStatus = (id, s) => (s.half === id ? 'active' : s.halves.includes(id) ? 'done' : 'idle');

const Header = ({ s, compact }) => (
    <div className="absolute inset-x-0 top-0 px-[15px] flex items-center justify-between bg-white dark:bg-[#1a2733] border-b border-slate-200 dark:border-white/10 z-[2]" style={{ height: HEADER_H }}>
        <div className="min-w-0">
            {!compact && <div className="text-[13.5px] leading-[17px] font-semibold text-slate-900 dark:text-white whitespace-nowrap">Online Store</div>}
            <div className={`mt-[2px] h-[21px] flex items-center gap-[6px] text-[12px] font-medium whitespace-nowrap transition-colors duration-300 ${s.saved ? 'text-teal-700 dark:text-teal-300' : 'text-slate-400 dark:text-slate-500'}`}><LinkIcon size={12} strokeWidth={2.4} />{STORE_PATH}</div>
        </div>
        <span className={`h-[30px] px-[12px] rounded-[8px] inline-flex items-center gap-[6px] text-[12px] font-semibold whitespace-nowrap transition-colors duration-300 ${s.saved ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300' : 'bg-[#0079b8] text-white'}`}>
            {s.saved ? (compact || s.scene !== 'build' ? <Check size={14} strokeWidth={2.6} /> : <ExternalLink size={14} />) : <Save size={14} />}{s.saved ? (compact || s.scene !== 'build' ? 'Live' : 'View Live Store') : compact ? 'Save' : 'Save Changes'}
        </span>
    </div>
);

/* ----------------------------------------------------------------- desktop */

const SPLIT_TOP = 36; // room for the titles above two phones
const HALF = STAGE_W / 2;
const HALF_X = (HALF - PHONE_W) / 2;
const RIGHT = STAGE_W - PHONE_W;
const MOVE = 0.7;
const MORPH = `${MOVE}s cubic-bezier(${EASE.join(',')})`;

// The live preview is phone A, a little smaller and centred in the manager's right-hand pane
const PREVIEW_SCALE = 0.84;
const PREVIEW = { x: (RUN_W + STAGE_W) / 2 - PHONE_W / 2, y: HEADER_H / 2, scale: PREVIEW_SCALE };

const placeA = (s) => {
    if (s.scene === 'build') return { ...PREVIEW, opacity: 1 };
    if (isSplit(s)) return { x: HALF + HALF_X, y: SPLIT_TOP, scale: 1, opacity: 1 };
    return { x: s.scene === 'stock' ? RIGHT + 40 : RIGHT, y: 0, scale: 1, opacity: s.scene === 'stock' ? 0 : 1 };
};
// Phone B slides out from under phone A, and back under it. It only fades once it is hidden there.
const placeB = (s) => {
    if (s.scene === 'build') return { x: HALF_X - 24, y: SPLIT_TOP, opacity: 0, fade: '.2s ease' };
    if (isSplit(s)) return { x: HALF_X, y: SPLIT_TOP, opacity: 1, fade: s.scene === 'pay' ? '0s' : '.45s ease' };
    return { x: RIGHT, y: 0, opacity: 0, fade: `.1s ease ${MOVE}s` };
};

const Pane = ({ on, title, left, width, height = STAGE_H, from = -26, delay = 0, children }) => (
    <motion.div
        className={`absolute top-0 rounded-[14px] overflow-hidden ${windowShell}`}
        style={{ left, width, height, boxShadow: windowShadow }}
        initial={false}
        animate={{ opacity: on ? 1 : 0, x: on ? 0 : from, visibility: on ? 'visible' : 'hidden' }}
        transition={on ? { duration: 0.5, delay, ease: EASE, visibility: { duration: 0 } } : { duration: 0.28, visibility: { delay: 0.28, duration: 0 } }}
    >
        <div className="px-[15px] flex items-center bg-white dark:bg-[#1a2733] border-b border-slate-200 dark:border-white/10 text-[13.5px] font-semibold text-slate-900 dark:text-white" style={{ height: 48 }}>{title}</div>
        {children}
    </motion.div>
);

const DesktopStage = ({ s }) => {
    const split = isSplit(s);
    const manager = s.scene === 'build' || s.scene === 'shop';
    const phoneH = split ? STAGE_H - SPLIT_TOP : STAGE_H;
    const titles = halfTitles(s);
    const { fade, opacity, ...b } = placeB(s);
    const GAP = 14;
    const paneW = (STAGE_W - GAP) / 2;
    const paneH = STAGE_H - 42;
    return (
        <div className="relative" style={{ width: STAGE_W, height: STAGE_H }}>
            <motion.div
                className={`absolute left-0 top-0 rounded-[14px] overflow-hidden ${windowShell}`}
                style={{ height: STAGE_H, boxShadow: windowShadow }}
                initial={false}
                animate={{ width: s.scene === 'build' ? STAGE_W : RUN_W, opacity: manager ? 1 : 0, x: manager ? 0 : -26 }}
                transition={{ duration: 0.65, ease: EASE, opacity: { duration: manager ? 0.45 : 0.28, delay: s.scene === 'shop' ? 0.22 : 0 } }}
            >
                <Header s={s} />
                <div className="absolute left-0" style={{ top: HEADER_H, width: RUN_W - 2, height: FORM_H }}>
                    {SECTIONS.map((sec) => <ManagerSection key={sec.id} sec={sec} s={s} status={statusOf(sec.id, s)} />)}
                </div>
                <div className="absolute bottom-0 bg-slate-100/80 dark:bg-black/20 border-l border-slate-200 dark:border-white/10" style={{ left: RUN_W, top: HEADER_H, width: STAGE_W - RUN_W }} />
            </motion.div>

            <Pane on={s.scene === 'orders'} title="Orders" left={0} width={RUN_W} delay={0.2}><OrdersPanel s={s} /></Pane>
            <Pane on={s.scene === 'stock'} title="Inventory" left={0} width={paneW} height={paneH} delay={0.1}><InventoryPanel s={s} /></Pane>
            <Pane on={s.scene === 'stock'} title="POS: shop counter" left={paneW + GAP} width={paneW} height={paneH} from={26} delay={0.18}><PosPanel s={s} /></Pane>
            <div className="absolute inset-x-0 bottom-0 h-[34px] transition-opacity duration-300" style={{ opacity: s.scene === 'stock' ? 1 : 0 }}><StockSum s={s} /></div>

            <div className="absolute inset-x-0 top-0 h-[26px] flex" style={{ opacity: split ? 1 : 0, transition: split ? 'opacity .35s ease .3s' : 'opacity .15s ease' }}>
                {['B', 'A'].map((id) => <div key={id} className="flex-1 text-center"><Title text={titles[id]} status={halfStatus(id, s)} /></div>)}
                <span className="absolute inset-x-0 text-center text-[13px] leading-[26px] text-slate-500 dark:text-slate-400" style={{ opacity: s.scene === 'pay' ? 1 : 0 }}>or</span>
            </div>

            <motion.div className="absolute left-0 top-0 z-[9]" style={{ width: PHONE_W, opacity, transition: `opacity ${fade}` }} initial={false} animate={b} transition={{ duration: MOVE, ease: EASE }}>
                <StorePhone f={s.B} width={PHONE_W} height={phoneH} morph={MORPH} />
            </motion.div>
            <motion.div className="absolute left-0 top-0 z-10" style={{ width: PHONE_W }} initial={false} animate={placeA(s)} transition={{ duration: MOVE, ease: EASE, opacity: { duration: 0.3 } }}>
                <StorePhone f={s.A} width={PHONE_W} height={phoneH} morph={MORPH} />
            </motion.div>

            <Pointer at={s.pointer} down={s.press} />
        </div>
    );
};

/* ------------------------------------------------------------------ mobile */

const RUN_TABS = [
    { id: 'orders', short: 'Orders', icon: ClipboardList, tint: '#4f46e5' },
    { id: 'inventory', short: 'Stock', icon: Boxes, tint: '#0d9488' },
    { id: 'pos', short: 'POS', icon: ScanBarcode, tint: '#d97706' },
];

const TabIcons = ({ tabs, current, s, on }) => (
    <div className="absolute inset-0 px-[16px] pt-[12px] flex justify-around" style={{ opacity: on ? 1 : 0, transition: 'opacity .3s ease' }}>
        {tabs.map((t) => {
            const active = t.id === current;
            const done = !active && s.used.includes(t.id);
            const color = s.scene === 'build' ? t.tint : GREEN;
            return (
                <span key={t.id} className="w-[62px] flex flex-col items-center">
                    <span
                        className="relative w-[40px] h-[40px] rounded-[11px] flex items-center justify-center"
                        style={{
                            color: active ? '#fff' : done ? GREEN : t.tint,
                            background: active ? color : done ? `${GREEN}1f` : `${t.tint}1a`,
                            boxShadow: active ? `0 0 0 4px ${color}2e` : '0 0 0 0 transparent',
                            transition: 'background-color .3s, color .3s, box-shadow .4s',
                        }}
                    >
                        <span className="absolute transition-opacity duration-300" style={{ opacity: done ? 0 : 1 }}>{React.createElement(t.icon, { size: 19, strokeWidth: 2 })}</span>
                        <span className="absolute transition-opacity duration-300" style={{ opacity: done ? 1 : 0 }}><Check size={19} strokeWidth={2.6} /></span>
                    </span>
                    <span className={`mt-[6px] text-[12px] leading-[16px] transition-colors duration-300 ${active ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>{t.short}</span>
                </span>
            );
        })}
    </div>
);

const TITLE_H = 38; // title row of each half
const ORDERS_H = 214;

// In a split, each half is a window onto a full-size phone. This is the part of the phone it looks at.
const lookAt = (f) => {
    if (f.app === 'chat' || f.pay || f.page === 'checkout') return 1;
    if (f.page === 'done') return f.who === 'online' ? 0.3 : 0.62;
    return f.tap === 'link' || f.app === 'instagram' ? 0.12 : 0;
};

const CompactStage = ({ s, width }) => {
    const phoneW = Math.min(width - 40, 272);
    // Read once: the browser's address bar changes the window height while scrolling
    const [screenH] = useState(() => window.innerHeight);
    const phoneH = phoneHeight(phoneW, screenH);
    const canvasH = Math.max(phoneH + 36, FORM_H);
    const peeks = canvasH - FORM_H >= 80; // while building, the phone waits below the form with its top in view
    const roomy = canvasH > 545;
    const half = canvasH / 2;
    const split = isSplit(s);
    const run = s.scene === 'orders' || s.scene === 'stock';
    const titles = halfTitles(s);

    const editing = s.saved ? null : s.promo > 1 ? 'checkout' : s.clip ? 'promo' : s.items > 3 ? 'videos' : 'products';
    const current = s.scene === 'build' ? editing : s.scene === 'orders' ? 'orders' : s.scene === 'pay' ? 'checkout' : s.lit;

    const spot = (id) => {
        if (split) return { top: (id === 'A' ? half : 0) + TITLE_H, height: half - TITLE_H, opacity: 1 };
        if (id === 'B') return { top: 0, height: canvasH, opacity: 0 };
        if (s.scene === 'build') return { top: peeks ? FORM_H - 6 : 48, height: canvasH, opacity: peeks ? 1 : 0 };
        if (s.scene === 'orders') return { top: ORDERS_H, height: canvasH - ORDERS_H, opacity: 1 };
        return { top: 10, height: canvasH - 10, opacity: s.scene === 'stock' ? 0 : 1 };
    };
    const phone = (id) => {
        const f = s[id];
        const box = spot(id);
        const shift = split || s.scene === 'orders' ? -(phoneH - box.height + 10) * (s.scene === 'orders' ? 1 : lookAt(f)) : 0;
        return (
            <motion.div key={id} className="absolute inset-x-0 overflow-hidden" initial={false} animate={box} transition={{ duration: MOVE, ease: EASE, opacity: { duration: 0.3 } }}>
                <motion.div className="absolute top-0" style={{ left: (width - 2 - phoneW) / 2, width: phoneW }} initial={false} animate={{ y: shift }} transition={{ duration: MOVE, ease: EASE }}>
                    <StorePhone f={f} width={phoneW} height={phoneH} />
                </motion.div>
            </motion.div>
        );
    };
    const layer = (on) => ({ opacity: on ? 1 : 0, visibility: on ? 'visible' : 'hidden', transition: on ? 'opacity .35s ease .15s' : 'opacity .25s ease, visibility 0s .25s' });
    const heading = 'px-[16px] pt-[12px] text-[13.5px] leading-[18px] font-semibold text-slate-900 dark:text-white';

    return (
        <div className={`relative rounded-[16px] overflow-hidden ${windowShell}`}>
            <div className="relative" style={{ height: HEADER_H - 8 }}><div className="absolute inset-0 overflow-hidden"><Header s={s} compact /></div></div>
            <div className="relative z-[2] h-[86px] bg-white dark:bg-[#1a2733] border-b border-slate-200 dark:border-white/10">
                <TabIcons tabs={SECTIONS} current={run ? null : current} s={s} on={!run} />
                <TabIcons tabs={RUN_TABS} current={run ? current : null} s={s} on={run} />
            </div>

            <div className="relative overflow-hidden" style={{ height: canvasH }}>
                <div className="absolute inset-x-0" style={{ top: peeks ? 0 : (canvasH - FORM_H) / 2, height: FORM_H, ...layer(s.scene === 'build') }}>
                    {SECTIONS.map((sec) => <ManagerSection key={sec.id} sec={sec} s={s} status="idle" />)}
                </div>

                {['B', 'A'].map(phone)}

                {/* The line between two halves, with a title on top of each */}
                <div className="absolute inset-0" style={layer(split)}>
                    {['B', 'A'].map((id, i) => <div key={id} className={`absolute inset-x-0 flex items-center justify-center bg-[#f8fafc] dark:bg-[#141f29] ${i ? 'border-t border-slate-200 dark:border-white/10' : ''}`} style={{ top: i * half, height: TITLE_H }}>{i > 0 && s.scene === 'pay' && <span className="mr-[9px] text-[13px] text-slate-500 dark:text-slate-400">or</span>}<Title text={titles[id]} status={halfStatus(id, s)} /></div>)}
                </div>

                <div className="absolute inset-x-0 top-0 overflow-hidden bg-[#f8fafc] dark:bg-[#141f29] border-b border-slate-200 dark:border-white/10" style={{ height: ORDERS_H, ...layer(s.scene === 'orders') }}><OrdersPanel s={s} compact /></div>

                <div className="absolute inset-0 flex flex-col justify-between" style={layer(s.scene === 'stock')}>
                    <div><div className={heading}>Inventory</div><InventoryPanel s={s} compact roomy={roomy} /></div>
                    <div><div className={`${heading} border-t border-slate-200 dark:border-white/10`}>POS: shop counter</div><PosPanel s={s} compact roomy={roomy} /></div>
                    <div className="h-[36px] shrink-0 border-t border-slate-200 dark:border-white/10"><StockSum s={s} compact /></div>
                </div>
            </div>
        </div>
    );
};

/** `width` is only used by the compact layout: the px available to it. */
const StoreVisual = ({ compact = false, width = 340 }) => (
    <VisualPlayer
        timeline={TIMELINE}
        compact={compact}
        label="Example online store. A clothing shop adds products, a shoppable video, a promo code and a payment option. One customer opens the store from a WhatsApp offer, another from Instagram. They watch the video, pick a size and use the promo code. One pays online, the other orders on WhatsApp. The owner gets both orders, ships one with a tracking message, and sells the same shirt at the shop counter from the same stock."
    >
        {(s) => (compact ? <CompactStage s={s} width={width} /> : <DesktopStage s={s} />)}
    </VisualPlayer>
);

export default StoreVisual;
