import React from 'react';
import {
    Building2, Check, ChevronDown, CircleCheck, CreditCard, EllipsisVertical, ExternalLink, Grid3x3, House, Link as LinkIcon, Lock, Menu,
    MessageCircle, Minus, Play, Plus, Search, ShieldCheck, ShoppingBag, SlidersHorizontal, Smartphone, SquarePlay, Trash2, UserRound, X,
} from 'lucide-react';
import { CHAT_BG, ChatBubble, ChatRow, DateChip, PhoneShell, StatusBar, WhatsAppScreen } from './PhoneFrame';
import { GLIDE, Layer, Sheet, Tap } from './phoneKit';
import { BUYERS, PHOTOS, PRODUCTS, PROMO, SHIRT, SIZE, SIZES, STORE, STORE_LINK, TOTAL, rupees } from './storeSample';
import { screenHeight, useTyping } from './shared';

/**
 * A customer's phone in the Online Store visual, one component per screen. The store is a light copy of the
 * app's "Vogue" theme (utils/wastoreThemes.js): same sections, order and wording. The real pages are not
 * imported, because they load data, carts and tracking.
 *
 * `f` is what one phone shows. There are two phones, so two customers can shop side by side: `f.who` is
 * 'whatsapp' (came from a WhatsApp offer, orders on WhatsApp) or 'online' (came from Instagram, pays online).
 * Every screen stays mounted and fades over the one below, so opening and closing one never jumps.
 */

const LINE = '#ececec';
const BUTTON = 'relative h-[48px] flex items-center justify-center text-[15px] font-semibold whitespace-nowrap overflow-hidden';

const Typing = ({ text }) => useTyping(text, 70);

/* --------------------------------------------------------------- the store */

const Photo = ({ item, className = '', style }) => (
    <img src={item.src} alt="" draggable="false" className={`object-cover ${className}`} style={{ objectPosition: item.at, ...style }} />
);

const StoreHeader = ({ f }) => (
    <div className="shrink-0 relative z-[1] bg-white">
        <div className="bg-black text-white text-[13px] text-center overflow-hidden" style={{ height: f.bar ? 30 : 0, lineHeight: '30px', transition: `height .45s ${GLIDE}` }}>
            {rupees(PROMO.off)} off with code <b className="font-semibold">{PROMO.code}</b>
        </div>
        <div className="h-[54px] px-[16px] grid grid-cols-3 items-center border-b" style={{ borderColor: LINE }}>
            <Menu size={22} strokeWidth={1.8} />
            <span className="text-center text-[16px] font-medium uppercase tracking-[.2em] -mr-[.2em]">{STORE.name}</span>
            <span className="flex justify-end gap-[14px]">
                <Search size={21} strokeWidth={1.8} />
                <span className="relative">
                    <ShoppingBag size={21} strokeWidth={1.8} />
                    <span className="absolute -right-[7px] -top-[6px] w-[16px] h-[16px] rounded-full bg-black text-white text-[10px] leading-[16px] text-center font-semibold" style={{ transform: `scale(${f.added ? 1 : 0})`, transition: `transform .3s ${GLIDE}` }}>1</span>
                </span>
            </span>
        </div>
    </div>
);

const SectionTitle = ({ children }) => <div className="px-[16px] text-[19px] leading-[24px] font-medium">{children}</div>;

const PRODUCTS_Y = 398; // where "Trending Now" starts

const appear = (on) => ({ opacity: on ? 1 : 0, transform: on ? 'none' : 'scale(.94)', transition: `opacity .35s ease, transform .5s ${GLIDE}` });

