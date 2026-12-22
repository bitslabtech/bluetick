import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Briefcase, Check, Images, Link as LinkIcon, MessageCircle, Play, Plus, Save } from 'lucide-react';
import { CardPhone, Fill, NfcCard } from './VcardScreens';
import { GALLERY, OWNER, PATH, READY_MESSAGE } from './vcardSample';
import { EASE, GREEN, PHONE_W, RUN_W, STAGE_H, STAGE_W, cardShell, cardStyle, makeTimeline, phoneHeight, windowShadow, windowShell } from './shared';
import { IconTile, Pointer, VisualPlayer } from './visualKit';

/**
 * Locked-feature visual for Digital veCard. One shop owner's card, shown twice:
 *  1) in the builder, where three sections are filled in next to the live preview, as in VcardBuilder.jsx;
 *  2) on a customer's phone, which the preview grows into. Each thing the customer does lights up the
 *     section it comes from.
 *
 * Desktop is a fixed STAGE_W x STAGE_H in px on every screen; `compact` is the phone layout.
 */

const HEADER_H = 54;
const CARD_X = 15;
const CARD_W = RUN_W - CARD_X * 2 - 2;
const HEAD_H = 38;

// `y` is from the top of the builder's form
const SECTIONS = [
    { id: 'details', title: 'Basic Details', icon: Briefcase, tint: '#4f46e5', y: 14, h: 160 },
    { id: 'whatsapp', title: 'Chat on WhatsApp', icon: MessageCircle, tint: '#16a34a', y: 186, h: 104 },
    { id: 'gallery', title: 'Gallery', icon: Images, tint: '#d97706', y: 302, h: 122 },
];
const FORM_H = 438;

const FIELDS = [
    { n: 1, label: 'Name', text: OWNER.name },
    { n: 2, label: 'Company Name', text: OWNER.shop },
    { n: 3, label: 'Designation', text: OWNER.role },
    { n: 4, label: 'Phone', text: OWNER.phone },
];

/* --------------------------------------------------------------- the story */

// Where the pointer goes, in px on the desktop stage
const AT = {
    rest: { x: 250, y: 440 },
    name: { x: 120, y: 153 },
    company: { x: 270, y: 153 },
    role: { x: 110, y: 206 },
    phone: { x: 280, y: 206 },
    toggle: { x: 310, y: 262 },
    photos: { x: 52, y: 446 },
    save: { x: STAGE_W - 62, y: 30 },
};

const START = {
    time: '10:42',
    pointer: AT.rest, fill: 0, wa: 0, photos: 0, saved: false, // the builder
    phone: false, app: 'card', sheet: null, viewer: null, scroll: 'top', tap: null, toast: '', lastToast: '', nfc: null, // the phone
    draft: '', msgs: 0, typing: false, picked: 0,
    lit: null, used: [], note: '',
};
const toast = (text) => ({ toast: text, lastToast: text });

