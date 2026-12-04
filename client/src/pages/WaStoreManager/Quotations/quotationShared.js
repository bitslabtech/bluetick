import axios from 'axios';
import { FileText, Send, CheckCircle, XCircle, Clock, ArrowRightLeft } from 'lucide-react';
import { formatDate } from '../../../utils/dateFormat';

const API = import.meta.env.VITE_API_URL;
export const quotationsUrl = (storeId) => `${API}/api/wastore/${storeId}/quotations`;

export const STATUS_CONFIG = {
    draft: { label: 'Draft', color: 'text-slate-700 bg-slate-100 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700', icon: FileText },
    sent: { label: 'Sent', color: 'text-blue-700 bg-blue-100 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800', icon: Send },
    accepted: { label: 'Accepted', color: 'text-emerald-700 bg-emerald-100 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800', icon: CheckCircle },
    rejected: { label: 'Rejected', color: 'text-rose-700 bg-rose-100 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800', icon: XCircle },
    expired: { label: 'Expired', color: 'text-amber-700 bg-amber-100 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800', icon: Clock },
    converted: { label: 'Converted', color: 'text-violet-700 bg-violet-100 border-violet-200 dark:bg-violet-900/30 dark:text-violet-300 dark:border-violet-800', icon: ArrowRightLeft },
};

/** Statuses an owner can set by hand ("converted" comes from convert-to-order, later). */
export const SETTABLE_STATUSES = ['draft', 'sent', 'accepted', 'rejected', 'expired'];

const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ', SGD: 'S$', AUD: 'A$', CAD: 'C$' };

export function money(value, currency = 'INR') {
    const code = (currency || 'INR').toUpperCase();
    const n = Number(value) || 0;
    const formatted = new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n));
    return `${n < 0 ? '−' : ''}${SYMBOLS[code] ?? `${code} `}${formatted}`;
}

/** Quotation dates are calendar days (YYYY-MM-DD); noon UTC keeps them on the same day in any time zone. */
export const formatDay = (ymd) => (ymd ? formatDate(`${String(ymd).slice(0, 10)}T12:00:00Z`) : '—');

export const todayYmd = () => new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD

export const addDays = (ymd, days) => {
    const d = new Date(`${ymd}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + Number(days || 0));
    return d.toISOString().slice(0, 10);
};

export const apiError = (err, fallback) => err?.response?.data?.error || fallback;

/** Downloads the server-generated PDF (the cookie session authenticates the request). */
export async function downloadQuotationPdf(storeId, quotation) {
    const res = await axios.get(`${quotationsUrl(storeId)}/${quotation.id}/pdf`, { responseType: 'blob' });
    // Content-Disposition is not readable cross-origin, so build the same name the server uses.
    const base = [quotation.number, quotation.customer?.name].filter(Boolean).join('-')
        .replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').slice(0, 80) || 'quotation';
    const name = `${base}.pdf`;
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Blob errors (responseType: 'blob') carry their JSON message inside the blob. */
export async function blobApiError(err, fallback) {
    try {
        const blob = err?.response?.data;
        if (blob instanceof Blob) return JSON.parse(await blob.text()).error || fallback;
    } catch { /* not JSON */ }
    return apiError(err, fallback);
}
