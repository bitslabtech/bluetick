import React, { useEffect, useState } from 'react';
import {
    ArrowLeft, Camera, Check, ChevronLeft, ChevronRight, Copy, EllipsisVertical, Grip, House, Mail, MapPin, Maximize,
    MessageSquareText, MicOff, Pause, Phone, PhoneOff, Play, Search, SendHorizontal, Share2, SlidersHorizontal, Sparkles, Users, Volume2, X,
} from 'lucide-react';
import { CHAT_BG, ChatBubble, ChatRow, DateChip, GestureBar, PhoneShell, StatusBar, WhatsAppScreen } from './PhoneFrame';
import { GALLERY, LINK, OWNER, READY_MESSAGE } from './vcardSample';
import { screenHeight, useTyping } from './shared';
import sofa from '../../assets/locked-feature/sofa.webp';

/**
 * The customer's phone in the veCard visual, one component per screen. The card itself is a light copy of the
 * app's "Business & Trade" theme (pages/VcardThemes/BeautyVcard.jsx): same colours, order and wording. The theme
 * is not imported, because it brings forms, sliders and background animations that never stop.
 *
 * Every screen stays mounted and fades in over the card, so opening and closing one never jumps.
 */

const GOLD = '#c8a27c';
const INK = '#3d342b';
const MUTED = '#85766a';
const HAIR = '#f0e6dd';
const SERIF = '"Playfair Display", Georgia, "Times New Roman", serif';
const GLIDE = 'cubic-bezier(.2,.8,.2,1)';

const Typing = ({ text }) => useTyping(text, 40);
/** `stage`: 0 = nothing yet, 1 = being typed, 2 = filled in */
export const Fill = ({ text, stage }) => (stage === 0 ? null : stage === 1 ? <Typing text={text} /> : text);

// The customer's fingertip. Goes inside the button it presses, which has to be `relative`.
const Tap = ({ on, dark = false }) => (
    <span
        className={`absolute left-1/2 top-1/2 w-[42px] h-[42px] -ml-[21px] -mt-[21px] rounded-full pointer-events-none ${dark ? 'bg-white/45' : 'bg-[#2b2f33]/35'}`}
        style={{ opacity: on ? 1 : 0, transform: `scale(${on ? 1 : 1.5})`, transition: 'opacity .2s ease, transform .2s ease-out' }}
    />
);

const Layer = ({ on, from = 'translateY(36px)', className = '', children }) => (
    <div
        className={`absolute inset-0 flex flex-col overflow-hidden ${className}`}
        style={{
            opacity: on ? 1 : 0,
            transform: on ? 'none' : from,
            visibility: on ? 'visible' : 'hidden',
            transition: on ? `opacity .2s ease, transform .36s ${GLIDE}` : 'opacity .22s ease, transform .28s ease, visibility 0s .28s',
        }}
    >
        {children}
    </div>
);

const Sheet = ({ on, children }) => (
    <div className="absolute inset-0 overflow-hidden" style={{ visibility: on ? 'visible' : 'hidden', transition: on ? 'none' : 'visibility 0s .32s' }}>
        <div className="absolute inset-0 bg-black" style={{ opacity: on ? 0.42 : 0, transition: 'opacity .3s ease' }} />
        <div
            className="absolute inset-x-0 bottom-0 rounded-t-[26px] bg-white dark:bg-[#1f2427] text-[#1f2328] dark:text-[#e8eaed]"
            style={{ transform: on ? 'none' : 'translateY(102%)', transition: on ? `transform .42s ${GLIDE}` : 'transform .3s ease-in' }}
        >
            <span className="block mx-auto mt-[10px] w-[34px] h-[4px] rounded-full bg-black/20 dark:bg-white/25" />
            {children}
            <GestureBar />
        </div>
    </div>
);

const Logo = ({ size }) => (
    <span className="rounded-full bg-[#2f4a40] text-[#f3e6d3] flex items-center justify-center shrink-0" style={{ width: size, height: size, fontFamily: SERIF, fontSize: size * 0.32, letterSpacing: '-.01em' }}>O&amp;C</span>
);

/* ---------------------------------------------------------------- the card */

const HERO_H = 168;
const GALLERY_Y = 462;
const CARD_H = 946;
const TILE = 140;