// Each step waits `d` ms and then applies `p`
const STEPS = [
    { d: 600, p: { pointer: AT.name } },
    { d: 550, p: { fill: 1 } },
    { d: 350, p: { pointer: AT.company } },
    { d: 550, p: { fill: 2 } },
    { d: 450, p: { pointer: AT.role } },
    { d: 500, p: { fill: 3 } },
    { d: 100, p: { pointer: AT.phone } },
    { d: 550, p: { fill: 4 } },
    { d: 500, p: { fill: 5, pointer: AT.toggle } },
    { d: 650, p: { wa: 1 } },
    { d: 1100, p: { wa: 2, pointer: AT.photos } },
    { d: 700, p: { photos: 1, scroll: 'gallery' } },
    { d: 280, p: { photos: 2 } },
    { d: 280, p: { photos: 3 } },
    { d: 280, p: { photos: 4 } },
    { d: 1000, p: { pointer: AT.save } },
    { d: 750, p: { saved: true } },
    { d: 950, p: { phone: true, app: 'home', scroll: 'top', pointer: null } },

    // NFC card opens the veCard
    { d: 900, p: { nfc: 'near' } },
    { d: 850, p: { nfc: 'tap', lit: 'link', note: 'Card tapped' } },
    { d: 950, p: { app: 'card', note: 'veCard opened' } },
    { d: 700, p: { nfc: null } },

    // Save contact
    { d: 1200, p: { tap: 'save' } },
    { d: 320, p: { tap: null, sheet: 'contact', lit: 'details', used: ['link'], note: 'Saving contact' } },
    { d: 1100, p: { tap: 'saveContact' } },
    { d: 320, p: { tap: null, sheet: null, ...toast('Contact saved'), note: 'Contact saved' } },

    // Call
    { d: 1300, p: { toast: '', tap: 'phone' } },
    { d: 320, p: { tap: null, app: 'call', time: '10:43', note: 'Calling' } },
    { d: 1700, p: { tap: 'hangUp' } },
    { d: 320, p: { tap: null, app: 'card' } },

    // WhatsApp, with the ready message
    { d: 750, p: { tap: 'whatsapp' } },
    { d: 320, p: { tap: null, app: 'chat', time: '10:44', draft: READY_MESSAGE, lit: 'whatsapp', used: ['link', 'details'], note: 'Message ready' } },
    { d: 1300, p: { tap: 'send' } },
    { d: 220, p: { tap: null, draft: '', msgs: 1, note: 'Message sent' } },
    { d: 800, p: { typing: true } },
    { d: 1000, p: { typing: false, msgs: 2 } },

    // Gallery: a product, then the video
    { d: 1600, p: { app: 'card', time: '10:45', lit: 'gallery', used: ['link', 'details', 'whatsapp'], note: 'Viewing products' } },
    { d: 350, p: { scroll: 'gallery' } },
    { d: 1300, p: { tap: 'vase' } },
    { d: 320, p: { tap: null, viewer: 'vase' } },
    { d: 1500, p: { tap: 'next' } },
    { d: 320, p: { tap: null, viewer: 'video', note: 'Playing video' } },
    { d: 2800, p: { viewer: null } },
    { d: 350, p: { scroll: 'top' } },

    // Share with a friend and a group
    { d: 950, p: { tap: 'share' } },
    { d: 320, p: { tap: null, sheet: 'share', lit: 'link', used: ['details', 'whatsapp', 'gallery'], note: 'Sharing' } },
    { d: 1100, p: { tap: 'shareWhatsApp' } },
    { d: 320, p: { tap: null, sheet: null, app: 'sendTo', time: '10:46' } },
    { d: 850, p: { picked: 1 } },
    { d: 550, p: { picked: 2 } },
    { d: 750, p: { tap: 'forward' } },
    { d: 320, p: { tap: null, app: 'card', ...toast('Sent to 2 chats'), note: 'Shared' } },
    { d: 1600, p: { lit: null, used: ['link', 'details', 'whatsapp', 'gallery'] } },
    { d: 2600, p: {} }, // hold, then start again
];
const RUN_AT = STEPS.findIndex((x) => x.p.phone);
const TIMELINE = makeTimeline(START, STEPS, [
    { label: 'Build the card', from: 0, to: RUN_AT + 1 },
    { label: 'On the customer’s phone', from: RUN_AT + 1, to: STEPS.length },
]);

const statusOf = (id, s) => {
    if (!s.phone) return 'idle';
    if (id === s.lit) return 'active';
    return s.used.includes(id) ? 'done' : 'waiting';
};

/* ------------------------------------------------------------- the builder */

const Field = ({ label, text, stage }) => (
    <div className="min-w-0">
        <div className="text-[11.5px] leading-[15px] text-slate-500 dark:text-slate-400">{label}</div>
        <div
            className={`mt-[4px] h-[29px] rounded-[7px] border bg-slate-50 dark:bg-white/5 px-[9px] flex items-center text-[12.5px] font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap overflow-hidden ${stage === 1 ? 'border-indigo-500 dark:border-indigo-400' : 'border-slate-200 dark:border-white/10'}`}
            style={{ boxShadow: `0 0 0 3px rgba(99,102,241,${stage === 1 ? 0.16 : 0})`, transition: 'box-shadow .25s ease, border-color .25s ease' }}
        >
            <Fill text={text} stage={stage} />
            {stage === 1 && <span className="ml-[1px] w-[1.5px] h-[15px] bg-indigo-500" />}
        </div>
    </div>
);

