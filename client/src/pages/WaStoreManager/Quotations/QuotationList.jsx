import React, { useEffect, useState, useCallback } from 'react';
import { useOutletContext, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { useLatest } from '../../../utils/useLatest';
import toast from 'react-hot-toast';
import { ReceiptText, Plus, Settings, Search, Eye, Pencil, Copy, Download, Trash2, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { quotationsUrl, STATUS_CONFIG, money, formatDay, apiError, downloadQuotationPdf, blobApiError } from './quotationShared';

const TABS = [{ key: '', label: 'All' }, ...['draft', 'sent', 'accepted', 'rejected', 'expired'].map((k) => ({ key: k, label: STATUS_CONFIG[k].label }))];

export default function QuotationList() {
    const { storeId } = useOutletContext();
    const { slug } = useParams();
    const navigate = useNavigate();
    const base = `/online-store/${slug}/quotations`;

    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [status, setStatus] = useState('');
    const [search, setSearch] = useState('');
    const [q, setQ] = useState('');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);
    const [busyId, setBusyId] = useState(null);

    // Debounce the search box.
    useEffect(() => {
        const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 350);
        return () => clearTimeout(t);
    }, [search]);

    const listRequest = useLatest();
    const load = useCallback(async () => {
        const isLatest = listRequest.next();
        setLoading(true);
        try {
            const res = await axios.get(quotationsUrl(storeId), { params: { status: status || undefined, q: q || undefined, from: from || undefined, to: to || undefined, page, limit: 20 } });
            if (!isLatest()) return;
            setRows(res.data.quotations || []);
            setTotalPages(res.data.totalPages || 1);
            setTotal(res.data.total || 0);
        } catch (err) {
            if (!isLatest()) return;
            toast.error(apiError(err, 'Failed to load quotations'));
        } finally {
            if (isLatest()) setLoading(false);
        }
    }, [storeId, status, q, from, to, page, listRequest]);

    useEffect(() => { load(); }, [load]);

    const duplicate = async (row) => {
        setBusyId(row.id);
        try {
            const res = await axios.post(`${quotationsUrl(storeId)}/${row.id}/duplicate`);
            toast.success(`Copied as ${res.data.number}`);
            navigate(`${base}/${res.data.id}/edit`);
        } catch (err) {
            toast.error(apiError(err, 'Failed to duplicate'));
        } finally {
            setBusyId(null);
        }
    };

    const download = async (row) => {
        setBusyId(row.id);
        try {
            await downloadQuotationPdf(storeId, row);
        } catch (err) {
            toast.error(await blobApiError(err, 'Failed to download PDF'));
        } finally {
            setBusyId(null);
        }
    };

    const remove = async (row) => {
        if (!window.confirm(`Delete quotation ${row.number}? This cannot be undone from the dashboard.`)) return;
        setBusyId(row.id);
        try {
            await axios.delete(`${quotationsUrl(storeId)}/${row.id}`);
            toast.success(`${row.number} deleted`);
            load();
        } catch (err) {
            toast.error(apiError(err, 'Failed to delete'));
        } finally {
            setBusyId(null);
        }
    };

    const filtered = !!(status || q || from || to);
    const iconBtn = 'p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-white disabled:opacity-40';

    return (
        <div className="space-y-6 max-w-6xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <ReceiptText className="w-5 h-5 text-indigo-500" /> Quotations
                    </h2>
                    <p className="text-sm text-slate-500 mt-1">Create quotations for customers and download them as PDFs.</p>
                </div>
                <div className="flex gap-2">
                    <button onClick={() => navigate(`${base}/settings`)} className="px-4 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-sm hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2">
                        <Settings className="w-4 h-4" /> Settings
                    </button>
                    <button onClick={() => navigate(`${base}/new`)} className="flex-1 sm:flex-none px-4 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 flex items-center justify-center gap-2">
                        <Plus className="w-4 h-4" /> New quotation
                    </button>
                </div>
            </div>

            {/* Filters */}
            <div className="space-y-3">
                <div className="flex gap-1 overflow-x-auto pb-1">
                    {TABS.map((t) => (
                        <button key={t.key || 'all'} onClick={() => { setStatus(t.key); setPage(1); }}
                            className={`px-3.5 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap ${status === t.key ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                            {t.label}
                        </button>
                    ))}
                </div>
                <div className="flex flex-col md:flex-row gap-2">
                    <label className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by number, customer or phone"
                            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
                    </label>
                    <div className="flex gap-2 items-center text-sm text-slate-500">
                        <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="From date"
                            className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900" />
                        <span>to</span>
                        <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="To date"
                            className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900" />
                    </div>
                </div>
            </div>

            {loading ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                    {[1, 2, 3, 4].map((i) => <div key={i} className="h-10 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />)}
                </div>
            ) : rows.length === 0 ? (
                <div className="text-center py-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
                    <ReceiptText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    {filtered ? (
                        <>
                            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">No quotations match these filters</h3>
                            <p className="text-slate-500 mt-1">Try another status, date range or search.</p>
                        </>
                    ) : (
                        <>
                            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">No quotations yet</h3>
                            <p className="text-slate-500 mt-1">Send customers a clear price with GST before they order.</p>
                            <button onClick={() => navigate(`${base}/new`)} className="mt-5 px-4 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-sm hover:bg-indigo-700 inline-flex items-center gap-2">
                                <Plus className="w-4 h-4" /> Create your first quotation
                            </button>
                        </>
                    )}
                </div>
            ) : (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 hidden md:table-header-group">
                            <tr>
                                <th className="px-5 py-3.5 font-medium text-slate-500">Number</th>
                                <th className="px-5 py-3.5 font-medium text-slate-500">Customer</th>
                                <th className="px-5 py-3.5 font-medium text-slate-500">Date</th>
                                <th className="px-5 py-3.5 font-medium text-slate-500">Valid until</th>
                                <th className="px-5 py-3.5 font-medium text-slate-500 text-right">Total</th>
                                <th className="px-5 py-3.5 font-medium text-slate-500">Status</th>
                                <th className="px-5 py-3.5 font-medium text-slate-500 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {rows.map((row) => (
                                <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer flex flex-wrap md:table-row p-4 md:p-0 gap-y-1"
                                    onClick={() => navigate(`${base}/${row.id}`)}>
                                    <td className="md:px-5 md:py-4 w-1/2 md:w-auto font-mono font-bold text-slate-900 dark:text-white">{row.number}</td>
                                    <td className="md:px-5 md:py-4 w-1/2 md:w-auto text-right md:text-left">
                                        <div className="font-medium text-slate-800 dark:text-slate-200">{row.customer?.name || '—'}</div>
                                        {row.customer?.phone && <div className="text-xs text-slate-500">{row.customer.phone}</div>}
                                    </td>
                                    <td className="md:px-5 md:py-4 w-1/2 md:w-auto text-slate-500">{formatDay(row.issueDate)}</td>
                                    <td className="md:px-5 md:py-4 hidden md:table-cell text-slate-500">{formatDay(row.validUntil)}</td>
                                    <td className="md:px-5 md:py-4 w-1/2 md:w-auto text-right font-bold text-slate-900 dark:text-white">{money(row.grandTotal, row.currency)}</td>
                                    <td className="md:px-5 md:py-4 w-1/2 md:w-auto"><StatusBadge status={row.status} /></td>
                                    <td className="md:px-5 md:py-4 w-1/2 md:w-auto" onClick={(e) => e.stopPropagation()}>
                                        <div className="flex justify-end gap-0.5">
                                            {busyId === row.id ? <Loader2 className="w-4 h-4 m-2 animate-spin text-slate-400" /> : (
                                                <>
                                                    <button title="View" aria-label={`View ${row.number}`} className={iconBtn} onClick={() => navigate(`${base}/${row.id}`)}><Eye className="w-4 h-4" /></button>
                                                    <button title="Edit" aria-label={`Edit ${row.number}`} className={iconBtn} onClick={() => navigate(`${base}/${row.id}/edit`)}><Pencil className="w-4 h-4" /></button>
                                                    <button title="Duplicate" aria-label={`Duplicate ${row.number}`} className={iconBtn} onClick={() => duplicate(row)}><Copy className="w-4 h-4" /></button>
                                                    <button title="Download PDF" aria-label={`Download ${row.number} as PDF`} className={iconBtn} onClick={() => download(row)}><Download className="w-4 h-4" /></button>
                                                    <button title="Delete" aria-label={`Delete ${row.number}`} className={`${iconBtn} hover:!text-rose-600`} onClick={() => remove(row)}><Trash2 className="w-4 h-4" /></button>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {totalPages > 1 && (
                        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-500">
                            <span>{total} quotations</span>
                            <div className="flex items-center gap-2">
                                <button className={iconBtn} disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page"><ChevronLeft className="w-4 h-4" /></button>
                                <span>Page {page} of {totalPages}</span>
                                <button className={iconBtn} disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Next page"><ChevronRight className="w-4 h-4" /></button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
