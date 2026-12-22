import React from 'react';
import {
    Building2, CircleCheck, CreditCard, EllipsisVertical, FileText, House, Lock, Menu, Minus, Plus, Search, ShoppingBag,
    SlidersHorizontal, Smartphone, Wallet, X,
} from 'lucide-react';
import { CHAT_BG, ChatBubble, ChatRow, DateChip, PhoneShell, StatusBar, WhatsAppScreen } from './PhoneFrame';
import { GLIDE, Layer, Sheet, Tap } from './phoneKit';
import { BAG, BUYER, ORDER, PHOTOS, PRODUCTS, SHIRT, SIZE, SIZES, STORE, STORE_LINK, TOTAL, rupees } from './storeSample';

/**
 * The customer's phone in the Online Store visual, one component per screen. The store is a light copy of the
 * app's "Vogue" theme (utils/wastoreThemes.js): same buttons, order and wording. The real pages are not
 * imported, because they load data, carts and tracking.
 *
 * `f` is what the phone shows. Every screen stays mounted and fades or slides over the one below, so opening
 * and closing one never jumps.
 */

const LINE = '#ececec';
const BUTTON = 'relative h-[48px] flex items-center justify-center gap-[8px] text-[16px] font-semibold whitespace-nowrap overflow-hidden';

const Photo = ({ item, className = '', style }) => (
    <img src={item.src} alt="" draggable="false" className={`object-cover ${className}`} style={{ objectPosition: item.at, ...style }} />
);
const appear = (on) => ({ opacity: on ? 1 : 0, transform: on ? 'none' : 'scale(.94)', transition: `opacity .35s ease, transform .5s ${GLIDE}` });

/* --------------------------------------------------------------- the store */

export const Logo = ({ size, on = true }) => (
    <span className="rounded-full bg-black text-white flex items-center justify-center font-semibold shrink-0" style={{ width: size, height: size, fontSize: size * 0.5, ...appear(on) }}>T</span>
);

const StoreHeader = ({ f }) => (
    <div className="relative shrink-0 h-[56px] px-[16px] flex items-center justify-between border-b bg-white z-[1]" style={{ borderColor: LINE }}>
        <Menu size={22} strokeWidth={1.8} />
        <span className="absolute inset-x-0 flex items-center justify-center gap-[8px]">
            <Logo size={26} on={f.logo} />
            <span className="relative text-[17px] font-semibold tracking-[.02em]">
                <span style={appear(f.name)}>{STORE.name}</span>
                <span className="absolute left-0 top-1/2 -mt-[5px] w-full h-[10px] rounded-full bg-[#ececec] transition-opacity duration-300" style={{ opacity: f.name ? 0 : 1 }} />
            </span>
        </span>
        <span className="flex gap-[14px]">
            <Search size={21} strokeWidth={1.8} />
            <span className="relative">
                <ShoppingBag size={21} strokeWidth={1.8} />
                <span className="absolute -right-[7px] -top-[6px] w-[16px] h-[16px] rounded-full bg-black text-white text-[10px] leading-[16px] text-center font-semibold" style={{ transform: `scale(${f.count ? 1 : 0})`, transition: `transform .3s ${GLIDE}` }}>{f.count || 1}</span>
            </span>
        </span>
    </div>
);

const ProductCard = ({ p, on, f }) => (
    <div className="relative h-[252px] rounded-[16px] border overflow-hidden bg-white" style={{ borderColor: LINE }}>
        <div className="relative h-[144px] bg-[#f4f4f4] overflow-hidden"><Photo item={p} className="w-full h-full" style={appear(on)} /></div>
        <div className="px-[11px] pt-[9px]" style={{ ...appear(on), transform: 'none' }}>
            <div className="text-[15px] leading-[20px]">{p.name}</div>
            <div className="mt-[1px] text-[15.5px] leading-[20px] font-semibold whitespace-nowrap">{rupees(p.price)}{p.was && <s className="ml-[6px] text-[13px] font-normal text-[#767676]">{rupees(p.was)}</s>}</div>
            <div className="relative mt-[9px] h-[36px] rounded-[11px] border border-black text-[14px] font-medium flex items-center justify-center overflow-hidden">{p.sizes ? 'Select Size' : 'Add to Cart'}{p.id === 'shirt' && <Tap on={f.tap === 'selectSize'} />}</div>
        </div>
        {p.id === 'bag' && <span className="absolute inset-x-0 top-0 h-[144px]"><Tap on={f.tap === 'bag'} dark /></span>}
    </div>
);

