import React from 'react';
import { motion } from 'framer-motion';
import { Check, Play, Plus } from 'lucide-react';
import { BUYERS, COUNTER, PRODUCTS, PROMO, SHIRT, SIZE, STORE, TOTAL, rupees } from './storeSample';
import { EASE, GREEN, cardShell, cardStyle, useTyping } from './shared';
import { IconTile } from './visualKit';
import { Tap } from './phoneKit';

/**
 * The shop owner's side of the Online Store visual: the cards the store is built from, then Orders, Inventory
 * and POS. Names and order statuses are the ones used in pages/WaStoreManager.
 * `s` is the state of the whole visual, `compact` the version for phones.
 */

const MUTED = 'text-slate-500 dark:text-slate-400';
const STRONG = 'text-slate-900 dark:text-white';
const BOX = 'border border-slate-200 dark:border-white/10';

const Photo = ({ item, className }) => <img src={item.src} alt="" draggable="false" className={`object-cover ${className}`} style={{ objectPosition: item.at }} />;

/* ------------------------------------------------------------ store manager */

const CARD_X = 15;
const HEAD_H = 38;

const drop = (shown) => ({
    initial: false,
    animate: shown ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.88, y: 10 },
    transition: shown ? { duration: 0.45, ease: EASE } : { duration: 0.2 },
});
const EMPTY = 'border border-dashed border-slate-300 dark:border-white/20 text-slate-400 dark:text-slate-500 flex items-center justify-center';

const ProductTile = ({ item, shown }) => (
    <div className="flex-1 min-w-0">
        <div className={`relative h-[43px] rounded-[8px] ${EMPTY}`}>
            <Plus size={15} />
            <motion.span className="absolute -inset-px rounded-[8px] overflow-hidden" {...drop(shown)}><Photo item={item} className="w-full h-full" /></motion.span>
        </div>
        <div className="mt-[4px] text-[11px] leading-[14px] transition-opacity duration-300" style={{ opacity: shown ? 1 : 0 }}>
            <div className={`truncate max-[359px]:text-[10px] max-[359px]:tracking-[-.02em] ${MUTED}`}>{item.name}</div>
            <div className={`font-semibold ${STRONG}`}>{rupees(item.price)}</div>
        </div>
    </div>
);

const Typing = ({ text }) => useTyping(text, 90);

const FIELD = `h-[28px] rounded-[7px] px-[10px] flex items-center text-[12.5px] font-medium whitespace-nowrap overflow-hidden`;

const SectionBody = ({ id, s }) => {
    if (id === 'products') return <div className="flex gap-[8px]">{PRODUCTS.map((p, i) => <ProductTile key={p.id} item={p} shown={i < s.items} />)}</div>;
    if (id === 'videos') {
        return (
            <div className="flex items-center gap-[10px]">
                <div className={`relative w-[62px] h-[43px] rounded-[8px] ${EMPTY}`}>
                    <Plus size={15} />
                    <motion.span className="absolute -inset-px rounded-[8px] overflow-hidden" {...drop(s.clip)}><Photo item={SHIRT} className="w-full h-full" /><span className="absolute inset-0 bg-black/25 text-white flex items-center justify-center"><Play size={15} fill="currentColor" /></span></motion.span>
                </div>
                <div className="flex-1 min-w-0 text-[12.5px] leading-[17px] transition-opacity duration-300" style={{ opacity: s.clip ? 1 : 0 }}>
                    <div className={`font-semibold truncate ${STRONG}`}>{STORE.video}</div>
                    <div className={`text-[11.5px] truncate ${MUTED}`}>Shows {SHIRT.name}, {rupees(SHIRT.price)}</div>
                </div>
            </div>
        );
    }
    if (id === 'promo') {
        const typing = s.promo === 1;
        return (
            <div className="flex gap-[8px]">
                <div
                    className={`${FIELD} flex-1 border bg-slate-50 dark:bg-white/5 ${STRONG} ${typing ? 'border-indigo-500 dark:border-indigo-400' : 'border-slate-200 dark:border-white/10'}`}
                    style={{ boxShadow: `0 0 0 3px rgba(99,102,241,${typing ? 0.16 : 0})`, transition: 'box-shadow .25s ease, border-color .25s ease' }}
                >
                    {typing ? <Typing text={PROMO.code} /> : s.promo ? PROMO.code : <span className="font-normal text-slate-400 dark:text-slate-500">Code</span>}
                    {typing && <span className="ml-[1px] w-[1.5px] h-[15px] bg-indigo-500" />}
                </div>
                <div className={`${FIELD} flex-1 ${BOX} bg-slate-50 dark:bg-white/5 ${STRONG}`}>{s.promo > 1 ? `${rupees(PROMO.off)} off` : <span className="font-normal text-slate-400 dark:text-slate-500">Discount</span>}</div>
            </div>
        );
    }
    return (
        <div className="flex gap-[8px]">
            {[['online', 'Pay online'], ['whatsapp', 'Order on WhatsApp']].map(([mode, label]) => {
                const on = s.mode === mode;
                return <div key={mode} className={`${FIELD} ${mode === 'online' ? 'flex-1' : 'flex-[1.45]'} justify-center border transition-colors duration-300 ${on ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-400/15 dark:text-indigo-200' : `border-slate-200 dark:border-white/10 ${MUTED}`}`}>{label}</div>;
            })}
        </div>
    );
};