const Blank = ({ w, h = 10 }) => <span className="inline-block rounded-full bg-[#e9dfd4]" style={{ width: w, height: h }} />;

const ContactTile = ({ icon, label, pressed, children }) => {
    const TileIcon = icon;
    return (
        <div className="relative rounded-[24px] bg-white border p-[14px] h-[116px] overflow-hidden" style={{ borderColor: HAIR, boxShadow: '0 4px 10px rgba(0,0,0,.02)' }}>
            <span className="w-[36px] h-[36px] rounded-full flex items-center justify-center" style={{ background: `${GOLD}1f`, color: GOLD }}><TileIcon size={18} /></span>
            <div className="mt-[9px] text-[11.5px] leading-[15px] font-bold uppercase tracking-[.05em]" style={{ color: '#a67f58' }}>{label}</div>
            <div className="mt-[2px] text-[14.5px] leading-[19px] font-semibold whitespace-nowrap" style={{ color: INK }}>{children}</div>
            <Tap on={pressed} />
        </div>
    );
};

const GalleryTile = ({ item, shown, pressed }) => (
    <div className="relative rounded-[16px] overflow-hidden" style={{ width: TILE, height: TILE, background: '#efe6dc' }}>
        <img
            src={item.src} alt="" draggable="false" className="w-full h-full object-cover"
            style={{ opacity: shown ? 1 : 0, transform: `scale(${shown ? 1 : 1.08})`, transition: `opacity .35s ease, transform .6s ${GLIDE}` }}
        />
        <span className="absolute inset-x-0 bottom-0 pt-[22px] pb-[8px] px-[10px] text-[12px] leading-[15px] font-semibold text-white truncate transition-opacity duration-300" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.65), transparent)', opacity: shown ? 1 : 0 }}>{item.name}</span>
        {item.video && <span className="absolute left-1/2 top-1/2 -ml-[20px] -mt-[20px] w-[40px] h-[40px] rounded-full bg-black/50 text-white flex items-center justify-center transition-opacity duration-300" style={{ opacity: shown ? 1 : 0 }}><Play size={18} fill="currentColor" className="ml-[2px]" /></span>}
        <Tap on={pressed} dark />
    </div>
);