const Home = ({ f }) => (
    <div className="relative flex-1 min-h-0 overflow-hidden">
        <div className="relative h-[136px] overflow-hidden">
            <img src={PHOTOS.rack} alt="" draggable="false" className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-black/45 text-white px-[18px] flex flex-col justify-center items-start">
                <span className="text-[23px] leading-[27px] font-semibold">New summer edit</span>
                <span className="mt-[10px] h-[32px] px-[16px] rounded-full bg-white text-black text-[14px] leading-[32px] font-medium">Shop now</span>
            </div>
        </div>
        <div className="px-[16px] pt-[16px]">
            <div className="text-[19px] leading-[24px] font-semibold">Trending Now</div>
            <div className="mt-[12px] grid grid-cols-2 gap-[12px]">{PRODUCTS.map((p, i) => <ProductCard key={p.id} p={p} on={i < f.items} f={f} />)}</div>
        </div>
    </div>
);

// Opens from "Select Size" on the home page (components/PublicQuickAddModal.jsx)
const SizeSheet = ({ f }) => (
    <Sheet on={f.sheet}>
        <div className="px-[18px] pt-[10px] pb-[10px]">
            <div className="flex items-center justify-between text-[18px] leading-[24px] font-semibold">Select Options<X size={22} strokeWidth={1.8} /></div>
            <div className="mt-[14px] flex items-center gap-[14px]">
                <Photo item={SHIRT} className="w-[82px] h-[82px] rounded-[14px]" />
                <div><div className="text-[17px] leading-[22px] font-medium">{SHIRT.name}</div><div className="mt-[3px] text-[20px] leading-[25px] font-semibold">{rupees(SHIRT.price)}<s className="ml-[7px] text-[14px] font-normal opacity-60">{rupees(SHIRT.was)}</s></div></div>
            </div>
            <div className="mt-[18px] text-[16px] font-medium">Select Size</div>
            <div className="mt-[10px] flex gap-[10px]">
                {SIZES.map((x) => {
                    const on = x === SIZE && f.size;
                    return <span key={x} className={`relative flex-1 h-[46px] rounded-[12px] border-[1.5px] flex items-center justify-center text-[16px] font-medium transition-colors duration-200 ${on ? 'bg-black border-black text-white dark:bg-white dark:border-white dark:text-black' : 'border-black/15 dark:border-white/20'}`}>{x}{x === SIZE && <Tap on={f.tap === 'size'} />}</span>;
                })}
            </div>
            <div className={`${BUTTON} mt-[18px] rounded-[14px] bg-black text-white dark:bg-white dark:text-black`}>Add to Cart<Tap on={f.tap === 'sheetAdd'} dark /></div>
        </div>
    </Sheet>
);

const ProductPage = ({ f }) => (
    <Layer on={f.page === 'product'} className="bg-white">
        <div className="relative flex-1 min-h-0 bg-[#f4f4f4]"><Photo item={BAG} className="absolute inset-0 w-full h-full" /></div>
        <div className="shrink-0 px-[16px] pt-[15px] pb-[20px]">
            <div className="text-[14px] leading-[18px] text-[#767676]">{BAG.category}</div>
            <div className="mt-[2px] text-[23px] leading-[29px] font-semibold">{BAG.name}</div>
            <div className="mt-[3px] text-[20px] leading-[26px] font-semibold">{rupees(BAG.price)}</div>
            <div className="mt-[8px] text-[15px] leading-[21px] text-[#5f5f5f]">{BAG.about}</div>
            <div className="mt-[16px] flex gap-[10px]">
                <span className="h-[48px] w-[98px] rounded-[14px] border border-[#d6d6d6] flex items-center justify-between px-[12px] text-[16px]"><Minus size={15} />1<Plus size={15} /></span>
                <span className={`${BUTTON} flex-1 rounded-[14px] bg-black text-white`}>Add to Cart<Tap on={f.tap === 'add'} dark /></span>
            </div>
        </div>
    </Layer>
);

