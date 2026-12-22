import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { StorePhone } from './StoreScreens';
import { Confetti, Features, Journey, JourneyLine, LiveTitle, Opening, SetupForms, SetupTitle } from './StoreScenes';
import { PRODUCTS } from './storeSample';
import { EASE, GREEN, PHONE_W, RUN_W, STAGE_H, STAGE_W, makeTimeline, phoneHeight, windowShadow, windowShell } from './shared';
import { Pointer, VisualPlayer } from './visualKit';

/**
 * Locked-feature visual for Online Store, one simple line from start to end:
 *  1) "Launch in 30 minutes", two short setup screens next to a live preview, then confetti;
 *  2) a customer picks a size, opens a product, pays with Razorpay and gets the invoice on WhatsApp;
 *  3) all the features of the store.
 *
 * Desktop is a fixed STAGE_W x STAGE_H in px on every screen; `compact` is the phone layout.
 */

const HEADER_H = 54;

/* --------------------------------------------------------------- the story */

// Where the pointer goes, in px on the desktop stage
const AT = {
    rest: { x: 300, y: 300 },
    name: { x: 240, y: 131 },
    logo: { x: 62, y: 248 },
    address: { x: 290, y: 366 },
    next: { x: 222, y: 446 },
    photo: { x: 57, y: 118 },
    product: { x: 250, y: 131 },
    price: { x: 125, y: 218 },
    category: { x: 285, y: 218 },
    sizes: { x: 292, y: 300 },
    online: { x: 296, y: 384 },
    create: { x: 238, y: 446 },
};

// What the phone shows. The preview starts empty and fills up as the store is set up.
const PHONE = {
    app: 'store', live: false, name: false, logo: false, items: 0, tap: null, page: 'home', sheet: false, size: false, count: 0,
    cart: false, pay: false, method: false, banner: false, msgs: 0, time: '6:12',
};
const START = {
    scene: 'opening', step: 1, pointer: null, press: false, tap: null,
    name: 0, logo: false, address: 0, photo: false, product: 0, price: 0, category: 0, sizes: false, payment: 'manual',
    f: PHONE, lit: 'browse',
};

// Each step waits `d` ms and then applies `p`, and `f` to the phone. A press or a tap lasts for one step.
const SCRIPT = [
    // Set up the store
    { d: 3000, p: { scene: 'setup', pointer: AT.rest } },
    { d: 700, p: { pointer: AT.name } },
    { d: 550, p: { press: true, name: 1 } },
    { d: 800, p: { name: 2, pointer: AT.logo }, f: { name: true } },
    { d: 650, p: { press: true, tap: 'logo' } },
    { d: 220, p: { logo: true }, f: { logo: true } },
    { d: 750, p: { pointer: AT.address } },
    { d: 550, p: { press: true, address: 1 } },
    { d: 1750, p: { address: 2, pointer: AT.next } },
    { d: 700, p: { press: true, tap: 'next' } },
    { d: 260, p: { step: 2 } },
    { d: 700, p: { pointer: AT.photo } },
    { d: 600, p: { press: true, tap: 'photo' } },
    { d: 220, p: { photo: true } },
    { d: 500, p: { pointer: AT.product } },
    { d: 500, p: { press: true, product: 1 } },
    { d: 850, p: { product: 2, pointer: AT.price } },
    { d: 500, p: { press: true, price: 1 } },
    { d: 550, p: { price: 2, pointer: AT.category } },
    { d: 550, p: { press: true, category: 2 }, f: { items: 1 } },
    { d: 450, p: { pointer: AT.sizes } },
    { d: 550, p: { press: true, sizes: true } },
    { d: 650, p: { pointer: AT.online } },
    { d: 600, p: { press: true, tap: 'online' } },
    { d: 220, p: { payment: 'online' } },
    { d: 700, p: { pointer: AT.create } },
    { d: 700, p: { press: true, tap: 'create' } },
    { d: 300, p: { scene: 'live', pointer: null }, f: { items: PRODUCTS.length, live: true } },

    // A customer looks at the sizes on the home page
    { d: 3300, p: { scene: 'order' } },
    { d: 1500, f: { tap: 'selectSize' } },
    { d: 320, p: { lit: 'size' }, f: { sheet: true } },
    { d: 1100, f: { tap: 'size' } },
    { d: 240, f: { size: true } },
    { d: 750, f: { tap: 'sheetAdd' } },
    { d: 320, f: { sheet: false, count: 1 } },

    // Opens another product
    { d: 900, p: { lit: 'product' }, f: { tap: 'bag' } },
    { d: 320, f: { page: 'product' } },
    { d: 1300, f: { tap: 'add' } },
    { d: 320, f: { count: 2, cart: true } },
    { d: 1500, f: { tap: 'checkout' } },

    // Pays
    { d: 320, p: { lit: 'pay' }, f: { cart: false, page: 'checkout' } },
    { d: 1400, f: { tap: 'place' } },
    { d: 320, f: { pay: true, time: '6:18' } },
    { d: 1000, f: { tap: 'upi' } },
    { d: 240, f: { method: true } },
    { d: 700, f: { tap: 'payNow' } },
    { d: 380, f: { pay: false, page: 'done' } },

    // Gets the thank-you message and the invoice
    { d: 1400, p: { lit: 'invoice' }, f: { banner: true, time: '6:19' } },
    { d: 1500, f: { tap: 'banner' } },
    { d: 320, f: { banner: false, app: 'chat', msgs: 1 } },
    { d: 1400, f: { msgs: 2 } },

    // Everything else
    { d: 3000, p: { scene: 'features' } },
    { d: 6000, p: {} }, // hold, then start again
];

