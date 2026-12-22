import React from 'react';
import { CheckCheck, Phone, Video } from 'lucide-react';

/**
 * A small WhatsApp-style phone used by the locked-feature visuals.
 * Colours follow the template preview in CreateTemplateModal and the landing HeroShowcase.
 * `children` is the chat area content (use ChatBubble inside it).
 */
const PhoneFrame = ({ children, name = 'Glow Salon', width = 190, height = 390, className = '', style }) => (
    <div
        className={`relative rounded-[2rem] border-[6px] border-slate-800 dark:border-slate-900 bg-[#EFEAE2] dark:bg-[#0b141a] shadow-2xl overflow-hidden flex flex-col ${className}`}
        style={{ width, height, ...style }}
    >
        {/* Notch + status bar */}
        <div className="h-4 w-full bg-[#128C7E] dark:bg-[#202c33] shrink-0 flex justify-center">
            <div className="w-16 h-3 bg-slate-800 dark:bg-slate-900 rounded-b-xl" />
        </div>

        {/* WhatsApp header */}
        <div className="h-11 bg-[#128C7E] dark:bg-[#202c33] flex items-center px-2.5 gap-2 shrink-0 shadow-sm z-10">
            <div className="w-7 h-7 rounded-full bg-white/90 text-[#128C7E] text-[11px] font-bold flex items-center justify-center shrink-0">
                {name.charAt(0)}
            </div>
            <div className="flex-1 min-w-0 leading-tight">
                <div className="text-[11.5px] font-semibold text-white truncate">{name}</div>
                <div className="text-[9px] text-white/70">Business account</div>
            </div>
            <Video className="w-3.5 h-3.5 text-white/80" />
            <Phone className="w-3 h-3 text-white/80" />
        </div>

        {/* Chat area: newest messages stick to the bottom, older ones fade out at the top */}
        <div
            className="flex-1 min-h-0 px-2 pt-2 pb-1 overflow-hidden flex flex-col justify-end gap-1.5"
            style={{ WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 22px)', maskImage: 'linear-gradient(to bottom, transparent 0, #000 22px)' }}
        >
            {children}
        </div>

        {/* Input bar */}
        <div className="h-9 shrink-0 px-2 pb-1.5 flex items-center gap-1.5">
            <div className="flex-1 h-6 rounded-full bg-white dark:bg-[#202c33] text-[10px] text-slate-400 flex items-center px-2.5">Message</div>
            <div className="w-6 h-6 rounded-full bg-[#00a884]" />
        </div>
    </div>
);

/**
 * One chat bubble. `from` is 'user' (the customer, right, green) or 'bot' (the business, left, white).
 * `buttons` renders WhatsApp quick-reply rows; `highlight` is the index of the button the customer tapped.
 */
export const ChatBubble = ({ from = 'bot', children, time = '10:42', buttons, highlight }) => {
    const isUser = from === 'user';
    return (
        <div
            className={`max-w-[88%] rounded-lg shadow-sm text-[#111b21] dark:text-[#e9edef] ${
                isUser
                    ? 'self-end rounded-tr-sm bg-[#DCF8C6] dark:bg-[#005c4b]'
                    : 'self-start rounded-tl-sm bg-white dark:bg-[#202c33]'
            }`}
        >
            <div className="px-2 pt-1.5 pb-1 text-[10.5px] leading-snug whitespace-pre-line">
                {children}
                <span className="float-right ml-2 mt-1 flex items-center gap-0.5 text-[8px] text-slate-500 dark:text-slate-400">
                    {time}
                    {isUser && <CheckCheck className="w-2.5 h-2.5 text-sky-500" />}
                </span>
            </div>
            {buttons && (
                <div className="border-t border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10">
                    {buttons.map((b, i) => (
                        <div
                            key={b}
                            className={`py-1 text-center text-[10.5px] font-medium text-[#00a884] transition-colors duration-300 ${
                                highlight === i ? 'bg-emerald-100 dark:bg-emerald-500/20' : ''
                            }`}
                        >
                            {b}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default PhoneFrame;