// `live` = opened by the customer in a browser; otherwise the builder's live preview
const CardScreen = ({ s, live, height }) => {
    const viewH = height - (live ? 80 : 0);
    const scroll = s.scroll === 'gallery' ? Math.min(GALLERY_Y - 14, CARD_H - viewH) : 0;
    const has = (n) => (s.fill > n ? 2 : s.fill === n ? 1 : 0);
    const pill = 'relative flex-1 h-[48px] rounded-[30px] flex items-center justify-center text-[14px] font-semibold text-white whitespace-nowrap overflow-hidden';

    return (
        <div className="absolute inset-0 isolate flex flex-col bg-[#faf7f2]">
            {live ? (
                <div className="shrink-0 h-[80px] bg-white dark:bg-[#202124] text-[#3c4043] dark:text-[#e8eaed] relative z-10">
                    <StatusBar time={s.time} className="text-[#202124] dark:text-[#e8eaed]" />
                    <div className="h-[46px] pl-[14px] pr-[10px] flex items-center gap-[12px]">
                        <House size={20} strokeWidth={1.9} className="shrink-0" />
                        <span className="flex-1 min-w-0 h-[36px] rounded-full bg-[#f1f3f4] dark:bg-[#303134] px-[13px] flex items-center gap-[8px] text-[14.5px]"><SlidersHorizontal size={14} className="shrink-0" /><span className="truncate">{LINK}</span></span>
                        <EllipsisVertical size={20} className="shrink-0" />
                    </div>
                </div>
            ) : <StatusBar time={s.time} className={`!absolute inset-x-0 top-0 z-10 transition-colors duration-500 ${scroll ? 'bg-[#faf7f2] text-[#3d342b]' : 'text-white'}`} />}

            <div className="relative flex-1 min-h-0 overflow-hidden">
                <div className="absolute inset-x-0 top-0" style={{ height: CARD_H, transform: `translateY(${-scroll}px)`, transition: 'transform .8s cubic-bezier(.45,.05,.25,1)', color: INK }}>
                    <div className="relative overflow-hidden rounded-b-[36px]" style={{ height: HERO_H }}>
                        <img src={sofa} alt="" draggable="false" className="w-full h-full object-cover object-[50%_100%]" />
                        <span className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, rgba(61,52,43,.38), rgba(61,52,43,.05) 60%)' }} />
                        <span className={`absolute right-[16px] w-[40px] h-[40px] rounded-full bg-black/25 border border-white/45 text-white flex items-center justify-center ${live ? 'top-[16px]' : 'top-[42px]'}`}><Share2 size={18} /><Tap on={s.tap === 'share'} dark /></span>
                    </div>

                    <div className="relative -mt-[44px] text-center">
                        <span className="inline-block rounded-full p-[4px] bg-[#faf7f2]" style={{ boxShadow: `0 0 0 2px ${GOLD}66, 0 10px 20px rgba(0,0,0,.08)` }}><Logo size={80} /></span>
                        <div className="mt-[8px] h-[36px] text-[28px] leading-[36px] font-medium" style={{ fontFamily: SERIF }}>{has(1) ? <Fill text={OWNER.name} stage={has(1)} /> : <Blank w={150} h={14} />}</div>
                        <div className="mt-[2px] h-[22px] text-[16px] leading-[22px] italic" style={{ fontFamily: SERIF, color: '#a67f58' }}>{has(3) ? <Fill text={OWNER.role} stage={has(3)} /> : <Blank w={64} />}</div>
                        <div className="mt-[4px] h-[18px] text-[12px] leading-[18px] font-semibold uppercase tracking-[.1em]" style={{ color: MUTED }}>{has(2) ? <Fill text={OWNER.shop} stage={has(2)} /> : <Blank w={120} />}</div>
                    </div>

                    <div className="absolute inset-x-[20px] grid grid-cols-2 gap-[10px]" style={{ top: 326 }}>
                        <ContactTile icon={Phone} label="Phone" pressed={s.tap === 'phone'}>{has(4) ? <Fill text={OWNER.phone} stage={has(4)} /> : <Blank w={90} />}</ContactTile>
                        <ContactTile icon={MapPin} label="Location">MG Road, Pune</ContactTile>
                    </div>

                    <div className="absolute inset-x-[20px]" style={{ top: GALLERY_Y }}>
                        <div className="text-center">
                            <Sparkles size={16} className="mx-auto" style={{ color: GOLD }} />
                            <div className="mt-[4px] text-[24px] leading-[30px] font-semibold italic" style={{ fontFamily: SERIF }}>Gallery</div>
                            <span className="block mx-auto mt-[8px] w-[40px] h-[2px] rounded-full" style={{ background: GOLD }} />
                        </div>
                        <div className="mt-[18px] grid grid-cols-2 gap-[10px]">
                            {GALLERY.map((g, i) => <GalleryTile key={g.name} item={g} shown={i < s.photos} pressed={s.tap === g.id} />)}
                        </div>
                    </div>
                </div>

                <div className="absolute inset-x-[16px] bottom-[24px] flex">
                    {/* the button makes room for itself when it is switched on in the builder */}
                    <div className="overflow-hidden rounded-[30px]" style={{ width: s.wa ? 154 : 0, opacity: s.wa ? 1 : 0, transition: `width .45s ${GLIDE}, opacity .3s ease` }}>
                        <div className={`${pill} w-[144px]`} style={{ background: '#1fa855' }}>Chat on WhatsApp<Tap on={s.tap === 'whatsapp'} dark /></div>
                    </div>
                    <div className={pill} style={{ background: '#b98d62', boxShadow: `0 8px 20px ${GOLD}59` }}>Save to Contacts<Tap on={s.tap === 'save'} dark /></div>
                </div>
                <div
                    className="absolute inset-x-[16px] bottom-[84px] h-[46px] rounded-[12px] bg-[#2a2c2f] text-white px-[16px] flex items-center gap-[10px] text-[14.5px]"
                    style={{ opacity: s.toast ? 1 : 0, transform: s.toast ? 'none' : 'translateY(14px)', transition: `opacity .25s ease, transform .35s ${GLIDE}`, boxShadow: '0 6px 18px rgba(0,0,0,.22)' }}
                >
                    <Check size={18} className="text-[#7ddba3] shrink-0" strokeWidth={2.6} /><span className="truncate">{s.toast || s.lastToast}</span>
                </div>
            </div>
        </div>
    );
};

