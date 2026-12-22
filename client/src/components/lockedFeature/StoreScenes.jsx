import React from 'react';
import { motion } from 'framer-motion';
import {
    ArrowRight, BarChart3, Bell, Boxes, Check, ChevronDown, ClipboardList, CreditCard, FileSpreadsheet, FileText, Globe, HandCoins, House,
    ImagePlus, LayoutTemplate, Package, PanelsTopLeft, Percent, ReceiptText, Ruler, ScanBarcode, Search, ShoppingBag, ShoppingCart, SquarePlay,
    Tags, Truck, Upload, Users,
} from 'lucide-react';
import { Logo } from './StoreScreens';
import { BANNER, DRESS, PRODUCTS, SIZES, STORE, rupees } from './storeSample';
import { EASE, GREEN, cardShell, cardStyle, useTyping } from './shared';
import { IconTile } from './visualKit';
import { Tap } from './phoneKit';

/**
 * Everything around the phone in the Online Store visual, in the order it is shown: the opening line, the
 * setup screens, the store going live, the customer's steps and the list of features.
 * `s` is the state of the whole visual, `compact` the version for phones.
 */

const MUTED = 'text-slate-500 dark:text-slate-400';
const STRONG = 'text-slate-900 dark:text-white';
const rise = (on, i = 0) => ({
    initial: false,
    animate: on ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 },
    transition: on ? { duration: 0.6, delay: 0.1 + i * 0.09, ease: EASE } : { duration: 0.2 },
});

/* ------------------------------------------------------------ opening line */

const Picture = ({ on, i, src, className }) => (
    <motion.span className={`block rounded-[14px] overflow-hidden ${className}`} {...rise(on, i)}><img src={src} alt="" draggable="false" className="w-full h-full object-cover" /></motion.span>
);

export const Opening = ({ on, compact }) => {
    const [dress, shirt, dungarees, jacket] = PRODUCTS;
    return (
        <div className={`absolute inset-0 flex ${compact ? 'flex-col justify-center gap-[34px] px-[22px]' : 'items-center pl-[36px] gap-[22px]'}`}>
            <div className={compact ? '' : 'w-[268px] shrink-0'}>
                <motion.div className={`${compact ? 'text-[25px] leading-[31px]' : 'text-[27px] leading-[34px]'} font-medium text-balance ${STRONG}`} {...rise(on, 0)}>Launch your online store in</motion.div>
                <motion.div className={`mt-[6px] font-extrabold tracking-[-.035em] text-emerald-600 dark:text-emerald-400 ${compact ? 'text-[88px] leading-[84px]' : 'text-[112px] leading-[104px]'}`} {...rise(on, 1)}>30</motion.div>
                <motion.div className={`${compact ? 'text-[36px] leading-[42px]' : 'text-[42px] leading-[48px]'} font-extrabold tracking-[-.03em] ${STRONG}`} {...rise(on, 2)}>minutes</motion.div>
            </div>
            <div className={`flex gap-[12px] ${compact ? '' : 'flex-1 self-stretch items-center'}`}>
                <div className="flex-1 space-y-[12px]">
                    <Picture on={on} i={2} src={dress.src} className={compact ? 'h-[158px]' : 'h-[212px]'} />
                    <Picture on={on} i={4} src={jacket.src} className={compact ? 'h-[92px]' : 'h-[124px]'} />
                </div>
                <div className={`flex-1 space-y-[12px] ${compact ? '' : 'pt-[56px] -mr-[26px]'}`}>
                    <Picture on={on} i={3} src={shirt.src} className={compact ? 'h-[92px]' : 'h-[124px]'} />
                    <Picture on={on} i={5} src={dungarees.src} className={compact ? 'h-[158px]' : 'h-[212px]'} />
                </div>
            </div>
        </div>
    );
};

/* ------------------------------------------------------- the setup screens */

const Typing = ({ text }) => useTyping(text, 55);