const CartLine = ({ item, note }) => (
    <div className="flex items-center gap-[13px]">
        <Photo item={item} className="w-[70px] h-[70px] rounded-[12px] shrink-0" />
        <div className="flex-1 min-w-0"><div className="text-[16px] leading-[21px] font-medium">{item.name}</div><div className="text-[14px] leading-[19px] text-[#767676]">{note}</div></div>
        <span className="text-[16px] font-medium">{rupees(item.price)}</span>
    </div>
);

const CartDrawer = ({ f }) => (
    <div className="absolute inset-0 overflow-hidden" style={{ visibility: f.cart ? 'visible' : 'hidden', transition: f.cart ? 'none' : 'visibility 0s .32s' }}>
        <div className="absolute inset-0 bg-black" style={{ opacity: f.cart ? 0.4 : 0, transition: 'opacity .3s ease' }} />
        <div className="absolute inset-y-0 right-0 w-[304px] bg-white flex flex-col" style={{ transform: f.cart ? 'none' : 'translateX(102%)', transition: f.cart ? `transform .42s ${GLIDE}` : 'transform .3s ease-in' }}>
            <div className="h-[58px] px-[16px] flex items-center justify-between border-b text-[19px] font-semibold" style={{ borderColor: LINE }}>Your Cart<X size={22} strokeWidth={1.8} /></div>
            <div className="flex-1 p-[16px] space-y-[16px]"><CartLine item={SHIRT} note={`Size: ${SIZE}`} /><CartLine item={BAG} note="Qty: 1" /></div>
            <div className="shrink-0 px-[16px] pt-[14px] pb-[24px] border-t" style={{ borderColor: LINE }}>
                <div className="flex justify-between text-[19px] leading-[25px] font-semibold"><span>Total</span><span>{rupees(TOTAL)}</span></div>
                <div className={`${BUTTON} mt-[14px] rounded-[14px] bg-[#1fa855] text-white`}>Proceed to Checkout<Tap on={f.tap === 'checkout'} dark /></div>
            </div>
        </div>
    </div>
);

const Filled = ({ label, children }) => (
    <div><div className="text-[14px] leading-[18px] text-[#5f5f5f]">{label}</div><div className="mt-[5px] h-[44px] rounded-[11px] border border-[#dcdcdc] px-[13px] flex items-center text-[16px]">{children}</div></div>
);

const Checkout = ({ f }) => (
    <Layer on={f.page === 'checkout'} className="bg-white">
        <div className="shrink-0 h-[56px] px-[16px] flex items-center justify-between border-b text-[19px] font-semibold" style={{ borderColor: LINE }}>Delivery Details<X size={22} strokeWidth={1.8} /></div>
        <div className="flex-1 min-h-0 px-[16px] pt-[16px] space-y-[14px]"><Filled label="Name">{BUYER.name}</Filled><Filled label="Phone">{BUYER.phone}</Filled><Filled label="Address">{BUYER.address}</Filled></div>
        <div className="shrink-0 px-[16px] pt-[13px] pb-[22px] border-t" style={{ borderColor: LINE }}>
            <div className="flex justify-between text-[19px] leading-[25px] font-semibold"><span>Total</span><span>{rupees(TOTAL)}</span></div>
            <div className={`${BUTTON} mt-[13px] rounded-[14px] bg-black text-white`}>Pay &amp; Place Order<Tap on={f.tap === 'place'} dark /></div>
        </div>
    </Layer>
);

const METHODS = [
    { id: 'upi', name: 'UPI', icon: Smartphone },
    { id: 'card', name: 'Credit / Debit card', icon: CreditCard },
    { id: 'bank', name: 'Netbanking', icon: Building2 },
    { id: 'wallet', name: 'Wallet', icon: Wallet },
];

