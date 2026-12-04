import React, { useEffect, useRef, useState } from 'react';
import { useOutletContext, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowLeft, Loader2, Upload, X } from 'lucide-react';
import { quotationsUrl, apiError } from './quotationShared';

const API = import.meta.env.VITE_API_URL;
const TITLES = ['Quotation', 'Estimation', 'Estimate', 'Proforma Invoice'];
const TEXT_FIELDS = ['title', 'prefix', 'terms', 'logo', 'businessName', 'address', 'state', 'phone', 'email', 'gstin'];

const input = 'w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40';
const label = 'block text-xs font-semibold text-slate-500 mb-1';
const card = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4';

function Toggle({ checked, onChange, title, hint }) {
    return (
        <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
            <span>
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</span>
                {hint && <span className="block text-xs text-slate-500">{hint}</span>}
            </span>
        </label>
    );
}

export default function QuotationSettings() {
    const { storeId, store } = useOutletContext();
    const { slug } = useParams();
    const navigate = useNavigate();
    const [form, setForm] = useState(null);
    const [effective, setEffective] = useState(null);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const fileRef = useRef(null);

    useEffect(() => {
        axios.get(`${quotationsUrl(storeId)}/settings`).then((res) => {
            const s = res.data.settings || {};
            const eff = res.data.effective;
            setEffective(eff);
            setForm({
                ...Object.fromEntries(TEXT_FIELDS.map((k) => [k, s[k] || ''])),
                validityDays: eff.validityDays,
                roundOff: eff.roundOff,
                showHsn: eff.showHsn,
                showAmountInWords: eff.showAmountInWords,
                pricesIncludeTax: eff.pricesIncludeTax,
            });
        }).catch((err) => toast.error(apiError(err, 'Failed to load settings')));
    }, [storeId]);

    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    const uploadLogo = async (file) => {
        if (!file) return;
        if (!/\.(png|jpe?g|webp)$/i.test(file.name)) { toast.error('Use a PNG, JPG or WebP image'); return; }
        if (file.size > 5 * 1024 * 1024) { toast.error('File too large. Max 5 MB.'); return; }
        setUploading(true);
        try {
            const body = new FormData();
            body.append('logo', file);
            const res = await axios.post(`${API}/api/wastore/${storeId}/upload/logo`, body, { headers: { 'Content-Type': 'multipart/form-data' } });
            set({ logo: res.data.url });
        } catch (err) {
            toast.error(apiError(err, 'Logo upload failed'));
        } finally {
            setUploading(false);
        }
    };

    const save = async (e) => {
        e.preventDefault();
        const days = Number(form.validityDays);
        if (!Number.isInteger(days) || days < 0 || days > 365) { toast.error('Validity must be 0–365 days'); return; }
        setSaving(true);
        try {
            const res = await axios.put(`${quotationsUrl(storeId)}/settings`, { ...form, validityDays: days });
            setEffective(res.data.effective);
            toast.success('Quotation settings saved');
        } catch (err) {
            toast.error(apiError(err, 'Failed to save settings'));
        } finally {
            setSaving(false);
        }
    };

    if (!form || !effective) {
        return <div className="flex items-center gap-2 text-slate-500 py-16 justify-center"><Loader2 className="w-5 h-5 animate-spin" /> Loading…</div>;
    }

    // Empty fields fall back to the store's details; show those as placeholders.
    const fallback = (k) => (form[k] ? '' : effective[k] || '');
    const logoShown = form.logo || store?.logo;

    return (
        <form onSubmit={save} className="space-y-5 max-w-4xl">
            <div className="flex items-center gap-3">
                <button type="button" onClick={() => navigate(`/online-store/${slug}/quotations`)} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Back to quotations"><ArrowLeft className="w-5 h-5" /></button>
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">Quotation settings</h2>
                    <p className="text-sm text-slate-500">Defaults for new quotations and what the PDF shows. Leave a field empty to use your store details.</p>
                </div>
            </div>

            <section className={card}>
                <h3 className="font-bold text-slate-900 dark:text-white">Document</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                        <label className={label} htmlFor="qs-title">Title on the PDF</label>
                        <input id="qs-title" list="qs-titles" className={input} value={form.title} placeholder={fallback('title')} onChange={(e) => set({ title: e.target.value })} />
                        <datalist id="qs-titles">{TITLES.map((t) => <option key={t} value={t} />)}</datalist>
                    </div>
                    <div>
                        <label className={label} htmlFor="qs-prefix">Number prefix</label>
                        <input id="qs-prefix" className={input} value={form.prefix} placeholder={fallback('prefix')} maxLength={12} onChange={(e) => set({ prefix: e.target.value })} />
                        <p className="text-xs text-slate-500 mt-1">Next: {(form.prefix || effective.prefix)}0001… Applies to new quotations.</p>
                    </div>
                    <div>
                        <label className={label} htmlFor="qs-valid">Valid for (days)</label>
                        <input id="qs-valid" type="number" min="0" max="365" className={input} value={form.validityDays} onChange={(e) => set({ validityDays: e.target.value })} />
                    </div>
                </div>
                <div>
                    <label className={label} htmlFor="qs-terms">Default terms & conditions (one per line)</label>
                    <textarea id="qs-terms" rows={5} className={input} value={form.terms} onChange={(e) => set({ terms: e.target.value })}
                        placeholder={'Goods once sold will not be taken back\nPrices valid until the date shown'} />
                </div>
            </section>

            <section className={card}>
                <h3 className="font-bold text-slate-900 dark:text-white">Business details on the PDF</h3>
                <div className="flex items-center gap-4">
                    <div className="w-28 h-16 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center overflow-hidden bg-slate-50 dark:bg-slate-800">
                        {logoShown ? <img src={logoShown} alt="Quotation logo" className="max-w-full max-h-full object-contain" /> : <span className="text-xs text-slate-400">No logo</span>}
                    </div>
                    <div className="space-y-1">
                        <div className="flex gap-2">
                            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5">
                                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload logo
                            </button>
                            {form.logo && <button type="button" onClick={() => set({ logo: '' })} className="px-3 py-2 rounded-lg text-sm font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"><X className="w-4 h-4" /> Use store logo</button>}
                        </div>
                        <p className="text-xs text-slate-500">{form.logo ? 'Custom logo for quotations.' : 'Using your store logo.'}</p>
                        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { uploadLogo(e.target.files?.[0]); e.target.value = ''; }} />
                    </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div><label className={label} htmlFor="qs-bname">Business name</label><input id="qs-bname" className={input} value={form.businessName} placeholder={fallback('businessName')} onChange={(e) => set({ businessName: e.target.value })} /></div>
                    <div><label className={label} htmlFor="qs-gstin">GSTIN</label><input id="qs-gstin" className={`${input} uppercase`} value={form.gstin} placeholder={fallback('gstin')} maxLength={20} onChange={(e) => set({ gstin: e.target.value.toUpperCase() })} /></div>
                    <div className="sm:col-span-2"><label className={label} htmlFor="qs-address">Address</label><input id="qs-address" className={input} value={form.address} placeholder={fallback('address')} onChange={(e) => set({ address: e.target.value })} /></div>
                    <div>
                        <label className={label} htmlFor="qs-state">State</label>
                        <input id="qs-state" className={input} value={form.state} placeholder={fallback('state')} onChange={(e) => set({ state: e.target.value })} />
                        <p className="text-xs text-slate-500 mt-1">Used to choose CGST + SGST or IGST automatically.</p>
                    </div>
                    <div><label className={label} htmlFor="qs-phone">Phone</label><input id="qs-phone" className={input} value={form.phone} placeholder={fallback('phone')} onChange={(e) => set({ phone: e.target.value })} /></div>
                    <div><label className={label} htmlFor="qs-email">Email</label><input id="qs-email" type="email" className={input} value={form.email} placeholder={fallback('email')} onChange={(e) => set({ email: e.target.value })} /></div>
                </div>
            </section>

            <section className={card}>
                <h3 className="font-bold text-slate-900 dark:text-white">Calculation & layout</h3>
                <Toggle checked={form.pricesIncludeTax} onChange={(v) => set({ pricesIncludeTax: v })} title="Rates include GST by default" hint="The PDF still shows rates and amounts before GST, then adds the GST rows." />
                <Toggle checked={form.roundOff} onChange={(v) => set({ roundOff: v })} title="Round off to the nearest rupee" hint="Shown as a separate Round Off row." />
                <Toggle checked={form.showHsn} onChange={(v) => set({ showHsn: v })} title="Show HSN column" />
                <Toggle checked={form.showAmountInWords} onChange={(v) => set({ showAmountInWords: v })} title="Show amount in words" />
            </section>

            <div className="flex justify-end">
                <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2">
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save settings
                </button>
            </div>
        </form>
    );
}