/* ------------------------------------------------------------ other screens */

const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

const HomeScreen = ({ reading }) => (
    <div className="absolute inset-0 flex flex-col text-white" style={{ background: 'radial-gradient(120% 60% at 80% 100%, #d7a878 0%, transparent 60%), linear-gradient(170deg, #1e3a3a 0%, #3f6260 48%, #a98d72 100%)' }}>
        <StatusBar time="10:42" className="text-white" />
        <div className="pt-[34px] text-center">
            <div className="text-[64px] leading-[68px] font-light tracking-[-.02em]">10:42</div>
            <div className="mt-[2px] text-[16px]">{today}</div>
        </div>
        <div className="flex-1 relative">
            {[0, 1, 2].map((i) => (
                <span
                    key={i} className="absolute left-1/2 top-[46%] w-[130px] h-[130px] -ml-[65px] -mt-[65px] rounded-full border-2 border-white/70"
                    style={{ opacity: 0, transform: `scale(${reading ? 2.1 : 0.7})`, transition: reading ? `transform .9s ease-out ${i * 0.14}s` : 'none', ...(reading && { animation: `nfcRing .9s ease-out ${i * 0.14}s both` }) }}
                />
            ))}
        </div>
        <div className="px-[26px] pb-[18px] flex justify-between">
            {[[Phone, '#2f9e62'], [MessageSquareText, '#3f7de0'], [Camera, '#5b6470'], [Grip, '#ffffff33']].map(([icon, bg]) => (
                <span key={bg} className="w-[54px] h-[54px] rounded-[18px] flex items-center justify-center" style={{ background: bg }}>{React.createElement(icon, { size: 25, strokeWidth: 1.9 })}</span>
            ))}
        </div>
        <GestureBar className="bg-white/80" />
        <style>{'@keyframes nfcRing{0%{opacity:0}25%{opacity:.9}100%{opacity:0}}'}</style>
    </div>
);

const ContactSheet = ({ s }) => (
    <Sheet on={s.sheet === 'contact'}>
        <div className="px-[22px] pt-[16px] pb-[14px]">
            <div className="text-[20px] leading-[26px] font-medium">Save contact</div>
            <div className="mt-[16px] flex items-center gap-[14px]">
                <Logo size={56} />
                <div className="min-w-0">
                    <div className="text-[18px] leading-[24px] font-medium">{OWNER.name}</div>
                    <div className="text-[14.5px] leading-[20px] text-[#5f6368] dark:text-[#a8adb3] truncate">{OWNER.shop}</div>
                </div>
            </div>
            <div className="mt-[16px] flex items-center gap-[16px] text-[16px]"><Phone size={19} className="text-[#5f6368] dark:text-[#a8adb3]" />+91 {OWNER.phone}</div>
            <div className="mt-[22px] relative h-[48px] rounded-full bg-[#1f6f5c] text-white text-[16px] font-medium flex items-center justify-center overflow-hidden">Save<Tap on={s.tap === 'saveContact'} dark /></div>
        </div>
    </Sheet>
);

const CallScreen = ({ s }) => (
    <Layer on={s.app === 'call'} className="bg-[#eef3f0] dark:bg-[#121a18] text-[#1c2422] dark:text-[#e6ece9]">
        <StatusBar time={s.time} className="text-[#1c2422] dark:text-[#e6ece9]" />
        <div className="flex-1 pt-[36px] flex flex-col items-center">
            <div className="text-[16px] leading-[22px] text-[#4f5d58] dark:text-[#a3b1ac]">Calling…</div>
            <div className="mt-[6px] text-[32px] leading-[40px]">{OWNER.name}</div>
            <div className="mt-[4px] text-[15px] leading-[20px] text-[#4f5d58] dark:text-[#a3b1ac]">{OWNER.shop}</div>
            <div className="flex-1 flex items-center"><Logo size={132} /></div>
        </div>
        <div className="mx-[10px] rounded-[30px] bg-white dark:bg-[#1e2826] px-[20px] pt-[22px] pb-[20px]">
            <div className="flex justify-between px-[8px]">
                {[[Grip, 'Keypad'], [MicOff, 'Mute'], [Volume2, 'Speaker']].map(([icon, label]) => (
                    <span key={label} className="w-[72px] flex flex-col items-center gap-[7px] text-[13.5px]"><span className="w-[58px] h-[58px] rounded-full bg-[#e4ebe8] dark:bg-[#2c3835] flex items-center justify-center">{React.createElement(icon, { size: 22, strokeWidth: 1.9 })}</span>{label}</span>
                ))}
            </div>
            <div className="mt-[20px] mx-auto relative w-[112px] h-[60px] rounded-full bg-[#d93025] text-white flex items-center justify-center"><PhoneOff size={25} /><Tap on={s.tap === 'hangUp'} dark /></div>
        </div>
        <div className="h-[10px]" />
        <GestureBar />
    </Layer>
);

