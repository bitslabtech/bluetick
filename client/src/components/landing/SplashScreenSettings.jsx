import { useState } from 'react';
import axios from 'axios';
import { Upload, X, Play, LayoutDashboard, Globe } from 'lucide-react';
import { useUI } from '../../context/UIContext';
import SplashScreen from '../SplashScreen';
import { backgroundCss } from '../../utils/splashBackground';

// Superadmin → Landing Page → Splash Screen. Edits config.splashScreen (saved with "Save Changes").
// Allowed values match server/utils/splashScreen.js.

const ANIMATIONS = [
    { id: 'fly-reveal', label: 'Fly to logo + circle', desc: 'Logo flies to the sidebar / header logo, page opens in a circle from there' },
    { id: 'circle-reveal', label: 'Circle reveal', desc: 'Page opens in a growing circle from the centre' },
    { id: 'slide-up', label: 'Slide up', desc: 'Splash slides up off the screen' },
    { id: 'curtain', label: 'Curtain', desc: 'Splash splits and opens left and right' },
    { id: 'iris-close', label: 'Iris close', desc: 'Splash shrinks into a closing circle and the page appears around it' },
    { id: 'diagonal-wipe', label: 'Diagonal wipe', desc: 'Splash is swept away to the right on a slant' },
    { id: 'blinds', label: 'Blinds', desc: 'Splash folds away in horizontal strips, one after another' },
];
const EFFECTS = [
    { id: 'none', label: 'None', desc: 'Logo stays still' },
    { id: 'pulse', label: 'Breathe', desc: 'Grows and shrinks very slightly' },
    { id: 'glow', label: 'Glow', desc: 'Soft halo in the glow colour' },
    { id: 'shimmer', label: 'Shimmer', desc: 'A light sweeps across the logo' },
    { id: 'ripple', label: 'Ripple', desc: 'Rings spread out from the logo' },
    { id: 'fill', label: 'Colour fill', desc: 'Logo colours in left to right, like progress' },
    { id: 'spinner', label: 'Spinner', desc: 'Small loading circle under the logo' },
];
const BACKGROUNDS = [
    { id: 'solid', label: 'Solid' }, { id: 'radial', label: 'Centre glow' }, { id: 'gradient', label: 'Gradient' },
];
const SPEEDS = [{ id: 'slow', label: 'Slow' }, { id: 'normal', label: 'Normal' }, { id: 'fast', label: 'Fast' }];

const labelCls = 'text-xs font-bold uppercase text-slate-400 tracking-wider';
const inputCls = 'w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white';

function Toggle({ checked, onChange }) {
    return (
        <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input type="checkbox" className="sr-only peer" checked={!!checked} onChange={e => onChange(e.target.checked)} />
            <div className="w-11 h-6 bg-slate-200 rounded-full peer dark:bg-white/10 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
        </label>
    );
}

