import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, ArrowRight, Check, Copy, FileSpreadsheet, UserCheck } from 'lucide-react';

// Contacts fly out of the file into four bins while the import is checked.
// For big files each flying pill stands for a batch, so the run stays a few seconds long.

const BINS = [
    { key: 'valid', label: 'Valid', color: '#10b981', Icon: Check },
    { key: 'duplicate', label: 'Duplicate', color: '#f59e0b', Icon: Copy },
    { key: 'exists', label: 'Exists', color: '#3b82f6', Icon: UserCheck },
    { key: 'invalid', label: 'Invalid', color: '#ef4444', Icon: AlertTriangle },
];
const GRADIENTS = ['#6366f1,#2563eb', '#10b981,#0d9488', '#a855f7,#ec4899', '#f59e0b,#f97316', '#06b6d4,#3b82f6'];
const STEP_MS = 120;
const FLIGHT_MS = 950;

const binOf = (c) => (c.alreadyExists ? 2 : c.isDuplicate ? 1 : c.isValid ? 0 : 3);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';

// Split the contacts into flights: every bin that has contacts gets at least one, the rest in proportion.
function planFlights(contacts) {
    const groups = [[], [], [], []];
    contacts.forEach(c => groups[binOf(c)].push(c));
    const total = contacts.length;
    const flights = Math.min(total, Math.round(12 + 8 * Math.log10(Math.max(10, total))));
    const per = groups.map(g => (g.length ? Math.max(1, Math.round(flights * g.length / total)) : 0));
    let extra = per.reduce((a, b) => a + b, 0) - flights;
    while (extra > 0) { const i = per.indexOf(Math.max(...per)); per[i]--; extra--; }
    while (extra < 0) { const i = per.indexOf(Math.max(...per)); per[i]++; extra++; }

    const lists = groups.map((g, b) => {
        const out = [];
        let left = g.length;
        for (let j = 0; j < per[b]; j++) {
            const rows = j === per[b] - 1 ? left : Math.round(g.length / per[b]);
            left -= rows;
            out.push({ bin: b, rows, contact: g[Math.floor(j * g.length / per[b])] });
        }
        return out;
    });
    // Spread the rarer bins through the run so every bin gets activity, not one burst at the end.
    const common = lists[0];
    const rare = [...lists[1], ...lists[2], ...lists[3]].sort(() => 0.5 - Math.random());
    const all = [];
    const count = common.length + rare.length;
    const every = Math.max(1, Math.floor(count / (rare.length + 1)));
    let r = 0;
    for (let i = 0; i < count; i++) {
        if (r < rare.length && ((i + 1) % every === 0 || !common.length)) all.push(rare[r++]);
        else all.push(common.shift() || rare[r++]);
    }
    return all.filter(Boolean);
}