let last = START;
const STEPS = SCRIPT.map(({ d, p, f }) => {
    const next = { press: false, tap: null, ...p, f: { ...last.f, tap: null, ...f } };
    last = { ...last, ...next };
    return { d, p: next };
});
const sceneAt = (name) => STEPS.findIndex((x) => x.p.scene === name) + 1;

const TIMELINE = makeTimeline(START, STEPS, [
    { label: 'Set up your store', short: 'Set up', from: 0, to: sceneAt('order') },
    { label: 'A customer orders', short: 'Order', from: sceneAt('order'), to: sceneAt('features') },
    { label: 'All features', short: 'Features', from: sceneAt('features'), to: STEPS.length },
]);

// A scene that fades in and out in place
const Scene = ({ on, className = '', style, children }) => (
    <div className={`absolute ${className}`} style={{ ...style, opacity: on ? 1 : 0, visibility: on ? 'visible' : 'hidden', transition: on ? 'opacity .4s ease .12s' : 'opacity .22s ease, visibility 0s .22s' }}>{children}</div>
);
const inPanel = (s) => s.scene === 'opening' || s.scene === 'setup' || s.scene === 'features';
const PANEL_TOP = 'bg-white dark:bg-[#1a2733] border-b border-slate-200 dark:border-white/10';

/* ----------------------------------------------------------------- desktop */

// The live preview is the customer's phone, a little smaller, in the right-hand part of the setup window
const RIGHT = STAGE_W - PHONE_W;
const PREVIEW = { x: (RUN_W + STAGE_W) / 2 - PHONE_W / 2, y: HEADER_H / 2, scale: 0.84, opacity: 1 };
const placePhone = (scene) => {
    if (scene === 'opening') return { ...PREVIEW, y: PREVIEW.y + 30, opacity: 0 };
    if (scene === 'setup') return PREVIEW;
    return { x: RIGHT, y: 0, scale: 1, opacity: scene === 'features' ? 0 : 1 };
};

const DesktopStage = ({ s }) => (
    <div className="relative" style={{ width: STAGE_W, height: STAGE_H }}>
        <Scene on={inPanel(s)} className={`inset-0 rounded-[14px] overflow-hidden ${windowShell}`} style={{ boxShadow: windowShadow }}>
            <Scene on={s.scene === 'opening'} className="inset-0"><Opening on={s.scene === 'opening'} /></Scene>
            <Scene on={s.scene === 'setup'} className="inset-0">
                <div className={PANEL_TOP} style={{ height: HEADER_H }}><SetupTitle s={s} /></div>
                <div className="absolute left-0 bottom-0" style={{ top: HEADER_H, width: RUN_W }}><SetupForms s={s} /></div>
                <div className="absolute right-0 bottom-0 bg-slate-100/80 dark:bg-black/20 border-l border-slate-200 dark:border-white/10" style={{ left: RUN_W, top: HEADER_H }} />
            </Scene>
            <Scene on={s.scene === 'features'} className="inset-0"><Features on={s.scene === 'features'} /></Scene>
        </Scene>

        <Scene on={s.scene === 'live'} className="inset-y-0 left-[18px]" style={{ width: RUN_W - 30 }}><LiveTitle on={s.scene === 'live'} /></Scene>
        <Scene on={s.scene === 'order'} className="inset-y-0 left-[8px]" style={{ width: RUN_W - 30 }}><Journey s={s} on={s.scene === 'order'} /></Scene>

        <motion.div className="absolute left-0 top-0 z-10" style={{ width: PHONE_W, height: STAGE_H }} initial={false} animate={placePhone(s.scene)} transition={{ duration: 0.7, ease: EASE, opacity: { duration: 0.3 } }}>
            <StorePhone f={s.f} width={PHONE_W} height={STAGE_H} />
        </motion.div>
        <Confetti on={s.scene === 'live'} width={STAGE_W} height={STAGE_H} />
        <Pointer at={s.pointer} down={s.press} />
    </div>
);