const ChatScreen = ({ s }) => (
    <Layer on={s.app === 'chat'} className={CHAT_BG}>
        <WhatsAppScreen name={OWNER.shop} initials="O&C" avatar="bg-[#2f4a40] text-[#f3e6d3]" time={s.time} typing={s.typing} draft={s.draft} prefilled sending={s.tap === 'send'}>
            <ChatRow open><DateChip>Today</DateChip></ChatRow>
            <ChatRow open={s.msgs > 0}><ChatBubble from="user" time="10:44" read={s.typing || s.msgs > 1}>{READY_MESSAGE}</ChatBubble></ChatRow>
            <ChatRow open={s.msgs > 1}><ChatBubble time="10:44">Hi! Welcome to Oak &amp; Clay. What are you looking for?</ChatBubble></ChatRow>
        </WhatsAppScreen>
    </Layer>
);

// Counts the seconds of the video while it is on screen
const Playhead = () => {
    const [sec, setSec] = useState(0);
    useEffect(() => {
        const t = setInterval(() => setSec((x) => x + 1), 1000);
        return () => clearInterval(t);
    }, []);
    return <>0:0{Math.min(sec, 9)} / 0:24</>;
};

const VIEWED = GALLERY.slice(2);

const Viewer = ({ s }) => {
    const video = s.viewer === 'video';
    const arrow = 'absolute top-1/2 -mt-[22px] w-[44px] h-[44px] rounded-full bg-white/15 flex items-center justify-center';
    return (
        <Layer on={Boolean(s.viewer)} from="scale(.94)" className="bg-[#0b0b0b] text-white">
            <StatusBar time={s.time} className="text-white" />
            <X size={28} className="absolute right-[18px] top-[52px]" />
            <div className="relative flex-1 min-h-0">
                <div className="absolute inset-0 flex" style={{ transform: `translateX(${video ? -100 : 0}%)`, transition: s.viewer ? `transform .5s ${GLIDE}` : 'transform 0s .3s' }}>
                    {VIEWED.map((g) => (
                        <div key={g.id} className="w-full shrink-0 flex flex-col items-center justify-center">
                            <div className="relative w-full overflow-hidden">
                                <img
                                    src={g.src} alt="" draggable="false" className="w-full block"
                                    style={g.video ? { transform: video ? 'scale(1.16) translate(-3%, 2%)' : 'scale(1)', transition: video ? 'transform 4s linear' : 'transform 0s .4s' } : undefined}
                                />
                                {g.video && (
                                    <div className="absolute inset-x-0 bottom-0 px-[14px] pt-[26px] pb-[10px]" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.75), transparent)' }}>
                                        <div className="flex items-center gap-[12px] text-[13px]"><Pause size={17} fill="currentColor" />{video && <Playhead />}<span className="flex-1" /><Volume2 size={18} /><Maximize size={16} /></div>
                                        <span className="block mt-[9px] h-[3px] rounded-full bg-white/35 overflow-hidden"><span className="block h-full bg-white" style={{ transformOrigin: '0 0', transform: `scaleX(${video ? 0.17 : 0})`, transition: video ? 'transform 4s linear' : 'none' }} /></span>
                                    </div>
                                )}
                            </div>
                            <div className="mt-[16px] text-[18px] leading-[24px]">{g.name}</div>
                            <div className="h-[24px] text-[16px] leading-[24px] text-white/75">{g.price}</div>
                        </div>
                    ))}
                </div>
                <span className={`${arrow} left-[12px]`}><ChevronLeft size={26} /></span>
                <span className={`${arrow} right-[12px]`}><ChevronRight size={26} /><Tap on={s.tap === 'next'} dark /></span>
            </div>
            <div className="h-[34px]" />
            <GestureBar className="bg-white/80" />
        </Layer>
    );
};

