import React from 'react';
import { ArrowLeft, Camera, CheckCheck, EllipsisVertical, Mic, Paperclip, Phone, Reply, SendHorizontal, Smile, Video } from 'lucide-react';
import { BEZEL, SCREEN_W, scaleOf, screenHeight, useTyping } from './shared';

/**
 * The phone used by the locked-feature visuals: PhoneShell is the device, WhatsAppScreen a chat to put on it,
 * and PhoneFrame (the default export) the two together.
 *
 * The screen is laid out at the size of a real one (SCREEN_W px wide, 16px messages) and then scaled down
 * as a whole to fit `width`. That keeps text, icons and spacing in true proportion to each other at any size.
 * Everything is in px, and `--spacing: 4px` pins Tailwind's spacing classes, because the app shrinks its
 * root font on smaller desktops.
 *
 * `children` is the chat (ChatRow + ChatBubble). `typing` shows "typing…" under the business name,
 * `draft` is text the customer is writing in the message box.
 */
const FONT = 'Roboto, -apple-system, "SF Pro Text", "Segoe UI", Inter, sans-serif';

// Faint line drawings behind the chat, like WhatsApp's default wallpaper
const wallpaper = (stroke) => {
    const at = (x, y, r, d) => `<g transform='translate(${x} ${y}) rotate(${r}) scale(.95)'>${d}</g>`;
    const p = (d) => `<path d='${d}'/>`;
    const art = [
        at(8, 10, -12, p('M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1a5.5 5.5 0 0 0-7.8 7.7l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z')),
        at(62, 4, 14, p('M17 8h1a4 4 0 1 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4ZM6 2v2M10 2v2M14 2v2')),
        at(116, 16, 8, p('M9 18V5l12-2v13') + "<circle cx='6' cy='18' r='3'/><circle cx='18' cy='16' r='3'/>"),
        at(34, 56, 10, "<circle cx='12' cy='12' r='10'/>" + p('M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01')),
        at(92, 62, -16, p('M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z') + "<circle cx='12' cy='13' r='3'/>"),
        at(6, 104, 18, p('M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2 2 9.3l6.9-1z')),
        at(60, 112, -8, p('M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4ZM3 6h18M16 10a4 4 0 0 1-8 0')),
        at(114, 108, 12, "<circle cx='6' cy='6' r='3'/><circle cx='6' cy='18' r='3'/>" + p('M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12')),
    ].join('');
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='150' height='150' fill='none' stroke='${stroke}' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'>${art}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};
const WALLPAPER = { light: wallpaper('#e3dbd0'), dark: wallpaper('#17242c') };

export const StatusBar = ({ time, className = 'text-[#1f2c34] dark:text-[#e9edef]' }) => (
    <div className={`relative h-[34px] shrink-0 flex items-center justify-between pl-[22px] pr-[18px] ${className}`}>
        <span className="text-[14px] font-medium tracking-[.1px]">{time}</span>
        <span className="absolute left-1/2 top-[10px] -ml-[7px] w-[14px] h-[14px] rounded-full bg-black" />
        <span className="flex items-center gap-[6px]">
            <svg width="17" height="12" viewBox="0 0 17 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="4.6" y="5.5" width="3" height="6.5" rx="1" /><rect x="9.2" y="2.8" width="3" height="9.2" rx="1" /><rect x="13.8" y="0" width="3" height="12" rx="1" /></svg>
            <svg width="24" height="12" viewBox="0 0 24 12" fill="none"><rect x=".6" y=".6" width="20.8" height="10.8" rx="3.2" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.2" /><rect x="2.2" y="2.2" width="14.5" height="7.6" rx="1.9" fill="currentColor" /><path d="M22.6 4v4a2.2 2.2 0 0 0 0-4z" fill="currentColor" fillOpacity=".5" /></svg>
        </span>
    </div>
);

const Written = ({ text }) => (
    <span className="text-[#111b21] dark:text-[#e9edef]">
        {text}<span className="inline-block w-[2px] h-[19px] -mb-[4px] ml-[1px] bg-[#00a884]" />
    </span>
);

// Writes `text` out letter by letter, the way a customer would type it
const Typed = ({ text }) => <Written text={useTyping(text)} />;

export const GestureBar = ({ className = 'bg-[#1f2c34]/70 dark:bg-white/60' }) => (
    <div className="h-[16px] shrink-0 flex justify-center pt-[4px]"><span className={`w-[104px] h-[4px] rounded-full ${className}`} /></div>
);

/**
 * The device itself: body, buttons and a scaled screen. `children` is whatever is on the screen.
 * `morph` is a CSS duration and easing: the phone then glides to a new `height` instead of jumping to it.
 */
export const PhoneShell = ({ children, className = '', width = 234, height = 492, morph }) => {
    const scale = scaleOf(width);
    const radius = Math.round(width * 0.155);
    const glide = morph && { transition: `height ${morph}` };
    return (
        <div
            className="relative bg-[#0c0d0f]"
            style={{
                '--spacing': '4px', width, height, padding: BEZEL, borderRadius: radius, fontFamily: FONT,
                border: '1px solid #3d4147',
                boxShadow: '0 1px 2px rgba(15,23,42,.18), 0 22px 44px -14px rgba(15,23,42,.38)',
                ...glide,
            }}
        >
            {/* side buttons */}
            <span className="absolute -right-[3px] w-[2px] rounded-r-[2px] bg-[#2b2e33]" style={{ top: '19%', height: '11%' }} />
            <span className="absolute -right-[3px] w-[2px] rounded-r-[2px] bg-[#2b2e33]" style={{ top: '34%', height: '7%' }} />

            <div className="relative w-full h-full overflow-hidden" style={{ borderRadius: radius - BEZEL }}>
                <div
                    className={`flex flex-col ${className}`}
                    style={{ width: SCREEN_W, height: screenHeight(width, height), transform: `scale(${scale})`, transformOrigin: '0 0', ...glide }}
                >
                    {children}
                </div>
            </div>
        </div>
    );
};

export const CHAT_BG = 'bg-[#f5f1eb] dark:bg-[#0b141a]';

/**
 * A WhatsApp chat, filling a PhoneShell. `draft` is typed letter by letter; with `prefilled` it is simply
 * there, as when a link opens WhatsApp with a ready message. `sending` presses the send button.
 */
export const WhatsAppScreen = ({ children, name, initials, time, typing = false, draft = '', prefilled = false, sending = false, avatar = 'bg-[#6d3b47] text-[#f7e7dc]' }) => {
    const icon = 'text-[#1f2c34] dark:text-[#e9edef]';
    return (
        <>
            <div className="shrink-0 bg-white dark:bg-[#111b21] relative z-10">
                <StatusBar time={time} />
                <div className="h-[56px] flex items-center pl-[8px] pr-[10px]">
                    <ArrowLeft className={`w-[22px] h-[22px] ${icon}`} strokeWidth={2} />
                    <span className={`ml-[5px] w-[38px] h-[38px] rounded-full ${avatar} flex items-center justify-center shrink-0 text-[14px] tracking-[.5px]`} style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>{initials}</span>
                    <div className="ml-[10px] flex-1 min-w-0">
                        <div className="text-[16.5px] leading-[20px] font-medium text-[#111b21] dark:text-[#e9edef] truncate">{name}</div>
                        <div className="relative h-[16px] text-[12.5px] leading-[16px]">
                            <span className="absolute inset-0 whitespace-nowrap text-[#667781] dark:text-[#8696a0] transition-opacity duration-200" style={{ opacity: typing ? 0 : 1 }}>Business account</span>
                            <span className="absolute inset-0 whitespace-nowrap text-[#1b8755] dark:text-[#21c063] transition-opacity duration-200" style={{ opacity: typing ? 1 : 0 }}>typing…</span>
                        </div>
                    </div>
                    <Video className={`w-[22px] h-[22px] ${icon}`} strokeWidth={1.8} />
                    <Phone className={`ml-[15px] w-[19px] h-[19px] ${icon}`} strokeWidth={1.8} />
                    <EllipsisVertical className={`ml-[10px] w-[20px] h-[20px] ${icon}`} strokeWidth={2} />
                </div>
            </div>

            <div className="relative flex-1 min-h-0">
                <div className="absolute inset-0 dark:hidden" style={{ backgroundImage: WALLPAPER.light }} />
                <div className="absolute inset-0 hidden dark:block" style={{ backgroundImage: WALLPAPER.dark }} />
                <div className="absolute inset-0 overflow-hidden flex flex-col justify-end px-[13px] pb-[4px]">{children}</div>
            </div>

            <div className="relative shrink-0 px-[7px] pb-[7px] flex items-center gap-[6px]">
                <div className="flex-1 min-w-0 h-[46px] rounded-full bg-white dark:bg-[#1f2c34] flex items-center px-[13px] text-[16px] text-[#8696a0]" style={{ boxShadow: '0 1px 1px rgba(11,20,26,.08)' }}>
                    <Smile className="w-[22px] h-[22px] shrink-0" strokeWidth={1.8} />
                    <span className="ml-[10px] flex-1 min-w-0 whitespace-nowrap">{!draft ? 'Message' : prefilled ? <Written text={draft} /> : <Typed key={draft} text={draft} />}</span>
                    <Paperclip className="w-[20px] h-[20px] shrink-0 -rotate-45" strokeWidth={1.8} />
                    <Camera className={`w-[21px] h-[21px] shrink-0 transition-all duration-200 ${draft ? 'opacity-0 -mr-[21px]' : 'ml-[14px]'}`} strokeWidth={1.8} />
                </div>
                <div className="relative w-[46px] h-[46px] rounded-full bg-[#1daa61] text-white shrink-0" style={sending ? { transform: 'scale(.88)', transition: 'transform .15s' } : { transition: 'transform .15s' }}>
                    <Mic className="absolute left-[12px] top-[12px] w-[22px] h-[22px] transition-all duration-200" style={{ opacity: draft ? 0 : 1, transform: `scale(${draft ? 0.6 : 1})` }} strokeWidth={2} />
                    <SendHorizontal className="absolute left-[13px] top-[12px] w-[22px] h-[22px] transition-all duration-200" style={{ opacity: draft ? 1 : 0, transform: `scale(${draft ? 1 : 0.6})` }} strokeWidth={2} />
                </div>
            </div>
            <GestureBar />
        </>
    );
};

const PhoneFrame = ({ children, name = 'Glow Salon', initials = 'GS', time = '10:42', typing = false, draft = '', width = 234, height = 492 }) => (
    <PhoneShell width={width} height={height} className={CHAT_BG}>
        <WhatsAppScreen name={name} initials={initials} time={time} typing={typing} draft={draft}>{children}</WhatsAppScreen>
    </PhoneShell>
);

/**
 * One line of the chat. All rows are always in the page; opening one grows its height, so the messages
 * above glide up instead of jumping.
 */
export const ChatRow = ({ open, children }) => (
    <div
        className="grid shrink-0"
        style={{
            gridTemplateRows: open ? '1fr' : '0fr',
            opacity: open ? 1 : 0,
            transition: open
                ? 'grid-template-rows .34s cubic-bezier(.2,.8,.2,1), opacity .22s ease .08s'
                : 'grid-template-rows .3s ease .2s, opacity .2s ease',
        }}
    >
        {/* side padding + negative margin: room for the bubble tail, which the height clip would cut off */}
        <div className="overflow-hidden min-h-0 -mx-[9px] px-[9px]">
            <div className="flex flex-col pb-[8px]">{children}</div>
        </div>
    </div>
);

export const DateChip = ({ children }) => (
    <span className="self-center h-[26px] px-[11px] rounded-[8px] bg-white dark:bg-[#1f2c34] text-[12.5px] leading-[26px] text-[#54656f] dark:text-[#8696a0]" style={{ boxShadow: '0 1px .5px rgba(11,20,26,.1)' }}>{children}</span>
);

/**
 * `from`: 'user' (the customer: right, green) or 'bot' (the business: left, white).
 * `buttons` are WhatsApp reply buttons (`buttonIcon` for other kinds); `pressed` is the index under the
 * customer's finger, if any.
 */
export const ChatBubble = ({ from = 'bot', children, time = '10:42', buttons, buttonIcon = Reply, pressed, read = true }) => {
    const mine = from === 'user';
    const fill = mine ? 'bg-[#d9fdd3] dark:bg-[#005c4b]' : 'bg-white dark:bg-[#1f2c34]';
    return (
        <div
            className={`relative text-[#111b21] dark:text-[#e9edef] rounded-[12px] ${fill} ${mine ? 'self-end rounded-tr-none' : 'self-start rounded-tl-none'} ${buttons ? 'w-[268px]' : 'max-w-[268px]'}`}
            style={{ filter: 'drop-shadow(0 1px .5px rgba(11,20,26,.13))' }}
        >
            <svg
                className={`absolute top-0 w-[8px] h-[12px] ${mine ? '-right-[8px] text-[#d9fdd3] dark:text-[#005c4b]' : '-left-[8px] text-white dark:text-[#1f2c34]'}`}
                viewBox="0 0 8 12" fill="currentColor"
            >
                <path d={mine ? 'M0 0h6.3c1.4 0 2.1 1.5 1.3 2.5L0 12z' : 'M8 0H1.7C.3 0-.4 1.500.4 2.5L8 12z'} />
            </svg>

            <div className="flow-root px-[10px] pt-[6px] pb-[7px] text-[16px] leading-[21px] whitespace-pre-line">
                {children}
                <span className="float-right flex items-center gap-[3px] ml-[10px] mt-[7px] -mb-[2px] text-[11.5px] leading-[15px] text-[#667781] dark:text-[#8fa3ad]">
                    {time}
                    {mine && <CheckCheck className={`w-[16px] h-[16px] transition-colors duration-300 ${read ? 'text-[#53bdeb]' : ''}`} strokeWidth={2} />}
                </span>
            </div>

            {buttons?.map((b, i) => (
                <div key={b} className="relative h-[43px] border-t border-[#e9edef] dark:border-white/10 flex items-center justify-center gap-[7px] text-[16px] text-[#1b8755] dark:text-[#21c063] overflow-hidden last:rounded-b-[12px]">
                    <span className="absolute inset-0 bg-[#111b21] dark:bg-white transition-opacity duration-200" style={{ opacity: pressed === i ? 0.09 : 0 }} />
                    {/* the customer's fingertip */}
                    <span
                        className="absolute left-1/2 top-1/2 w-[38px] h-[38px] -ml-[19px] -mt-[19px] rounded-full bg-[#54656f]/35 dark:bg-white/30 transition-all duration-200 ease-out"
                        style={{ opacity: pressed === i ? 1 : 0, transform: `scale(${pressed === i ? 1 : 1.5})` }}
                    />
                    {React.createElement(buttonIcon, { className: 'w-[18px] h-[18px]', strokeWidth: 2 })}
                    {b}
                </div>
            ))}
        </div>
    );
};

export default PhoneFrame;
