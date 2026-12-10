import { useState, useEffect, Fragment } from 'react';
import { createPortal } from 'react-dom';
import DOMPurify from 'dompurify';
import TrialBanner from '../components/TrialBanner';
import axios from 'axios';
import { X, Trash2, MoreVertical, History, Edit, Eye, ShieldCheck, User, ChevronDown, ChevronUp, Plus, CreditCard, Activity, Server, DollarSign, Share2, Zap, ExternalLink, Users, Store, FileText, AlertCircle, CheckCircle2, LogIn, ExternalLink as LinkIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Navigate } from 'react-router-dom';
import AdminHeader from '../components/AdminHeader';
import ThemeToggle from '../components/ThemeToggle';
import { useNavigate } from 'react-router-dom';
import { useUI } from '../context/UIContext';
import { formatDate as fmtDate, formatDateTime, formatDateTime as fmtDateTime, formatTime } from '../utils/dateFormat';

const AdminUsers = () => {
    const { user, impersonate } = useAuth();
    const { showModal, formatDate } = useUI();
    const navigate = useNavigate();
    const [users, setUsers] = useState([]);
    const [availablePlans, setAvailablePlans] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [deleteId, setDeleteId] = useState(null);
    const [activeMenu, setActiveMenu] = useState(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [isTrialModalOpen, setIsTrialModalOpen] = useState(false);
    const [historyLogs, setHistoryLogs] = useState([]);
    const [editingUser, setEditingUser] = useState(null);

    // View User State
    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [viewUserDetails, setViewUserDetails] = useState(null);
    const [detailsLoading, setDetailsLoading] = useState(false);
    const [expandedTeam, setExpandedTeam] = useState(null);

    // Fetch Users
    useEffect(() => {
        if (!user?.isAdmin) return;
        const fetchUsers = async () => {
            try {
                const [usersRes, plansRes] = await Promise.all([
                    axios.get(`${import.meta.env.VITE_API_URL}/api/admin/users`),
                    axios.get(`${import.meta.env.VITE_API_URL}/api/plans`)
                ]);
                if (Array.isArray(usersRes.data)) {
                    setUsers(usersRes.data);
                } else {
                    console.error('API did not return an array:', usersRes.data);
                    setUsers([]);
                }
                if (Array.isArray(plansRes.data)) {
                    setAvailablePlans(plansRes.data);
                }
            } catch (err) {
                console.error('Error fetching data:', err);
            } finally {
                setLoading(false);
            }
        };
        fetchUsers();
    }, [user]);

    // A superadmin deletion waits out the grace period (account locked, restorable) unless "Delete now".
    const isPendingDeletion = (u) => u?.status === 'suspended' && !!u?.deletionScheduledFor;

    const handleDelete = async (now = false) => {
        if (!deleteId) return;
        const target = users.find(u => u.id === deleteId);
        try {
            const res = await axios.delete(`${import.meta.env.VITE_API_URL}/api/admin/users/${deleteId}${now ? '?now=1' : ''}`);
            const { status, deletionScheduledFor } = res.data || {};
            // Deleting an owner now takes its team with it.
            setUsers(users.map(u => (u.id === deleteId || (now && !target?.parentUserId && u.parentUserId === deleteId))
                ? { ...u, status: u.id === deleteId ? (status || 'deleted') : 'deleted', deletionScheduledFor: u.id === deleteId ? (deletionScheduledFor || null) : null }
                : u));
            setDeleteId(null);
            showModal({ type: 'success', title: now ? 'User deleted' : 'Account closed', message: res.data?.message || 'Done.', confirmText: 'OK' });
        } catch (err) {
            console.error('Error deleting user:', err);
            showModal({
                type: 'warning',
                title: 'Operation Denied',
                message: err.response?.data?.error || 'Failed to delete user.',
                confirmText: 'OK'
            });
        }
    };

    const handleReactivate = async (targetUser) => {
        const pending = isPendingDeletion(targetUser);
        showModal({
            type: 'warning',
            title: pending ? 'Restore Account' : 'Reactivate Account',
            message: pending
                ? `Restore ${targetUser.name}'s account?\n\nNothing has been deleted yet. They can sign in again with their own password.`
                : `Reactivate ${targetUser.name}'s account?\n\nTheir login access will be restored with a temporary password. Send them a password reset link so they can sign in.`,
            confirmText: pending ? 'Restore' : 'Reactivate',
            cancelText: 'Cancel',
            onConfirm: async () => {
                try {
                    await axios.patch(`${import.meta.env.VITE_API_URL}/api/admin/users/${targetUser.id}/reactivate`);
                    setUsers(users.map(u => u.id === targetUser.id ? { ...u, status: 'active', deletionScheduledFor: null } : u));
                    showModal({
                        type: 'success',
                        title: pending ? 'Account Restored' : 'Account Reactivated',
                        message: pending
                            ? `${targetUser.name}'s account is active again with all its data.`
                            : `${targetUser.name}'s account is now active. Please send them a password reset link so they can log in.`,
                        confirmText: 'OK'
                    });
                } catch (err) {
                    showModal({
                        type: 'warning',
                        title: 'Reactivation Failed',
                        message: err.response?.data?.error || 'Something went wrong.',
                        confirmText: 'OK'
                    });
                }
            }
        });
    };

    // Guard: only admins can access this page
    if (!user?.isAdmin) return <Navigate to="/" />;

    // Safety check for map/filter
    const safeUsers = Array.isArray(users) ? users : [];
    const filteredUsers = safeUsers.filter(u =>
        (u.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (u.email || '').toLowerCase().includes(searchTerm.toLowerCase())
    );

    // ── Team grouping (superadmin view) ──────────────────────────────────────
    // The admin user list already carries parentUserId / teamRole / teamMemberDisabled,
    // so we can show each owner's team without an extra request.
    const isSearching = searchTerm.trim().length > 0;
    const membersByOwner = {};
    safeUsers.forEach(u => {
        if (u.parentUserId) (membersByOwner[u.parentUserId] = membersByOwner[u.parentUserId] || []).push(u);
    });
    const planById = {}, planByName = {};
    (Array.isArray(availablePlans) ? availablePlans : []).forEach(p => { planById[p.id] = p; planByName[p.name] = p; });
    const seatInfo = (owner) => {
        const plan = (owner.planId && planById[owner.planId]) || planByName[owner.plan];
        const base = plan?.teamMemberLimit || 0;
        const topupValid = owner.teamMemberTopupExpiry && new Date(owner.teamMemberTopupExpiry) > new Date();
        const topup = topupValid ? (owner.extraTopupTeamMembers || 0) : 0;
        // A deleted member stays listed (history) but no longer holds a seat.
        return { used: (membersByOwner[owner.id] || []).filter(m => m.status !== 'deleted').length, limit: base + topup };
    };
    const ownerLabel = (id) => { const o = safeUsers.find(u => u.id === id); return o ? (o.company || o.name || o.email) : 'owner'; };
    // When searching, keep the flat matched list (members included) so search still finds
    // them; otherwise show owners/admins/solo at top level and tuck members into accordions.
    const topLevelUsers = isSearching ? filteredUsers : filteredUsers.filter(u => !u.parentUserId);

    const handleImpersonate = async (targetUser) => {
        showModal({
            type: 'warning',
            title: 'Impersonate User',
            message: `Are you sure you want to login as ${targetUser.name}?\n\nYou will see their dashboard and have access to their data.`,
            confirmText: 'Impersonate',
            cancelText: 'Cancel',
            onConfirm: async () => {
                try {
                    await impersonate(targetUser.id);
                } catch (err) {
                    console.error('Impersonation failed:', err);
                    showModal({
                        type: 'error',
                        title: 'Error',
                        message: err.response?.data?.error || 'Impersonation failed',
                        confirmText: 'Close'
                    });
                }
            }
        });
    };

    const handleHistory = async (targetUser) => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/admin/users/${targetUser.id}/impersonation-history`);
            setHistoryLogs(res.data);
            setEditingUser(targetUser);
            setIsHistoryOpen(true);
            setActiveMenu(null);
        } catch (err) {
            console.error('Failed to fetch history:', err);
            showModal({ type: 'error', title: 'Error', message: 'Failed to load history.', confirmText: 'Close' });
        }
    };

    const handleViewUser = async (targetUser) => {
        setEditingUser(targetUser);
        setViewUserDetails(null);
        setIsViewModalOpen(true);
        setDetailsLoading(true);
        setActiveMenu(null);
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/admin/users/${targetUser.id}/details`);
            setViewUserDetails(res.data);
        } catch (err) {
            console.error('Failed to load user details', err);
            showModal({ type: 'error', title: 'Error', message: 'Failed to load details.', confirmText: 'Close' });
            setIsViewModalOpen(false);
        } finally {
            setDetailsLoading(false);
        }
    };

    const openAddModal = () => { setEditingUser(null); setIsModalOpen(true); };
    const openEditModal = (u) => { setEditingUser(u); setIsModalOpen(true); setActiveMenu(null); };
    const openTrialModal = (u) => { setEditingUser(u); setIsTrialModalOpen(true); setActiveMenu(null); };

    const handleSaveUser = async (formData) => {
        // Password confirmation required when resetting a password
        if (editingUser && formData.password && formData.password.trim() !== '') {
            showModal({
                type: 'warning',
                title: 'Confirm Password Reset',
                message: `You are about to reset the password for ${editingUser.name} (${editingUser.email}).\n\nThis action will be logged. The user will need to use the new password to log in. Are you sure?`,
                confirmText: 'Yes, Reset Password',
                cancelText: 'Cancel',
                onConfirm: async () => { await _doSaveUser(formData); }
            });
            return;
        }
        await _doSaveUser(formData);
    };

    const _doSaveUser = async (formData) => {
        try {
            if (editingUser) {
                const res = await axios.put(`${import.meta.env.VITE_API_URL}/api/admin/users/${editingUser.id}`, formData);
                setUsers(users.map(u => u.id === editingUser.id ? res.data : u));
            } else {
                const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/admin/users`, formData);
                setUsers([res.data, ...users]);
            }
            setIsModalOpen(false);
        } catch (err) {
            console.error('Save Error:', err);
            showModal({ type: 'error', title: 'Error', message: err.response?.data?.error || 'Failed to save user', confirmText: 'Close' });
        }
    };

    const handleGrantTrial = async (planName) => {
        try {
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/admin/users/${editingUser.id}/grant-trial`, { planName });
            setUsers(users.map(u => u.id === editingUser.id ? { ...u, plan: res.data.user.plan, planStatus: res.data.user.planStatus, planExpiry: res.data.user.planExpiry } : u));
            setIsTrialModalOpen(false);
            showModal({ type: 'success', title: 'Trial Granted', message: res.data.message, confirmText: 'Awesome' });
        } catch (err) {
            console.error('Grant Trial Error:', err);
            showModal({ type: 'error', title: 'Failed', message: err.response?.data?.error || 'Failed to grant trial', confirmText: 'Close' });
        }
    };

    return (
        <div className="flex flex-col h-full bg-slate-50 dark:bg-background-dark overflow-y-auto fade-in transition-colors duration-300 font-sans">
            {/* Top Bar */}
            <AdminHeader
                searchTerm={searchTerm}
                onSearchChange={(e) => setSearchTerm(e.target.value)}
            >
                <TrialBanner />
                <ThemeToggle />
            </AdminHeader>
            <main className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full pb-7 sm:pb-20">

                {/* Page Header */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">User Management</h1>
                        <p className="text-slate-500 dark:text-text-secondary mt-1">View, edit, and manage all users on the platform.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 w-full md:w-auto mt-4 md:mt-0">
                        <button onClick={openAddModal} className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-[#0088cc] text-white font-bold rounded-lg hover:bg-[#0077b3] transition-colors shadow-sm text-sm whitespace-nowrap">
                            <Plus className="w-4 h-4 shrink-0" />
                            Add User
                        </button>
                    </div>
                </div>

                {/* User list: 4 columns that fit the screen, so actions never need a sideways scroll */}
                <div className="bg-white dark:bg-surface-dark rounded-xl border border-slate-200 dark:border-white/5 shadow-sm">
                    <table className="w-full text-left table-fixed">
                        <thead className="bg-slate-50 dark:bg-white/5 text-[11px] uppercase tracking-wider font-bold text-slate-500 dark:text-text-secondary">
                            <tr>
                                <th className="px-3 md:px-5 py-3 rounded-tl-xl">User</th>
                                <th className="px-3 md:px-5 py-3 w-44 hidden md:table-cell">Plan</th>
                                <th className="px-3 md:px-5 py-3 w-36 hidden lg:table-cell">Activity</th>
                                <th className="px-3 md:px-5 py-3 w-40 hidden lg:table-cell">Team</th>
                                <th className="px-3 md:px-5 py-3 w-[132px] sm:w-[250px] rounded-tr-xl"><span className="sr-only">Actions</span></th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-sm">
                            {loading ? (
                                <tr><td colSpan="5" className="p-4 md:p-8 text-center text-slate-500">Loading users...</td></tr>
                            ) : filteredUsers.length === 0 ? (
                                <tr><td colSpan="5" className="p-4 md:p-8 text-center text-slate-500">No users found matching "{searchTerm}"</td></tr>
                            ) : (
                                topLevelUsers.map((u) => {
                                    // A team member uses the OWNER's plan (their own row only holds a placeholder),
                                    // so show the owner's plan, status and expiry on the member's row.
                                    const billUser = (u.parentUserId && safeUsers.find(x => x.id === u.parentUserId)) || u;
                                    const plan = availablePlans.find(p => p.name === billUser.plan);
                                    const colorMap = {
                                        blue: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-900/50',
                                        purple: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-400 dark:border-purple-900/50',
                                        amber: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-900/50',
                                        green: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-900/50',
                                        red: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-900/50',
                                        indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-400 dark:border-indigo-900/50',
                                        pink: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-900/30 dark:text-pink-400 dark:border-pink-900/50',
                                        slate: 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
                                    };
                                    // Pending = signed up but has not paid or started a trial. The stored plan name is
                                    // only a placeholder ("Free"), so never show it as if it were their plan.
                                    const isPending = billUser.planStatus === 'Pending';
                                    const planBadge = (
                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold border max-w-full truncate ${isPending ? colorMap.amber : (colorMap[plan?.color] || colorMap.blue)}`}>
                                            {isPending ? 'Pending payment' : (billUser.plan || 'Free')}
                                            {billUser.planStatus === 'Trial' && <span className="text-[9px] opacity-70">(Trial)</span>}
                                            {billUser !== u && <span className="text-[9px] opacity-70 font-semibold">· owner's</span>}
                                        </span>
                                    );
                                    // Team data for this row (owner → seats + members; member → owner name)
                                    const teamMembers = membersByOwner[u.id] || [];
                                    const seats = seatInfo(u);
                                    const isTeamOwner = !u.parentUserId && !u.isAdmin && teamMembers.length > 0;
                                    const isExpanded = expandedTeam === u.id;
                                    const accordion = (!isSearching && isExpanded && teamMembers.length > 0) ? (
                                        <tr key={`${u.id}-team`} className="bg-slate-50/70 dark:bg-white/[0.02]">
                                            <td colSpan="5" className="px-3 md:px-5 pb-3 pt-0">
                                                <div className="rounded-lg border border-slate-200 dark:border-white/10 overflow-hidden">
                                                    <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider font-bold text-slate-400 bg-white dark:bg-surface-dark">
                                                        Team members · {seats.used}/{seats.limit} seat{seats.limit !== 1 ? 's' : ''}
                                                    </div>
                                                    {teamMembers.map(m => (
                                                        <div key={m.id} className="flex items-center gap-3 px-3 py-2 border-t border-slate-100 dark:border-white/5">
                                                            <div className="flex-1 min-w-0">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{m.name}</span>
                                                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-500 uppercase tracking-wide">{m.teamRole || 'member'}</span>
                                                                    {m.status === 'deleted'
                                                                        ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400 font-bold uppercase">Deleted · seat freed</span>
                                                                        : m.teamMemberDisabled
                                                                        ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400 font-bold uppercase">Disabled</span>
                                                                        : <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400 font-bold uppercase">Active</span>}
                                                                </div>
                                                                <div className="text-xs text-slate-500 truncate">{m.email} · Login: {m.lastLogin ? formatDate(m.lastLogin) : 'Never'}</div>
                                                            </div>
                                                            <button onClick={() => handleViewUser(m)} title="View" className="flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg border bg-blue-50 text-blue-600 hover:bg-blue-100 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50 dark:border-blue-800 transition-colors">
                                                                <Eye className="w-4 h-4" /> <span className="hidden sm:inline">View</span>
                                                            </button>
                                                            {m.status !== 'deleted' && !isPendingDeletion(u) && (
                                                                <button onClick={() => handleImpersonate(m)} title="Impersonate" className="flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg border bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:hover:bg-amber-900/40 dark:border-amber-800/50 transition-colors">
                                                                    <LogIn className="w-4 h-4" /> <span className="hidden sm:inline">Impersonate</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            </td>
                                        </tr>
                                    ) : null;
                                    return (
                                        <Fragment key={u.id}>
                                        <tr className={`hover:bg-slate-50 dark:hover:bg-white/5 transition-colors ${u.status === 'deleted' ? 'opacity-50' : ''}`}>
                                            {/* User: name, email, company, role, consent */}
                                            <td className="px-3 md:px-5 py-3 min-w-0">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className="font-bold text-slate-900 dark:text-white text-[15px] truncate">{u.name}</span>
                                                    {u.isAdmin && (
                                                        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300">
                                                            <ShieldCheck className="w-3 h-3" /> Superadmin
                                                        </span>
                                                    )}
                                                    {u.status === 'deleted' && <span className="shrink-0 text-[10px] text-red-500 font-bold uppercase tracking-wider">Deleted</span>}
                                                    {isPendingDeletion(u) && (
                                                        <span className="shrink-0 text-[10px] text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider" title="Account locked. Its data is deleted on this date unless restored.">
                                                            Closed · deletes {fmtDate(u.deletionScheduledFor)}
                                                        </span>
                                                    )}
                                                    {u.teamMemberDisabled && <span className="shrink-0 text-[10px] text-red-500 font-bold uppercase tracking-wider">Disabled</span>}
                                                </div>
                                                <div className="text-slate-500 text-xs mt-0.5 truncate" title={u.email}>{u.email}</div>
                                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-slate-500 dark:text-slate-400">
                                                    {u.company && <span className="truncate max-w-full">{u.company}</span>}
                                                    {u.consentLog ? (
                                                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400" title="Consent recorded">
                                                            <CheckCircle2 className="w-3 h-3" /> Consent
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-400 dark:text-slate-500" title="Signed up before consent was versioned">Pre-versioning</span>
                                                    )}
                                                </div>
                                                {/* Plan and activity move here on small screens */}
                                                <div className="md:hidden mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                                    {planBadge}
                                                    <span>Login: {u.lastLogin ? formatDate(u.lastLogin) : 'Never'}</span>
                                                </div>
                                            </td>

                                            {/* Plan + expiry */}
                                            <td className="px-3 md:px-5 py-3 hidden md:table-cell">
                                                {planBadge}
                                                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                                    {billUser.planExpiry ? `Expires ${formatDate(billUser.planExpiry)}` : 'No expiry'}
                                                </div>
                                                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 lg:hidden">
                                                    Login: {u.lastLogin ? formatDate(u.lastLogin) : 'Never'}
                                                </div>
                                            </td>

                                            {/* Last login */}
                                            <td className="px-3 md:px-5 py-3 hidden lg:table-cell text-xs text-slate-600 dark:text-slate-300">
                                                <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Last login</div>
                                                <div className="mt-0.5">{u.lastLogin ? formatDate(u.lastLogin) : 'Never'}</div>
                                            </td>

                                            {/* Team: seat usage for owners (click to expand), owner for members */}
                                            <td className="px-3 md:px-5 py-3 hidden lg:table-cell">
                                                {u.parentUserId ? (
                                                    <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400" title={`Team member of ${ownerLabel(u.parentUserId)}`}>
                                                        <Users className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{ownerLabel(u.parentUserId)}</span>
                                                    </span>
                                                ) : isTeamOwner ? (
                                                    <button
                                                        onClick={() => setExpandedTeam(isExpanded ? null : u.id)}
                                                        className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
                                                        title="View team members"
                                                    >
                                                        <Users className="w-3.5 h-3.5" /> {seats.used}/{seats.limit}
                                                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                                    </button>
                                                ) : (
                                                    <span className="text-xs text-slate-400 dark:text-slate-600">—</span>
                                                )}
                                            </td>

                                            {/* Actions: View and Impersonate always visible, the rest in the menu */}
                                            <td className="px-3 md:px-5 py-3">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <button onClick={() => handleViewUser(u)} title="View" className="flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg shadow-sm border bg-blue-50 text-blue-600 hover:bg-blue-100 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50 dark:border-blue-800 transition-colors">
                                                        <Eye className="w-4 h-4" /> <span className="hidden sm:inline">View</span>
                                                    </button>
                                                    {!u.isAdmin && u.status !== 'deleted' && !isPendingDeletion(u) && (
                                                        <button onClick={() => handleImpersonate(u)} title="Impersonate" className="flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg shadow-sm border bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:hover:bg-amber-900/40 dark:border-amber-800/50 transition-colors">
                                                            <LogIn className="w-4 h-4" /> <span className="hidden sm:inline">Impersonate</span>
                                                        </button>
                                                    )}
                                                    {/* No action menu for superadmin rows */}
                                                    {!u.isAdmin && (
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                // The menu is position: fixed, so use viewport coordinates and keep it on screen.
                                                                const rect = e.currentTarget.getBoundingClientRect();
                                                                const menuW = 208, menuH = 280;
                                                                const top = rect.bottom + menuH > window.innerHeight ? Math.max(8, rect.top - menuH - 10) : rect.bottom;
                                                                setActiveMenu(activeMenu?.id === u.id ? null : {
                                                                    id: u.id,
                                                                    top,
                                                                    left: Math.max(8, Math.min(rect.right - menuW, window.innerWidth - menuW - 8))
                                                                });
                                                            }}
                                                            title="More actions"
                                                            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded transition-colors"
                                                        >
                                                            <MoreVertical className="w-5 h-5" />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                        {accordion}
                                        </Fragment>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Floating Action Menu */}
                {activeMenu && (
                    <>
                        <div className="fixed inset-0 z-40 cursor-pointer" onClick={() => setActiveMenu(null)} />
                        <div
                            style={{ top: `${activeMenu.top + 5}px`, left: `${activeMenu.left}px`, position: 'fixed' }}
                            className="z-50 w-52 bg-white dark:bg-surface-dark rounded-lg shadow-xl border border-slate-100 dark:border-white/10 overflow-hidden animate-in fade-in zoom-in-95 duration-200 py-1"
                        >
                            {(() => {
                                const u = users.find(usr => usr.id === activeMenu.id);
                                if (!u) return null;
                                return (
                                    <>
                                        {u.status !== 'deleted' && !isPendingDeletion(u) && (
                                            <button onClick={() => { handleImpersonate(u); setActiveMenu(null); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-amber-600 dark:text-amber-500 hover:bg-slate-50 dark:hover:bg-white/5 font-medium text-left">
                                                <Eye className="w-4 h-4" /> Impersonate
                                            </button>
                                        )}
                                        <button onClick={() => { handleHistory(u); setActiveMenu(null); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 dark:text-text-secondary hover:bg-slate-50 dark:hover:bg-white/5 font-medium text-left">
                                            <History className="w-4 h-4" /> Impersonation History
                                        </button>
                                        <div className="my-1 border-t border-slate-100 dark:border-white/5"></div>
                                        {/* Edit — hidden for admin accounts */}
                                        {u.status !== 'deleted' && !isPendingDeletion(u) && !u.isAdmin && (
                                            <button onClick={() => { openEditModal(u); setActiveMenu(null); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 dark:text-text-secondary hover:bg-slate-50 dark:hover:bg-white/5 font-medium text-left">
                                                <Edit className="w-4 h-4" /> Edit User
                                            </button>
                                        )}
                                        {u.status !== 'deleted' && !isPendingDeletion(u) && (
                                            <button onClick={() => { openTrialModal(u); setActiveMenu(null); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 font-medium text-left">
                                                <ShieldCheck className="w-4 h-4" /> Grant Trial
                                            </button>
                                        )}
                                        {/* A deleted account can't be brought back (its data is gone); only closed or suspended ones */}
                                        {u.status === 'suspended' && (
                                            <button onClick={() => { handleReactivate(u); setActiveMenu(null); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 font-medium text-left">
                                                <ShieldCheck className="w-4 h-4" /> {isPendingDeletion(u) ? 'Restore Account' : 'Reactivate Account'}
                                            </button>
                                        )}
                                        {u.status !== 'deleted' && (
                                            <button onClick={() => { setDeleteId(u.id); setActiveMenu(null); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 font-medium text-left">
                                                <Trash2 className="w-4 h-4" /> {isPendingDeletion(u) ? 'Delete Now' : 'Delete User'}
                                            </button>
                                        )}
                                    </>
                                );
                            })()}
                        </div>
                    </>
                )}

            </main>

            {/* Delete Modal: close with a 90-day grace period (default), or delete now */}
            {deleteId && (() => {
                const target = users.find(u => u.id === deleteId);
                const pending = isPendingDeletion(target);
                const isOwner = target && !target.parentUserId;
                return (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/20 backdrop-blur-sm animate-in fade-in">
                    <div className="bg-white dark:bg-surface-dark rounded-xl shadow-2xl max-w-md w-full p-4 md:p-6 border border-slate-200 dark:border-white/10">
                        <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">{pending ? 'Delete Now?' : 'Delete User?'}</h3>
                        {pending ? (
                            <p className="text-slate-500 dark:text-text-secondary mb-6 text-sm">
                                {target?.name}'s account is closed and due for deletion on <strong>{fmtDate(target.deletionScheduledFor)}</strong>.
                                Deleting now wipes {isOwner ? 'the whole workspace, its team and uploaded files' : 'their data'} immediately. This cannot be undone.
                            </p>
                        ) : (
                            <div className="text-slate-500 dark:text-text-secondary mb-6 text-sm space-y-2">
                                <p><strong className="text-slate-700 dark:text-slate-200">Close account</strong>: {target?.name} is signed out and can't sign in{isOwner ? ', nor can their team' : ''}. Everything is deleted after 90 days. You can restore the account until then.</p>
                                <p><strong className="text-red-600">Delete now</strong>: wipes {isOwner ? 'the whole workspace, its team and uploaded files' : 'their data'} immediately, e.g. for abuse. This cannot be undone.</p>
                                <p className="text-xs">Invoices and payment records are kept for accounting either way.</p>
                            </div>
                        )}
                        <div className="flex flex-wrap justify-end gap-3">
                            <button onClick={() => setDeleteId(null)} className="px-4 py-2 text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg transition-colors text-sm">Cancel</button>
                            <button onClick={() => handleDelete(true)} className={`px-4 py-2 font-medium rounded-lg transition-colors text-sm ${pending ? 'bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-500/30' : 'text-red-600 border border-red-300 dark:border-red-700 hover:bg-red-50 dark:hover:bg-red-900/20'}`}>Delete now</button>
                            {!pending && (
                                <button onClick={() => handleDelete(false)} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-medium rounded-lg shadow-lg shadow-red-500/30 transition-colors text-sm">Close account (90 days)</button>
                            )}
                        </div>
                    </div>
                </div>
                );
            })()}

            {/* History Modal */}
            {isHistoryOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in">
                    <div className="bg-white dark:bg-surface-dark rounded-xl shadow-2xl max-w-2xl w-full p-4 md:p-6 border border-slate-200 dark:border-white/10 max-h-[80vh] flex flex-col">
                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-xl font-bold text-slate-900 dark:text-white">Impersonation History {editingUser ? `for ${editingUser.name}` : ''}</h3>
                            <button onClick={() => setIsHistoryOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white">Close</button>
                        </div>
                        <div className="overflow-y-auto flex-1 pr-2">
                            {historyLogs.length === 0 ? (
                                <p className="text-slate-500 text-center py-6">No impersonation history found.</p>
                            ) : (
                                <div className="space-y-4">
                                    {(() => {
                                        const sessions = [];
                                        let currentSession = { startLog: null, actions: [] };
                                        historyLogs.forEach(log => {
                                            if (log.action === 'Impersonation') {
                                                currentSession.startLog = log;
                                                sessions.push(currentSession);
                                                currentSession = { startLog: null, actions: [] };
                                            } else {
                                                currentSession.actions.push(log);
                                            }
                                        });
                                        if (currentSession.actions.length > 0) {
                                            currentSession.startLog = { createdAt: currentSession.actions[0].createdAt, User: { name: 'Unknown/Active Session' }, details: 'Ongoing or legacy session' };
                                            sessions.push(currentSession);
                                        }
                                        return sessions.map((session, idx) => (
                                            <HistorySessionCard key={idx} session={session} />
                                        ));
                                    })()}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* User Modal */}
            {isModalOpen && (
                <UserModal
                    user={editingUser}
                    plans={availablePlans.filter(p => p.trialDays && p.trialDays > 0)}
                    onClose={() => setIsModalOpen(false)}
                    onSave={handleSaveUser}
                />
            )}

            {/* Trial Modal */}
            {isTrialModalOpen && (
                <GrantTrialModal
                    user={editingUser}
                    plans={availablePlans.filter(p => p.trialDays && p.trialDays > 0)}
                    onClose={() => setIsTrialModalOpen(false)}
                    onSave={handleGrantTrial}
                />
            )}

            {/* View User Modal */}
            {isViewModalOpen && (
                <ViewUserModal
                    user={editingUser}
                    details={viewUserDetails}
                    loading={detailsLoading}
                    onClose={() => setIsViewModalOpen(false)}
                />
            )}
        </div>
    );
};

// ─── User Modal ─────────────────────────────────────────────────────────────
// Handles both Create User and Edit User. Role is always 'User' (no Admin creation).
// For Create: shows trial-only plan selector. For Edit: shows name/email/password only.
const UserModal = ({ user, plans, onClose, onSave }) => {
    const trialPlans = plans || [];
    const [formData, setFormData] = useState({
        name: user?.name || '',
        email: user?.email || '',
        password: '',
        plan: user?.plan || ''
    });
    // New users start on a plan trial (like Grant Trial); there is no "Free" choice. Until the admin
    // picks one, the first trial plan is selected (the list can arrive after the modal opens).
    const selectedPlan = formData.plan || trialPlans[0]?.name || '';
    const noTrialPlans = !user && trialPlans.length === 0;

    const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });
    const handleSubmit = (e) => { e.preventDefault(); if (noTrialPlans) return; onSave({ ...formData, plan: selectedPlan }); };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in">
            <div className="bg-white dark:bg-surface-dark rounded-xl shadow-2xl max-w-md w-full p-4 md:p-6 border border-slate-200 dark:border-white/10">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-6">
                    {user ? 'Edit User' : 'Add New User'}
                </h3>
                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Name */}
                    <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name</label>
                        <input name="name" value={formData.name} onChange={handleChange} required
                            className="w-full px-3 py-2 bg-slate-50 dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                    </div>

                    {/* Email */}
                    <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
                        <input type="email" name="email" value={formData.email} onChange={handleChange} required
                            className="w-full px-3 py-2 bg-slate-50 dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                    </div>

                    {/* Password */}
                    <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                            {user ? 'New Password (leave blank to keep current)' : 'Password'}
                        </label>
                        <input type="password" name="password" value={formData.password} onChange={handleChange}
                            required={!user} placeholder={user ? '••••••••' : ''}
                            className="w-full px-3 py-2 bg-slate-50 dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                        {user && formData.password && (
                            <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                                ⚠️ Saving with a new password will trigger a confirmation prompt and will be logged.
                            </p>
                        )}
                    </div>

                    {/* Starting Plan — only shown for new user creation, trial plans only */}
                    {!user && (
                        <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Starting Trial</label>
                            {noTrialPlans ? (
                                <p className="text-sm text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-600/40 rounded-lg px-3 py-2">
                                    No plan has a free trial. Set trial days on a plan first, then add the user.
                                </p>
                            ) : (
                                <select name="plan" value={selectedPlan} onChange={handleChange} required
                                    className="w-full px-3 py-2 bg-slate-50 dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 dark:text-white">
                                    {trialPlans.map(p => (
                                        <option key={p.id} value={p.name} className="bg-white dark:bg-zinc-800">
                                            {p.name} — {p.trialDays}-day trial
                                        </option>
                                    ))}
                                </select>
                            )}
                            <p className="text-xs text-slate-500 dark:text-text-secondary mt-1">
                                The user starts on this plan's free trial. Use billing to give them a paid plan later.
                            </p>
                        </div>
                    )}

                    <div className="flex justify-end gap-3 mt-6">
                        <button type="button" onClick={onClose} className="px-4 py-2 text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg transition-colors text-sm">Cancel</button>
                        <button type="submit" disabled={noTrialPlans} className="px-4 py-2 bg-[#0088cc] hover:bg-[#0077b3] text-white font-medium rounded-lg shadow-lg shadow-blue-500/30 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed">
                            {user ? 'Save Changes' : 'Create User'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

// ─── History Session Card ────────────────────────────────────────────────────
const HistorySessionCard = ({ session }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const { startLog, actions } = session;
    const adminName = startLog?.User?.name || 'Unknown Admin';
    const date = formatDateTime(startLog.createdAt);

    return (
        <div className="border border-slate-200 dark:border-white/10 rounded-lg overflow-hidden transition-all bg-slate-50 dark:bg-white/5">
            <button onClick={() => setIsExpanded(!isExpanded)}
                className="w-full flex items-center justify-between p-4 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-left">
                <div className="flex flex-col">
                    <span className="font-semibold text-slate-800 dark:text-white flex items-center gap-2">
                        <span className="size-2 rounded-full bg-amber-500"></span>
                        Session by {adminName}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-text-secondary pl-4 mt-1">
                        {date} • {actions.length} Actions
                    </span>
                </div>
                {isExpanded ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
            </button>
            {isExpanded && (
                <div className="p-4 border-t border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-black/20">
                    {actions.length === 0 ? (
                        <p className="text-xs text-slate-400 italic pl-4">No actions recorded in this session.</p>
                    ) : (
                        <div className="relative pl-4 space-y-6 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[2px] max-w-full before:bg-slate-200 dark:before:bg-white/10">
                            {actions.map(log => (
                                <div key={log.id} className="relative">
                                    <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full border-2 border-slate-50 dark:border-surface-dark bg-slate-300 dark:bg-slate-600"></span>
                                    <div>
                                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{log.action}</p>
                                        <p className="text-xs text-slate-500 dark:text-text-secondary mt-0.5 whitespace-pre-wrap">
                                            {log.details.replace(/\(Impersonated by .*?\)/, '').trim()}
                                        </p>
                                        <p className="text-[10px] text-slate-400 mt-1">{formatTime(log.createdAt, { seconds: true })}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

// ─── Grant Trial Modal ───────────────────────────────────────────────────────
const GrantTrialModal = ({ user, plans, onClose, onSave }) => {
    const [selectedPlan, setSelectedPlan] = useState(plans.length > 0 ? plans[0].name : '');

    const handleSubmit = (e) => { e.preventDefault(); onSave(selectedPlan); };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in">
            <div className="bg-white dark:bg-surface-dark rounded-xl shadow-2xl max-w-sm w-full p-4 md:p-6 border border-slate-200 dark:border-white/10">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Grant Trial to {user.name}</h3>
                <p className="text-slate-500 text-sm mb-6">This will immediately override their existing plan and start a new time-restricted trial.</p>

                {plans.length === 0 ? (
                    <div className="bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 p-4 rounded-xl border border-amber-200 dark:border-amber-800/30 text-sm">
                        No plans currently offer free trials. You must configure &quot;Free Trial Days&quot; on a plan via the Plans Settings first.
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Select Trial Plan</label>
                            <select value={selectedPlan} onChange={e => setSelectedPlan(e.target.value)}
                                className="w-full px-3 py-2 bg-slate-50 dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 text-slate-900 dark:text-white">
                                {plans.map(p => (
                                    <option key={p.id} value={p.name} className="bg-white dark:bg-zinc-800 text-slate-900 dark:text-white">
                                        {p.name} ({p.trialDays} Days)
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="flex justify-end gap-3 mt-6 pt-2">
                            <button type="button" onClick={onClose} className="px-4 py-2 text-slate-600 dark:text-slate-300 font-medium hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg transition-colors text-sm">Cancel</button>
                            <button type="submit" className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg shadow-lg shadow-green-500/30 transition-colors text-sm flex items-center gap-2">
                                <ShieldCheck className="w-4 h-4" /> Grant Trial
                            </button>
                        </div>
                    </form>
                )}

                {plans.length === 0 && (
                    <div className="flex justify-end mt-6">
                        <button onClick={onClose} className="px-4 py-2 text-slate-600 font-medium hover:bg-slate-100 rounded-lg text-sm">Close</button>
                    </div>
                )}
            </div>
        </div>
    );
};

// ─── View User Modal (Tabbed) ────────────────────────────────────────────────
const ViewUserModal = ({ user, details, loading, onClose }) => {
    const [activeTab, setActiveTab] = useState('profile');
    const [topupAmount, setTopupAmount] = useState('');
    const [isToppingUp, setIsToppingUp] = useState(false);
    const [localTokenBalance, setLocalTokenBalance] = useState(details?.user?.aiTokenBalance || 0);
    const [consentData, setConsentData] = useState(null);
    const [consentLoading, setConsentLoading] = useState(false);
    const [previewVersion, setPreviewVersion] = useState(null);
    const [waCheck, setWaCheck] = useState(null);
    const [waCheckLoading, setWaCheckLoading] = useState(false);

    const loadWaCheck = (refresh = false) => {
        if (!user?.id) return;
        setWaCheckLoading(true);
        axios.get(`${import.meta.env.VITE_API_URL}/api/admin/users/${user.id}/usage-check${refresh ? '?refresh=1' : ''}`)
            .then(r => setWaCheck(r.data))
            .catch(e => console.error(e))
            .finally(() => setWaCheckLoading(false));
    };

    useEffect(() => {
        if (activeTab === 'wa_usage' && !waCheck) loadWaCheck();
    }, [activeTab, user?.id]);

    useEffect(() => {
        if (details?.user?.aiTokenBalance !== undefined) {
            setLocalTokenBalance(details.user.aiTokenBalance);
        }
    }, [details]);

    useEffect(() => {
        if (activeTab === 'legal' && user?.id && !consentData) {
            setConsentLoading(true);
            axios.get(`${import.meta.env.VITE_API_URL}/api/admin/users/${user.id}/consent`)
                .then(r => setConsentData(r.data))
                .catch(e => console.error(e))
                .finally(() => setConsentLoading(false));
        }
    }, [activeTab, user?.id]);

    const tabs = [
        { id: 'profile', label: 'Profile', icon: User },
        { id: 'usage', label: 'Usage & Quotas', icon: Activity },
        { id: 'purchases', label: 'Purchases', icon: CreditCard },
        { id: 'referrals', label: 'Referrals', icon: Share2 },
        { id: 'wa_usage', label: 'WhatsApp Usage Check', icon: Zap },
        { id: 'legal', label: 'Legal & Consent', icon: FileText }
    ];

    const formatBytes = (bytes, decimals = 2) => {
        if (!+bytes) return '0 Bytes';
        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
    };

    const formatDate = (dateString) => fmtDateTime(dateString, { fallback: 'N/A' });

    const handleTopUpTokens = async (e) => {
        e.preventDefault();
        const amount = Number(topupAmount);
        if (!amount || amount <= 0 || amount > 5000) { alert('Please enter a valid amount up to 5,000'); return; }
        setIsToppingUp(true);
        try {
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/admin/users/${user.id}/topup-tokens`, { amount });
            if (res.data.success) { setLocalTokenBalance(res.data.aiTokenBalance); setTopupAmount(''); alert('Successfully added tokens'); }
        } catch (err) {
            console.error(err);
            alert(err.response?.data?.error || 'Failed to top up tokens');
        } finally { setIsToppingUp(false); }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-4 md:p-6 bg-slate-900/60 backdrop-blur-md animate-in fade-in">
            <div className="bg-white dark:bg-surface-dark rounded-[24px] shadow-2xl max-w-5xl w-full h-[85vh] min-h-[600px] max-h-[900px] flex flex-col md:flex-row overflow-hidden border border-slate-200 dark:border-white/10">

                {/* SIDEBAR TABS */}
                <div className="w-full md:w-64 bg-slate-50 dark:bg-black/20 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/10 flex flex-col shrink-0">
                    <div className="p-4 md:p-6">
                        <h3 className="text-xl font-extrabold text-slate-900 dark:text-white leading-tight truncate">{user?.name || 'Loading...'}</h3>
                        <p className="text-xs text-slate-500 mt-1 flex items-center gap-1"><ShieldCheck className="w-3 h-3 text-emerald-500" /> {user?.planStatus === 'Pending' ? 'Pending payment (no plan yet)' : (user?.plan || 'Free Plan')}</p>
                    </div>
                    <div className="flex-1 overflow-x-auto md:overflow-y-auto px-4 pb-4 flex md:flex-col gap-2 no-scrollbar">
                        {tabs.map(tab => {
                            const Icon = tab.icon;
                            const isActive = activeTab === tab.id;
                            return (
                                <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                                    className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all font-bold text-sm whitespace-nowrap md:whitespace-normal text-left ${isActive ? 'bg-white dark:bg-surface-dark text-[#0088cc] shadow-sm border border-slate-200 dark:border-white/10' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-white/5 border border-transparent'}`}>
                                    <Icon className={`w-5 h-5 ${isActive ? 'text-[#0088cc]' : 'text-slate-400'}`} />
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* MAIN CONTENT */}
                <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-surface-dark relative">
                    {loading && (
                        <div className="absolute inset-0 z-10 bg-white/80 dark:bg-surface-dark/80 backdrop-blur-sm flex flex-col items-center justify-center">
                            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#0088cc]"></div>
                            <p className="mt-4 text-slate-600 dark:text-slate-400 font-medium">Fetching deep user metrics...</p>
                        </div>
                    )}

                    <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar">

                        {/* PROFILE TAB */}
                        {activeTab === 'profile' && details && (
                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                <div>
                                    <h4 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Identity Overview</h4>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/5">
                                            <p className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Email</p>
                                            <p className="text-sm font-semibold text-slate-900 dark:text-white break-all">{details.user?.email}</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/5">
                                            <p className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Company</p>
                                            <p className="text-sm font-semibold text-slate-900 dark:text-white">{details.user?.company || 'N/A'}</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/5">
                                            <p className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Phone</p>
                                            <p className="text-sm font-semibold text-slate-900 dark:text-white">{details.user?.phone || 'N/A'}</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/5">
                                            <p className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Role</p>
                                            <p className="text-sm font-semibold text-slate-900 dark:text-white">{details.user?.isAdmin ? 'Superadmin' : 'User'}</p>
                                        </div>
                                    </div>
                                </div>

                                <div>
                                    <h4 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Account Status</h4>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/5">
                                            <p className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Join Date</p>
                                            <p className="text-sm font-semibold text-slate-900 dark:text-white">{formatDate(details.user?.createdAt)}</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/5">
                                            <p className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Last Login</p>
                                            <p className="text-sm font-semibold text-slate-900 dark:text-white">{formatDate(details.user?.lastLogin)}</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/5">
                                            <p className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Plan Expiry</p>
                                            <p className="text-sm font-semibold text-slate-900 dark:text-white">{formatDate(details.user?.planExpiry)}</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* USAGE TAB */}
                        {activeTab === 'usage' && details && (
                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                <div>
                                    <h4 className="text-lg font-bold text-slate-900 dark:text-white mb-1">SaaS Usage Metrics</h4>
                                    <p className="text-sm text-slate-500 mb-6">Total assets and resources generated by this user.</p>
                                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                        <div className="bg-slate-50 dark:bg-white/5 p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center">
                                            <div className="w-12 h-12 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 flex items-center justify-center mb-3"><Users className="w-6 h-6" /></div>
                                            <p className="text-2xl font-black text-slate-900 dark:text-white">{details.usage?.contactsCount}</p>
                                            <p className="text-xs font-bold text-slate-500 uppercase mt-1">Contacts</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center">
                                            <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 flex items-center justify-center mb-3"><ExternalLink className="w-6 h-6" /></div>
                                            <p className="text-2xl font-black text-slate-900 dark:text-white">{details.usage?.campaignsCount}</p>
                                            <p className="text-xs font-bold text-slate-500 uppercase mt-1">Campaigns</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center">
                                            <div className="w-12 h-12 rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-600 flex items-center justify-center mb-3"><Zap className="w-6 h-6" /></div>
                                            <p className="text-2xl font-black text-slate-900 dark:text-white">{details.usage?.totalAiTokens}</p>
                                            <p className="text-xs font-bold text-slate-500 uppercase mt-1">AI Tokens Used</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center">
                                            <div className="w-12 h-12 rounded-full bg-cyan-100 dark:bg-cyan-900/30 text-cyan-600 flex items-center justify-center mb-3"><CreditCard className="w-6 h-6" /></div>
                                            <p className="text-2xl font-black text-slate-900 dark:text-white">{details.usage?.vcardsCount}</p>
                                            <p className="text-xs font-bold text-slate-500 uppercase mt-1">VeCards Built</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center">
                                            <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-600 flex items-center justify-center mb-3"><Store className="w-6 h-6" /></div>
                                            <p className="text-2xl font-black text-slate-900 dark:text-white">{details.usage?.waStoreCount}</p>
                                            <p className="text-xs font-bold text-slate-500 uppercase mt-1">Stores Built</p>
                                        </div>
                                        <div className="bg-slate-50 dark:bg-white/5 p-5 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col items-center justify-center text-center relative overflow-hidden group">
                                            <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/5 to-purple-500/5 group-hover:from-indigo-500/10 group-hover:to-purple-500/10 transition-colors"></div>
                                            <div className="w-12 h-12 rounded-full bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 flex items-center justify-center mb-3 relative z-10"><Server className="w-6 h-6" /></div>
                                            <p className="text-2xl font-black text-slate-900 dark:text-white relative z-10">{formatBytes(details.usage?.storageUsed)}</p>
                                            <p className="text-xs font-bold text-slate-500 uppercase mt-1 relative z-10">Disk Storage</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-8">
                                    <h4 className="text-lg font-bold text-slate-900 dark:text-white mb-4">AI Token Management</h4>
                                    <div className="bg-slate-50 dark:bg-white/5 p-4 md:p-6 rounded-2xl border border-slate-200 dark:border-white/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                                        <div>
                                            <p className="text-sm text-slate-500 mb-1">Current Token Balance</p>
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 flex items-center justify-center"><Zap className="w-5 h-5" /></div>
                                                <p className="text-3xl font-black text-slate-900 dark:text-white">{localTokenBalance.toLocaleString()}</p>
                                            </div>
                                        </div>
                                        <form onSubmit={handleTopUpTokens} className="w-full md:w-auto flex flex-col sm:flex-row gap-3">
                                            <input type="number" min="1" max="5000" placeholder="Top-up amount (max 5000)"
                                                value={topupAmount} onChange={(e) => setTopupAmount(e.target.value)}
                                                className="w-full sm:w-auto sm:min-w-[220px] px-4 py-2 bg-white dark:bg-black/20 border border-slate-300 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500" />
                                            <button type="submit" disabled={isToppingUp || !topupAmount}
                                                className="w-full sm:w-auto px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap">
                                                {isToppingUp ? 'Adding...' : 'Add Tokens'}
                                            </button>
                                        </form>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* PURCHASES TAB */}
                        {activeTab === 'purchases' && details && (
                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                <div>
                                    <h4 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Transaction History</h4>
                                    {details.purchases?.length === 0 ? (
                                        <div className="bg-slate-50 dark:bg-white/5 rounded-2xl p-4 md:p-8 text-center border border-slate-200 dark:border-white/10">
                                            <DollarSign className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                                            <p className="text-slate-500 font-medium">No purchase history found for this user.</p>
                                        </div>
                                    ) : (
                                        <div className="border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden">
                                            <table className="w-full text-left text-sm">
                                                <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 uppercase text-xs font-bold">
                                                    <tr>
                                                        <th className="px-4 py-3">Date</th>
                                                        <th className="px-4 py-3">Plan/Item</th>
                                                        <th className="px-4 py-3">Amount</th>
                                                        <th className="px-4 py-3">Status</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                                    {details.purchases?.map((tx, i) => (
                                                        <tr key={i} className="hover:bg-slate-50 dark:hover:bg-white/5">
                                                            <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{formatDate(tx.createdAt)}</td>
                                                            <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{tx.planName}</td>
                                                            <td className="px-4 py-3 font-bold text-emerald-600">{tx.currency} {tx.amount}</td>
                                                            <td className="px-4 py-3">
                                                                <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${tx.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                                                                    {tx.status}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* REFERRALS TAB */}
                        {activeTab === 'referrals' && details && (
                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                <div className="bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl p-4 md:p-6 text-white shadow-lg">
                                    <h4 className="text-lg font-bold mb-1 opacity-90">Affiliate / Referrals</h4>
                                    <p className="text-sm opacity-80 mb-6">Users who registered using this account's referral link.</p>
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <p className="text-4xl font-black">{details.referralsCount}</p>
                                            <p className="text-sm font-medium opacity-90 mt-1">Total Referees Joined</p>
                                        </div>
                                        <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center">
                                            <Share2 className="w-8 h-8 text-white" />
                                        </div>
                                    </div>
                                </div>
                                <div className="p-4 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 rounded-xl border border-amber-200 dark:border-amber-800/30 text-sm">
                                    Detailed referral breakdown and commission history is available via the Tech Partner / Affiliate manager section.
                                </div>
                            </div>
                        )}

                        {/* WHATSAPP USAGE CHECK TAB */}
                        {activeTab === 'wa_usage' && (
                            <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-lg font-bold text-slate-900 dark:text-white">WhatsApp Usage Check{waCheck?.month ? ` (${waCheck.month})` : ''}</h4>
                                    <button onClick={() => loadWaCheck(true)} disabled={waCheckLoading} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400 hover:bg-indigo-100 disabled:opacity-50">
                                        {waCheckLoading ? 'Checking…' : 'Check again'}
                                    </button>
                                </div>
                                {waCheckLoading && !waCheck && <div className="flex justify-center py-10"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500"></div></div>}
                                {waCheck && !waCheck.connected && (
                                    <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-xl text-sm text-slate-500">This user has not connected a WhatsApp Business Account.</div>
                                )}
                                {waCheck?.connected && (
                                    <>
                                        {waCheck.syncError && (
                                            <div className="p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/30 rounded-xl text-sm text-amber-700 dark:text-amber-400">
                                                Could not get the latest numbers from Meta ({waCheck.syncError}). Figures below may be out of date.
                                            </div>
                                        )}
                                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                            {[
                                                ['Meta says delivered', waCheck.metaDelivered],
                                                ['Onedash recorded', waCheck.loggedDelivered],
                                                ['Sent outside Onedash', waCheck.unattributed],
                                                ['Missing', waCheck.gap]
                                            ].map(([label, val]) => (
                                                <div key={label} className={`p-4 rounded-xl border ${label === 'Missing' && val > 0 ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800/30' : 'bg-slate-50 dark:bg-white/5 border-slate-100 dark:border-white/5'}`}>
                                                    <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">{label}</p>
                                                    <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">{Number(val || 0).toLocaleString()}</p>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="text-xs text-slate-500 space-y-1">
                                            <p>Compares what Meta says this user's number delivered this month with what Onedash recorded sending.</p>
                                            <p><b>Missing</b> = Meta says delivered minus Onedash recorded. Above 0 means some messages were sent from somewhere Onedash can't see (another tool or app, or another Onedash environment using the same number), or their delivery updates never reached us.</p>
                                        </div>
                                        <div className="rounded-xl border border-slate-100 dark:border-white/5 overflow-hidden">
                                            <table className="w-full text-sm">
                                                <thead className="bg-slate-50 dark:bg-white/[0.03] text-[10px] uppercase tracking-wider text-slate-500">
                                                    <tr><th className="text-left px-4 py-2">Sent from</th><th className="text-right px-4 py-2">Delivered</th><th className="text-right px-4 py-2">Charged</th></tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                                    {waCheck.byFeature.length === 0 && <tr><td colSpan="3" className="px-4 py-4 text-center text-slate-500">No messages recorded by Onedash this month.</td></tr>}
                                                    {waCheck.byFeature.map(f => (
                                                        <tr key={f.key}><td className="px-4 py-2 text-slate-800 dark:text-slate-200">{f.label}</td><td className="px-4 py-2 text-right">{f.delivered.toLocaleString()}</td><td className="px-4 py-2 text-right">{f.paid.toLocaleString()}</td></tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </>
                                )}
                            </div>
                        )}

                        {/* LEGAL & CONSENT TAB */}
                        {activeTab === 'legal' && (
                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                <h4 className="text-lg font-bold text-slate-900 dark:text-white">Legal & Consent Record</h4>

                                {consentLoading && <div className="flex justify-center py-10"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500"></div></div>}

                                {!consentLoading && !consentData?.consentLog && (
                                    <div className="flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/30 rounded-xl text-sm text-amber-700 dark:text-amber-400">
                                        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="font-semibold">No consent record</p>
                                            <p className="mt-0.5 opacity-80">This user registered before policy versioning was enabled, or via API. No consent log is available.</p>
                                        </div>
                                    </div>
                                )}

                                {!consentLoading && consentData?.consentLog && (() => {
                                    const cl = consentData.consentLog;
                                    const vd = consentData.versionDetails || {};
                                    const policyLabels = { privacy: 'Privacy Policy', terms: 'Terms of Service', return: 'Return Policy', shipping: 'Shipping Policy', about: 'About Us' };
                                    return (
                                        <>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/5">
                                                    <p className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Registered At</p>
                                                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{cl.registeredAt ? formatDateTime(cl.registeredAt) : 'N/A'}</p>
                                                </div>
                                                <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl border border-slate-100 dark:border-white/5">
                                                    <p className="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">IP at Registration</p>
                                                    <p className="text-sm font-semibold text-slate-900 dark:text-white font-mono">{cl.ip || 'N/A'}</p>
                                                </div>
                                            </div>

                                            <div>
                                                <h5 className="text-sm font-bold text-slate-700 dark:text-slate-300 mb-3">Agreed Policies</h5>
                                                <div className="space-y-3">
                                                    {(cl.policies || []).map(key => {
                                                        const vInfo = vd[key];
                                                        const label = policyLabels[key] || key;
                                                        return (
                                                            <div key={key} className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black/10">
                                                                <div className="flex items-center justify-between flex-wrap gap-2">
                                                                    <div className="flex items-center gap-2">
                                                                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                                                        <span className="font-semibold text-slate-900 dark:text-white text-sm">{label}</span>
                                                                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400">
                                                                            {vInfo?.version ? `v${vInfo.version}` : 'version unknown'}
                                                                        </span>
                                                                        {vInfo?.inferred && (
                                                                            <span title="This user registered before versions were recorded. Shown: the version in force on their registration date." className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400">
                                                                                inferred from sign-up date
                                                                            </span>
                                                                        )}
                                                                        {vInfo?.isOutdated && (
                                                                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400">
                                                                                outdated (current: v{vInfo.currentVersion})
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    {vInfo?.content && (
                                                                        <button
                                                                            onClick={() => setPreviewVersion({ key, label, ...vInfo })}
                                                                            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 flex items-center gap-1 transition-colors"
                                                                        >
                                                                            <Eye className="w-3.5 h-3.5" /> View
                                                                        </button>
                                                                    )}
                                                                    {!vInfo?.content && vInfo?.version && (
                                                                        <span className="text-xs text-slate-400 italic">Content not archived</span>
                                                                    )}
                                                                </div>
                                                                {vInfo?.publishedAt && (
                                                                    <p className="text-xs text-slate-400 mt-1 ml-6">Published {fmtDate(vInfo.publishedAt)}{vInfo.note ? ` — ${vInfo.note}` : ''}</p>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        </>
                                    );
                                })()}
                            </div>
                        )}

                    </div>

                    {previewVersion && createPortal(
                        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
                            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm cursor-pointer" onClick={() => setPreviewVersion(null)}></div>
                            <div className="relative bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl w-full sm:w-[70vw] max-w-none h-[85vh] sm:h-[80vh] flex flex-col">
                                <div className="flex items-start justify-between p-5 border-b border-slate-100 dark:border-white/10">
                                    <div>
                                        <h3 className="text-lg font-bold text-slate-900 dark:text-white">{previewVersion.label} <span className="text-indigo-500">v{previewVersion.version}</span></h3>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            {previewVersion.publishedAt ? `Published ${fmtDate(previewVersion.publishedAt)}` : ''}{previewVersion.note ? ` — ${previewVersion.note}` : ''}
                                            {previewVersion.inferred ? ' · inferred from the sign-up date' : ''}
                                        </p>
                                    </div>
                                    <button onClick={() => setPreviewVersion(null)} className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-white/10"><X className="w-5 h-5" /></button>
                                </div>
                                <div className="flex-1 overflow-y-auto p-6 prose prose-sm dark:prose-invert max-w-none text-slate-700 dark:text-slate-300"
                                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(previewVersion.content || '') }} />
                            </div>
                        </div>,
                        document.body
                    )}

                    {/* FOOTER */}
                    <div className="p-4 md:p-6 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/20 flex justify-end shrink-0">
                        <button type="button" onClick={onClose} className="px-4 md:px-8 py-2.5 bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-bold rounded-xl shadow-lg transition-all transform hover:-translate-y-0.5">
                            Close Profile
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AdminUsers;