const RazorpaySheet = ({ f }) => (
    <Sheet on={f.pay}>
        <div className="mt-[10px] px-[18px] py-[14px] bg-[#0b2a6b] text-white flex items-center gap-[13px]">
            <span className="rounded-full bg-white p-[2px]"><Logo size={38} /></span>
            <span className="flex-1"><span className="block text-[16px] leading-[21px] font-medium">{STORE.name}</span><span className="block text-[13px] leading-[17px] text-white/75">Order {ORDER}</span></span>
            <span className="text-[21px] font-semibold">{rupees(TOTAL)}</span>
        </div>
        <div className="px-[18px] pt-[6px]">
            {METHODS.map((m) => {
                const on = m.id === 'upi' && f.method;
                return (
                    <div key={m.id} className="relative -mx-[18px] px-[18px] h-[52px] flex items-center gap-[14px] text-[16.5px] border-b border-black/8 dark:border-white/10 overflow-hidden">
                        <span className="absolute inset-0 bg-[#2563eb] transition-opacity duration-200" style={{ opacity: on ? 0.09 : 0 }} />
                        {React.createElement(m.icon, { size: 21, strokeWidth: 1.8, className: 'text-[#5f6368] dark:text-[#a8adb3]' })}
                        <span className="flex-1">{m.name}</span>
                        <span className={`w-[20px] h-[20px] rounded-full border-2 flex items-center justify-center transition-colors duration-200 ${on ? 'border-[#2563eb]' : 'border-black/25 dark:border-white/30'}`}><span className="w-[10px] h-[10px] rounded-full bg-[#2563eb]" style={{ transform: `scale(${on ? 1 : 0})`, transition: `transform .25s ${GLIDE}` }} /></span>
                        {m.id === 'upi' && <Tap on={f.tap === 'upi'} />}
                    </div>
                );
            })}
            <div className={`${BUTTON} mt-[16px] rounded-[12px] bg-[#2563eb] text-white`}>Pay {rupees(TOTAL)}<Tap on={f.tap === 'payNow'} dark /></div>
            <div className="py-[10px] flex items-center justify-center gap-[5px] text-[13px] text-[#5f6368] dark:text-[#a8adb3]"><Lock size={13} />Secured by Razorpay</div>
        </div>
    </Sheet>
);

const OrderPlaced = ({ f }) => (
    <Layer on={f.page === 'done'} className="bg-white">
        <div className="shrink-0 pt-[44px] pb-[36px] text-center text-white" style={{ background: 'linear-gradient(90deg, #16a34a, #059669)' }}>
            <CircleCheck size={60} strokeWidth={1.8} className="mx-auto" />
            <div className="mt-[12px] text-[28px] leading-[34px] font-bold">Order Confirmed!</div>
            <div className="mt-[3px] text-[16px] leading-[21px]">Thank you for your purchase.</div>
        </div>
        <div className="p-[18px]">
            <div className="rounded-[14px] bg-[#f6f6f6] px-[16px] py-[14px] flex justify-between text-[17px] leading-[22px] font-semibold"><span>#{ORDER}</span><span>{rupees(TOTAL)}</span></div>
            <div className="mt-[16px] space-y-[14px]"><CartLine item={SHIRT} note={`Size: ${SIZE}`} /><CartLine item={BAG} note="Qty: 1" /></div>
        </div>
    </Layer>
);

const Store = ({ f }) => (
    <div className="absolute inset-0 isolate flex flex-col bg-white text-black">
        {f.live ? (
            <div className="shrink-0 h-[80px] bg-white dark:bg-[#202124] text-[#3c4043] dark:text-[#e8eaed] relative z-[2]">
                <StatusBar time={f.time} className="text-[#202124] dark:text-[#e8eaed]" />
                <div className="h-[46px] pl-[14px] pr-[10px] flex items-center gap-[12px]">
                    <House size={20} strokeWidth={1.9} className="shrink-0" />
                    <span className="flex-1 min-w-0 h-[36px] rounded-full bg-[#f1f3f4] dark:bg-[#303134] px-[13px] flex items-center gap-[8px] text-[14.5px]"><SlidersHorizontal size={14} className="shrink-0" /><span className="truncate">{STORE_LINK}</span></span>
                    <EllipsisVertical size={20} className="shrink-0" />
                </div>
            </div>
        ) : <StatusBar time={f.time} className="bg-white text-black" />}
        <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 flex flex-col isolate">
                <StoreHeader f={f} />
                <div className="relative flex-1 min-h-0 flex flex-col"><Home f={f} /><ProductPage f={f} /></div>
            </div>
            <SizeSheet f={f} />
            <CartDrawer f={f} />
            <Checkout f={f} />
            <OrderPlaced f={f} />
            <RazorpaySheet f={f} />
        </div>
    </div>
);