// `stage`: 0 = empty, 1 = being typed, 2 = filled in
const Input = ({ label, text, stage, hint, icon, compact }) => (
    <div className="flex-1 min-w-0">
        <div className={`text-[12.5px] leading-[16px] font-medium ${MUTED}`}>{label}</div>
        <div
            className={`mt-[6px] ${compact ? 'h-[40px] text-[14px]' : 'h-[46px] text-[15px]'} rounded-[9px] border bg-white dark:bg-white/5 px-[12px] flex items-center font-medium whitespace-nowrap overflow-hidden ${STRONG} ${stage === 1 ? 'border-indigo-500 dark:border-indigo-400' : 'border-slate-200 dark:border-white/12'}`}
            style={{ boxShadow: `0 0 0 3px rgba(99,102,241,${stage === 1 ? 0.16 : 0})`, transition: 'box-shadow .25s ease, border-color .25s ease' }}
        >
            <span className="flex-1 min-w-0 truncate">{stage === 1 ? <><Typing text={text} /><span className="inline-block w-[1.5px] h-[16px] -mb-[3px] ml-[1px] bg-indigo-500" /></> : stage ? text : <span className="font-normal text-slate-400 dark:text-slate-500">{hint}</span>}</span>
            {icon && React.createElement(icon, { size: 16, className: 'shrink-0 text-slate-400' })}
        </div>
    </div>
);

// `className` sets the size
const Drop = ({ on, tap, className, icon, hint, children }) => (
    <span className={`relative rounded-[12px] border border-dashed border-slate-300 dark:border-white/25 text-slate-400 flex items-center justify-center gap-[8px] text-[13px] ${className}`}>
        {React.createElement(icon, { size: 20, strokeWidth: 1.9 })}{hint}
        <motion.span className="absolute -inset-px rounded-[12px] overflow-hidden flex items-center justify-center bg-white dark:bg-[#22313f] border border-slate-200 dark:border-white/12" initial={false} animate={on ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.85 }} transition={{ duration: 0.4, ease: EASE }}>{children}</motion.span>
        <Tap on={tap} />
    </span>
);

const Button = ({ children, tap, compact }) => (
    <div className={`relative ${compact ? 'h-[42px] text-[14.5px]' : 'h-[46px] text-[15px]'} rounded-[10px] bg-[#0079b8] text-white font-semibold flex items-center justify-center gap-[7px] overflow-hidden`}>{children}<Tap on={tap} dark /></div>
);

const Label = ({ children }) => <div className={`text-[12.5px] leading-[16px] font-medium whitespace-nowrap ${MUTED}`}>{children}</div>;
const PICKED = 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-400/15 dark:text-indigo-200';
const UNPICKED = `border-slate-200 dark:border-white/12 ${MUTED}`;
const image = 'w-full h-full object-cover';
const stack = (compact) => (compact ? 'space-y-[16px]' : 'h-full flex flex-col justify-between');

const StoreDetails = ({ s, compact }) => (
    <div className={stack(compact)}>
        <div className="flex"><Input compact={compact} label="Store Name" text={STORE.name} stage={s.name} hint="Your store name" /></div>
        <div className="flex gap-[12px]">
            <div className="shrink-0"><Label>Store Logo</Label><Drop on={s.logo} tap={compact && s.tap === 'logo'} className={`mt-[6px] ${compact ? 'w-[70px] h-[70px]' : 'w-[84px] h-[84px]'}`} icon={Upload}><Logo size={compact ? 52 : 62} /></Drop></div>
            <div className="flex-1 min-w-0"><Label>Store Banner</Label><Drop on={s.banner} tap={compact && s.tap === 'banner'} className={`mt-[6px] ${compact ? 'h-[70px]' : 'h-[84px]'}`} icon={ImagePlus} hint="Add banner"><img src={BANNER} alt="" draggable="false" className={image} /></Drop></div>
        </div>
        <div className="flex"><Input compact={compact} label="Store Address" text={STORE.address} stage={s.address} hint="Street, city" /></div>
        <Button compact={compact} tap={compact && s.tap === 'next'}>Next<ArrowRight size={16} strokeWidth={2.4} /></Button>
    </div>
);

const FirstProduct = ({ s, compact }) => (
    <div className={stack(compact)}>
        <div className="flex gap-[12px]">
            <div className="shrink-0"><Label>Photo</Label><Drop on={s.photo} tap={compact && s.tap === 'photo'} className={`mt-[6px] ${compact ? 'w-[112px] h-[112px]' : 'w-[128px] h-[128px]'}`} icon={ImagePlus}><img src={DRESS.src} alt="" draggable="false" className={image} /></Drop></div>
            <div className={`flex-1 min-w-0 flex flex-col ${compact ? 'gap-[10px]' : 'justify-between'}`}>
                <div className="flex-none flex"><Input compact={compact} label="Product Name" text={DRESS.name} stage={s.product} hint="Product name" /></div>
                <div className="flex-none flex"><Input compact={compact} label="Price" text={rupees(DRESS.price)} stage={s.price} hint="₹0" /></div>
            </div>
        </div>
        <div className="flex"><Input compact={compact} label="Category" text={DRESS.category} stage={s.category} hint="Select" icon={ChevronDown} /></div>
        <div>
            <Label>Sizes</Label>
            <div className="mt-[6px] flex gap-[8px]">{SIZES.map((x, i) => <span key={x} className={`flex-1 ${compact ? 'h-[36px]' : 'h-[40px]'} rounded-[9px] border text-[13.5px] font-medium flex items-center justify-center ${s.sizes ? PICKED : UNPICKED}`} style={{ transition: `all .3s ease ${s.sizes ? i * 0.07 : 0}s` }}>{x}</span>)}</div>
        </div>
        <Button compact={compact} tap={compact && s.tap === 'add'}>Add product</Button>
    </div>
);

