import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowLeft, Plus, Trash2, ChevronUp, ChevronDown, Search, Package, User, Loader2, Percent, X } from 'lucide-react';
import { calculateQuotation, GST_RATES } from '../../../utils/quotationTotals';
import { quotationsUrl, money, todayYmd, addDays, apiError, downloadQuotationPdf, blobApiError } from './quotationShared';

const API = import.meta.env.VITE_API_URL;
const UNITS = ['Pcs', 'Nos', 'Length', 'Box', 'Set', 'Pair', 'Dozen', 'Kg', 'g', 'Ltr', 'Mtr', 'Sq.ft', 'Hour', 'Service'];
const IN_STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
    'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand',
    'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
    'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

let keySeq = 0;
const newLine = (over = {}) => ({ key: ++keySeq, productId: null, name: '', sku: '', hsn: '', description: '', unit: 'Pcs', qty: 1, rate: '', discountPct: 0, gstRate: 18, showDiscount: false, ...over });
const emptyCustomer = { name: '', phone: '', email: '', address: '', state: '', gstin: '' };

const input = 'w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40';
const label = 'block text-xs font-semibold text-slate-500 mb-1';
const card = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5';

/** Search the store's own customers for the customer block. */
function CustomerPicker({ storeId, onPick }) {
    const [open, setOpen] = useState(false);
    const [term, setTerm] = useState('');
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!open) return undefined;
        const t = setTimeout(async () => {
            setLoading(true);
            try {
                const res = await axios.get(`${quotationsUrl(storeId)}/customers`, { params: { search: term || undefined } });
                setResults(res.data.customers || []);
            } catch { setResults([]); } finally { setLoading(false); }
        }, 250);
        return () => clearTimeout(t);
    }, [term, open, storeId]);

    if (!open) {
        return (
            <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1.5">
                <User className="w-4 h-4" /> Pick from store customers
            </button>
        );
    }
    return (
        <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search by name, phone or email" className={`${input} pl-9 pr-9`} />
            <button type="button" onClick={() => setOpen(false)} className="absolute right-2 top-2 text-slate-400 hover:text-slate-700" aria-label="Close customer search"><X className="w-4 h-4" /></button>
            <div className="absolute z-20 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-72 overflow-auto">
                {loading ? <div className="p-3 text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Searching…</div>
                    : results.length === 0 ? <div className="p-3 text-sm text-slate-500">{term ? 'No customers match' : 'This store has no customers yet'}</div>
                        : results.map((c) => (
                            <button type="button" key={c.id} onClick={() => { onPick(c); setOpen(false); setTerm(''); }}
                                className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm">
                                <div className="font-medium">{c.name || c.phone || c.email}</div>
                                <div className="text-xs text-slate-500">{[c.phone, c.email, c.state].filter(Boolean).join(' · ')}</div>
                            </button>
                        ))}
            </div>
        </div>
    );
}

/**
 * Store catalog search that adds a line. Quotations only use catalog products; a missing
 * item can be added to the catalog from here and is then added to the quote.
 */