const Thumb = ({ item, shown }) => (
    <div className="relative flex-1 h-[62px] rounded-[9px] border border-dashed border-slate-300 dark:border-white/20 text-slate-400 dark:text-slate-500 flex items-center justify-center">
        <Plus size={16} />
        <motion.span
            className="absolute -inset-px rounded-[9px] overflow-hidden"
            initial={false}
            animate={shown ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.86, y: 10 }}
            transition={shown ? { duration: 0.45, ease: EASE } : { duration: 0.2 }}
        >
            <img src={item.src} alt="" draggable="false" className="w-full h-full object-cover" />
            {item.video && <span className="absolute inset-0 bg-black/25 text-white flex items-center justify-center"><Play size={17} fill="currentColor" /></span>}
        </motion.span>
    </div>
);

const SectionBody = ({ id, s }) => {
    if (id === 'details') {
        return (
            <div className="grid grid-cols-2 gap-x-[10px] gap-y-[8px]">
                {FIELDS.map((f) => <Field key={f.n} label={f.label} text={f.text} stage={s.fill > f.n ? 2 : s.fill === f.n ? 1 : 0} />)}
            </div>
        );
    }
    if (id === 'whatsapp') return <Field label="Pre-filled Message" text={READY_MESSAGE} stage={s.wa} />;
    return <div className="flex gap-[8px]">{GALLERY.map((g, i) => <Thumb key={g.id} item={g} shown={i < s.photos} />)}</div>;
};