const ProductList = ({ s, compact }) => (
    <div className={stack(compact)}>
        <div className={compact ? 'space-y-[5px]' : 'space-y-[7px]'}>
            {PRODUCTS.map((p, i) => (
                <div
                    key={p.id}
                    className={`${compact ? 'h-[42px]' : 'h-[48px]'} pl-[5px] pr-[13px] rounded-[10px] bg-white dark:bg-white/5 border border-slate-200 dark:border-white/12 flex items-center gap-[11px]`}
                    style={{ opacity: i < s.list ? 1 : 0, transform: i < s.list ? 'none' : 'translateY(14px)', transition: 'opacity .25s ease, transform .4s cubic-bezier(.2,.8,.2,1)' }}
                >
                    <img src={p.src} alt="" draggable="false" className={`${compact ? 'w-[32px] h-[32px]' : 'w-[37px] h-[37px]'} rounded-[7px] object-cover`} />
                    <span className={`flex-1 text-[14px] font-medium whitespace-nowrap ${STRONG}`}>{p.name}</span>
                    <span className={`text-[14px] font-semibold ${STRONG}`}>{rupees(p.price)}</span>
                    <Check size={16} strokeWidth={3} color={GREEN} />
                </div>
            ))}
        </div>
        <Button compact={compact} tap={compact && s.tap === 'next2'}>Next<ArrowRight size={16} strokeWidth={2.4} /></Button>
    </div>
);

const PAYMENTS = [
    { id: 'manual', title: 'Manual payment', text: 'Customers order on WhatsApp and pay you directly', icon: HandCoins },
    { id: 'online', title: 'Online payment', text: 'UPI, cards, netbanking and wallets on your store', icon: CreditCard },
];

const PaymentMode = ({ s, compact }) => (
    <div className={compact ? 'space-y-[14px]' : 'h-full flex flex-col gap-[16px]'}>
        <div className={`text-[14px] leading-[18px] font-medium ${STRONG}`}>How will customers pay?</div>
        {PAYMENTS.map(({ id, title, text, icon }) => {
            const on = s.payment === id;
            return (
                <div key={id} className={`relative ${compact ? 'h-[104px] px-[14px]' : 'flex-1 px-[18px]'} rounded-[13px] border flex items-center gap-[14px] overflow-hidden transition-colors duration-300 ${on ? PICKED : `bg-white dark:bg-white/5 ${UNPICKED}`}`}>
                    <span className={`w-[44px] h-[44px] rounded-[12px] flex items-center justify-center shrink-0 transition-colors duration-300 ${on ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-white/10'}`}>{React.createElement(icon, { size: 22, strokeWidth: 2 })}</span>
                    <span className="flex-1 min-w-0"><span className={`block text-[15px] leading-[20px] font-semibold ${STRONG}`}>{title}</span><span className="block mt-[2px] text-[13px] leading-[18px] text-slate-600 dark:text-slate-300">{text}</span></span>
                    <span className={`w-[20px] h-[20px] rounded-full border-2 flex items-center justify-center shrink-0 transition-colors duration-300 ${on ? 'border-indigo-600 dark:border-indigo-300' : 'border-slate-300 dark:border-white/30'}`}><span className="w-[10px] h-[10px] rounded-full bg-indigo-600 dark:bg-indigo-300" style={{ transform: `scale(${on ? 1 : 0})`, transition: 'transform .25s ease' }} /></span>
                    {id === 'online' && <Tap on={compact && s.tap === 'online'} />}
                </div>
            );
        })}
        <Button compact={compact} tap={compact && s.tap === 'launch'}>Launch store</Button>
    </div>
);