function ProductPicker({ storeId, defaultGst, onPick }) {
    const [open, setOpen] = useState(false);
    const [products, setProducts] = useState(null);
    const [term, setTerm] = useState('');
    const [adding, setAdding] = useState(null); // quick-add form state, or null
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open || products) return;
        axios.get(`${API}/api/wastore/${storeId}/products`)
            .then((res) => setProducts(Array.isArray(res.data) ? res.data : []))
            .catch(() => { setProducts([]); toast.error('Failed to load products'); });
    }, [open, products, storeId]);

    const shown = useMemo(() => {
        const t = term.trim().toLowerCase();
        return (products || []).filter((p) => !t || p.name?.toLowerCase().includes(t) || p.sku?.toLowerCase().includes(t)).slice(0, 30);
    }, [products, term]);

    const close = () => { setOpen(false); setTerm(''); setAdding(null); };

    const pick = (p) => {
        onPick(newLine({
            productId: p.id,
            name: p.name || '',
            sku: p.sku || '',
            rate: Number(p.price) || 0,
            gstRate: p.taxRate !== null && p.taxRate !== undefined && p.taxRate !== '' ? Number(p.taxRate) : defaultGst,
        }));
        close();
    };

    const createProduct = async (e) => {
        e.preventDefault();
        const name = adding.name.trim();
        const price = Number(adding.price);
        if (!name) { toast.error('Enter the product name'); return; }
        if (adding.price === '' || !(price >= 0)) { toast.error('Enter the price'); return; }
        setSaving(true);
        try {
            const res = await axios.post(`${API}/api/wastore/${storeId}/products`, {
                name, sku: adding.sku.trim() || null, price, taxRate: Number(adding.gstRate), inStock: true,
            });
            setProducts((list) => [res.data, ...(list || [])]);
            toast.success(`${res.data.name} added to your catalog`);
            pick(res.data);
        } catch (err) {
            toast.error(apiError(err, 'Failed to add product'));
        } finally {
            setSaving(false);
        }
    };

    if (!open) {
        return (
            <button type="button" onClick={() => setOpen(true)} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 flex items-center gap-1.5">
                <Package className="w-4 h-4" /> Add from catalog
            </button>
        );
    }

    if (adding) {
        return (
            <form onSubmit={createProduct} className="w-full sm:w-[28rem] border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2 bg-slate-50 dark:bg-slate-800/40">
                <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">Add a product to your catalog</span>
                    <button type="button" onClick={() => setAdding(null)} className="text-slate-400 hover:text-slate-700" aria-label="Back to product search"><X className="w-4 h-4" /></button>
                </div>
                <div className="grid grid-cols-6 gap-2">
                    <div className="col-span-6"><label className={label} htmlFor="np-name">Name *</label><input id="np-name" autoFocus className={input} value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} /></div>
                    <div className="col-span-2"><label className={label} htmlFor="np-sku">SKU</label><input id="np-sku" className={input} value={adding.sku} onChange={(e) => setAdding({ ...adding, sku: e.target.value })} /></div>
                    <div className="col-span-2"><label className={label} htmlFor="np-price">Price *</label><input id="np-price" type="number" min="0" step="any" className={input} value={adding.price} onChange={(e) => setAdding({ ...adding, price: e.target.value })} /></div>
                    <div className="col-span-2">
                        <label className={label} htmlFor="np-gst">GST</label>
                        <select id="np-gst" className={input} value={adding.gstRate} onChange={(e) => setAdding({ ...adding, gstRate: Number(e.target.value) })}>
                            {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                        </select>
                    </div>
                </div>
                <p className="text-xs text-slate-500">It will also show on your storefront. Add photos and other details later in Products.</p>
                <div className="flex justify-end">
                    <button type="submit" disabled={saving} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1.5">
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add to catalog & quote
                    </button>
                </div>
            </form>
        );
    }

    const startAdding = () => setAdding({ name: term.trim(), sku: '', price: '', gstRate: defaultGst });
    return (
        <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search products by name or SKU" className={`${input} pl-9 pr-9`} />
            <button type="button" onClick={close} className="absolute right-2 top-2 text-slate-400 hover:text-slate-700" aria-label="Close product search"><X className="w-4 h-4" /></button>
            <div className="absolute z-20 mt-1 w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-80 overflow-auto">
                {!products ? <div className="p-3 text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
                    : (
                        <>
                            {shown.length === 0 && <div className="p-3 text-sm text-slate-500">{term ? 'No products match' : 'Your catalog is empty'}</div>}
                            {shown.map((p) => (
                                <button type="button" key={p.id} onClick={() => pick(p)} className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm flex justify-between gap-3">
                                    <span>
                                        <span className="font-medium">{p.name}</span>
                                        {p.sku && <span className="block text-xs text-slate-500">{p.sku}</span>}
                                    </span>
                                    <span className="font-semibold whitespace-nowrap">{money(p.price)}</span>
                                </button>
                            ))}
                            <button type="button" onClick={startAdding} className="w-full text-left px-3 py-2.5 border-t border-slate-100 dark:border-slate-800 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 flex items-center gap-1.5 sticky bottom-0 bg-white dark:bg-slate-900">
                                <Plus className="w-4 h-4" /> {term ? `Can't find it? Add "${term.trim()}" to catalog` : 'Add a new product to catalog'}
                            </button>
                        </>
                    )}
            </div>
        </div>
    );
}

