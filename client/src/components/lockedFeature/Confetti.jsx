import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';

const COLORS = ['#059669', '#f59e0b', '#ec4899', '#3b82f6', '#8b5cf6', '#ef4444'];
const spread = (i, n) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); }; // same "random" numbers on every run
const PIECES = Array.from({ length: 72 }, (_, i) => {
    const left = i % 2 === 0;
    return {
        left, color: COLORS[i % COLORS.length], round: i % 5 === 0, w: 6 + spread(i, 1) * 5, h: 9 + spread(i, 2) * 7,
        dx: (left ? 1 : -1) * (0.06 + spread(i, 3) * 0.72), up: 0.42 + spread(i, 4) * 0.55, spin: 300 + spread(i, 5) * 700, delay: spread(i, 6) * 0.28, time: 2.1 + spread(i, 7) * 0.9,
    };
});

/** Two bursts from the bottom corners of an area of `width` x `height` px. */
const Confetti = ({ on, width, height }) => {
    const reduced = useReducedMotion();
    if (!on || reduced) return null;
    return (
        <div className="absolute inset-0 z-20 overflow-hidden pointer-events-none">
            {PIECES.map((p, i) => {
                const part = (ease) => ({ duration: p.time, delay: p.delay, times: [0, 0.36, 1], ease });
                const turn = { duration: p.time, delay: p.delay, ease: 'linear' };
                return (
                    <motion.span
                        key={i} className="absolute" style={{ left: p.left ? -10 : width, top: height, width: p.w, height: p.round ? p.w : p.h, background: p.color, borderRadius: p.round ? '50%' : 1.5 }}
                        initial={{ x: 0, y: 0, rotate: 0, rotateX: 0 }}
                        animate={{ x: [0, p.dx * width, p.dx * width * 1.2], y: [0, -p.up * height, 40], rotate: p.spin, rotateX: p.spin * 1.4 }}
                        transition={{ x: part(['easeOut', 'linear']), y: part(['easeOut', 'easeIn']), rotate: turn, rotateX: turn }}
                    />
                );
            })}
        </div>
    );
};

export default Confetti;
