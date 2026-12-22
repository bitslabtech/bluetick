import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { StorePhone } from './StoreScreens';
import Confetti from './Confetti';
import { Features, Journey, JourneyLine, LiveTitle, Opening, SetupForms, SetupTitle } from './StoreScenes';
import { PRODUCTS } from './storeSample';
import { EASE, GREEN, PHONE_W, RUN_W, STAGE_H, STAGE_W, makeTimeline, phoneHeight, windowShadow, windowShell } from './shared';
import { Pointer, VisualPlayer } from './visualKit';

/**
 * Locked-feature visual for Online Store, one simple line from start to end:
 *  1) "Launch in 30 minutes", then the setup next to a live preview: details, products, payment, confetti;
 *  2) a customer picks a size, opens a product, pays by UPI and gets the invoice on WhatsApp;
 *  3) all the features of the store.
 *
 * Desktop is a fixed STAGE_W x STAGE_H in px on every screen; `compact` is the phone layout.
 */

const HEADER_H = 54;

/* --------------------------------------------------------------- the story */

// Where the pointer goes, in px on the desktop stage
const AT = {
    rest: { x: 300, y: 300 },
    name: { x: 240, y: 130 },
    logo: { x: 66, y: 248 },
    banner: { x: 236, y: 250 },
    address: { x: 296, y: 370 },
    next: { x: 222, y: 448 },
    photo: { x: 88, y: 170 },
    product: { x: 290, y: 130 },
    price: { x: 290, y: 212 },
    category: { x: 292, y: 300 },
    sizes: { x: 296, y: 384 },
    add: { x: 238, y: 448 },
    online: { x: 290, y: 360 },
    launch: { x: 238, y: 448 },
};

// What the phone shows. The preview starts empty and fills up as the store is set up.
const PHONE = {
    app: 'store', live: false, name: false, logo: false, hero: false, items: 0, scroll: 0, tap: null, page: 'home', sheet: false, size: false, count: 0,
    cart: false, pay: false, method: false, upi: false, pin: 0, party: false, banner: false, msgs: 0, time: '6:12',
};
const START = {
    scene: 'opening', pane: 0, pointer: null, press: false, tap: null,
    name: 0, logo: false, banner: false, address: 0, photo: false, product: 0, price: 0, category: 0, sizes: false, list: 1, payment: 'manual',
    f: PHONE, lit: 'browse',
};