const Toggle = ({ on }) => (
    <span className={`relative w-[34px] h-[20px] rounded-full transition-colors duration-300 ${on ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
        <span className="absolute left-[3px] top-[3px] w-[14px] h-[14px] rounded-full bg-white transition-transform duration-300" style={{ transform: `translateX(${on ? 14 : 0}px)` }} />
    </span>
);

const Section = ({ sec, s }) => {
    const status = statusOf(sec.id, s);
    const active = status === 'active';
    return (
        <div
            className={`absolute rounded-[11px] border-slate-200 dark:border-white/12 ${cardShell}`}
            style={{ left: CARD_X, right: CARD_X, top: sec.y, height: sec.h, ...cardStyle(active) }}
        >
            <div
                className={`flex items-center gap-[8px] px-[10px] rounded-t-[10px] border-b transition-colors duration-300 ${active ? 'border-transparent' : 'border-slate-100 dark:border-white/8'}`}
                style={{ height: HEAD_H - 1, background: active ? GREEN : 'transparent' }}
            >
                <IconTile node={sec} status={status} />
                <span className={`flex-1 text-[13px] font-semibold whitespace-nowrap transition-colors duration-300 ${active ? 'text-white' : status === 'waiting' ? 'text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-white'}`}>{sec.title}</span>
                {s.phone && <span className="text-[12px] font-medium text-white whitespace-nowrap" style={{ opacity: active ? 1 : 0, transition: active ? 'opacity .25s ease .15s' : 'opacity .1s ease' }}>{active ? s.note : ''}</span>}
                {sec.id === 'whatsapp' && !s.phone && <Toggle on={s.wa > 0} />}
            </div>
            <div className="px-[10px] pt-[9px] transition-opacity duration-300" style={{ opacity: status === 'waiting' ? 0.6 : 1 }}><SectionBody id={sec.id} s={s} /></div>
        </div>
    );
};

const Header = ({ s, compact }) => {
    const status = statusOf('link', s);
    const active = status === 'active';
    const done = status === 'done';
    return (
        <div className="absolute inset-x-0 top-0 px-[15px] flex items-center justify-between bg-white dark:bg-[#1a2733] border-b border-slate-200 dark:border-white/10 z-[2]" style={{ height: HEADER_H }}>
            <div className="min-w-0">
                {!compact && <div className="text-[13.5px] leading-[17px] font-semibold text-slate-900 dark:text-white whitespace-nowrap">Edit veCard</div>}
                <div
                    className={`mt-[2px] -ml-[6px] h-[21px] px-[6px] rounded-[6px] inline-flex items-center gap-[6px] text-[12px] font-medium whitespace-nowrap ${active ? 'text-white' : s.saved ? 'text-teal-700 dark:text-teal-300' : 'text-slate-400 dark:text-slate-500'}`}
                    style={{ background: active ? GREEN : 'transparent', boxShadow: active ? `0 0 0 4px ${GREEN}24` : '0 0 0 0 transparent', transition: 'background-color .3s, color .3s, box-shadow .4s' }}
                >
                    <span className="relative w-[12px] h-[12px]">
                        <LinkIcon size={12} strokeWidth={2.4} className="absolute inset-0 transition-opacity duration-300" style={{ opacity: done ? 0 : 1 }} />
                        <Check size={12} strokeWidth={3.2} className="absolute inset-0 text-emerald-600 dark:text-emerald-400 transition-opacity duration-300" style={{ opacity: done ? 1 : 0 }} />
                    </span>
                    {PATH}
                </div>
            </div>
            <span className={`h-[30px] px-[12px] rounded-[8px] inline-flex items-center gap-[6px] text-[12px] font-semibold whitespace-nowrap transition-colors duration-300 ${s.saved ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300' : 'bg-[#0079b8] text-white'}`}>
                {s.saved ? <Check size={14} strokeWidth={2.6} /> : <Save size={14} />}{s.saved ? 'Saved' : compact ? 'Save' : 'Save Changes'}
            </span>
        </div>
    );
};

/* ----------------------------------------------------------------- desktop */

// The live preview is the customer's phone, a little smaller and centred in the builder's right-hand pane
const PREVIEW = { scale: 0.84, x: -(STAGE_W - PHONE_W / 2 - (RUN_W + STAGE_W) / 2), y: HEADER_H / 2 };

const DesktopStage = ({ s }) => (
    <div className="relative" style={{ width: STAGE_W, height: STAGE_H }}>
        <motion.div
            className={`absolute left-0 top-0 rounded-[14px] overflow-hidden ${windowShell}`}
            style={{ height: STAGE_H, boxShadow: windowShadow }}
            initial={false}
            animate={{ width: s.phone ? RUN_W : STAGE_W }}
            transition={{ duration: 0.65, ease: EASE }}
        >
            <Header s={s} />
            <div className="absolute left-0" style={{ top: HEADER_H, width: RUN_W - 2, height: FORM_H }}>
                {SECTIONS.map((sec) => <Section key={sec.id} sec={sec} s={s} />)}
            </div>
            <div className="absolute bottom-0 bg-slate-100/80 dark:bg-black/20 border-l border-slate-200 dark:border-white/10" style={{ left: RUN_W, top: HEADER_H, width: STAGE_W - RUN_W }} />
        </motion.div>

        <motion.div
            className="absolute right-0 top-0 z-10"
            style={{ width: PHONE_W, height: STAGE_H }}
            initial={false}
            animate={s.phone ? { x: 0, y: 0, scale: 1 } : PREVIEW}
            transition={{ duration: 0.65, ease: EASE }}
        >
            <CardPhone s={s} width={PHONE_W} height={STAGE_H} />
            <NfcCard at={s.nfc} phoneW={PHONE_W} phoneH={STAGE_H} />
        </motion.div>

        <Pointer at={s.pointer} down={s.saved} />
    </div>
);

/* ------------------------------------------------------------------ mobile */

const TABS = [...SECTIONS.map((x) => ({ ...x, short: { details: 'Details', whatsapp: 'WhatsApp', gallery: 'Gallery' }[x.id] })), { id: 'link', short: 'Link', icon: LinkIcon, tint: '#0d9488' }];

const CompactStage = ({ s, width }) => {
    const phoneW = Math.min(width - 40, 272);
    // Read once: the browser's address bar changes the window height while scrolling
    const [screenH] = useState(() => window.innerHeight);
    const phoneH = phoneHeight(phoneW, screenH);
    const canvasH = Math.max(phoneH + 36, FORM_H);
    // While building, the phone waits below the form with its top in view, then rises when the card is saved
    const peeks = canvasH - FORM_H >= 80;
    const waiting = peeks ? { y: FORM_H - 6, opacity: 1 } : { y: 48, opacity: 0 };

    // While building, the section being filled in is the current one
    const editing = s.saved ? 'link' : s.photos ? 'gallery' : s.fill >= 5 ? (s.wa === 2 ? 'gallery' : 'whatsapp') : 'details';

    return (
        <div className={`relative rounded-[16px] overflow-hidden ${windowShell}`}>
            <div className="relative" style={{ height: HEADER_H - 8 }}><div className="absolute inset-0 overflow-hidden"><Header s={s} compact /></div></div>

            {/* The parts of the card in one row: shows which one the customer is using */}
            <div className="relative z-[2] bg-white dark:bg-[#1a2733] border-b border-slate-200 dark:border-white/10 px-[16px] pt-[12px] pb-[10px]">
                <div className="flex justify-between">
                    {TABS.map((t) => {
                        const status = statusOf(t.id, s);
                        const active = status === 'active' || (!s.phone && t.id === editing);
                        const TabIcon = t.icon;
                        return (
                            <span key={t.id} className="w-[62px] flex flex-col items-center">
                                <span
                                    className="relative w-[40px] h-[40px] rounded-[11px] flex items-center justify-center"
                                    style={{
                                        color: active ? '#fff' : status === 'done' ? GREEN : t.tint,
                                        background: active ? (s.phone ? GREEN : t.tint) : status === 'done' ? `${GREEN}1f` : `${t.tint}1a`,
                                        boxShadow: active ? `0 0 0 4px ${s.phone ? GREEN : t.tint}2e` : '0 0 0 0 transparent',
                                        transition: 'background-color .3s, color .3s, box-shadow .4s',
                                    }}
                                >
                                    <span className="absolute transition-opacity duration-300" style={{ opacity: status === 'done' ? 0 : 1 }}><TabIcon size={19} strokeWidth={2} /></span>
                                    <span className="absolute transition-opacity duration-300" style={{ opacity: status === 'done' ? 1 : 0 }}><Check size={19} strokeWidth={2.6} /></span>
                                </span>
                                <span className={`mt-[6px] text-[12px] leading-[16px] transition-colors duration-300 ${active ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>{t.short}</span>
                            </span>
                        );
                    })}
                </div>
            </div>

            <div className="relative overflow-hidden" style={{ height: canvasH }}>
                <motion.div className="absolute inset-0" initial={false} animate={{ opacity: s.phone ? 0 : 1 }} transition={{ duration: 0.3 }}>
                    <div className="absolute inset-x-0" style={{ top: peeks ? 0 : (canvasH - FORM_H) / 2, height: FORM_H }}>
                        {SECTIONS.map((sec) => <Section key={sec.id} sec={sec} s={s.phone ? { ...s, phone: false } : s} />)}
                    </div>
                </motion.div>
                <motion.div
                    className="absolute top-[10px]"
                    style={{ left: (width - 2 - phoneW) / 2, width: phoneW, height: phoneH }}
                    initial={false}
                    animate={s.phone ? { y: 0, opacity: 1 } : waiting}
                    transition={s.phone ? { duration: peeks ? 0.8 : 0.6, delay: peeks ? 0 : 0.12, ease: EASE } : { duration: peeks ? 0.6 : 0.25, ease: EASE }}
                >
                    <CardPhone s={s} width={phoneW} height={phoneH} />
                    <NfcCard at={s.nfc} phoneW={phoneW} phoneH={phoneH} />
                </motion.div>
            </div>
        </div>
    );
};

/** `width` is only used by the compact layout: the px available to it. */
const VcardVisual = ({ compact = false, width = 340 }) => (
    <VisualPlayer
        timeline={TIMELINE}
        compact={compact}
        label="Example veCard. A home store owner fills in their details, a WhatsApp message and a photo gallery. A customer opens the card with an NFC tap, saves the contact, calls, chats on WhatsApp, views products and a video, and shares the card with a friend and a group."
    >
        {(s) => (compact ? <CompactStage s={s} width={width} /> : <DesktopStage s={s} />)}
    </VisualPlayer>
);

export default VcardVisual;
