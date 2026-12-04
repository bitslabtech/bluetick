import React, { useEffect, useState } from 'react';
import { useOutletContext, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowLeft, Download, Pencil, Copy, Trash2, Loader2 } from 'lucide-react';
import { amountInWords } from '../../../utils/quotationTotals';
import StatusBadge from './StatusBadge';
import { quotationsUrl, STATUS_CONFIG, SETTABLE_STATUSES, money, formatDay, apiError, downloadQuotationPdf, blobApiError } from './quotationShared';

const trimNum = (n) => String(Number(n));

export default function QuotationDetail() {
    const { storeId } = useOutletContext();
    const { slug, quotationId } = useParams();
    const navigate = useNavigate();
    const base = `/online-store/${slug}/quotations`;

    const [q, setQ] = useState(null);
    const [config, setConfig] = useState(null);
    const [busy, setBusy] = useState('');

    useEffect(() => {
        let alive = true;
        Promise.all([
            axios.get(`${quotationsUrl(storeId)}/${quotationId}`),
            axios.get(`${quotationsUrl(storeId)}/settings`),
        ]).then(([qr, sr]) => {
            if (!alive) return;
            setQ(qr.data);
            setConfig(sr.data.effective);
        }).catch((err) => {
            toast.error(apiError(err, 'Failed to load quotation'));
            navigate(base);
        });
        return () => { alive = false; };
    }, [storeId, quotationId, navigate, base]);

    const run = async (key, fn) => {
        setBusy(key);
        try { await fn(); } finally { setBusy(''); }
    };

    const download = () => run('pdf', async () => {
        try { await downloadQuotationPdf(storeId, q); } catch (err) { toast.error(await blobApiError(err, 'Failed to download PDF')); }
    });

    const changeStatus = (status) => run('status', async () => {
        try {
            const res = await axios.patch(`${quotationsUrl(storeId)}/${q.id}/status`, { status });
            setQ(res.data);
            toast.success(`Marked as ${STATUS_CONFIG[status].label.toLowerCase()}`);
        } catch (err) { toast.error(apiError(err, 'Failed to update status')); }
    });

    const duplicate = () => run('dup', async () => {
        try {
            const res = await axios.post(`${quotationsUrl(storeId)}/${q.id}/duplicate`);
            toast.success(`Copied as ${res.data.number}`);
            navigate(`${base}/${res.data.id}/edit`);
        } catch (err) { toast.error(apiError(err, 'Failed to duplicate')); }
    });

    const remove = () => {
        if (!window.confirm(`Delete quotation ${q.number}? This cannot be undone from the dashboard.`)) return;
        run('delete', async () => {
            try {
                await axios.delete(`${quotationsUrl(storeId)}/${q.id}`);
                toast.success(`${q.number} deleted`);
                navigate(base);
            } catch (err) { toast.error(apiError(err, 'Failed to delete')); }
        });
    };

    if (!q || !config) {
        return <div className="flex items-center gap-2 text-slate-500 py-16 justify-center"><Loader2 className="w-5 h-5 animate-spin" /> Loading…</div>;
    }

    const items = q.items || [];
    const showDisc = items.some((it) => Number(it.discountPct) > 0);
    const showHsn = !!config.showHsn;
    const c = q.customer || {};
    const terms = String(q.terms || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
        .map((l, i) => (/^\(?\d+[).]/.test(l) ? l : `(${i + 1}) ${l}`));
    const btn = 'px-3.5 py-2 rounded-xl text-sm font-bold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 disabled:opacity-50';

    return (
        <div className="space-y-5 max-w-5xl">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <button onClick={() => navigate(base)} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Back to quotations"><ArrowLeft className="w-5 h-5" /></button>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-xl font-bold font-mono text-slate-900 dark:text-white">{q.number}</h2>
                            <StatusBadge status={q.status} />
                        </div>
                        <p className="text-sm text-slate-500">{c.name} · {money(q.grandTotal, q.currency)}</p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <label className="sr-only" htmlFor="q-status">Status</label>
                    <select id="q-status" value={q.status} disabled={busy === 'status'} onChange={(e) => changeStatus(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold">
                        {SETTABLE_STATUSES.map((s) => <option key={s} value={s}>Mark as {STATUS_CONFIG[s].label.toLowerCase()}</option>)}
                        {!SETTABLE_STATUSES.includes(q.status) && <option value={q.status} disabled>{STATUS_CONFIG[q.status]?.label}</option>}
                    </select>
                    <button className={btn} onClick={() => navigate(`${base}/${q.id}/edit`)}><Pencil className="w-4 h-4" /> Edit</button>
                    <button className={btn} onClick={duplicate} disabled={!!busy}>{busy === 'dup' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />} Duplicate</button>
                    <button className={`${btn} text-rose-600 hover:!bg-rose-50 dark:hover:!bg-rose-900/20`} onClick={remove} disabled={!!busy}><Trash2 className="w-4 h-4" /> Delete</button>
                    <button className="px-3.5 py-2 rounded-xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 flex items-center gap-2 disabled:opacity-50" onClick={download} disabled={!!busy}>
                        {busy === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download PDF
                    </button>
                </div>
            </div>

            {/* Preview: the same layout as the PDF */}
            <article className="bg-white text-slate-900 border border-slate-200 rounded-2xl shadow-sm p-6 md:p-10 text-[13px]" aria-label="Quotation preview">
                <header className="text-center">
                    {config.logo && <img src={config.logo} alt="" className="max-h-16 mx-auto mb-2 object-contain" />}
                    <h1 className="text-2xl font-bold tracking-[0.35em] uppercase">{config.title}</h1>
                    <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                        {config.businessName && <div className="font-semibold text-slate-800 text-sm">{config.businessName}</div>}
                        {(config.address || config.state) && <div>{[config.address, config.state].filter(Boolean).join(', ')}</div>}
                        {(config.phone || config.email) && <div>{[config.phone, config.email].filter(Boolean).join('  ·  ')}</div>}
                        {config.gstin && <div>GSTIN: {config.gstin}</div>}
                    </div>
                </header>
                <hr className="border-t-2 border-slate-900 my-4" />
                <div className="flex justify-between gap-6">
                    <div>
                        <div><span className="text-slate-500">No: </span><b>{q.number}</b></div>
                        <div><span className="text-slate-500">Date: </span>{formatDay(q.issueDate)}</div>
                        {q.validUntil && <div><span className="text-slate-500">Valid until: </span>{formatDay(q.validUntil)}</div>}
                    </div>
                    <div className="text-right">
                        <div><span className="text-slate-500">Party: </span><b>{c.name}</b></div>
                        {c.phone && <div>{c.phone}</div>}
                        {c.email && <div>{c.email}</div>}
                        {(c.address || c.state) && <div>{[c.address, c.state].filter(Boolean).join(', ')}</div>}
                        {c.gstin && <div>GSTIN: {c.gstin}</div>}
                    </div>
                </div>
                <hr className="border-dashed border-slate-300 my-3" />
                <div className="overflow-x-auto">
                    <table className="w-full border border-slate-300 text-[12px] min-w-[560px]">
                        <thead className="bg-[#111] text-white">
                            <tr>
                                <th className="px-2 py-2 text-center w-10">S.N.</th>
                                <th className="px-2 py-2 text-left">Description of Goods</th>
                                {showHsn && <th className="px-2 py-2">HSN</th>}
                                <th className="px-2 py-2 text-right">Qty</th>
                                <th className="px-2 py-2">Unit</th>
                                <th className="px-2 py-2 text-right">Rate</th>
                                {showDisc && <th className="px-2 py-2 text-right">Disc %</th>}
                                <th className="px-2 py-2 text-right">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((it, i) => (
                                <tr key={i} className="border-t border-slate-300 align-top">
                                    <td className="px-2 py-2 text-center border-r border-slate-300">{i + 1}</td>
                                    <td className="px-2 py-2 border-r border-slate-300">
                                        <div>{it.name}</div>
                                        {it.sku && <div className="text-[10px] text-slate-500">{it.sku}</div>}
                                    </td>
                                    {showHsn && <td className="px-2 py-2 text-center border-r border-slate-300">{it.hsn}</td>}
                                    <td className="px-2 py-2 text-right border-r border-slate-300">{trimNum(it.qty)}</td>
                                    <td className="px-2 py-2 text-center border-r border-slate-300">{it.unit}</td>
                                    <td className="px-2 py-2 text-right border-r border-slate-300 whitespace-nowrap">{money(it.taxableRate ?? it.rate, q.currency)}</td>
                                    {showDisc && <td className="px-2 py-2 text-right border-r border-slate-300">{Number(it.discountPct) > 0 ? `${trimNum(it.discountPct)}%` : '–'}</td>}
                                    <td className="px-2 py-2 text-right font-semibold whitespace-nowrap">{money(it.amount, q.currency)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="flex justify-end mt-4">
                    <dl className="w-full sm:w-72 space-y-1">
                        <div className="flex justify-between"><dt>Sub Total</dt><dd>{money(q.subtotal, q.currency)}</dd></div>
                        {(q.taxBreakup || []).map((t) => (
                            <div key={`${t.type}-${t.gstRate}`} className="flex justify-between"><dt>{t.type} @ {trimNum(t.rate)}%</dt><dd>+ {money(t.amount, q.currency)}</dd></div>
                        ))}
                        {Number(q.roundOff) !== 0 && <div className="flex justify-between"><dt>Round Off</dt><dd>{Number(q.roundOff) > 0 ? '+ ' : ''}{money(q.roundOff, q.currency)}</dd></div>}
                        <div className="flex justify-between border-t-2 border-slate-900 pt-1.5 mt-1.5 text-lg font-bold"><dt>Grand Total</dt><dd>{money(q.grandTotal, q.currency)}</dd></div>
                    </dl>
                </div>
                {config.showAmountInWords !== false && (
                    <p className="italic mt-3"><span className="text-slate-500">Amount in words: </span>{amountInWords(q.grandTotal, q.currency)}</p>
                )}
                <hr className="border-dashed border-slate-300 my-3" />
                {q.notes && (
                    <div className="mb-3 text-xs">
                        <div className="font-semibold">Notes:</div>
                        <p className="text-slate-700 whitespace-pre-line">{q.notes}</p>
                    </div>
                )}
                {terms.length > 0 && (
                    <div className="text-xs">
                        <div className="font-semibold">Terms & Conditions:</div>
                        {terms.map((t, i) => <div key={i} className="text-slate-700">{t}</div>)}
                    </div>
                )}
            </article>
        </div>
    );
}