export const ManagerSection = ({ sec, s, status }) => {
    const active = status === 'active';
    return (
        <div className={`absolute rounded-[11px] border-slate-200 dark:border-white/12 ${cardShell}`} style={{ left: CARD_X, right: CARD_X, top: sec.y, height: sec.h, ...cardStyle(active) }}>
            <div
                className={`flex items-center gap-[8px] px-[10px] rounded-t-[10px] border-b transition-colors duration-300 ${active ? 'border-transparent' : 'border-slate-100 dark:border-white/8'}`}
                style={{ height: HEAD_H - 1, background: active ? GREEN : 'transparent' }}
            >
                <IconTile node={sec} status={status} />
                <span className={`flex-1 text-[13px] font-semibold whitespace-nowrap transition-colors duration-300 ${active ? 'text-white' : status === 'waiting' ? MUTED : STRONG}`}>{sec.title}</span>
                <span className="text-[12px] font-medium text-white whitespace-nowrap" style={{ opacity: active ? 1 : 0, transition: active ? 'opacity .25s ease .15s' : 'opacity .1s ease' }}>{active ? s.note : ''}</span>
            </div>
            <div className="px-[10px] pt-[8px] transition-opacity duration-300" style={{ opacity: status === 'waiting' ? 0.6 : 1 }}><SectionBody id={sec.id} s={s} /></div>
        </div>
    );
};

/* ------------------------------------------------------------------ orders */

const STATUS = {
    Pending: 'bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
    Confirmed: 'bg-blue-100 text-blue-800 dark:bg-blue-400/15 dark:text-blue-300',
    Shipped: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-400/20 dark:text-indigo-200',
    Delivered: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300',
};
const Status = ({ name }) => <span className={`h-[22px] px-[9px] rounded-full text-[11.5px] leading-[22px] font-semibold whitespace-nowrap transition-colors duration-300 ${STATUS[name]}`}>{name}</span>;

const OrderTop = ({ item, name, order, sub, status, total, compact }) => (
    <div className={`${compact ? 'h-[62px]' : 'h-[75px]'} px-[11px] flex items-center gap-[11px]`}>
        <Photo item={item} className={`${compact ? 'w-[42px] h-[42px]' : 'w-[50px] h-[50px]'} rounded-[9px] shrink-0`} />
        <div className="flex-1 min-w-0">
            <div className={`text-[13px] leading-[17px] font-semibold truncate ${STRONG}`}>{name}<span className={`ml-[7px] text-[11.5px] font-normal max-[359px]:hidden ${MUTED}`}>#{order}</span></div>
            <div className={`mt-[1px] text-[12px] leading-[16px] truncate ${MUTED}`}>{sub}</div>
        </div>
        <div className="shrink-0 flex flex-col items-end gap-[3px]"><Status name={status} /><span className={`text-[12.5px] leading-[16px] font-semibold ${STRONG}`}>{rupees(total)}</span></div>
    </div>
);

// Opens like a new line in a chat, so the orders below slide down instead of jumping
const Arrives = ({ on, children }) => (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: on ? '1fr' : '0fr', opacity: on ? 1 : 0, transition: 'grid-template-rows .5s cubic-bezier(.2,.8,.2,1), opacity .35s ease .1s' }}>
        <div className="min-h-0 overflow-hidden -m-[8px] p-[8px]" style={on ? { overflow: 'visible' } : undefined}><div className="pb-[11px]">{children}</div></div>
    </div>
);

const ORDER_CARD = `rounded-[11px] border-slate-200 dark:border-white/12 ${cardShell}`;