/* ------------------------------------------------------------------ mobile */

const TOP_H = 60;
const FORM_H = 376;

const CompactStage = ({ s, width }) => {
    const phoneW = Math.min(width - 36, 284);
    // Read once: the browser's address bar changes the window height while scrolling
    const [screenH] = useState(() => window.innerHeight);
    const phoneH = phoneHeight(phoneW, screenH);
    const canvasH = Math.max(phoneH + 32, FORM_H + 70);
    const place = {
        opening: { y: canvasH, opacity: 0 },
        setup: { y: FORM_H - 12, opacity: 1 }, // waits below the form with its top in view
        live: { y: 0, opacity: 1 },
        order: { y: 0, opacity: 1 },
        features: { y: 40, opacity: 0 },
    }[s.scene];
    const full = s.scene === 'opening' || s.scene === 'features';

    return (
        <div className={`relative rounded-[16px] overflow-hidden ${windowShell}`} style={{ height: TOP_H + canvasH }}>
            <Scene on={s.scene === 'opening'} className="inset-0"><Opening on={s.scene === 'opening'} compact /></Scene>
            <Scene on={s.scene === 'features'} className="inset-0"><Features on={s.scene === 'features'} compact small={width < 330} /></Scene>

            <Scene on={!full} className={`inset-x-0 top-0 z-[2] ${PANEL_TOP}`} style={{ height: TOP_H }}>
                <Scene on={s.scene === 'setup'} className="inset-0"><SetupTitle s={s} compact /></Scene>
                <Scene on={s.scene === 'live'} className="inset-0 px-[16px] flex items-center gap-[12px] text-[17px] font-bold text-slate-900 dark:text-white"><span className="w-[34px] h-[34px] rounded-full text-white flex items-center justify-center" style={{ background: GREEN }}><Check size={20} strokeWidth={3} /></span>Your store is live</Scene>
                <Scene on={s.scene === 'order'} className="inset-0"><JourneyLine s={s} /></Scene>
            </Scene>

            <div className="absolute inset-x-0 bottom-0 overflow-hidden" style={{ top: TOP_H }}>
                <Scene on={s.scene === 'setup'} className="inset-x-0 top-0" style={{ height: FORM_H }}><SetupForms s={s} compact /></Scene>
                <motion.div className="absolute top-[10px]" style={{ left: (width - 2 - phoneW) / 2, width: phoneW, height: phoneH }} initial={false} animate={place} transition={{ duration: 0.75, ease: EASE, opacity: { duration: 0.3 } }}>
                    <StorePhone f={s.f} width={phoneW} height={phoneH} />
                </motion.div>
            </div>
            <Confetti on={s.scene === 'live'} width={width} height={TOP_H + canvasH} />
        </div>
    );
};

/** `width` is only used by the compact layout: the px available to it. */
const StoreVisual = ({ compact = false, width = 340 }) => (
    <VisualPlayer
        timeline={TIMELINE}
        compact={compact}
        label="Launch your online store in 30 minutes. A shop owner enters the store name, logo and address, adds a product with sizes, a category and online payment, and the store goes live. A customer picks a size, adds a second product to the cart, pays with Razorpay and gets a thank-you message with the invoice as a PDF on WhatsApp. At the end, all features of the store are listed."
    >
        {(s) => (compact ? <CompactStage s={s} width={width} /> : <DesktopStage s={s} />)}
    </VisualPlayer>
);

export default StoreVisual;