function Chips({ options, value, onChange }) {
    return (
        <div className="flex flex-wrap gap-2">
            {options.map(o => (
                <button key={o.id} type="button" onClick={() => onChange(o.id)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition-all ${value === o.id
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-indigo-400'}`}>
                    {o.label}
                </button>
            ))}
        </div>
    );
}

function ColorField({ label, value, onChange }) {
    return (
        <div className="space-y-2">
            <label className={labelCls}>{label}</label>
            <div className="flex gap-3 items-center">
                <input type="color" value={value} onChange={e => onChange(e.target.value)} className="w-10 h-10 rounded-lg cursor-pointer border-0 p-0" />
                <input type="text" value={value} maxLength={7} onChange={e => onChange(e.target.value)} className={`${inputCls} font-mono text-sm py-2`} />
            </div>
        </div>
    );
}

export default function SplashScreenSettings({ value, onChange, showToast }) {
    const { publicSettings } = useUI();
    const [uploading, setUploading] = useState(false);
    const [previewing, setPreviewing] = useState(false);
    const s = value;
    const set = (patch) => onChange({ ...s, ...patch });

    const logoPreview = s.logoUrl
        ? (s.logoUrl.startsWith('/uploads') ? `${import.meta.env.VITE_API_URL || ''}${s.logoUrl}` : s.logoUrl)
        : publicSettings?.logoUrl;

    const upload = async (file) => {
        if (!file) return;
        const fd = new FormData();
        if (s.logoUrl) fd.append('replaces', s.logoUrl); // before the file, so the server reads it with the upload
        fd.append('image', file);
        setUploading(true);
        try {
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/landing/upload-splash`, fd);
            set({ logoUrl: res.data.imageUrl });
            showToast?.({ type: 'success', title: 'Uploaded', message: 'Splash logo uploaded. Click Save Changes to keep it.' });
        } catch (err) {
            showToast?.({ type: 'error', title: 'Error', message: err.response?.data?.error || 'Failed to upload the logo (JPG, PNG or WebP).' });
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Splash Screen</h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">A short branded screen shown while the dashboard or the website opens.</p>
                </div>
                <button type="button" onClick={() => setPreviewing(true)}
                    className="shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold">
                    <Play className="w-4 h-4" /> Play preview
                </button>
            </div>

            {/* On / off and where */}
            <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl">
                <div>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white">Enable Splash Screen</h4>
                    <p className="text-xs text-slate-500 mt-1">Turn it on, then pick where it shows below</p>
                </div>
                <Toggle checked={s.enabled} onChange={v => set({ enabled: v })} />
            </div>

            <div className={`space-y-8 ${s.enabled ? '' : 'opacity-60'}`}>
                <div className="space-y-3">
                    <label className={labelCls}>Show on</label>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {[
                            { key: 'showOnDashboard', icon: LayoutDashboard, title: 'Dashboard', desc: 'When a signed-in user opens the app' },
                            { key: 'showOnLanding', icon: Globe, title: 'Website landing page', desc: 'When a visitor opens the home page' },
                        ].map(o => (
                            <label key={o.key} className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all ${s[o.key] ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-500/10' : 'border-slate-200 dark:border-white/10'}`}>
                                <input type="checkbox" className="mt-1 accent-indigo-600" checked={!!s[o.key]} onChange={e => set({ [o.key]: e.target.checked })} />
                                <o.icon className="w-5 h-5 mt-0.5 text-indigo-500 shrink-0" />
                                <div>
                                    <div className="font-bold text-sm text-slate-900 dark:text-white">{o.title}</div>
                                    <div className="text-xs text-slate-500">{o.desc}</div>
                                </div>
                            </label>
                        ))}
                    </div>
                    {s.showOnLanding && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">On the website it covers the page for a moment, which can lower the PageSpeed score a little. Search engines never see it.</p>
                    )}
                </div>

                <div className="space-y-2">
                    <label className={labelCls}>How often</label>
                    <Chips value={s.frequency} onChange={v => set({ frequency: v })} options={[
                        { id: 'session', label: 'Once per visit' }, { id: 'always', label: 'Every page load' },
                    ]} />
                    <p className="text-[11px] text-slate-500">"Once per visit" plays it the first time in each browser tab, not again on refresh.</p>
                </div>

                {/* Logo */}
                <div className="pt-6 border-t border-slate-100 dark:border-white/5 space-y-4">
                    <h4 className="font-bold text-slate-900 dark:text-white">Logo</h4>
                    <div className="flex flex-col md:flex-row gap-4 md:items-center">
                        <div className="w-40 h-24 rounded-xl flex items-center justify-center shrink-0 border border-slate-200 dark:border-white/10" style={{ background: backgroundCss(s) }}>
                            {logoPreview
                                ? <img src={logoPreview} alt="" className="max-h-14 max-w-[120px] object-contain" />
                                : <span className="text-xs text-white/70">No logo</span>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <label className={`flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-bold cursor-pointer hover:border-indigo-400 dark:text-white ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
                                <Upload className="w-4 h-4" /> {uploading ? 'Uploading…' : 'Upload logo'}
                                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => { upload(e.target.files[0]); e.target.value = ''; }} />
                            </label>
                            {s.logoUrl && (
                                <button type="button" onClick={() => set({ logoUrl: '' })} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10">
                                    <X className="w-4 h-4" /> Use platform logo
                                </button>
                            )}
                        </div>
                    </div>
                    <p className="text-[11px] text-slate-500">PNG with a transparent background looks best. Without an upload the logo from Branding is used.</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <label className={labelCls}>Logo size: {s.logoSize}px</label>
                            <input type="range" min={24} max={240} step={4} value={s.logoSize} onChange={e => set({ logoSize: Number(e.target.value) })} className="w-full accent-indigo-600" />
                        </div>
                        <div className="space-y-2">
                            <label className={labelCls}>Logo effect while waiting</label>
                            <Chips options={EFFECTS} value={s.logoEffect} onChange={v => set({ logoEffect: v })} />
                            <p className="text-[11px] text-slate-500">{EFFECTS.find(e => e.id === s.logoEffect)?.desc}</p>
                        </div>
                        <div className="space-y-2">
                            <label className={labelCls}>Text under the logo (optional)</label>
                            <input type="text" maxLength={80} value={s.text} placeholder="e.g. Loading your workspace…" onChange={e => set({ text: e.target.value })} className={inputCls} />
                        </div>
                        <ColorField label="Text & progress bar colour" value={s.textColor} onChange={v => set({ textColor: v })} />
                    </div>
                </div>

                {/* Background */}
                <div className="pt-6 border-t border-slate-100 dark:border-white/5 space-y-4">
                    <h4 className="font-bold text-slate-900 dark:text-white">Background</h4>
                    <Chips options={BACKGROUNDS} value={s.backgroundType} onChange={v => set({ backgroundType: v })} />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <ColorField label={s.backgroundType === 'solid' ? 'Background colour' : 'Main colour'} value={s.backgroundColor} onChange={v => set({ backgroundColor: v })} />
                        {(s.backgroundType !== 'solid' || ['glow', 'ripple'].includes(s.logoEffect)) && (
                            <ColorField
                                label={s.backgroundType === 'gradient' ? 'Second colour (also glow & ripple)' : 'Glow colour (background glow, glow & ripple effects)'}
                                value={s.backgroundColor2} onChange={v => set({ backgroundColor2: v })} />
                        )}
                    </div>
                </div>

                {/* Animation */}
                <div className="pt-6 border-t border-slate-100 dark:border-white/5 space-y-4">
                    <h4 className="font-bold text-slate-900 dark:text-white">Animation</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {ANIMATIONS.map(a => (
                            <button key={a.id} type="button" onClick={() => set({ animation: a.id })}
                                className={`text-left p-3 rounded-xl border transition-all ${s.animation === a.id ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-500/10' : 'border-slate-200 dark:border-white/10 hover:border-indigo-300'}`}>
                                <div className="font-bold text-sm text-slate-900 dark:text-white">{a.label}</div>
                                <div className="text-xs text-slate-500">{a.desc}</div>
                            </button>
                        ))}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <label className={labelCls}>Animation speed</label>
                            <Chips options={SPEEDS} value={s.speed} onChange={v => set({ speed: v })} />
                        </div>
                        <div className="space-y-2">
                            <label className={labelCls}>Logo stays for: {Number(s.duration).toFixed(1)}s</label>
                            <input type="range" min={0.3} max={5} step={0.1} value={s.duration} onChange={e => set({ duration: Number(e.target.value) })} className="w-full accent-indigo-600" />
                        </div>
                    </div>
                    <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl">
                        <div>
                            <h4 className="font-bold text-sm text-slate-900 dark:text-white">Progress bar</h4>
                            <p className="text-xs text-slate-500 mt-1">Thin bar along the bottom while the logo shows</p>
                        </div>
                        <Toggle checked={s.showProgress} onChange={v => set({ showProgress: v })} />
                    </div>
                    <p className="text-[11px] text-slate-500">People who turn on "reduce motion" on their device get a short fade instead.</p>
                </div>
            </div>

            {previewing && <SplashScreen key={JSON.stringify(s)} config={s} preview onDone={() => setPreviewing(false)} />}
        </div>
    );
}