export const OrdersPanel = ({ s, compact }) => {
    const { online, whatsapp } = BUYERS;
    const steps = ['Processing', 'Shipped', 'Delivered'];
    return (
        <div className="px-[15px] pt-[14px]">
            {!compact && (
                <div className="mb-[12px] grid grid-cols-2 gap-[10px]">
                    {[['New orders', s.orders], ['Sales today', rupees(s.orders * TOTAL)]].map(([label, value]) => (
                        <div key={label} className={`h-[66px] rounded-[11px] bg-white dark:bg-[#1d2b38] ${BOX} px-[12px] flex flex-col justify-center`}>
                            <span className={`text-[11.5px] leading-[15px] ${MUTED}`}>{label}</span>
                            <span className={`text-[18px] leading-[23px] font-semibold ${STRONG}`}><Count n={value} /></span>
                        </div>
                    ))}
                </div>
            )}
            <Arrives on={s.orders > 1}>
                <div className={ORDER_CARD} style={cardStyle(s.lit === 'online')}>
                    <OrderTop item={SHIRT} compact={compact} name={online.name} order={online.order} sub={compact ? 'Paid online' : `${SHIRT.name}, ${SIZE} · Paid online`} status={s.shipped ? 'Shipped' : 'Confirmed'} total={TOTAL} />
                    <div className="mx-[11px] pb-[11px] flex gap-[6px]">
                        {steps.map((x) => {
                            const on = x === 'Shipped' && s.shipped;
                            return <span key={x} className={`relative flex-1 h-[32px] rounded-[8px] border text-[12px] font-medium flex items-center justify-center gap-[4px] overflow-hidden transition-colors duration-300 ${on ? 'text-white border-transparent' : `border-slate-200 dark:border-white/12 ${MUTED}`}`} style={{ background: on ? GREEN : 'transparent' }}>{on && <Check size={13} strokeWidth={3} />}{x}{x === 'Shipped' && compact && <Tap on={s.tap === 'ship'} />}</span>;
                        })}
                    </div>
                </div>
            </Arrives>
            <Arrives on={s.orders > 0}>
                <div className={ORDER_CARD} style={cardStyle(s.lit === 'whatsapp')}><OrderTop item={SHIRT} compact={compact} name={whatsapp.name} order={whatsapp.order} sub={compact ? 'On WhatsApp' : `${SHIRT.name}, ${SIZE} · WhatsApp`} status="Pending" total={TOTAL} /></div>
            </Arrives>
            {!compact && <div className={`${ORDER_CARD} opacity-60`} style={cardStyle(false)}><OrderTop item={PRODUCTS[1]} name="Karan Jain" order="ORD-1047" sub="Straw Bag · Paid online" status="Delivered" total={PRODUCTS[1].price} /></div>}
        </div>
    );
};

/* ------------------------------------------------------- inventory and POS */

// A number that rolls over to its new value
const Count = ({ n }) => <motion.span key={n} className="inline-block" initial={{ opacity: 0, y: 9 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }}>{n}</motion.span>;

// `roomy`: a phone tall enough for one more row and larger photos
export const InventoryPanel = ({ s, compact, roomy }) => (
    <div className="px-[14px] pt-[10px]">
        <div className={`h-[26px] px-[10px] flex items-center justify-between text-[11.5px] ${MUTED}`}><span>Product</span><span>Available</span></div>
        {PRODUCTS.slice(0, !compact ? 4 : roomy ? 3 : 2).map((p) => {
            const followed = p.id === SHIRT.id;
            return (
                <div key={p.id} className={`mb-[9px] px-[10px] flex items-center gap-[11px] rounded-[11px] border-slate-200 dark:border-white/12 ${cardShell}`} style={{ height: compact ? 54 : 80, ...cardStyle(followed && s.lit === 'inventory') }}>
                    <Photo item={p} className={`${compact ? 'w-[38px] h-[38px]' : 'w-[52px] h-[52px]'} rounded-[9px] shrink-0`} />
                    <div className="flex-1 min-w-0">
                        <div className={`text-[13px] leading-[17px] font-semibold truncate ${STRONG}`}>{p.name}</div>
                        <div className="mt-[2px] text-[11.5px] leading-[15px] text-emerald-700 dark:text-emerald-400">In stock</div>
                    </div>
                    <span className={`text-[19px] leading-[24px] font-semibold tabular-nums transition-colors duration-300 ${followed && s.lit === 'inventory' ? 'text-emerald-600 dark:text-emerald-400' : STRONG}`}>{followed ? <Count n={s.stock} /> : p.stock}</span>
                </div>
            );
        })}
    </div>
);

