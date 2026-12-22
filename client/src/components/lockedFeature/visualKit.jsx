import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Pause, Play } from 'lucide-react';
import { EASE, GREEN, STAGE_W } from './shared';

/** Icon of a builder card. Fades to a tick once its `status` is 'done'. */
export const IconTile = ({ node, status, size = 22 }) => {
    const NodeIcon = node.icon;
    const active = status === 'active';
    const done = status === 'done';
    const layer = 'absolute inset-0 flex items-center justify-center transition-opacity duration-300';
    return (
        <span
            className="relative shrink-0 transition-colors duration-300"
            style={{ width: size, height: size, borderRadius: size * 0.28, background: active ? 'rgba(255,255,255,.2)' : done ? `${GREEN}1f` : `${node.tint}1a`, color: active ? '#fff' : node.tint }}
        >
            <span className={layer} style={{ opacity: done ? 0 : 1 }}><NodeIcon size={size * 0.6} strokeWidth={2.2} /></span>
            <span className={`${layer} text-emerald-600 dark:text-emerald-400`} style={{ opacity: done ? 1 : 0 }}><Check size={size * 0.62} strokeWidth={3} /></span>
        </span>
    );
};

/** The mouse pointer in the builder window. */
export const Pointer = ({ at, down }) => (
    <motion.div
        className="absolute left-0 top-0 z-20 pointer-events-none"
        initial={false}
        animate={at ? { x: at.x, y: at.y, opacity: 1 } : { opacity: 0 }}
        transition={{ duration: 0.6, ease: EASE, opacity: { duration: 0.2 } }}
    >
        <svg width="20" height="22" viewBox="0 0 20 22" style={{ filter: 'drop-shadow(0 1px 1.5px rgba(0,0,0,.35))', transform: `scale(${down ? 0.86 : 1})`, transformOrigin: '2px 2px', transition: 'transform .15s' }}>
            <path d="M2 1.500v15.200l3.900-3.600 2.500 5.900 2.900-1.200-2.500-5.800h5.300z" fill="#111" stroke="#fff" strokeWidth="1.400" strokeLinejoin="round" />
        </svg>
    </motion.div>
);

/* ---------------------------------------------------------------- controls */

const PhaseTab = ({ timeline, phase, pos, paused, compact, onClick }) => {
    const { steps, clock } = timeline;
    const on = pos.i >= phase.from && pos.i < phase.to;
    const at = (i) => (clock[i] - clock[phase.from]) / (clock[phase.to] - clock[phase.from]);
    const passed = pos.i >= phase.to;
    return (
        <button type="button" onClick={onClick} aria-pressed={on} className="group flex-1 min-w-0 text-left py-[6px]">
            <span className="relative block h-[3px] rounded-full bg-slate-200 dark:bg-white/12 overflow-hidden">
                <motion.span
                    key={`${pos.run}-${on}`}
                    className="absolute inset-0 rounded-full bg-slate-800 dark:bg-slate-200"
                    style={{ transformOrigin: '0 0' }}
                    initial={{ scaleX: on ? at(pos.i) : passed ? 1 : 0 }}
                    animate={{ scaleX: on ? at(paused ? pos.i : pos.i + 1) : passed ? 1 : 0 }}
                    transition={{ duration: on && !paused ? steps[pos.i].d / 1000 : 0.2, ease: 'linear' }}
                />
            </span>
            <span className={`block mt-[8px] text-[13px] leading-[18px] font-medium whitespace-nowrap transition-colors duration-300 ${on ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200'}`}>{(compact && phase.short) || phase.label}</span>
        </button>
    );
};

/** Plays a timeline: draws `children(state)` with its progress tabs and a pause button under it. */
export const VisualPlayer = ({ timeline, label, compact, children }) => {
    const { steps, states, phases } = timeline;
    const reduced = useReducedMotion();
    // i = the step being waited for; run changes on every restart or jump, so the progress bars start afresh
    const [pos, setPos] = useState(() => ({ i: reduced ? steps.length - 1 : 0, run: 0 }));
    const [paused, setPaused] = useState(false);
    const s = states[pos.i];
    const still = reduced || paused;

    useEffect(() => {
        if (still) return undefined;
        const t = setTimeout(() => setPos(({ i, run }) => (i + 1 < steps.length ? { i: i + 1, run } : { i: 0, run: run + 1 })), steps[pos.i].d);
        return () => clearTimeout(t);
    }, [pos, still, steps]);

    // With reduced motion the tabs switch between the finished pictures instead of playing
    const jump = (k) => {
        setPaused(false);
        setPos(({ run }) => ({ i: reduced ? phases[k].to - 1 : phases[k].from, run: run + 1 }));
    };

    return (
        <div
            role="group"
            aria-label={label}
            style={{ '--spacing': '4px', width: compact ? '100%' : STAGE_W }}
        >
            <div aria-hidden="true">{children(s)}</div>
            <div className="mt-[14px] flex items-start gap-[14px]">
                {phases.map((p, k) => <PhaseTab key={p.label} timeline={timeline} phase={p} pos={pos} paused={still} compact={compact} onClick={() => jump(k)} />)}
                {!reduced && (
                    <button
                        type="button"
                        onClick={() => setPaused((p) => !p)}
                        aria-label={paused ? 'Play animation' : 'Pause animation'}
                        className={`${compact ? 'w-[44px] h-[44px] -mr-[8px]' : 'w-[34px] h-[34px]'} shrink-0 rounded-[9px] text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/10 hover:text-slate-800 dark:hover:text-white flex items-center justify-center transition-colors`}
                    >
                        {paused ? <Play size={17} /> : <Pause size={17} />}
                    </button>
                )}
            </div>
        </div>
    );
};