const WhatsAppIcon = ({ size }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.030-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.878-.788-1.460-1.761-1.633-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.040 1.016-1.040 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.200 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.360.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.870 9.870 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.860 9.860 0 0 1-1.510-5.260c.001-5.450 4.436-9.884 9.888-9.884 2.640 0 5.122 1.030 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.450-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.050 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.890-5.335 11.893-11.893a11.821 11.821 0 0 0-3.480-8.413Z" /></svg>
);

const ShareSheet = ({ s }) => (
    <Sheet on={s.sheet === 'share'}>
        <div className="px-[20px] pt-[14px] pb-[16px]">
            <div className="text-[17px] leading-[24px] font-medium">Share link</div>
            <div className="mt-[12px] rounded-[16px] bg-[#f1f3f4] dark:bg-[#2b3134] p-[12px] flex items-center gap-[12px]">
                <Logo size={42} />
                <div className="min-w-0"><div className="text-[15.5px] leading-[20px] font-medium">{OWNER.name}</div><div className="text-[13.5px] leading-[18px] text-[#5f6368] dark:text-[#a8adb3] truncate">{LINK}</div></div>
            </div>
            <div className="mt-[20px] flex justify-between text-[13px]">
                <span className="relative w-[66px] flex flex-col items-center gap-[8px]"><span className="relative w-[54px] h-[54px] rounded-full bg-[#25d366] text-white flex items-center justify-center"><WhatsAppIcon size={30} /><Tap on={s.tap === 'shareWhatsApp'} /></span>WhatsApp</span>
                {[[MessageSquareText, 'Messages', '#3f7de0', '#fff'], [Mail, 'Email', '#e9eef6', '#3b4a63'], [Copy, 'Copy link', '#e9eef6', '#3b4a63']].map(([icon, label, bg, color]) => (
                    <span key={label} className="w-[66px] flex flex-col items-center gap-[8px]"><span className="w-[54px] h-[54px] rounded-full flex items-center justify-center" style={{ background: bg, color }}>{React.createElement(icon, { size: 24, strokeWidth: 1.9 })}</span>{label}</span>
                ))}
            </div>
        </div>
    </Sheet>
);

const CHATS = [
    { name: 'Neha', sub: 'Hey there! I am using WhatsApp', tint: '#b86b4b', pick: 1 },
    { name: 'Arjun', sub: 'At work', tint: '#4b6cb8' },
    { name: 'Weekend Friends', sub: 'Neha, Arjun, Sana, You', tint: '#3f8f7a', group: true, pick: 2 },
    { name: 'Family', sub: 'Mum, Dad, Rohan, You', tint: '#8a63b5', group: true },
    { name: 'Rohan', sub: 'Available', tint: '#6b7a85' },
];