export const PosPanel = ({ s, compact, roomy }) => {
    const row = compact ? 'h-[34px]' : 'h-[51px]';
    const sold = s.pos === 2;
    return (
        <div className="px-[14px] pt-[12px]">
            <div className="flex gap-[8px]">
                {PRODUCTS.map((p) => (
                    <div key={p.id} className="flex-1 min-w-0">
                        <div className={`relative ${!compact ? 'h-[78px]' : roomy ? 'h-[62px]' : 'h-[44px]'} rounded-[9px] overflow-hidden`}><Photo item={p} className="w-full h-full" />{p.id === SHIRT.id && compact && <Tap on={s.tap === 'posAdd'} />}</div>
                        <div className={`mt-[4px] text-[11.5px] leading-[15px] font-semibold ${STRONG}`}>{rupees(p.price)}</div>
                    </div>
                ))}
            </div>
            <div className={`${compact ? 'mt-[8px]' : 'mt-[14px]'} rounded-[11px] border-slate-200 dark:border-white/12 ${cardShell} px-[12px]`} style={cardStyle(s.lit === 'pos')}>
                {!compact && (
                    <div className={`${row} flex items-center justify-between border-b border-slate-100 dark:border-white/8 text-[12.5px]`}>
                        <span className={MUTED}>Customer</span><span className={`font-medium ${STRONG}`}>{COUNTER.name}</span>
                    </div>
                )}
                <div className={`relative ${row} border-b border-slate-100 dark:border-white/8 text-[12.5px]`}>
                    <span className={`absolute inset-0 flex items-center transition-opacity duration-200 ${MUTED}`} style={{ opacity: s.pos ? 0 : 1 }}>Tap a product to add it</span>
                    <motion.span className={`absolute inset-0 flex items-center gap-[9px] ${STRONG}`} {...drop(s.pos > 0)}><Photo item={SHIRT} className="w-[26px] h-[26px] rounded-[6px]" /><span className="flex-1 font-medium">{SHIRT.name} × 1</span>{rupees(SHIRT.price)}</motion.span>
                </div>
                <div className={`${row} flex items-center justify-between text-[14px] font-semibold ${STRONG}`}><span>Total</span><span>{rupees(s.pos ? SHIRT.price : 0)}</span></div>
                <div className={`relative mb-[12px] ${compact ? 'h-[36px]' : 'h-[44px]'} rounded-[9px] text-white text-[13px] font-semibold flex items-center justify-center overflow-hidden`} style={{ background: sold ? GREEN : '#0079b8', opacity: s.pos ? 1 : 0.5, transition: 'background-color .3s, opacity .3s' }}>
                    <span className="absolute transition-opacity duration-300" style={{ opacity: sold ? 0 : 1 }}>Checkout &amp; Invoice</span>
                    <span className="absolute flex items-center gap-[6px] transition-opacity duration-300" style={{ opacity: sold ? 1 : 0 }}><Check size={15} strokeWidth={3} />Invoice sent on WhatsApp</span>
                    {compact && <Tap on={s.tap === 'posPay'} dark />}
                </div>
            </div>
            {!compact && (
                <div className={`mt-[14px] flex justify-between text-[12px] transition-opacity duration-300 ${MUTED}`} style={{ opacity: sold ? 1 : 0 }}><span>Sale #{COUNTER.order}</span><span>Delivered</span></div>
            )}
        </div>
    );
};

/** The sum that ties it together: one stock for the online store and the shop counter. */
export const StockSum = ({ s, compact }) => {
    const part = (on, text, className = '') => <span className={`whitespace-nowrap ${className}`} style={{ opacity: on ? 1 : 0, transform: on ? 'none' : 'translateX(-6px)', transition: 'opacity .35s ease, transform .45s cubic-bezier(.2,.8,.2,1)' }}>{text}</span>;
    return (
        <div className={`h-full flex items-center justify-center ${compact ? 'gap-[7px] text-[12px]' : 'gap-[12px] text-[14px]'} font-medium text-slate-600 dark:text-slate-300`}>
            {part(true, compact ? '12' : '12 in stock')}
            {part(s.sum > 0, compact ? '− 2 store orders' : '− 2 online store orders')}
            {part(s.sum > 1, compact ? '− 1 counter' : '− 1 shop counter sale')}
            {part(s.sum > 1, '= 9 left', 'font-semibold text-emerald-700 dark:text-emerald-400')}
        </div>
    );
};