export default function ImportSortingBins({ contacts, fileName = 'Your file', onFinished }) {
    const reduce = useReducedMotion();
    const total = contacts.length;
    const stageRef = useRef(null);
    const binRefs = useRef([]);
    const countRefs = useRef([]);
    const levelRefs = useRef([]);
    const barRef = useRef(null);
    const pctRef = useRef(null);
    const subRef = useRef(null);
    const finishRef = useRef(onFinished);
    const [complete, setComplete] = useState(false);
    const [validCount, setValidCount] = useState(0);

    useEffect(() => { finishRef.current = onFinished; });

    useEffect(() => {
        const stage = stageRef.current;
        if (!stage || !total) return;
        let cancelled = false;
        const timers = [];
        const frames = new Set();
        const counts = [0, 0, 0, 0];
        let checked = 0;

        const paintProgress = () => {
            const p = checked / total;
            if (barRef.current) barRef.current.style.width = `${p * 100}%`;
            if (pctRef.current) pctRef.current.textContent = `${Math.floor(p * 100)}%`;
            if (subRef.current) subRef.current.textContent = p >= 1 ? `${fmt(total)} rows checked` : `Checking ${fmt(checked)} of ${fmt(total)}`;
        };

        const rollNumber = (el, from, to) => {
            const start = performance.now();
            const tick = (now) => {
                if (cancelled) return;
                const q = Math.min(1, (now - start) / 450);
                el.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - q, 3)));
                if (q < 1) { const id = requestAnimationFrame(tick); frames.add(id); }
            };
            tick(start);
        };

        const celebrate = (bin, rows) => {
            bin.animate([
                { transform: 'none' }, { transform: 'translateY(3px) scale(1.04, .96)' },
                { transform: 'translateY(-2px) scale(.99, 1.02)' }, { transform: 'none' },
            ], { duration: 420, easing: 'ease-out' });
            bin.querySelector('[data-icon]')?.animate([
                { transform: 'none' }, { transform: 'rotate(-12deg) scale(1.15)' },
                { transform: 'rotate(8deg) scale(1.05)' }, { transform: 'none' },
            ], { duration: 450, easing: 'ease-out' });
            const ripple = document.createElement('span');
            ripple.className = 'pointer-events-none absolute left-1/2 top-0 -ml-5 -mt-5 size-10 rounded-full border-2';
            ripple.style.borderColor = 'var(--bin)';
            bin.appendChild(ripple);
            ripple.animate([{ transform: 'scale(.3)', opacity: 0.7 }, { transform: 'scale(2.2)', opacity: 0 }], { duration: 600, easing: 'ease-out' }).onfinish = () => ripple.remove();
            const plus = document.createElement('span');
            plus.className = 'pointer-events-none absolute left-1/2 top-2 whitespace-nowrap text-[11px] font-extrabold';
            plus.style.color = 'var(--bin)';
            plus.textContent = `+${fmt(rows)}`;
            bin.appendChild(plus);
            plus.animate([
                { transform: 'translate(-50%, 6px)', opacity: 0 },
                { transform: 'translate(-50%, -4px)', opacity: 1, offset: 0.3 },
                { transform: 'translate(-50%, -16px)', opacity: 0 },
            ], { duration: 900, easing: 'ease-out' }).onfinish = () => plus.remove();
        };

        const land = (flight) => {
            const b = flight.bin;
            countRefs.current[b] && rollNumber(countRefs.current[b], counts[b], counts[b] + flight.rows);
            counts[b] += flight.rows;
            checked += flight.rows;
            paintProgress();
            if (levelRefs.current[b]) levelRefs.current[b].style.height = `${Math.max(6, Math.sqrt(counts[b] / total) * 100)}%`;
            if (binRefs.current[b] && !reduce) celebrate(binRefs.current[b], flight.rows);
        };

        const fly = (flight, k, onLand) => {
            const bin = binRefs.current[flight.bin];
            if (!bin) { onLand(); return; }
            const st = stage.getBoundingClientRect();
            const br = bin.getBoundingClientRect();
            const name = flight.contact?.name || flight.contact?.phone || 'Contact';
            const chip = document.createElement('div');
            chip.className = 'pointer-events-none absolute left-0 top-0 z-20 flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white py-1 pl-1 pr-2.5 text-[11px] font-semibold text-slate-800 shadow-lg shadow-slate-900/10 will-change-transform dark:border-white/10 dark:bg-[#1c2b3a] dark:text-white dark:shadow-black/40';
            const avatar = document.createElement('span');
            avatar.className = 'grid size-[22px] place-items-center rounded-full text-[9px] font-extrabold text-white';
            avatar.style.background = `linear-gradient(135deg, ${GRADIENTS[k % GRADIENTS.length]})`;
            avatar.textContent = initials(name);
            const label = document.createElement('span');
            label.className = 'max-w-[110px] truncate';
            label.textContent = name;
            chip.append(avatar, label);
            stage.appendChild(chip);

            const w = chip.offsetWidth;
            const h = chip.offsetHeight;
            const x0 = st.width / 2 - w / 2;
            const y0 = 8;
            const x1 = br.left - st.left + br.width / 2 - w / 2;
            const y1 = br.top - st.top - h / 2 + 8;
            const cx = x0 + (x1 - x0) * 0.35 + ((k % 5) - 2) * 14;
            const cy = y0 + 70 + (k % 4) * 16;
            const spin = (x1 - x0) / 12;
            const start = performance.now();
            const step = (now) => {
                if (cancelled) { chip.remove(); return; }
                const q = Math.min(1, (now - start) / FLIGHT_MS);
                const e = q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
                const x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x1;
                const y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y1;
                const scale = q < 0.12 ? 0.6 + (q / 0.12) * 0.4 : 1 - 0.45 * Math.max(0, (q - 0.6) / 0.4);
                chip.style.transform = `translate(${x}px, ${y}px) rotate(${Math.sin(q * Math.PI) * spin}deg) scale(${scale})`;
                chip.style.opacity = q < 0.1 ? q / 0.1 : q > 0.9 ? (1 - q) / 0.1 : 1;
                if (q < 1) { const id = requestAnimationFrame(step); frames.add(id); } else { chip.remove(); onLand(); }
            };
            step(start);
        };

        const flights = planFlights(contacts);
        const finish = () => {
            if (cancelled) return;
            setValidCount(counts[0]);
            setComplete(true);
        };

        if (reduce) {
            flights.forEach(land);
            finish();
        } else {
            let landed = 0;
            flights.forEach((flight, k) => {
                timers.push(setTimeout(() => {
                    if (cancelled) return;
                    fly(flight, k, () => {
                        if (cancelled) return;
                        land(flight);
                        if (++landed === flights.length) timers.push(setTimeout(finish, 450));
                    });
                }, k * STEP_MS));
            });
        }
        paintProgress();

        return () => {
            cancelled = true;
            timers.forEach(clearTimeout);
            frames.forEach(cancelAnimationFrame);
            stage.querySelectorAll('[class*="will-change-transform"]').forEach(el => el.remove());
        };
    }, [contacts, total, reduce]);

    // Move on to the report by itself shortly after the check completes.
    useEffect(() => {
        if (!complete) return;
        const id = setTimeout(() => finishRef.current?.(), 2200);
        return () => clearTimeout(id);
    }, [complete]);

    return (
        <div className="flex flex-col px-4 md:px-6 py-5 select-none" role="status" aria-live="polite">
            <div className="flex items-center gap-3">
                <div className="relative grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/30">
                    {!complete && !reduce && <span className="absolute -inset-1.5 animate-ping rounded-[18px] border-2 border-emerald-500 opacity-30 [animation-duration:1.6s]" />}
                    <FileSpreadsheet className="size-6" />
                </div>
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{fileName}</p>
                    <p ref={subRef} className="text-xs text-slate-500 dark:text-text-secondary tabular-nums">Checking 0 of {fmt(total)}</p>
                </div>
                <p ref={pctRef} className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white tabular-nums">0%</p>
            </div>

            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                <div ref={barRef} className="relative h-full w-0 overflow-hidden rounded-full bg-gradient-to-r from-blue-600 via-indigo-500 to-emerald-500 transition-[width] duration-300">
                    {!complete && !reduce && (
                        <motion.span className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/60 to-transparent"
                            animate={{ left: ['-35%', '100%'] }} transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }} />
                    )}
                </div>
            </div>

            <div ref={stageRef} className="relative mt-2 h-[330px]">
                {!complete && !reduce && (
                    <motion.div className="absolute left-1/2 top-2 -ml-8 size-16 rounded-full bg-[radial-gradient(circle,rgba(37,99,235,.28),transparent_70%)]"
                        animate={{ scale: [1, 1.25, 1] }} transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }} />
                )}

                {complete && (
                    <motion.div className="absolute inset-x-0 top-3 flex flex-col items-center gap-2 text-center"
                        initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}>
                        <div className="relative grid size-16 place-items-center">
                            {!reduce && Array.from({ length: 24 }, (_, i) => {
                                const angle = (i / 24) * Math.PI * 2 + (i % 3) * 0.2;
                                const reach = 70 + (i % 4) * 22;
                                return (
                                    <motion.span key={i} className="absolute size-1.5 rounded-[2px]"
                                        style={{ background: ['#10b981', '#6366f1', '#f59e0b', '#3b82f6', '#ec4899'][i % 5] }}
                                        initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
                                        animate={{ x: Math.cos(angle) * reach, y: Math.sin(angle) * reach * 0.7 + 30, opacity: 0, rotate: 200 + i * 15, scale: 0.4 }}
                                        transition={{ duration: 1.2 + (i % 5) * 0.1, ease: [0.2, 0.7, 0.3, 1] }} />
                                );
                            })}
                            <motion.div className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 shadow-xl shadow-emerald-500/40"
                                initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
                                <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                    <motion.path d="M20 6 9 17l-5-5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.2, duration: 0.4 }} />
                                </svg>
                            </motion.div>
                        </div>
                        <h4 className="mt-1 text-base font-extrabold text-slate-900 dark:text-white">Check complete</h4>
                        <p className="text-sm text-slate-500 dark:text-text-secondary">{fmt(validCount)} contacts ready to import</p>
                        <button type="button" onClick={() => finishRef.current?.()}
                            className="mt-1 flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-primary to-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-primary/25 transition-transform hover:-translate-y-0.5 active:scale-95">
                            View report <ArrowRight className="size-4" />
                        </button>
                    </motion.div>
                )}

                <div className="absolute inset-x-0 bottom-0 grid grid-cols-4 gap-2 sm:gap-2.5">
                    {BINS.map(({ key, label, color, Icon }, i) => (
                        <div key={key} ref={el => { binRefs.current[i] = el; }} style={{ '--bin': color }}
                            className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 px-1 pb-2.5 pt-3 text-center dark:border-white/10 dark:bg-white/5">
                            <span className="absolute inset-x-[18%] -top-px h-[3px] rounded-b opacity-60" style={{ background: color }} />
                            <span ref={el => { levelRefs.current[i] = el; }} className="absolute inset-x-0 bottom-0 h-0 opacity-[.12] transition-[height] duration-500 dark:opacity-20" style={{ background: color }} />
                            <span data-icon className="relative mx-auto mb-1.5 grid size-9 place-items-center rounded-xl text-white" style={{ background: color, boxShadow: `0 6px 14px -6px ${color}` }}>
                                <Icon className="size-[18px]" strokeWidth={2.4} />
                            </span>
                            <p ref={el => { countRefs.current[i] = el; }} className="relative text-lg font-extrabold tracking-tight text-slate-900 dark:text-white tabular-nums">0</p>
                            <p className="relative text-[11px] font-semibold text-slate-500 dark:text-text-secondary">{label}</p>
                        </div>
                    ))}
                </div>
            </div>

            {!complete && (
                <button type="button" onClick={() => finishRef.current?.()}
                    className="mx-auto mt-3 text-xs font-semibold text-slate-400 transition-colors hover:text-slate-700 dark:text-text-secondary dark:hover:text-white">
                    Skip to report
                </button>
            )}
        </div>
    );
}