// The form slides from one to the next; the products take two of them
const FORMS = [
    { form: StoreDetails, step: 1, title: 'Store details' },
    { form: FirstProduct, step: 2, title: 'Add products' },
    { form: ProductList, step: 2, title: 'Add products' },
    { form: PaymentMode, step: 3, title: 'Payment mode' },
];
const SETUP_STEPS = 3;

export const SetupTitle = ({ s, compact }) => {
    const { step, title } = FORMS[s.pane];
    return (
        <div className="h-full px-[18px] flex items-center justify-between">
            <span className={`text-[15px] font-semibold whitespace-nowrap ${STRONG}`}>{title}</span>
            <span className="flex items-center gap-[9px]">
                <span className={`text-[12.5px] whitespace-nowrap ${MUTED}`}>{compact ? '' : 'Step '}{step} of {SETUP_STEPS}</span>
                <span className="relative w-[46px] h-[4px] rounded-full bg-slate-200 dark:bg-white/15 overflow-hidden"><span className="absolute inset-0 rounded-full" style={{ background: GREEN, transformOrigin: '0 0', transform: `scaleX(${step / SETUP_STEPS})`, transition: 'transform .5s cubic-bezier(.32,.72,0,1)' }} /></span>
            </span>
        </div>
    );
};

export const SetupForms = ({ s, compact }) => (
    <div className="absolute inset-0 overflow-hidden">
        <motion.div className="absolute inset-0 flex" initial={false} animate={{ x: `${-100 * s.pane}%` }} transition={{ duration: 0.5, ease: EASE }}>
            {FORMS.map(({ form }, i) => <div key={i} className={`w-full shrink-0 px-[18px] ${compact ? 'pt-[14px]' : 'h-full pt-[24px] pb-[24px]'}`}>{React.createElement(form, { s, compact })}</div>)}
        </motion.div>
    </div>
);

/* ----------------------------------------------------------- store is live */

export const LiveTitle = ({ on }) => (
    <div className="absolute inset-0 flex flex-col justify-center items-start">
        <motion.span className="w-[58px] h-[58px] rounded-full text-white flex items-center justify-center" style={{ background: GREEN }} initial={false} animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0 }} transition={on ? { type: 'spring', stiffness: 260, damping: 15, delay: 0.25 } : { duration: 0.2 }}><Check size={32} strokeWidth={3} /></motion.span>
        <motion.div className={`mt-[20px] text-[38px] leading-[43px] font-extrabold tracking-[-.03em] ${STRONG}`} {...rise(on, 3)}>Your store<br />is live</motion.div>
        <motion.div className="mt-[14px] h-[34px] px-[14px] rounded-full bg-emerald-50 dark:bg-emerald-400/12 text-emerald-800 dark:text-emerald-300 text-[14px] font-medium flex items-center gap-[8px] max-w-full" {...rise(on, 5)}><Globe size={15} className="shrink-0" /><span className="truncate">{STORE.domain}</span></motion.div>
    </div>
);

/* ----------------------------------------------------- the customer's steps */

const JOURNEY = [
    { id: 'browse', title: 'Opens your store', icon: House, tint: '#4f46e5' },
    { id: 'size', title: 'Picks a size', icon: Ruler, tint: '#db2777' },
    { id: 'product', title: 'Adds to cart', icon: ShoppingCart, tint: '#d97706' },
    { id: 'pay', title: 'Pays by UPI', icon: CreditCard, tint: '#2563eb' },
    { id: 'invoice', title: 'Gets the invoice on WhatsApp', short: 'Gets the invoice', icon: FileText, tint: '#0d9488' },
];
const stepOf = (s) => JOURNEY.findIndex((x) => x.id === s.lit);
const statusOf = (i, s) => (i === stepOf(s) ? 'active' : i < stepOf(s) ? 'done' : 'waiting');

export const Journey = ({ s, on }) => (
    <div className="absolute inset-0 flex flex-col justify-center gap-[12px]">
        <motion.div className={`mb-[8px] text-[21px] leading-[27px] font-bold tracking-[-.01em] ${STRONG}`} {...rise(on, 1)}>Your customer</motion.div>
        {JOURNEY.map((step, i) => {
            const status = statusOf(i, s);
            const active = status === 'active';
            return (
                <motion.div key={step.id} {...rise(on, 2 + i)}>
                    <div className={`h-[58px] px-[13px] rounded-[13px] border-slate-200 dark:border-white/12 ${cardShell} flex items-center gap-[13px]`} style={{ ...cardStyle(active), ...(active && { background: GREEN }), transition: 'background-color .35s ease, box-shadow .4s ease, border-color .3s ease' }}>
                        <IconTile node={step} status={status} size={34} />
                        <span className={`text-[15px] font-semibold whitespace-nowrap transition-colors duration-300 ${active ? 'text-white' : status === 'waiting' ? MUTED : STRONG}`}>{step.title}</span>
                    </div>
                </motion.div>
            );
        })}
    </div>
);

