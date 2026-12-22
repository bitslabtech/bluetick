import React from 'react';
import { GestureBar } from './PhoneFrame';

// Parts of a phone screen that the veCard and Online Store visuals share

export const GLIDE = 'cubic-bezier(.2,.8,.2,1)';

/** The customer's fingertip. Goes inside the button it presses, which has to be `relative`. */
export const Tap = ({ on, dark = false }) => (
    <span
        className={`absolute left-1/2 top-1/2 w-[42px] h-[42px] -ml-[21px] -mt-[21px] rounded-full pointer-events-none ${dark ? 'bg-white/45' : 'bg-[#2b2f33]/35'}`}
        style={{ opacity: on ? 1 : 0, transform: `scale(${on ? 1 : 1.5})`, transition: 'opacity .2s ease, transform .2s ease-out' }}
    />
);

/** A screen that fades in over the ones below it. Stays mounted, so opening and closing never jumps. */
export const Layer = ({ on, from = 'translateY(36px)', className = '', children }) => (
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

/** A panel that slides up from the bottom of the phone. */
export const Sheet = ({ on, children }) => (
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