const Home = ({ f }) => (
    <div className="relative flex-1 min-h-0 overflow-hidden">
        <div className="absolute inset-x-0 top-0" style={{ transform: `translateY(${f.scroll === 'products' ? -(PRODUCTS_Y - 16) : 0}px)`, transition: 'transform .8s cubic-bezier(.45,.05,.25,1)' }}>
            <div className="relative h-[124px] overflow-hidden">
                <img src={PHOTOS.rack} alt="" draggable="false" className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-black/45 text-white px-[18px] flex flex-col justify-center items-start">
                    <span className="text-[21px] leading-[25px] font-medium">The linen edit</span>
                    <span className="mt-[9px] h-[30px] px-[15px] rounded-full bg-white text-black text-[13px] leading-[30px] font-medium">Shop now</span>
                </div>
            </div>

            <div className="absolute inset-x-0 top-[142px]">
                <SectionTitle>Shop Through Video</SectionTitle>
                <div className="mt-[12px] px-[16px] flex gap-[12px]">
                    <div className="relative w-[140px] h-[200px] rounded-[16px] overflow-hidden bg-[#f3f3f3]">
                        <div className="absolute inset-0" style={appear(f.clip)}>
                            <Photo item={SHIRT} className="w-full h-full" />
                            <span className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.7), transparent 52%)' }} />
                            <span className="absolute left-1/2 top-[74px] -ml-[21px] w-[42px] h-[42px] rounded-full bg-white/90 text-black flex items-center justify-center"><Play size={18} fill="currentColor" className="ml-[2px]" /></span>
                            <span className="absolute inset-x-[11px] bottom-[11px] text-white text-[14px] leading-[18px] font-medium">{STORE.video}</span>
                        </div>
                        <Tap on={f.tap === 'clip'} dark />
                    </div>
                    <div className="relative w-[140px] h-[200px] rounded-[16px] overflow-hidden bg-[#f3f3f3]">
                        <div className="absolute inset-0" style={appear(f.clip)}>
                            <img src={PHOTOS.roses} alt="" draggable="false" className="w-full h-full object-cover" />
                            <span className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.7), transparent 52%)' }} />
                            <span className="absolute left-1/2 top-[74px] -ml-[21px] w-[42px] h-[42px] rounded-full bg-white/90 text-black flex items-center justify-center"><Play size={18} fill="currentColor" className="ml-[2px]" /></span>
                            <span className="absolute inset-x-[11px] bottom-[11px] text-white text-[14px] leading-[18px] font-medium">Market day</span>
                        </div>
                    </div>
                </div>
            </div>

            <div className="absolute inset-x-0" style={{ top: PRODUCTS_Y }}>
                <SectionTitle>Trending Now</SectionTitle>
                <div className="mt-[12px] px-[16px] grid grid-cols-2 gap-[12px]">
                    {PRODUCTS.map((p, i) => (
                        <div key={p.id} className="h-[206px] rounded-[16px] border overflow-hidden bg-white" style={{ borderColor: LINE }}>
                            <div className="relative h-[138px] bg-[#f6f6f6] overflow-hidden">
                                <Photo item={p} className="w-full h-full" style={appear(i < f.items)} />
                                {p.was && <span className="absolute left-[9px] top-[9px] h-[22px] px-[9px] rounded-full bg-black text-white text-[11.5px] leading-[22px]" style={appear(i < f.items)}>Sale</span>}
                            </div>
                            <div className="px-[11px] pt-[9px]" style={{ ...appear(i < f.items), transform: 'none' }}>
                                <div className="text-[15px] leading-[20px]">{p.name}</div>
                                <div className="mt-[2px] text-[15px] leading-[20px] font-medium whitespace-nowrap">{rupees(p.price)}{p.was && <s className="ml-[6px] text-[13px] font-normal text-[#767676]">{rupees(p.was)}</s>}</div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    </div>
);

// Two shots with slow camera movement stand in for a video, so there is no heavy file to load
const VideoPlayer = ({ f }) => {
    const shot = (n) => ({
        opacity: f.video >= n ? 1 : 0,
        transform: f.video >= n ? 'scale(1.16) translateY(-2.5%)' : 'scale(1)',
        transition: f.video >= n ? 'opacity .5s ease, transform 4.500s linear' : 'opacity .2s ease .3s, transform 0s .5s',
    });
    return (
        <Layer on={f.video > 0} from="scale(.94)" className="bg-black text-white">
            <Photo item={SHIRT} className="absolute inset-0 w-full h-full" style={shot(1)} />
            <img src={PHOTOS.roses} alt="" draggable="false" className="absolute inset-0 w-full h-full object-cover" style={shot(2)} />
            <span className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,.45), transparent 22%, transparent 55%, rgba(0,0,0,.72))' }} />
            <span className="absolute left-[16px] right-[62px] top-[18px] h-[3px] rounded-full bg-white/35 overflow-hidden"><span className="block h-full bg-white" style={{ transformOrigin: '0 0', transform: `scaleX(${f.video ? 0.72 : 0})`, transition: f.video ? 'transform 4.500s linear' : 'transform 0s .4s' }} /></span>
            <X size={26} className="absolute right-[16px] top-[8px]" />
            <div className="absolute inset-x-[14px] bottom-[30px]">
                <div className="text-[19px] leading-[24px] font-medium">{STORE.video}</div>
                <div className="relative mt-[12px] h-[78px] rounded-[18px] bg-white/22 border border-white/30 px-[10px] flex items-center gap-[12px] overflow-hidden" style={{ backdropFilter: 'blur(14px)' }}>
                    <Photo item={SHIRT} className="w-[56px] h-[56px] rounded-[11px]" />
                    <span className="flex-1"><span className="block text-[16px] leading-[21px] font-medium">{SHIRT.name}</span><span className="block text-[15px] leading-[20px]">{rupees(SHIRT.price)}</span></span>
                    <span className="relative w-[42px] h-[42px] rounded-full bg-white text-black flex items-center justify-center"><ShoppingBag size={19} strokeWidth={1.9} /><Tap on={f.tap === 'clipProduct'} /></span>
                </div>
            </div>
        </Layer>
    );
};

