import React, { useState, useEffect } from 'react';
import TrialBanner from '../components/TrialBanner';
import axios from 'axios';
import { ShoppingBag, ArrowUpRight, CheckCircle, XCircle, ChevronUp, ChevronDown, UserPlus, Building2, Phone, Mail, Hash, Activity, AlertTriangle, Clock, ThumbsUp, ThumbsDown, Loader, Banknote } from 'lucide-react';
import AdminHeader from '../components/AdminHeader';
import ThemeToggle from '../components/ThemeToggle';
import { InvoiceDetailModal } from './AdminInvoices';
import { useUI } from '../context/UIContext';
import { formatDateTime } from '../utils/dateFormat';

// Billing period bought (Transaction.billingInterval). Empty for store/add-on purchases and old rows.
const VALIDITY_LABELS = { month: '1 Month', 'half-year': '6 Months', year: '1 Year', lifetime: 'Lifetime' };
const validityOf = (t) => VALIDITY_LABELS[t.billingInterval] || null;

const AdminPurchases = ({ isComponent = false, parentSearchTerm }) => {
    const [transactions, setTransactions] = useState([]);
    const [stats, setStats] = useState({ todayRevenue: 0, totalRevenue: 0, failedTransactions: 0, pendingManualPayments: 0 });
    const [loading, setLoading] = useState(true);
    const [localSearchTerm, setLocalSearchTerm] = useState('');
    const searchTerm = parentSearchTerm !== undefined ? parentSearchTerm : localSearchTerm;
    const [statusFilter, setStatusFilter] = useState('All');
    const [expandedId, setExpandedId] = useState(null);
    const [selectedInvoice, setSelectedInvoice] = useState(null);
    const [approving, setApproving] = useState(null); // txn id being approved
    const [rejecting, setRejecting] = useState(null); // txn id being rejected
    const { showModal, showToast } = useUI();

    useEffect(() => {
        fetchData();
        fetchStats();

        // Listen for global notification refresh events (like new manual payment requests via socket)
        const handleNotificationRefresh = () => {
            fetchData();
            fetchStats();
        };

        window.addEventListener('notification_refresh', handleNotificationRefresh);
        return () => window.removeEventListener('notification_refresh', handleNotificationRefresh);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusFilter]);

    const fetchData = async () => {
        setLoading(true);
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/purchases?status=${statusFilter}`);
            setTransactions(res.data);
        } catch (err) {
            console.error("Error fetching transactions:", err);
        } finally {
            setLoading(false);
        }
    };

    const fetchStats = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/purchases/stats`);
            setStats(res.data);
        } catch (err) {
            console.error("Error fetching stats:", err);
        }
    };

    // Helper: BT-A3X7K2M from DB shortId (random, unambiguous, guaranteed unique).
    // Falls back to 8-char UUID slice for old records predating the shortId column.
    const toShortId = (t) => {
        if (t.shortId) return `BT-${t.shortId}`;
        return `BT-${t.id.replace(/-/g, '').substring(0, 8).toUpperCase()}`;
    };

    const filteredTransactions = transactions.filter(t => {
        const q = searchTerm.toLowerCase().trim();
        if (!q) return true;
        // Strip BT- prefix so admin can search "BT-A3X7K2M" or just "A3X7K2M" or the raw UUID
        const normalizedQuery = q.startsWith('bt-') ? q.slice(3) : q;
        return (
            t.user?.name?.toLowerCase().includes(q) ||
            t.user?.email?.toLowerCase().includes(q) ||
            t.planName?.toLowerCase().includes(q) ||
            t.id?.toLowerCase().includes(normalizedQuery) ||
            t.shortId?.toLowerCase().includes(normalizedQuery) ||
            t.razorpayPaymentId?.toLowerCase().includes(q) ||
            t.manualPaymentRef?.toLowerCase().includes(q)
        );
    });

    const currencySymbol = (c) => ({ USD: '$', INR: '₹', EUR: '€', GBP: '£' }[c] || c || '₹');

    const handleViewInvoice = async (invoiceId) => {
        try {
            const { data } = await axios.get(`${import.meta.env.VITE_API_URL}/api/invoices/${invoiceId}`);
            setSelectedInvoice(data);
        } catch (err) {
            console.error(err);
        }
    };

    const handleApprove = (txn) => {
        showModal({
            type: 'warning',
            title: 'Approve Manual Payment?',
            message: `Confirm payment of ₹${parseFloat(txn.amount).toLocaleString()} from ${txn.user?.name || txn.user?.email} for ${txn.planName} plan. Validity: ${validityOf(txn) || 'not recorded'}. UTR: ${txn.manualPaymentRef || 'N/A'}`,
            confirmText: 'Approve & Activate Plan',
            cancelText: 'Cancel',
            onConfirm: async () => {
                setApproving(txn.id);
                try {
                    await axios.post(`${import.meta.env.VITE_API_URL}/api/billing/approve-manual-payment/${txn.id}`);
                    showToast({ type: 'success', title: 'Approved!', message: `Plan activated for ${txn.user?.name || txn.user?.email}.` });
                    fetchData();
                    fetchStats();
                } catch (err) {
                    showToast({ type: 'error', title: 'Approval Failed', message: err.response?.data?.error || 'Failed to approve payment.' });
                } finally {
                    setApproving(null);
                }
            }
        });
    };

    const handleReject = (txn) => {
        showModal({
            type: 'error',
            title: 'Reject Payment Request?',
            message: `Reject manual payment from ${txn.user?.name || txn.user?.email} for ${txn.planName} plan?`,
            confirmText: 'Reject',
            cancelText: 'Cancel',
            onConfirm: async () => {
                setRejecting(txn.id);
                try {
                    await axios.post(`${import.meta.env.VITE_API_URL}/api/billing/reject-manual-payment/${txn.id}`, { reason: 'Rejected by admin' });
                    showToast({ type: 'success', title: 'Rejected', message: 'Payment request has been rejected.' });
                    fetchData();
                    fetchStats();
                } catch (err) {
                    showToast({ type: 'error', title: 'Error', message: err.response?.data?.error || 'Failed to reject payment.' });
                } finally {
                    setRejecting(null);
                }
            }
        });
    };

    const content = (
        <main className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full pb-7 sm:pb-20">

                {/* Stats Row */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                    <StatCard
                        title="Total Revenue"
                        value={`₹${stats.totalRevenue.toLocaleString()}`}
                        icon={ArrowUpRight}
                        color="text-emerald-500"
                        bg="bg-emerald-50 dark:bg-emerald-900/20"
                    />
                    <StatCard
                        title="Today's Revenue"
                        value={`₹${stats.todayRevenue.toLocaleString()}`}
                        icon={ShoppingBag}
                        color="text-blue-500"
                        bg="bg-blue-50 dark:bg-blue-900/20"
                    />
                    <StatCard
                        title="Pending Approval"
                        value={stats.pendingManualPayments || 0}
                        icon={Clock}
                        color="text-amber-500"
                        bg="bg-amber-50 dark:bg-amber-900/20"
                    />
                    <StatCard
                        title="Failed Transactions"
                        value={stats.failedTransactions}
                        icon={XCircle}
                        color="text-red-500"
                        bg="bg-red-50 dark:bg-red-900/20"
                    />
                </div>

                {/* Content Card */}
                <div className="bg-white dark:bg-surface-dark rounded-xl border border-slate-200 dark:border-white/5 shadow-sm overflow-hidden flex flex-col min-h-[500px]">

                    {/* Header: Search & Filter */}
                    <div className="p-4 md:p-6 border-b border-slate-100 dark:border-white/5 flex flex-col md:flex-row justify-between items-center gap-4">
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <ShoppingBag className="w-5 h-5 text-indigo-500" />
                            Transaction History
                        </h2>

                        <div className="flex items-center gap-3 w-full md:w-auto">
                            {/* Search removed from here, now in global header */}

                            <div className="flex items-center gap-1 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg p-1 flex-wrap">
                                {['All', 'COMPLETED', 'PENDING_APPROVAL', 'FAILED', 'REJECTED'].map(status => (
                                    <button
                                        key={status}
                                        onClick={() => setStatusFilter(status)}
                                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap ${statusFilter === status
                                            ? status === 'PENDING_APPROVAL'
                                                ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 shadow-sm'
                                                : 'bg-white dark:bg-surface-dark text-slate-900 dark:text-white shadow-sm'
                                            : 'text-slate-500 dark:text-text-secondary hover:text-slate-700 dark:hover:text-slate-300'
                                            }`}
                                    >
                                        {status === 'PENDING_APPROVAL' ? '⏳ Pending' : status}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Table */}
                    <div className="overflow-x-auto flex-1">
                        <table className="w-full text-left border-collapse">
                            <thead className="bg-slate-50 dark:bg-white/5 text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-text-secondary sticky top-0">
                                <tr>
                                    <th className="px-4 md:px-6 py-4">Transaction ID</th>
                                    <th className="px-4 md:px-6 py-4">User</th>
                                    <th className="px-4 md:px-6 py-4">Plan</th>
                                    <th className="px-4 md:px-6 py-4">Amount</th>
                                    <th className="px-4 md:px-6 py-4">Razorpay Payment ID</th>
                                    <th className="px-4 md:px-6 py-4">Status</th>
                                    <th className="px-4 md:px-6 py-4">Invoice</th>
                                    <th className="px-4 md:px-6 py-4">Date</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-sm">
                                {loading ? (
                                    <tr><td colSpan="7" className="p-4 md:p-10 text-center text-slate-400">Loading transactions...</td></tr>
                                ) : filteredTransactions.length === 0 ? (
                                    <tr><td colSpan="7" className="p-4 md:p-10 text-center text-slate-400">No transactions found.</td></tr>
                                ) : (
                                    filteredTransactions.map((t) => (
                                        <React.Fragment key={t.id}>
                                            <tr 
                                                onClick={() => setExpandedId(expandedId === t.id ? null : t.id)}
                                                className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors cursor-pointer group"
                                            >
                                                <td className="px-4 md:px-6 py-4 font-mono text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                                                    <div className={`p-1 rounded transition-colors ${expandedId === t.id ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400' : 'bg-slate-100 text-slate-400 group-hover:text-slate-600 dark:bg-white/5 dark:group-hover:text-slate-300'}`}>
                                                        {expandedId === t.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                                    </div>
                                                    {/* BT-000001 from requestNumber — guaranteed unique at any scale */}
                                                    <span title={t.id} className="cursor-help">{toShortId(t)}</span>
                                                </td>
                                                <td className="px-4 md:px-6 py-4">
                                                    <div className="font-medium text-slate-900 dark:text-white">{t.user.name}</div>
                                                    <div className="text-xs text-slate-500">{t.user.email}</div>
                                                </td>
                                                <td className="px-4 md:px-6 py-4">
                                                    <span className="inline-block px-2 py-1 rounded bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 text-xs font-bold">
                                                        {t.planName}
                                                    </span>
                                                    {validityOf(t) && (
                                                        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">{validityOf(t)}</div>
                                                    )}
                                                </td>
                                                <td className="px-4 md:px-6 py-4 font-medium text-slate-900 dark:text-white">
                                                    {t.currency === 'INR' ? '₹' : '$'}{parseFloat(t.amount).toLocaleString()}
                                                </td>
                                                <td className="px-4 md:px-6 py-4">
                                                    {t.razorpayPaymentId ? (
                                                        <span
                                                            title={t.razorpayPaymentId}
                                                            className="font-mono text-xs bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 px-2 py-1 rounded cursor-pointer hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                navigator.clipboard.writeText(t.razorpayPaymentId);
                                                            }}
                                                        >
                                                            {t.razorpayPaymentId.substring(0, 16)}...
                                                        </span>
                                                    ) : (
                                                        <span className="text-xs text-slate-400 italic">
                                                            {t.status === 'FAILED' ? '— (abandoned/failed)' : '— (manual)'}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 md:px-6 py-4">
                                                    {t.status === 'COMPLETED' ? (
                                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                                                            <CheckCircle className="w-3 h-3" /> Paid
                                                        </span>
                                                    ) : t.status === 'PENDING_APPROVAL' ? (
                                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                                                            <Clock className="w-3 h-3" /> Pending
                                                        </span>
                                                    ) : t.status === 'REJECTED' ? (
                                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400">
                                                            <XCircle className="w-3 h-3" /> Rejected
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
                                                            <XCircle className="w-3 h-3" /> Failed
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 md:px-6 py-4">
                                                    {t.invoice ? (
                                                        <button 
                                                            onClick={(e) => { e.stopPropagation(); handleViewInvoice(t.invoice.id); }}
                                                            className="px-3 py-1 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:text-indigo-400 dark:hover:bg-indigo-900/40 rounded border border-indigo-100 dark:border-indigo-900/30 text-xs font-semibold transition-colors flex items-center gap-1"
                                                        >
                                                            👁 View
                                                        </button>
                                                    ) : (
                                                        <span className="text-slate-400 text-xs">—</span>
                                                    )}
                                                </td>
                                                <td className="px-4 md:px-6 py-4 text-slate-500 dark:text-slate-400">
                                                    {formatDateTime(t.createdAt)}
                                                </td>
                                            </tr>
                                            {expandedId === t.id && (
                                                <tr className="bg-slate-50/50 dark:bg-white/[0.02] border-b border-slate-100 dark:border-white/5 shadow-inner">
                                                    <td colSpan="8" className="p-0">
                                                        <div className="p-4 md:p-6 lg:p-8 animate-in slide-in-from-top-2 duration-200">
                                                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
                                                                
                                                                {/* User Details */}
                                                                <div>
                                                                    <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                                                                        <UserPlus className="w-4 h-4" /> Customer Profile
                                                                    </h4>
                                                                    <div className="space-y-3 bg-white dark:bg-surface-dark p-4 rounded-xl border border-slate-200 dark:border-white/5">
                                                                        <div className="flex items-center gap-2 text-sm">
                                                                            <Building2 className="w-4 h-4 text-slate-400" />
                                                                            <span className="text-slate-600 dark:text-slate-300 font-medium">Company:</span>
                                                                            <span className="text-slate-900 dark:text-white truncate" title={t.user?.companyName}>{t.user?.companyName || 'N/A'}</span>
                                                                        </div>
                                                                        <div className="flex items-center gap-2 text-sm">
                                                                            <Mail className="w-4 h-4 text-slate-400" />
                                                                            <span className="text-slate-600 dark:text-slate-300 font-medium">Email:</span>
                                                                            <a href={`mailto:${t.user?.email}`} className="text-indigo-600 dark:text-indigo-400 hover:underline truncate" title={t.user?.email}>{t.user?.email}</a>
                                                                        </div>
                                                                        <div className="flex items-center gap-2 text-sm">
                                                                            <Phone className="w-4 h-4 text-slate-400" />
                                                                            <span className="text-slate-600 dark:text-slate-300 font-medium">Phone:</span>
                                                                            <span className="text-slate-900 dark:text-white">{t.user?.phone || 'N/A'}</span>
                                                                        </div>
                                                                        <div className="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-white/5">
                                                                            <span className="text-xs text-slate-500">System ID</span>
                                                                            <span className="text-xs font-mono text-slate-400 truncate w-32" title={t.user?.id}>{t.user?.id}</span>
                                                                        </div>
                                                                    </div>
                                                                </div>

                                                                {/* Transaction Details */}
                                                                <div>
                                                                    <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                                                                        <Hash className="w-4 h-4" /> Transaction Info
                                                                    </h4>
                                                                    <div className="space-y-3 bg-white dark:bg-surface-dark p-4 rounded-xl border border-slate-200 dark:border-white/5">
                                                                        <div className="flex justify-between text-sm">
                                                                            <span className="text-slate-600 dark:text-slate-300">Amount Paid</span>
                                                                            <span className="font-bold text-slate-900 dark:text-white">{t.currency === 'INR' ? '₹' : '$'}{parseFloat(t.amount).toLocaleString()} {t.currency}</span>
                                                                        </div>
                                                                        {validityOf(t) && (
                                                                            <div className="flex justify-between text-sm">
                                                                                <span className="text-slate-600 dark:text-slate-300">Plan Validity</span>
                                                                                <span className="font-bold text-slate-900 dark:text-white">{validityOf(t)}</span>
                                                                            </div>
                                                                        )}
                                                                        <div className="flex justify-between text-sm">
                                                                            <span className="text-slate-600 dark:text-slate-300">Discount Applied</span>
                                                                            {t.couponCode ? (
                                                                                <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 px-2 py-0.5 rounded flex items-center gap-1">
                                                                                    {t.couponCode} (-{t.currency === 'INR' ? '₹' : '$'}{t.discountApplied || 0})
                                                                                </span>
                                                                            ) : (
                                                                                <span className="text-xs text-slate-400">—</span>
                                                                            )}
                                                                        </div>
                                                                        <div className="flex justify-between text-sm">
                                                                            <span className="text-slate-600 dark:text-slate-300">Order ID</span>
                                                                            <span className="font-mono text-xs text-slate-500 truncate w-32 text-right" title={t.razorpayOrderId}>{t.razorpayOrderId || 'N/A'}</span>
                                                                        </div>
                                                                        <div className="flex justify-between text-sm">
                                                                            <span className="text-slate-600 dark:text-slate-300">Payment ID</span>
                                                                            <span className="font-mono text-xs text-slate-500 truncate w-32 text-right" title={t.razorpayPaymentId}>{t.razorpayPaymentId || 'N/A'}</span>
                                                                        </div>
                                                                        <div className="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-white/5">
                                                                            <span className="text-xs text-slate-500">Transaction ID</span>
                                                                            <span className="text-xs font-mono text-slate-400 truncate w-32 text-right" title={t.id}>{t.id}</span>
                                                                        </div>
                                                                        {t.invoice && (
                                                                            <div className="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-white/5">
                                                                                <span className="text-xs text-slate-500">Invoice</span>
                                                                                <button 
                                                                                    onClick={(e) => { e.stopPropagation(); handleViewInvoice(t.invoice.id); }}
                                                                                    className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                                                                                >
                                                                                    👁 View Invoice
                                                                                </button>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                {/* Status & Audit Log */}
                                                                <div>
                                                                    <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                                                                        <Activity className="w-4 h-4" /> Audit Log
                                                                    </h4>
                                                                    <div className="space-y-3 bg-white dark:bg-surface-dark p-4 rounded-xl border border-slate-200 dark:border-white/5 h-full">
                                                                        {t.status === 'FAILED' ? (
                                                                            <div className="p-3 bg-red-50 dark:bg-red-900/10 rounded-lg border border-red-100 dark:border-red-900/20 text-sm text-red-600 dark:text-red-400 flex items-start gap-2">
                                                                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                                                                <span>Payment failed or was abandoned by user at checkout.</span>
                                                                            </div>
                                                                        ) : t.status === 'PENDING_APPROVAL' ? (
                                                                            <div className="flex flex-col gap-3">
                                                                                {/* Manual Payment Details */}
                                                                                <div className="p-3 bg-amber-50 dark:bg-amber-900/10 rounded-lg border border-amber-100 dark:border-amber-800/20">
                                                                                    <p className="text-xs font-bold text-amber-700 dark:text-amber-300 mb-2 flex items-center gap-1.5">
                                                                                        <Banknote className="w-3.5 h-3.5" /> Bank Transfer Submitted
                                                                                    </p>
                                                                                    <div className="space-y-1.5 text-xs">
                                                                                        <div className="flex justify-between">
                                                                                            <span className="text-amber-600 dark:text-amber-400">UTR / Ref No.</span>
                                                                                            <span className="font-mono font-bold text-amber-900 dark:text-amber-200">{t.manualPaymentRef || 'N/A'}</span>
                                                                                        </div>
                                                                                        {t.manualPaymentNote && (
                                                                                            <div className="flex justify-between">
                                                                                                <span className="text-amber-600 dark:text-amber-400">Note</span>
                                                                                                <span className="text-amber-800 dark:text-amber-200 text-right max-w-[180px]">{t.manualPaymentNote}</span>
                                                                                            </div>
                                                                                        )}
                                                                                        <div className="flex justify-between">
                                                                                            <span className="text-amber-600 dark:text-amber-400">Submitted At</span>
                                                                                            <span className="text-amber-800 dark:text-amber-200">{formatDateTime(t.createdAt)}</span>
                                                                                        </div>
                                                                                    </div>
                                                                                    {/* Payment Screenshots — plural array, up to 3 */}
                                                                                    {t.paymentScreenshotUrls && t.paymentScreenshotUrls.length > 0 && (
                                                                                        <div className="mt-3 pt-3 border-t border-amber-200/50 dark:border-amber-800/30">
                                                                                            <p className="text-xs font-bold text-amber-700 dark:text-amber-300 mb-2">📸 Payment Proof ({t.paymentScreenshotUrls.length} screenshot{t.paymentScreenshotUrls.length > 1 ? 's' : ''})</p>
                                                                                            <div className={`grid gap-2 ${t.paymentScreenshotUrls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                                                                                                {t.paymentScreenshotUrls.map((url, idx) => (
                                                                                                    <a
                                                                                                        key={idx}
                                                                                                        href={url}
                                                                                                        target="_blank"
                                                                                                        rel="noopener noreferrer"
                                                                                                        className="block"
                                                                                                        title="Click to open full size"
                                                                                                    >
                                                                                                        <img
                                                                                                            src={url}
                                                                                                            alt={`Payment screenshot ${idx + 1}`}
                                                                                                            className="w-full max-h-48 object-contain rounded-lg border border-amber-200 dark:border-amber-800/40 bg-white dark:bg-black/20 hover:opacity-80 transition-opacity cursor-zoom-in"
                                                                                                        />
                                                                                                    </a>
                                                                                                ))}
                                                                                            </div>
                                                                                            <p className="text-[10px] text-amber-500 dark:text-amber-400 mt-1 text-center">Click any screenshot to open full size</p>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                                {/* Approve / Reject Actions */}
                                                                                <div className="flex gap-2 pt-1">
                                                                                    <button
                                                                                        onClick={(e) => { e.stopPropagation(); handleApprove(t); }}
                                                                                        disabled={approving === t.id || rejecting === t.id}
                                                                                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-60"
                                                                                    >
                                                                                        {approving === t.id ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <ThumbsUp className="w-3.5 h-3.5" />}
                                                                                        Approve
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={(e) => { e.stopPropagation(); handleReject(t); }}
                                                                                        disabled={approving === t.id || rejecting === t.id}
                                                                                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-60"
                                                                                    >
                                                                                        {rejecting === t.id ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <ThumbsDown className="w-3.5 h-3.5" />}
                                                                                        Reject
                                                                                    </button>
                                                                                </div>
                                                                            </div>
                                                                        ) : t.status === 'REJECTED' ? (
                                                                            <div className="p-3 bg-orange-50 dark:bg-orange-900/10 rounded-lg border border-orange-100 dark:border-orange-800/20 text-sm text-orange-600 dark:text-orange-400 flex items-start gap-2">
                                                                                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                                                                <div>
                                                                                    <p className="font-semibold">Payment Rejected by Admin</p>
                                                                                    {t.manualPaymentRef && <p className="text-xs mt-0.5">UTR: {t.manualPaymentRef}</p>}
                                                                                </div>
                                                                            </div>
                                                                        ) : (
                                                                            <div className="flex flex-col gap-3 h-full">
                                                                                <div className="flex gap-3">
                                                                                    <div className="w-6 flex flex-col items-center">
                                                                                        <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                                                                                        <div className="w-px h-full bg-slate-200 dark:bg-white/10 my-1"></div>
                                                                                    </div>
                                                                                    <div className="pb-3 text-sm">
                                                                                        <p className="font-medium text-slate-900 dark:text-white">Checkout Created</p>
                                                                                        <p className="text-xs text-slate-500">{formatDateTime(t.createdAt)}</p>
                                                                                    </div>
                                                                                </div>
                                                                                <div className="flex gap-3">
                                                                                    <div className="w-6 flex flex-col items-center">
                                                                                        <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                                                                                    </div>
                                                                                    <div className="text-sm">
                                                                                        <p className="font-medium text-slate-900 dark:text-white">
                                                                                            {t.paymentGateway === 'manual' ? 'Manual Payment Approved' : 'Payment Verified'}
                                                                                        </p>
                                                                                        <p className="text-xs text-slate-500">
                                                                                            {t.paymentGateway === 'manual' ? 'Verified & approved by admin' : 'Webhook received & validated'}
                                                                                        </p>
                                                                                        <p className="text-[10px] text-slate-400 mt-0.5">{formatDateTime(t.updatedAt)}</p>
                                                                                    </div>
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                </div>

                {selectedInvoice && (
                    <InvoiceDetailModal
                        invoice={selectedInvoice}
                        onClose={() => setSelectedInvoice(null)}
                    />
                )}
            </main>
    );

    if (isComponent) return content;

    return (
        <div className="flex flex-col h-full bg-slate-50 dark:bg-background-dark font-display overflow-y-auto">
            <AdminHeader searchTerm={localSearchTerm} onSearchChange={(e) => setLocalSearchTerm(e.target.value)}>
                <TrialBanner />
                <ThemeToggle />
            </AdminHeader>
            {content}
        </div>
    );
};

const StatCard = ({ title, value, icon, color, bg }) => {
    const Icon = icon;
    return (
        <div className="bg-white dark:bg-surface-dark rounded-xl p-4 md:p-6 border border-slate-200 dark:border-white/5 shadow-sm flex items-center justify-between">
            <div>
                <p className="text-sm font-medium text-slate-500 dark:text-text-secondary">{title}</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{value}</p>
            </div>
            <div className={`p-3 rounded-xl ${bg} ${color}`}>
                <Icon className="w-6 h-6" />
            </div>
        </div>
    );
};

export default AdminPurchases;