export default function QuotationEditor() {
    const { storeId, store } = useOutletContext();
    const { slug, quotationId } = useParams();
    const navigate = useNavigate();
    const base = `/online-store/${slug}/quotations`;
    const isEdit = !!quotationId;

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [config, setConfig] = useState(null);
    const [number, setNumber] = useState('');
    const [customer, setCustomer] = useState(emptyCustomer);
    const [storeCustomerId, setStoreCustomerId] = useState(null);
    const [items, setItems] = useState([]);
    const [supplyType, setSupplyType] = useState('auto');
    const [pricesIncludeTax, setPricesIncludeTax] = useState(false);
    const [applyRoundOff, setApplyRoundOff] = useState(true);
    const [issueDate, setIssueDate] = useState(todayYmd());
    const [validUntil, setValidUntil] = useState('');
    const [notes, setNotes] = useState('');
    const [terms, setTerms] = useState('');
    const dirty = useRef(false);
    const touch = () => { dirty.current = true; };

    const currency = store?.currency || 'INR';
    const defaultGst = Number(store?.taxConfig?.rate) || 18;

    // Load settings (defaults) and, when editing, the quotation.
    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const [settingsRes, quoteRes] = await Promise.all([
                    axios.get(`${quotationsUrl(storeId)}/settings`),
                    isEdit ? axios.get(`${quotationsUrl(storeId)}/${quotationId}`) : Promise.resolve(null),
                ]);
                if (!alive) return;
                const eff = settingsRes.data.effective;
                setConfig(eff);
                if (quoteRes) {
                    const q = quoteRes.data;
                    setNumber(q.number);
                    setCustomer({ ...emptyCustomer, ...(q.customer || {}) });
                    setStoreCustomerId(q.storeCustomerId || null);
                    setItems((q.items || []).map((it) => newLine({ ...it, showDiscount: Number(it.discountPct) > 0 })));
                    setSupplyType(q.supplyType || 'intra');
                    setPricesIncludeTax(!!q.pricesIncludeTax);
                    setApplyRoundOff(q.applyRoundOff !== false);
                    setIssueDate(q.issueDate);
                    setValidUntil(q.validUntil || '');
                    setNotes(q.notes || '');
                    setTerms(q.terms || '');
                } else {
                    setPricesIncludeTax(!!eff.pricesIncludeTax);
                    setApplyRoundOff(eff.roundOff !== false);
                    setValidUntil(addDays(todayYmd(), eff.validityDays ?? 15));
                    setTerms(eff.terms || '');
                }
            } catch (err) {
                toast.error(apiError(err, 'Failed to load quotation'));
                if (err?.response?.status === 404) navigate(base);
            } finally {
                if (alive) setLoading(false);
            }
        })();
        return () => { alive = false; };
    }, [storeId, quotationId, isEdit, navigate, base]);

    // Warn before closing the tab with unsaved changes.
    useEffect(() => {
        const onBeforeUnload = (e) => { if (dirty.current) { e.preventDefault(); e.returnValue = ''; } };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, []);

    const resolvedSupply = useMemo(() => {
        if (supplyType !== 'auto') return supplyType;
        const seller = (config?.state || '').trim().toLowerCase();
        const buyer = (customer.state || '').trim().toLowerCase();
        return seller && buyer && seller !== buyer ? 'inter' : 'intra';
    }, [supplyType, config, customer.state]);

    const totals = useMemo(() => calculateQuotation({
        items,
        supplyType: resolvedSupply,
        pricesIncludeTax,
        roundOff: applyRoundOff,
    }), [items, resolvedSupply, pricesIncludeTax, applyRoundOff]);
    const lineAmount = (it) => calculateQuotation({ items: [it], pricesIncludeTax, roundOff: false }).items[0];

    const setLine = (key, patch) => { touch(); setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it))); };
    const removeLine = (key) => { touch(); setItems((list) => list.filter((it) => it.key !== key)); };
    const moveLine = (index, dir) => {
        touch();
        setItems((list) => {
            const next = [...list];
            const j = index + dir;
            if (j < 0 || j >= next.length) return list;
            [next[index], next[j]] = [next[j], next[index]];
            return next;
        });
    };
    const addLine = (line) => { touch(); setItems((list) => [...list, line]); };
    const setCust = (patch) => { touch(); setCustomer((c) => ({ ...c, ...patch })); };

    const validate = () => {
        if (!customer.name.trim()) return 'Enter the customer name';
        if (items.length === 0) return 'Add at least one item from your catalog';
        for (const [i, it] of items.entries()) {
            if (!it.productId) return `Line ${i + 1}: pick this item from your catalog`;
            if (!(Number(it.qty) > 0)) return `Line ${i + 1}: quantity must be more than 0`;
            if (it.rate === '' || Number(it.rate) < 0) return `Line ${i + 1}: enter a rate`;
            const d = Number(it.discountPct) || 0;
            if (d < 0 || d > 100) return `Line ${i + 1}: discount must be 0–100%`;
        }
        if (validUntil && validUntil < issueDate) return 'Valid until cannot be before the date';
        return null;
    };

    const save = async ({ download = false } = {}) => {
        const problem = validate();
        if (problem) { toast.error(problem); return; }
        setSaving(true);
        const payload = {
            customer,
            storeCustomerId,
            items: items.map((it) => ({
                productId: it.productId, name: it.name, sku: it.sku, hsn: it.hsn, description: it.description, unit: it.unit,
                qty: Number(it.qty), rate: Number(it.rate), discountPct: it.showDiscount ? Number(it.discountPct) || 0 : 0, gstRate: Number(it.gstRate) || 0,
            })),
            supplyType,
            pricesIncludeTax,
            applyRoundOff,
            issueDate,
            validUntil: validUntil || null,
            notes,
            terms,
        };
        try {
            const res = isEdit
                ? await axios.patch(`${quotationsUrl(storeId)}/${quotationId}`, payload)
                : await axios.post(quotationsUrl(storeId), payload);
            dirty.current = false;
            toast.success(isEdit ? `${res.data.number} saved` : `${res.data.number} created`);
            if (download) {
                try { await downloadQuotationPdf(storeId, res.data); } catch (err) { toast.error(await blobApiError(err, 'Saved, but the PDF failed to download')); }
            }
            navigate(`${base}/${res.data.id}`);
        } catch (err) {
            toast.error(apiError(err, 'Failed to save quotation'));
        } finally {
            setSaving(false);
        }
    };

    const cancel = () => {
        if (dirty.current && !window.confirm('Discard unsaved changes?')) return;
        dirty.current = false;
        navigate(isEdit ? `${base}/${quotationId}` : base);
    };

    if (loading) {
        return <div className="flex items-center gap-2 text-slate-500 py-16 justify-center"><Loader2 className="w-5 h-5 animate-spin" /> Loading…</div>;
    }

    const rateOptions = (current) => (GST_RATES.includes(Number(current)) ? GST_RATES : [...GST_RATES, Number(current)].sort((a, b) => a - b));

    return (
        <div className="space-y-5 max-w-6xl pb-24">
            <div className="flex items-center gap-3">
                <button onClick={cancel} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Back"><ArrowLeft className="w-5 h-5" /></button>
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">{isEdit ? `Edit ${number}` : `New ${(config?.title || 'quotation').toLowerCase()}`}</h2>
                    <p className="text-sm text-slate-500">{isEdit ? 'Totals are recalculated when you save.' : 'A number is assigned when you save.'}</p>
                </div>
            </div>

            {/* Customer */}
            <section className={card}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <h3 className="font-bold text-slate-900 dark:text-white">Customer</h3>
                    <CustomerPicker storeId={storeId} onPick={(c) => {
                        setStoreCustomerId(c.id);
                        setCust({ name: c.name || c.phone || '', phone: c.phone || '', email: c.email || '', address: c.address || '', state: c.state || '' });
                    }} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div><label className={label} htmlFor="q-name">Name *</label><input id="q-name" className={input} value={customer.name} onChange={(e) => { setStoreCustomerId(null); setCust({ name: e.target.value }); }} /></div>
                    <div><label className={label} htmlFor="q-phone">Phone</label><input id="q-phone" className={input} value={customer.phone} onChange={(e) => setCust({ phone: e.target.value })} /></div>
                    <div><label className={label} htmlFor="q-email">Email</label><input id="q-email" type="email" className={input} value={customer.email} onChange={(e) => setCust({ email: e.target.value })} /></div>
                    <div className="md:col-span-2"><label className={label} htmlFor="q-address">Address</label><input id="q-address" className={input} value={customer.address} onChange={(e) => setCust({ address: e.target.value })} /></div>
                    <div>
                        <label className={label} htmlFor="q-state">State</label>
                        <input id="q-state" list="q-states" className={input} value={customer.state} onChange={(e) => setCust({ state: e.target.value })} />
                        <datalist id="q-states">{IN_STATES.map((s) => <option key={s} value={s} />)}</datalist>
                    </div>
                    <div><label className={label} htmlFor="q-gstin">GSTIN</label><input id="q-gstin" className={`${input} uppercase`} value={customer.gstin} onChange={(e) => setCust({ gstin: e.target.value.toUpperCase() })} /></div>
                </div>
            </section>

            {/* Items */}
            <section className={card}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <h3 className="font-bold text-slate-900 dark:text-white">Items</h3>
                    <div className="flex flex-wrap gap-2">
                        <ProductPicker storeId={storeId} defaultGst={defaultGst} onPick={addLine} />
                    </div>
                </div>

                <datalist id="q-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
                <div className="space-y-3">
                    {items.length === 0 && (
                        <div className="text-center py-8 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-500">
                            <Package className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                            Add items from your catalog. If an item is missing, add it to the catalog from the same search.
                        </div>
                    )}
                    {items.map((it, i) => {
                        const calc = lineAmount(it);
                        return (
                            <div key={it.key} className="border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                                <div className="grid grid-cols-12 gap-2 items-end">
                                    <div className="col-span-12 md:col-span-6 self-center">
                                        <span className={label}>{i + 1}. Product</span>
                                        <div className="text-sm font-semibold text-slate-900 dark:text-white">{it.name}</div>
                                        {it.sku && <div className="text-xs text-slate-500">{it.sku}</div>}
                                    </div>
                                    {config?.showHsn && (
                                        <div className="col-span-6 md:col-span-1">
                                            <label className={label}>HSN</label>
                                            <input className={input} value={it.hsn} onChange={(e) => setLine(it.key, { hsn: e.target.value })} />
                                        </div>
                                    )}
                                    <div className="col-span-3 md:col-span-1">
                                        <label className={label}>Qty *</label>
                                        <input type="number" min="0" step="any" className={input} value={it.qty} onChange={(e) => setLine(it.key, { qty: e.target.value })} />
                                    </div>
                                    <div className="col-span-3 md:col-span-1">
                                        <label className={label}>Unit</label>
                                        <input list="q-units" className={input} value={it.unit} onChange={(e) => setLine(it.key, { unit: e.target.value })} />
                                    </div>
                                    <div className="col-span-6 md:col-span-2">
                                        <label className={label}>Rate *</label>
                                        <input type="number" min="0" step="any" className={input} value={it.rate} onChange={(e) => setLine(it.key, { rate: e.target.value })} />
                                    </div>
                                    <div className={`col-span-6 ${config?.showHsn ? 'md:col-span-1' : 'md:col-span-2'}`}>
                                        <label className={label}>GST</label>
                                        <select className={input} value={Number(it.gstRate)} onChange={(e) => setLine(it.key, { gstRate: Number(e.target.value) })}>
                                            {rateOptions(it.gstRate).map((r) => <option key={r} value={r}>{r}%</option>)}
                                        </select>
                                    </div>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                                    <div className="flex items-center gap-2">
                                        {it.showDiscount ? (
                                            <div className="flex items-center gap-1.5">
                                                <label className="text-xs font-semibold text-slate-500" htmlFor={`disc-${it.key}`}>Discount %</label>
                                                <input id={`disc-${it.key}`} type="number" min="0" max="100" step="any" className={`${input} w-24`} value={it.discountPct}
                                                    onChange={(e) => setLine(it.key, { discountPct: e.target.value })} />
                                                <button type="button" onClick={() => setLine(it.key, { showDiscount: false, discountPct: 0 })} className="text-slate-400 hover:text-slate-700" aria-label="Remove discount"><X className="w-4 h-4" /></button>
                                            </div>
                                        ) : (
                                            <button type="button" onClick={() => setLine(it.key, { showDiscount: true })} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
                                                <Percent className="w-3.5 h-3.5" /> Add discount
                                            </button>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <span className="text-sm text-slate-500">Amount <span className="font-bold text-slate-900 dark:text-white">{money(calc.amount, currency)}</span></span>
                                        <div className="flex">
                                            <button type="button" disabled={i === 0} onClick={() => moveLine(i, -1)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30" aria-label={`Move line ${i + 1} up`}><ChevronUp className="w-4 h-4" /></button>
                                            <button type="button" disabled={i === items.length - 1} onClick={() => moveLine(i, 1)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30" aria-label={`Move line ${i + 1} down`}><ChevronDown className="w-4 h-4" /></button>
                                            <button type="button" onClick={() => removeLine(it.key)} className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20" aria-label={`Remove line ${i + 1}`}><Trash2 className="w-4 h-4" /></button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
                {/* Details */}
                <section className={`${card} lg:col-span-3 space-y-4`}>
                    <h3 className="font-bold text-slate-900 dark:text-white">Details</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div><label className={label} htmlFor="q-date">Date</label><input id="q-date" type="date" className={input} value={issueDate} onChange={(e) => { touch(); setIssueDate(e.target.value); }} /></div>
                        <div><label className={label} htmlFor="q-valid">Valid until</label><input id="q-valid" type="date" className={input} value={validUntil} min={issueDate} onChange={(e) => { touch(); setValidUntil(e.target.value); }} /></div>
                        <div>
                            <label className={label} htmlFor="q-supply">GST type</label>
                            <select id="q-supply" className={input} value={supplyType} onChange={(e) => { touch(); setSupplyType(e.target.value); }}>
                                <option value="auto">Automatic ({resolvedSupply === 'inter' ? 'IGST' : 'CGST + SGST'})</option>
                                <option value="intra">Within state: CGST + SGST</option>
                                <option value="inter">Other state: IGST</option>
                            </select>
                            {supplyType === 'auto' && !config?.state && <p className="text-xs text-amber-600 mt-1">Set your state in Quotation settings to detect this automatically.</p>}
                        </div>
                        <div className="flex flex-col justify-end gap-2 text-sm">
                            <label className="flex items-center gap-2"><input type="checkbox" checked={pricesIncludeTax} onChange={(e) => { touch(); setPricesIncludeTax(e.target.checked); }} /> Rates include GST</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={applyRoundOff} onChange={(e) => { touch(); setApplyRoundOff(e.target.checked); }} /> Round off to the nearest rupee</label>
                        </div>
                    </div>
                    <div><label className={label} htmlFor="q-notes">Notes</label><textarea id="q-notes" rows={2} className={input} value={notes} onChange={(e) => { touch(); setNotes(e.target.value); }} placeholder="Shown above the terms on the PDF" /></div>
                    <div><label className={label} htmlFor="q-terms">Terms & conditions (one per line)</label><textarea id="q-terms" rows={4} className={input} value={terms} onChange={(e) => { touch(); setTerms(e.target.value); }} /></div>
                </section>

                {/* Totals */}
                <section className={`${card} lg:col-span-2 h-fit`}>
                    <h3 className="font-bold text-slate-900 dark:text-white mb-3">Summary</h3>
                    <dl className="space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-slate-500">Sub Total</dt><dd>{money(totals.subtotal, currency)}</dd></div>
                        {totals.discountTotal > 0 && <div className="flex justify-between text-xs"><dt className="text-slate-400">Includes discounts of</dt><dd className="text-slate-400">{money(totals.discountTotal, currency)}</dd></div>}
                        {totals.taxBreakup.map((t) => (
                            <div key={`${t.type}-${t.gstRate}`} className="flex justify-between"><dt className="text-slate-500">{t.type} @ {t.rate}%</dt><dd>+ {money(t.amount, currency)}</dd></div>
                        ))}
                        {totals.roundOff !== 0 && <div className="flex justify-between"><dt className="text-slate-500">Round Off</dt><dd>{totals.roundOff > 0 ? '+ ' : ''}{money(totals.roundOff, currency)}</dd></div>}
                        <div className="flex justify-between border-t-2 border-slate-900 dark:border-white pt-2 mt-2 text-lg font-bold"><dt>Grand Total</dt><dd>{money(totals.grandTotal, currency)}</dd></div>
                    </dl>
                </section>
            </div>

            {/* Actions */}
            <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-t border-slate-200 dark:border-slate-800">
                <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-end gap-2">
                    <button type="button" onClick={cancel} disabled={saving} className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
                    <button type="button" onClick={() => save()} disabled={saving} className="px-4 py-2.5 rounded-xl text-sm font-bold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50">
                        {isEdit ? 'Save' : 'Save draft'}
                    </button>
                    <button type="button" onClick={() => save({ download: true })} disabled={saving} className="px-4 py-2.5 rounded-xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2">
                        {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save & download PDF
                    </button>
                </div>
            </div>
        </div>
    );
}