const SendToScreen = ({ s }) => (
    <Layer on={s.app === 'sendTo'} className="bg-white dark:bg-[#0b141a] text-[#111b21] dark:text-[#e9edef]">
        <StatusBar time={s.time} />
        <div className="h-[56px] px-[14px] flex items-center gap-[18px]"><ArrowLeft size={23} /><span className="flex-1 text-[19px] font-medium">Send to…</span><Search size={22} /></div>
        <div className="px-[18px] pt-[8px] pb-[6px] text-[14px] font-medium text-[#667781] dark:text-[#8696a0]">Recent chats</div>
        <div className="flex-1 min-h-0 overflow-hidden">
            {CHATS.map((c) => {
                const picked = c.pick && s.picked >= c.pick;
                return (
                    <div key={c.name} className="relative h-[70px] px-[18px] flex items-center gap-[14px]">
                        <span className="relative w-[46px] h-[46px] rounded-full text-white flex items-center justify-center text-[18px] shrink-0" style={{ background: c.tint }}>
                            {c.group ? <Users size={22} /> : c.name[0]}
                            <span className="absolute -right-[3px] -bottom-[2px] w-[21px] h-[21px] rounded-full bg-[#1daa61] border-2 border-white dark:border-[#0b141a] flex items-center justify-center" style={{ transform: `scale(${picked ? 1 : 0})`, transition: `transform .25s ${GLIDE}` }}><Check size={12} strokeWidth={3.6} /></span>
                        </span>
                        <span className="min-w-0"><span className="block text-[16.5px] leading-[22px]">{c.name}</span><span className="block text-[14px] leading-[19px] text-[#667781] dark:text-[#8696a0] truncate">{c.sub}</span></span>
                    </div>
                );
            })}
        </div>
        <div className="shrink-0 h-[64px] pl-[18px] pr-[14px] bg-[#f0f2f5] dark:bg-[#1f2c34] flex items-center" style={{ transform: s.picked ? 'none' : 'translateY(82px)', transition: `transform .35s ${GLIDE}` }}>
            <span className="flex-1 min-w-0 truncate text-[15.5px]">{s.picked > 1 ? 'Neha, Weekend Friends' : 'Neha'}</span>
            <span className="relative w-[48px] h-[48px] rounded-full bg-[#1daa61] text-white flex items-center justify-center -mt-[22px]" style={{ boxShadow: '0 3px 8px rgba(0,0,0,.2)' }}><SendHorizontal size={22} /><Tap on={s.tap === 'forward'} dark /></span>
        </div>
        <div className="bg-[#f0f2f5] dark:bg-[#1f2c34]" style={{ transform: s.picked ? 'none' : 'translateY(82px)', transition: `transform .35s ${GLIDE}` }}><GestureBar /></div>
    </Layer>
);

/* ----------------------------------------------------------------- the phone */

export const CardPhone = ({ s, width, height }) => {
    const live = s.phone && s.app !== 'home';
    return (
        <PhoneShell width={width} height={height}>
            <CardScreen s={s} live={live} height={screenHeight(width, height)} />
            <Viewer s={s} />
            <ContactSheet s={s} />
            <ShareSheet s={s} />
            <SendToScreen s={s} />
            <CallScreen s={s} />
            <ChatScreen s={s} />
            <Layer on={s.phone && s.app === 'home'} from="scale(1.04)"><HomeScreen reading={s.nfc === 'tap'} /></Layer>
        </PhoneShell>
    );
};

/** The physical NFC card the owner holds to the customer's phone. `at`: null, 'near' or 'tap'. */
export const NfcCard = ({ at, phoneW, phoneH }) => {
    const w = Math.round(phoneW * 0.76);
    const h = Math.round(w * 0.63);
    const spot = {
        near: { transform: `translate(${-phoneW * 0.52}px, 34px) rotate(-14deg)`, opacity: 1 },
        tap: { transform: 'translate(0, 0) rotate(-4deg)', opacity: 1 },
    }[at] || { transform: `translate(${-phoneW * 0.9}px, 70px) rotate(-22deg)`, opacity: 0 };
    return (
        <div className="absolute z-10 pointer-events-none" style={{ left: (phoneW - w) / 2, top: phoneH * 0.47, width: w, ...spot, transition: `transform .7s ${GLIDE}, opacity .35s ease` }}>
            <div className="relative rounded-[11px] text-[#e7cfa9] overflow-hidden" style={{ height: h, background: 'linear-gradient(135deg, #2b2b2d, #17171a 60%, #242427)', boxShadow: '0 1px 0 rgba(255,255,255,.16) inset, 0 16px 28px -8px rgba(0,0,0,.55)' }}>
                <div className="absolute left-[14px] top-[13px] text-[15px] leading-[19px]" style={{ fontFamily: SERIF }}>Oak &amp; Clay</div>
                <svg className="absolute right-[13px] top-[13px]" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 8.500a7 7 0 0 1 0 7M10 6a12 12 0 0 1 0 12M14 3.500a17 17 0 0 1 0 17" /></svg>
                <div className="absolute left-[14px] bottom-[12px] text-[11.500px] leading-[15px] text-[#f1ece4]">{OWNER.name}<br /><span className="text-[#b9aea0]">Tap to open my veCard</span></div>
            </div>
            <div className="mt-[9px] text-center"><span className="inline-block rounded-full bg-black/60 text-white text-[11px] leading-[14px] px-[9px] py-[4px] whitespace-nowrap">NFC card sold separately</span></div>
        </div>
    );
};