const ProductPage = ({ f }) => (
    <Layer on={f.page === 'product'} from="none" className="bg-white">
        <div className="relative flex-1 min-h-0 bg-[#f6f6f6]">
            <Photo item={SHIRT} className="absolute inset-0 w-full h-full" />
            <span className="absolute left-[14px] top-[14px] h-[24px] px-[11px] rounded-full bg-black text-white text-[12.500px] leading-[24px]">Sale</span>
        </div>
        <div className="shrink-0 px-[16px] pt-[14px] pb-[20px]">
            <div className="text-[13px] leading-[17px] text-[#767676]">{SHIRT.type}</div>
            <div className="mt-[2px] text-[22px] leading-[28px] font-medium">{SHIRT.name}</div>
            <div className="mt-[4px] text-[19px] leading-[24px] font-medium">{rupees(SHIRT.price)}<s className="ml-[8px] text-[15px] font-normal text-[#767676]">{rupees(SHIRT.was)}</s></div>
            <div className="mt-[14px] flex items-center gap-[10px]">
                <span className="mr-[4px] text-[15px]">Size</span>
                {SIZES.map((x) => {
                    const on = x === SIZE && f.size;
                    return <span key={x} className={`relative w-[48px] h-[42px] rounded-[11px] border flex items-center justify-center text-[15px] font-medium transition-colors duration-200 ${on ? 'bg-black border-black text-white' : 'bg-white border-[#d6d6d6]'}`}>{x}{x === SIZE && <Tap on={f.tap === 'size'} />}</span>;
                })}
            </div>
            <div className="mt-[16px] flex gap-[10px]">
                <span className="h-[48px] w-[96px] rounded-[15px] border border-[#d6d6d6] flex items-center justify-between px-[11px] text-[15px]"><Minus size={15} />1<Plus size={15} /></span>
                <span className={`${BUTTON} flex-1 rounded-[15px] border border-black uppercase tracking-[.08em] !text-[14px]`}>Add to Cart<Tap on={f.tap === 'add'} /></span>
            </div>
        </div>
    </Layer>
);