/** On phones: only the current step, in one line, with a dot for each. */
export const JourneyLine = ({ s }) => (
    <div className="relative h-full">
        {JOURNEY.map((step, i) => (
            <div key={step.id} className="absolute inset-0 px-[16px] flex items-center gap-[12px]" style={{ opacity: i === stepOf(s) ? 1 : 0, transform: i === stepOf(s) ? 'none' : `translateY(${i < stepOf(s) ? -10 : 10}px)`, transition: 'opacity .3s ease, transform .4s cubic-bezier(.2,.8,.2,1)' }}>
                <span className="w-[36px] h-[36px] rounded-[10px] text-white flex items-center justify-center shrink-0" style={{ background: GREEN }}>{React.createElement(step.icon, { size: 19, strokeWidth: 2.1 })}</span>
                <span className={`flex-1 min-w-0 text-[15px] leading-[19px] font-semibold ${STRONG}`}>{step.short || step.title}</span>
            </div>
        ))}
        <span className="absolute right-[16px] top-1/2 -mt-[3px] flex gap-[5px]">{JOURNEY.map((x, i) => <span key={x.id} className={`h-[6px] rounded-full ${i <= stepOf(s) ? '' : 'bg-slate-300 dark:bg-white/20'}`} style={{ width: i === stepOf(s) ? 16 : 6, background: i <= stepOf(s) ? GREEN : undefined, transition: 'width .3s ease, background-color .3s ease' }} />)}</span>
    </div>
);

/* ------------------------------------------------------------ all features */

const FEATURES = [
    ['Products', Package], ['Categories', Tags], ['Variations', Ruler], ['Inventory', Boxes], ['Orders', ShoppingBag], ['Invoices', FileText],
    ['POS', ScanBarcode], ['Quotations', ReceiptText], ['Customers', Users], ['Promo Codes', Percent], ['Shoppable Videos', SquarePlay],
    ['Abandoned Cart', ShoppingCart], ['Themes', LayoutTemplate], ['Visual Editor', PanelsTopLeft], ['Custom Domain', Globe], ['SEO & Tracking', Search],
    ['WhatsApp Notifications', Bell], ['Shipping Labels', Truck], ['Bulk Import', FileSpreadsheet], ['Pages & Policies', ClipboardList], ['Analytics', BarChart3],
];

// `small` is for the narrowest phones
export const Features = ({ on, compact, small }) => (
    <div className={`absolute inset-0 flex flex-col items-center justify-center ${compact ? 'px-[12px]' : 'px-[30px]'}`}>
        <motion.div className={`text-center font-extrabold tracking-[-.025em] ${STRONG} ${small ? 'text-[20px] leading-[26px]' : compact ? 'text-[24px] leading-[30px]' : 'text-[31px] leading-[38px]'}`} {...rise(on, 0)}>Everything your store needs</motion.div>
        <div className={`flex flex-wrap justify-center ${small ? 'mt-[16px] gap-[6px]' : compact ? 'mt-[20px] gap-[8px]' : 'mt-[28px] gap-[10px]'}`}>
            {FEATURES.map(([name, icon], i) => (
                <motion.span
                    key={name}
                    className={`rounded-full bg-white dark:bg-[#22313f] border border-slate-200 dark:border-white/12 font-medium whitespace-nowrap flex items-center ${STRONG} ${small ? 'h-[31px] pl-[8px] pr-[10px] gap-[5px] text-[12px]' : compact ? 'h-[35px] pl-[10px] pr-[13px] gap-[6px] text-[13px]' : 'h-[40px] pl-[13px] pr-[16px] gap-[8px] text-[14px]'}`}
                    style={{ boxShadow: '0 1px 2px rgba(15,23,42,.06)' }}
                    initial={false}
                    animate={on ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 12, scale: 0.92 }}
                    transition={on ? { duration: 0.4, delay: 0.3 + i * 0.055, ease: EASE } : { duration: 0.2 }}
                >
                    {React.createElement(icon, { size: small ? 13 : compact ? 15 : 17, strokeWidth: 2.1, color: GREEN })}{name}
                </motion.span>
            ))}
        </div>
    </div>
);