/* ---------------------------------------------------------------- WhatsApp */

const WhatsAppIcon = ({ size }) => (
    <span className="rounded-full bg-[#25d366] text-white flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21l1.7-5A9 9 0 1 1 8 19.300z" /></svg>
    </span>
);

const Notification = ({ f }) => (
    <div
        className="absolute inset-x-[10px] top-[42px] z-[3] rounded-[24px] bg-white dark:bg-[#2a2f33] text-[#1f2328] dark:text-[#e8eaed] px-[14px] py-[13px] flex items-start gap-[12px] overflow-hidden"
        style={{ boxShadow: '0 10px 30px rgba(0,0,0,.28)', opacity: f.banner ? 1 : 0, transform: f.banner ? 'none' : 'translateY(-130px)', transition: f.banner ? `transform .5s ${GLIDE}, opacity .2s ease` : 'transform .3s ease-in, opacity .25s ease' }}
    >
        <WhatsAppIcon size={36} />
        <span className="flex-1 min-w-0">
            <span className="flex justify-between text-[15px] leading-[19px]"><b className="font-semibold">{STORE.name}</b><span className="text-[13px] opacity-60">now</span></span>
            <span className="block text-[14.5px] leading-[19px]">Thank you for placing your order with us!</span>
        </span>
        <Tap on={f.tap === 'banner'} />
    </div>
);

const Bold = ({ children }) => <b className="font-semibold">{children}</b>;

const InvoiceMessage = () => (
    <ChatBubble time="6:19">
        <span className="-mx-[5px] -mt-[1px] mb-[7px] rounded-[9px] bg-black/5 dark:bg-white/8 px-[10px] py-[10px] flex items-center gap-[10px]">
            <span className="w-[34px] h-[40px] rounded-[5px] bg-[#e5484d] text-white flex flex-col items-center justify-center shrink-0"><FileText size={17} strokeWidth={2} /><span className="text-[9px] leading-[11px] font-bold">PDF</span></span>
            <span className="min-w-0"><span className="block text-[14.5px] leading-[19px] whitespace-nowrap">Invoice_{ORDER}.pdf</span><span className="block text-[12.5px] leading-[16px] text-[#667781] dark:text-[#8fa3ad]">1 page, PDF</span></span>
        </span>
        Attached is your invoice for order {ORDER}.
    </ChatBubble>
);

const Chat = ({ f }) => (
    <Layer on={f.app === 'chat'} className={CHAT_BG}>
        <WhatsAppScreen name={STORE.name} initials="T" avatar="bg-[#111] text-white dark:bg-[#f2f2f2] dark:text-[#111]" time={f.time}>
            <ChatRow open><DateChip>Today</DateChip></ChatRow>
            <ChatRow open={f.msgs > 0}><ChatBubble time="6:19">Hi {BUYER.name.split(' ')[0]}, <Bold>thank you for placing your order with us!</Bold>{`\n\n`}Order: {ORDER}{`\n`}Paid: {rupees(TOTAL)}{`\n\n`}We will message you as soon as it ships.</ChatBubble></ChatRow>
            <ChatRow open={f.msgs > 1}><InvoiceMessage /></ChatRow>
        </WhatsAppScreen>
    </Layer>
);

export const StorePhone = ({ f, width, height }) => (
    <PhoneShell width={width} height={height}>
        <Store f={f} />
        <Notification f={f} />
        <Chat f={f} />
    </PhoneShell>
);