const CartDrawer = ({ f }) => (
    <div className="absolute inset-0 overflow-hidden" style={{ visibility: f.cart ? 'visible' : 'hidden', transition: f.cart ? 'none' : 'visibility 0s .32s' }}>
        <div className="absolute inset-0 bg-black" style={{ opacity: f.cart ? 0.4 : 0, transition: 'opacity .3s ease' }} />
        <div className="absolute inset-y-0 right-0 w-[302px] bg-white flex flex-col" style={{ transform: f.cart ? 'none' : 'translateX(102%)', transition: f.cart ? `transform .42s ${GLIDE}` : 'transform .3s ease-in' }}>
            <div className="h-[58px] px-[16px] flex items-center justify-between border-b text-[18px] font-medium" style={{ borderColor: LINE }}>Your Cart<X size={22} strokeWidth={1.8} /></div>
            <div className="flex-1 p-[16px] flex gap-[13px]">
                <Photo item={SHIRT} className="w-[80px] h-[80px] rounded-[12px]" />
                <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-[16px] leading-[21px] font-medium">{SHIRT.name}<Trash2 size={17} strokeWidth={1.8} className="text-[#8b8b8b]" /></div>
                    <div className="text-[13.500px] leading-[18px] text-[#767676]">Size: {SIZE}</div>
                    <div className="mt-[9px] flex items-center justify-between"><span className="h-[32px] w-[84px] rounded-[9px] border border-[#d6d6d6] flex items-center justify-between px-[9px] text-[14px]"><Minus size={13} />1<Plus size={13} /></span><span className="text-[15.500px] font-medium">{rupees(SHIRT.price)}</span></div>
                </div>
            </div>
            <div className="shrink-0 px-[16px] pt-[14px] pb-[24px] border-t" style={{ borderColor: LINE }}>
                <div className="flex justify-between text-[18px] leading-[24px] font-semibold"><span>Total</span><span>{rupees(SHIRT.price)}</span></div>
                <div className={`${BUTTON} mt-[14px] rounded-[14px] bg-[#1fa855] text-white !text-[16px]`}>Proceed to Checkout<Tap on={f.tap === 'checkout'} dark /></div>
            </div>
        </div>
    </div>
);

const Filled = ({ children, className = '' }) => <div className={`h-[42px] rounded-[10px] border border-[#dcdcdc] px-[12px] flex items-center text-[15px] whitespace-nowrap overflow-hidden ${className}`}>{children}</div>;

const Checkout = ({ f, tall }) => {
    const buyer = BUYERS[f.who];
    const applied = f.promo === 'applied';
    const heading = 'text-[16px] leading-[21px] font-semibold';
    return (
        <Layer on={f.page === 'checkout'} className="bg-white">
            <div className="shrink-0 h-[52px] px-[16px] flex items-center justify-between border-b text-[18px] font-medium" style={{ borderColor: LINE }}>Checkout<X size={22} strokeWidth={1.8} /></div>
            <div className="flex-1 min-h-0 px-[16px] pt-[14px]">
                {tall && (
                    <div className="mb-[16px] flex items-center gap-[12px] text-[15px]">
                        <Photo item={SHIRT} className="w-[46px] h-[46px] rounded-[10px]" />
                        <span className="flex-1"><span className="block leading-[20px] font-medium">{SHIRT.name}</span><span className="block text-[13.500px] leading-[18px] text-[#767676]">Size: {SIZE}</span></span>
                        <span className="font-medium">{rupees(SHIRT.price)}</span>
                    </div>
                )}
                <div className={heading}>Delivery Details</div>
                <div className="mt-[9px] flex gap-[9px]"><Filled className="flex-1">{buyer.name}</Filled><Filled className="flex-1">{buyer.phone}</Filled></div>
                <Filled className="mt-[9px]">{buyer.address}</Filled>
                <div className={`mt-[18px] ${heading}`}>Discount Code</div>
                <div className="mt-[9px] relative h-[42px]">
                    <div className="absolute inset-0 flex gap-[9px] transition-opacity duration-300" style={{ opacity: applied ? 0 : 1 }}>
                        <Filled className={`flex-1 ${f.promo === 'typing' ? '!border-black' : ''}`}>{f.promo ? <span className="font-medium">{f.promo === 'typing' ? <Typing text={PROMO.code} /> : PROMO.code}</span> : <span className="text-[#8b8b8b]">Enter promo code</span>}{f.promo === 'typing' && <span className="ml-[1px] w-[1.500px] h-[18px] bg-black" />}</Filled>
                        <span className="relative w-[84px] rounded-[10px] bg-black text-white text-[15px] font-medium flex items-center justify-center overflow-hidden">Apply<Tap on={f.tap === 'apply'} dark /></span>
                    </div>
                    <div className="absolute inset-0 rounded-[10px] bg-[#e9f7ee] border border-[#bfe5cc] text-[#14713a] px-[12px] flex items-center gap-[9px] text-[15px]" style={{ opacity: applied ? 1 : 0, transition: 'opacity .3s ease' }}><Check size={18} strokeWidth={2.600} />Coupon <b className="-mx-[4px] font-semibold">{PROMO.code}</b> applied!</div>
                </div>
            </div>
            <div className="shrink-0 px-[16px] pt-[12px] pb-[20px] border-t text-[15px] leading-[21px]" style={{ borderColor: LINE }}>
                <div className="flex justify-between"><span className="text-[#5f5f5f]">Subtotal</span><span>{rupees(SHIRT.price)}</span></div>
                <div className="overflow-hidden" style={{ height: applied ? 25 : 0, opacity: applied ? 1 : 0, transition: `height .4s ${GLIDE}, opacity .3s ease` }}><div className="pt-[4px] flex justify-between text-[#14713a]"><span>Discount ({PROMO.code})</span><span>-{rupees(PROMO.off)}</span></div></div>
                <div className="mt-[7px] flex justify-between text-[19px] leading-[25px] font-semibold"><span>Total</span><span>{rupees(applied ? TOTAL : SHIRT.price)}</span></div>
                <div className={`${BUTTON} mt-[12px] rounded-[14px] bg-black text-white !text-[16px]`}>{f.who === 'online' ? 'Pay & Place Order' : 'Place Order'}<Tap on={f.tap === 'place'} dark /></div>
            </div>
        </Layer>
    );
};

const METHODS = [
    { id: 'upi', name: 'UPI', about: 'Any UPI app', icon: Smartphone },
    { id: 'credit', name: 'Credit card', icon: CreditCard },
    { id: 'debit', name: 'Debit card', icon: CreditCard },
    { id: 'bank', name: 'Netbanking', icon: Building2 },
];

const PaySheet = ({ f }) => (
    <Sheet on={f.pay}>
        <div className="px-[18px] pt-[12px] pb-[8px]">
            <div className="flex items-end justify-between">
                <div><div className="text-[14px] leading-[19px] text-[#5f6368] dark:text-[#a8adb3]">Pay {STORE.name}</div><div className="text-[25px] leading-[32px] font-semibold">{rupees(TOTAL)}</div></div>
                <span className="mb-[6px] flex items-center gap-[5px] text-[13px] text-[#5f6368] dark:text-[#a8adb3]"><ShieldCheck size={16} />Secure</span>
            </div>
            <div className="mt-[12px] rounded-[16px] border border-black/12 dark:border-white/15 overflow-hidden">
                {METHODS.map((m) => {
                    const on = m.id === 'upi' && f.method;
                    return (
                        <div key={m.id} className="relative h-[50px] px-[14px] flex items-center gap-[13px] text-[16px] border-b last:border-b-0 border-black/8 dark:border-white/10 overflow-hidden">
                            <span className="absolute inset-0 bg-[#2563eb] transition-opacity duration-200" style={{ opacity: on ? 0.09 : 0 }} />
                            {React.createElement(m.icon, { size: 20, strokeWidth: 1.8, className: 'text-[#5f6368] dark:text-[#a8adb3]' })}
                            <span className="flex-1">{m.name}{m.about && <span className="ml-[8px] text-[13px] text-[#5f6368] dark:text-[#a8adb3]">{m.about}</span>}</span>
                            <span className={`w-[20px] h-[20px] rounded-full border-2 flex items-center justify-center transition-colors duration-200 ${on ? 'border-[#2563eb]' : 'border-black/25 dark:border-white/30'}`}><span className="w-[10px] h-[10px] rounded-full bg-[#2563eb]" style={{ transform: `scale(${on ? 1 : 0})`, transition: `transform .25s ${GLIDE}` }} /></span>
                            {m.id === 'upi' && <Tap on={f.tap === 'upi'} />}
                        </div>
                    );
                })}
            </div>
            <div className={`${BUTTON} mt-[14px] rounded-[14px] bg-[#2563eb] text-white !text-[16px] gap-[8px]`}><Lock size={16} />Pay {rupees(TOTAL)}<Tap on={f.tap === 'payNow'} dark /></div>
        </div>
    </Sheet>
);

const OrderPlaced = ({ f }) => {
    const online = f.who === 'online';
    return (
        <Layer on={f.page === 'done'} className="bg-white">
            <div className="shrink-0 pt-[26px] pb-[24px] text-center text-white" style={{ background: 'linear-gradient(90deg, #16a34a, #059669)' }}>
                <CircleCheck size={50} strokeWidth={1.900} className="mx-auto" />
                <div className="mt-[9px] text-[26px] leading-[32px] font-bold">Order Confirmed!</div>
                <div className="mt-[2px] text-[15px] leading-[20px]">Thank you for your purchase.</div>
            </div>
            <div className="p-[16px]">
                <div className="rounded-[14px] bg-[#f6f6f6] p-[13px] flex items-center gap-[12px]">
                    <Photo item={SHIRT} className="w-[54px] h-[54px] rounded-[10px]" />
                    <div className="flex-1 min-w-0">
                        <div className="text-[17px] leading-[22px] font-semibold">#{BUYERS[f.who].order}</div>
                        <div className="text-[14px] leading-[19px] text-[#5f5f5f]">{SHIRT.name}, size {SIZE}</div>
                    </div>
                    <span className="text-[16px] font-semibold">{rupees(TOTAL)}</span>
                </div>
                {online ? (
                    <div className="mt-[14px] h-[46px] rounded-[14px] bg-[#e9f7ee] text-[#14713a] flex items-center justify-center gap-[8px] text-[16px] font-medium"><Check size={18} strokeWidth={2.600} />Paid by UPI</div>
                ) : (
                    <div className="mt-[14px] rounded-[16px] bg-[#f0faf3] border border-[#c4e8d0] px-[14px] pt-[14px] pb-[15px] text-center">
                        <div className="text-[17px] leading-[22px] font-semibold">Confirm on WhatsApp</div>
                        <div className="mt-[4px] text-[14px] leading-[19px] text-[#5f5f5f]">Send your order details to the store owner to finalize your purchase.</div>
                        <div className={`${BUTTON} mt-[13px] rounded-[13px] bg-[#1fa855] text-white !text-[16px] gap-[8px]`}><MessageCircle size={20} />Send to WhatsApp<Tap on={f.tap === 'send'} dark /></div>
                    </div>
                )}
                <div className={`${BUTTON} mt-[12px] rounded-[13px] bg-[#111827] text-white !text-[16px] gap-[8px]`}><ShoppingBag size={18} />Continue Shopping</div>
            </div>
        </Layer>
    );
};

const Store = ({ f, tall }) => (
    <div className="absolute inset-0 isolate flex flex-col bg-white text-black">
        {f.live ? (
            <div className="shrink-0 h-[80px] bg-white dark:bg-[#202124] text-[#3c4043] dark:text-[#e8eaed] relative z-[2]">
                <StatusBar time={f.time} className="text-[#202124] dark:text-[#e8eaed]" />
                <div className="h-[46px] pl-[14px] pr-[10px] flex items-center gap-[12px]">
                    <House size={20} strokeWidth={1.900} className="shrink-0" />
                    <span className="flex-1 min-w-0 h-[36px] rounded-full bg-[#f1f3f4] dark:bg-[#303134] px-[13px] flex items-center gap-[8px] text-[14.500px]"><SlidersHorizontal size={14} className="shrink-0" /><span className="truncate">{STORE_LINK}</span></span>
                    <EllipsisVertical size={20} className="shrink-0" />
                </div>
            </div>
        ) : <StatusBar time={f.time} className="bg-white text-black" />}
        <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 flex flex-col isolate">
                <StoreHeader f={f} />
                <div className="relative flex-1 min-h-0 flex flex-col">
                    <Home f={f} />
                    <ProductPage f={f} />
                </div>
            </div>
            <VideoPlayer f={f} />
            <CartDrawer f={f} />
            <Checkout f={f} tall={tall} />
            <OrderPlaced f={f} />
            <PaySheet f={f} />
        </div>
    </div>
);

/* ------------------------------------------------------ where they come from */

const POSTS = [SHIRT, PRODUCTS[1], { id: 'roses', src: PHOTOS.roses }, PRODUCTS[2], { id: 'rack', src: PHOTOS.rack }, PRODUCTS[3]];

const InstagramProfile = ({ f }) => (
    <Layer on={f.app === 'instagram'} from="scale(1.03)" className="bg-white dark:bg-[#0c1014] text-[#0c1014] dark:text-[#f5f5f5]">
        <StatusBar time={f.time} className="text-[#0c1014] dark:text-[#f5f5f5]" />
        <div className="shrink-0 h-[46px] px-[16px] flex items-center gap-[5px] text-[20px] font-bold">threadly<ChevronDown size={18} strokeWidth={2.400} /><span className="flex-1" /><Menu size={24} strokeWidth={1.900} /></div>
        <div className="shrink-0 px-[16px] pt-[6px] flex items-center">
            <span className="w-[78px] h-[78px] rounded-full bg-[#1c1c1c] text-white flex items-center justify-center text-[30px]" style={{ boxShadow: '0 0 0 3px #fff, 0 0 0 4px #d4d4d4' }}>T</span>
            {[['64', 'posts'], ['3,120', 'followers'], ['210', 'following']].map(([n, label]) => <span key={label} className="flex-1 text-center"><span className="block text-[17px] leading-[21px] font-bold">{n}</span><span className="block text-[14px] leading-[18px]">{label}</span></span>)}
        </div>
        <div className="shrink-0 px-[16px] pt-[11px] text-[15px] leading-[20px]">
            <div className="font-bold">{STORE.name}</div>
            <div>{STORE.about}</div>
            <div className="relative mt-[3px] -mx-[6px] h-[32px] px-[6px] rounded-[8px] flex items-center gap-[6px] font-semibold text-[#24509b] dark:text-[#a9c3ff] overflow-hidden"><LinkIcon size={16} strokeWidth={2.400} className="shrink-0" /><span className="truncate">{STORE_LINK}</span><Tap on={f.tap === 'link'} /></div>
        </div>
        <div className="shrink-0 px-[16px] pt-[9px] flex gap-[8px] text-[15px] font-semibold">
            <span className="flex-1 h-[36px] rounded-[9px] bg-[#4353f0] text-white flex items-center justify-center">Follow</span>
            <span className="flex-1 h-[36px] rounded-[9px] bg-[#eceef1] dark:bg-[#24292f] flex items-center justify-center">Message</span>
        </div>
        <div className="shrink-0 mt-[12px] h-[42px] flex items-center border-t border-black/8 dark:border-white/10">
            {[Grid3x3, SquarePlay, UserRound].map((icon, i) => <span key={i} className={`flex-1 h-full flex items-center justify-center ${i ? 'text-[#8a8f94]' : 'border-b-2 border-current'}`}>{React.createElement(icon, { size: 23, strokeWidth: 1.900 })}</span>)}
        </div>
        <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-3 gap-[2px] content-start">
            {POSTS.map((p) => <Photo key={p.id} item={p} className="w-full h-[154px]" />)}
        </div>
    </Layer>
);

const Bold = ({ children }) => <b className="font-semibold">{children}</b>;

const OfferMessage = ({ pressed }) => (
    <ChatBubble time="6:12" buttons={['Shop now']} buttonIcon={ExternalLink} pressed={pressed ? 0 : undefined}>
        <img src={PHOTOS.rack} alt="" draggable="false" className="-ml-[6px] -mt-[2px] mb-[7px] w-[260px] max-w-none h-[122px] rounded-[9px] object-cover" />
        <Bold>The linen edit is here</Bold>{`\n`}Take {rupees(PROMO.off)} off your first order with code <Bold>{PROMO.code}</Bold>.
    </ChatBubble>
);

const Chat = ({ f }) => {
    const buyer = BUYERS[f.who];
    const first = buyer.name.split(' ')[0];
    return (
        <Layer on={f.app === 'chat'} className={CHAT_BG}>
            <WhatsAppScreen name={STORE.name} initials="T" avatar="bg-[#1c1c1c] text-white dark:bg-[#f2f2f2] dark:text-[#111]" time={f.time} typing={f.typing} draft={f.draft} prefilled sending={f.tap === 'sendOrder'}>
                <ChatRow open><DateChip>Today</DateChip></ChatRow>
                {f.who === 'whatsapp' ? (
                    <>
                        <ChatRow open={f.msgs > 0}><OfferMessage pressed={f.tap === 'shopNow'} /></ChatRow>
                        <ChatRow open={f.msgs > 1}>
                            <ChatBubble from="user" time="6:18" read={f.typing || f.msgs > 2}>
                                <Bold>New Order Request</Bold>{`\n1. `}<Bold>{SHIRT.name}</Bold> (Size: {SIZE}){`\n`}Discount ({PROMO.code}): -{rupees(PROMO.off)}{`\n`}<Bold>Final Total: {rupees(TOTAL)}</Bold>
                            </ChatBubble>
                        </ChatRow>
                        <ChatRow open={f.msgs > 2}><ChatBubble time="6:18">Thank you, {first}! You can pay {rupees(TOTAL)} by UPI on this number, or cash on delivery.</ChatBubble></ChatRow>
                    </>
                ) : (
                    <>
                        <ChatRow open={f.msgs > 0}><ChatBubble time="6:19">Hi {first}, we received your payment of <Bold>{rupees(TOTAL)}</Bold> for order <Bold>{buyer.order}</Bold>.</ChatBubble></ChatRow>
                        <ChatRow open={f.msgs > 1}>
                            <ChatBubble time="6:40">
                                Great news! Your order <Bold>{buyer.order}</Bold> from {STORE.name} has been shipped.{`\n\n`}<Bold>Carrier:</Bold> Swift Courier{`\n`}<Bold>Track your order here:</Bold>{`\n`}<span className="text-[#1c6dd0] dark:text-[#53bdeb] underline">track.example/48213</span>
                            </ChatBubble>
                        </ChatRow>
                    </>
                )}
            </WhatsAppScreen>
        </Layer>
    );
};

/* ----------------------------------------------------------------- the phone */

export const StorePhone = ({ f, width, height, morph }) => (
    <PhoneShell width={width} height={height} morph={morph}>
        <Store f={f} tall={screenHeight(width, height) > 640} />
        <InstagramProfile f={f} />
        <Chat f={f} />
    </PhoneShell>
);