// Each step waits `d` ms and then applies `p`, and `f` to the phone. A press or a tap lasts for one step.
const SCRIPT = [
    // Store details
    { d: 3000, p: { scene: 'setup', pointer: AT.rest } },
    { d: 600, p: { pointer: AT.name } },
    { d: 500, p: { press: true, name: 1 } },
    { d: 950, p: { name: 2, pointer: AT.logo }, f: { name: true } },
    { d: 550, p: { press: true, tap: 'logo' } },
    { d: 200, p: { logo: true }, f: { logo: true } },
    { d: 450, p: { pointer: AT.banner } },
    { d: 550, p: { press: true, tap: 'banner' } },
    { d: 200, p: { banner: true }, f: { hero: true } },
    { d: 900, p: { pointer: AT.address } },
    { d: 500, p: { press: true, address: 1 } },
    { d: 1650, p: { address: 2, pointer: AT.next } },
    { d: 600, p: { press: true, tap: 'next' } },

    // The first product with all its details, then the others in one go
    { d: 240, p: { pane: 1 } },
    { d: 550, p: { pointer: AT.photo } },
    { d: 550, p: { press: true, tap: 'photo' } },
    { d: 200, p: { photo: true } },
    { d: 350, p: { pointer: AT.product } },
    { d: 450, p: { press: true, product: 1 } },
    { d: 800, p: { product: 2, pointer: AT.price } },
    { d: 400, p: { press: true, price: 1 } },
    { d: 400, p: { price: 2, pointer: AT.category } },
    { d: 450, p: { press: true, category: 2 } },
    { d: 350, p: { pointer: AT.sizes } },
    { d: 450, p: { press: true, sizes: true } },
    { d: 600, p: { pointer: AT.add } },
    { d: 550, p: { press: true, tap: 'add' } },
    { d: 240, p: { pane: 2, pointer: null }, f: { items: 1 } },
    { d: 750, p: { list: 2 }, f: { items: 2 } },
    { d: 280, p: { list: 3 }, f: { items: 3, scroll: 250 } },
    { d: 280, p: { list: 4 }, f: { items: 4 } },
    { d: 280, p: { list: 5 }, f: { items: 5, scroll: 345 } },
    { d: 280, p: { list: 6 }, f: { items: 6 } },
    { d: 900, p: { pointer: AT.next } },
    { d: 650, p: { press: true, tap: 'next2' } },

    // How customers pay
    { d: 240, p: { pane: 3 }, f: { scroll: 0 } },
    { d: 800, p: { pointer: AT.online } },
    { d: 600, p: { press: true, tap: 'online' } },
    { d: 200, p: { payment: 'online' } },
    { d: 900, p: { pointer: AT.launch } },
    { d: 600, p: { press: true, tap: 'launch' } },
    { d: 260, p: { scene: 'live', pointer: null }, f: { live: true } },

    // A customer picks a size on the home page
    { d: 3200, p: { scene: 'order' } },
    { d: 1400, f: { tap: 'selectSize' } },
    { d: 300, p: { lit: 'size' }, f: { sheet: true } },
    { d: 1000, f: { tap: 'size' } },
    { d: 240, f: { size: true } },
    { d: 700, f: { tap: 'sheetAdd' } },
    { d: 300, f: { sheet: false, count: 1 } },

    // Opens another product
    { d: 850, p: { lit: 'product' }, f: { tap: 'shirt' } },
    { d: 300, f: { page: 'product' } },
    { d: 1200, f: { tap: 'add' } },
    { d: 300, f: { count: 2, cart: true } },
    { d: 1300, f: { tap: 'checkout' } },

    // Pays: Razorpay, then the PIN in the UPI app
    { d: 300, p: { lit: 'pay' }, f: { cart: false, page: 'checkout' } },
    { d: 1200, f: { tap: 'place' } },
    { d: 300, f: { pay: true, time: '6:18' } },
    { d: 900, f: { tap: 'upi' } },
    { d: 240, f: { method: true } },
    { d: 600, f: { tap: 'payNow' } },
    { d: 300, f: { upi: true } },
    { d: 1100, f: { tap: 'key2', pin: 1 } },
    { d: 260, f: { tap: 'key8', pin: 2 } },
    { d: 260, f: { tap: 'key5', pin: 3 } },
    { d: 260, f: { tap: 'key0', pin: 4 } },
    { d: 420, f: { tap: 'keyok' } },
    { d: 420, f: { pay: false, page: 'done' } },
    { d: 60, f: { upi: false, party: true } },

    // Gets the thank-you message and the invoice
    { d: 2700, p: { lit: 'invoice' }, f: { banner: true, time: '6:19' } },
    { d: 1400, f: { tap: 'banner' } },
    { d: 300, f: { banner: false, party: false, app: 'chat', msgs: 1 } },
    { d: 1300, f: { msgs: 2 } },

    // Everything else
    { d: 2800, p: { scene: 'features' } },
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
        label="Launch your online store in 30 minutes. A shop owner of kids clothing enters the store name, logo, banner and address, adds products with photo, price and sizes, picks online payment, and the store goes live on its own domain. A customer picks a size, adds a second product to the cart, pays by UPI and gets a thank-you message with the invoice as a PDF on WhatsApp. At the end, all features of the store are listed."
    >
        {(s) => (compact ? <CompactStage s={s} width={width} /> : <DesktopStage s={s} />)}
    </VisualPlayer>
);

export default StoreVisual;
