import { useState, useEffect } from 'react';
import TrialBanner from '../components/TrialBanner';
import { Link } from 'react-router-dom';
import {
    Plus, Search, Filter, MoreVertical, Calendar,
    MessageSquare, CheckCircle, AlertCircle, XCircle, Clock, Loader2, CheckCircle2, Menu, User, Check, CheckCheck, X, ArrowRight
} from 'lucide-react';
import axios from 'axios';
import { useSocket } from '../context/SocketContext';
import ThemeToggle from '../components/ThemeToggle';
import NotificationBell from '../components/NotificationBell';
import UserDropdown from '../components/UserDropdown';
import { formatDate as fmtDate, formatDateTime as fmtDateTime } from '../utils/dateFormat';
import { campaignBreakdown } from '../utils/campaignCounts';

// The card's numbers come from the same breakdown as the broadcast page, so the two always match
const COUNT_KEYS = ['status', 'recipientCount', 'sentCount', 'deliveredCount', 'readCount', 'failedCount', 'retryPendingCount', 'pendingCount', 'blockedCount'];
const pickCounts = (src) => Object.fromEntries(COUNT_KEYS.filter(k => src[k] !== undefined).map(k => [k, src[k]]));


export default function CampaignList() {
    const [campaigns, setCampaigns] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filterStatus, setFilterStatus] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const { socket } = useSocket();

    // ── Live data ─────────────────────────────────────────────────────────────
    // Full list once, then "campaign_update" socket events refresh only the broadcasts that changed
    // (GET /api/messages/stats?ids=). Fallback full reload: 15s while something is sending, else
    // every 2 min, and never while the tab is hidden (one reload when it becomes visible again).
    useEffect(() => {
        let cancelled = false;
        let pollTimer = null;
        let flushTimer = null;
        let hiddenSince = 0;
        let hasActive = false;
        let lastFullAt = 0;
        const changedIds = new Set();

        const schedulePoll = () => {
            clearTimeout(pollTimer);
            if (!cancelled) pollTimer = setTimeout(fetchCampaigns, hasActive ? 15000 : 120000);
        };

        const fetchCampaigns = async () => {
            if (cancelled) return;
            if (document.hidden && lastFullAt) { hiddenSince = hiddenSince || Date.now(); return; } // first load always runs
            lastFullAt = Date.now();
            try {
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/messages`);
                if (cancelled) return;
                const formattedCampaigns = res.data.map(msg => {
                    return {
                        id: msg.id,
                        name: msg.campaignName || (msg.Template ? `${msg.Template.name} Campaign` : `Campaign ${fmtDate(msg.createdAt)}`),
                        status: msg.status.toLowerCase(),
                        counts: pickCounts(msg),
                        error: null,
                        date: msg.createdAt,
                        scheduledFor: msg.scheduledFor,
                        template: msg.Template?.name || 'Unknown'
                    };
                });

                // Only update state if data changed to prevent re-renders
                setCampaigns(prev => {
                    if (JSON.stringify(prev) !== JSON.stringify(formattedCampaigns)) {
                        return formattedCampaigns;
                    }
                    return prev;
                });

                hasActive = formattedCampaigns.some(c =>
                    ['sending', 'active', 'queued', 'scheduled'].includes(c.status)
                );
            } catch (err) {
                console.error("Error fetching campaigns:", err);
            } finally {
                setLoading(false);
                schedulePoll();
            }
        };

        // Refresh only the broadcasts named in recent events (batched; spread over ~1s across viewers)
        const flushChanged = async () => {
            flushTimer = null;
            if (cancelled || !changedIds.size) return;
            if (document.hidden) { hiddenSince = hiddenSince || Date.now(); return; }
            const ids = [...changedIds].slice(0, 50);
            ids.forEach(x => changedIds.delete(x));
            try {
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/messages/stats`, { params: { ids: ids.join(',') } });
                if (cancelled) return;
                const byId = res.data || {};
                setCampaigns(prev => prev.map(c => {
                    const s = byId[c.id];
                    if (!s) return c;
                    return {
                        ...c,
                        status: (s.status || c.status).toLowerCase(),
                        counts: { ...c.counts, ...pickCounts(s) }
                    };
                }));
            } catch (err) {
                console.error('Error refreshing campaigns:', err);
            }
            if (changedIds.size) flushTimer = setTimeout(flushChanged, 1000);
        };

        const onUpdate = (p) => {
            if (!p?.campaignId) return;
            changedIds.add(p.campaignId);
            if (!flushTimer) flushTimer = setTimeout(flushChanged, 400 + Math.random() * 800);
        };
        const onVisible = () => {
            if (document.hidden || !hiddenSince) return;
            hiddenSince = 0;
            changedIds.clear();
            fetchCampaigns(); // one full reload covers everything missed while hidden
        };
        // Socket came back after a drop: reload once (skip the connect that happens right at page load)
        const onReconnect = () => { if (lastFullAt && Date.now() - lastFullAt > 5000) fetchCampaigns(); };

        socket?.on('campaign_update', onUpdate);
        socket?.on('connect', onReconnect);
        document.addEventListener('visibilitychange', onVisible);
        fetchCampaigns();

        return () => {
            cancelled = true;
            clearTimeout(pollTimer);
            clearTimeout(flushTimer);
            socket?.off('campaign_update', onUpdate);
            socket?.off('connect', onReconnect);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [socket]);

    const getStatusColor = (status) => {
        switch (status) {
            case 'completed': return 'bg-green-500/10 text-green-500 border-green-500/20';
            case 'sending': // fallthrough
            case 'active': return 'bg-blue-500/10 text-blue-500 border-blue-500/20';
            case 'scheduled': // fallthrough
            case 'queued': return 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20';
            case 'failed': return 'bg-red-500/10 text-red-500 border-red-500/20';
            default: return 'bg-gray-500/10 text-gray-500 border-gray-500/20';
        }
    };

    const getStatusIcon = (status) => {
        switch (status) {
            case 'completed': return <CheckCircle2 className="w-4 h-4" />;
            case 'sending': // fallthrough
            case 'active': return <Loader2 className="w-4 h-4 animate-spin" />;
            case 'scheduled': // fallthrough
            case 'queued': return <Clock className="w-4 h-4" />;
            case 'failed': return <AlertCircle className="w-4 h-4" />;
            default: return null;
        }
    };

    const formatDate = (dateString) => fmtDateTime(dateString);

    const filteredCampaigns = campaigns.filter(c => {
        const matchesStatus = filterStatus === 'all' || c.status === filterStatus;
        const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            c.template.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesStatus && matchesSearch;
    });

    return (
        <div className="flex flex-col h-full bg-background-light dark:bg-background-dark text-slate-900 dark:text-white font-display transition-colors duration-300 overflow-hidden fade-in">
            {/* Desktop Header */}
            <header className="hidden md:flex items-center justify-between border-b border-slate-200 dark:border-surface-dark px-4 md:px-6 py-4 bg-white dark:bg-background-dark shrink-0 transition-colors duration-300">
                <div className="flex items-center w-full max-w-md">
                    {/* Search Bar */}
                    <div className="flex items-center rounded-lg bg-slate-100 dark:bg-surface-dark h-10 w-full px-3 border border-transparent focus-within:border-primary transition-colors">
                        <Search className="w-5 h-5 text-slate-400 dark:text-text-secondary" />
                        <input
                            type="text"
                            placeholder="Search broadcasts..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full bg-transparent border-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-text-secondary text-sm focus:outline-none ml-2"
                        />
                    </div>
                </div>

                <div className="flex items-center gap-4">
                    <TrialBanner />
                    <ThemeToggle />
                    <NotificationBell />
                    <UserDropdown />
                </div>
            </header>

            {/* Mobile Header / Search */}
            <div className="md:hidden px-4 pt-4 pb-2 bg-white dark:bg-background-dark shrink-0">
                <div className="flex items-center gap-3 w-full">
                    <div className="flex items-center rounded-lg bg-slate-100 dark:bg-surface-dark h-10 w-full px-3 border border-transparent focus-within:border-primary transition-colors">
                        <Search className="w-5 h-5 text-slate-400 dark:text-text-secondary" />
                        <input
                            type="text"
                            placeholder="Search broadcasts..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full bg-transparent border-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-text-secondary text-sm focus:outline-none ml-2"
                        />
                    </div>
                </div>
            </div>

            {/* Filters & Actions */}
            <div className="px-4 md:px-6 py-4 border-b border-slate-200 dark:border-surface-dark flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shrink-0 bg-white/95 dark:bg-background-dark/95 backdrop-blur-sm z-10 transition-colors duration-300">
                <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto w-full sm:w-auto custom-scrollbar pb-2 sm:pb-0">
                    <h2 className="hidden sm:block text-xl font-bold text-slate-900 dark:text-white shrink-0">Broadcast History</h2>
                    <div className="flex bg-slate-100 dark:bg-surface-dark rounded-lg p-1 border border-slate-200 dark:border-white/5 transition-colors duration-300 shrink-0">
                        {['all', 'active', 'scheduled', 'completed', 'failed'].map((status) => (
                            <button
                                key={status}
                                onClick={() => setFilterStatus(status)}
                                className={`px-4 py-1.5 text-xs font-medium rounded-md capitalize transition-all ${filterStatus === status
                                    ? 'bg-white dark:bg-background-dark text-slate-900 dark:text-white shadow-sm'
                                    : 'text-slate-500 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white'
                                    }`}
                            >
                                {status}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="w-full sm:w-auto">
                    <Link
                        to="/campaigns"
                        className="w-full justify-center sm:w-auto px-4 py-2.5 sm:py-2 text-sm font-bold text-white bg-primary rounded-lg shadow-lg shadow-blue-500/20 hover:bg-blue-600 transition-colors flex items-center gap-2 shrink-0"
                    >
                        <Plus className="w-4 h-4" />
                        New Broadcast
                    </Link>
                </div>
            </div>

            {/* Main Content List */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-4 md:p-6 scroll-smooth">
                {loading ? (
                    <div className="grid grid-cols-1 gap-4">
                        {[...Array(5)].map((_, i) => (
                            <div key={i} className="block bg-white dark:bg-surface-dark rounded-xl border border-slate-200 dark:border-white/5 p-5">
                                <div className="flex flex-col md:flex-row items-center gap-6 animate-pulse">
                                    <div className="w-24 h-6 bg-slate-200 dark:bg-white/10 rounded-full shrink-0"></div>
                                    <div className="flex-1 w-full flex flex-col items-center md:items-start gap-2">
                                        <div className="w-48 h-5 bg-slate-200 dark:bg-white/10 rounded"></div>
                                        <div className="w-32 h-3 bg-slate-200 dark:bg-white/10 rounded mt-1"></div>
                                    </div>
                                    <div className="flex items-center justify-between sm:justify-around md:justify-center gap-2 sm:gap-6 w-full md:w-auto border-t md:border-t-0 md:border-l border-slate-200 dark:border-white/5 pt-4 md:pt-0 md:pl-6">
                                        {[...Array(4)].map((_, j) => (
                                            <div key={j} className="flex flex-col items-center gap-1.5 min-w-[60px]">
                                                <div className="w-6 h-6 bg-slate-200 dark:bg-white/10 rounded"></div>
                                                <div className="w-12 h-2 bg-slate-200 dark:bg-white/10 rounded mt-1"></div>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="hidden md:flex items-center justify-end w-20">
                                        <div className="w-8 h-8 bg-slate-200 dark:bg-white/10 rounded-lg"></div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : filteredCampaigns.length > 0 ? (
                    <div className="grid grid-cols-1 gap-4">
                        {filteredCampaigns.map((campaign) => (
                            <Link
                                to={`/campaign-details/${campaign.id}`}
                                key={campaign.id}
                                className="block group bg-white dark:bg-surface-dark rounded-xl border border-slate-200 dark:border-white/5 p-5 hover:border-primary/50 dark:hover:border-white/10 transition-all hover:shadow-md dark:hover:bg-surface-dark/80"
                            >
                                <div className="flex flex-col md:flex-row items-center gap-6">
                                    {/* Icon & Status */}
                                    <div className="flex items-center justify-between w-full md:w-auto md:flex-col md:items-start md:gap-3 shrink-0 min-w-[120px] max-w-full">
                                        <div className={`flex items-center gap-2 px-2.5 py-1 rounded-full border text-xs font-medium capitalize ${getStatusColor(campaign.status)}`}>
                                            {getStatusIcon(campaign.status)}
                                            {campaign.status}
                                        </div>
                                        <span className="text-xs text-slate-500 dark:text-text-secondary md:hidden">{formatDate(campaign.date)}</span>
                                    </div>

                                    {/* Campaign Info */}
                                    <div className="flex-1 w-full text-center md:text-left">
                                        <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1 group-hover:text-primary transition-colors cursor-pointer">{campaign.name}</h3>
                                        <div className="flex flex-col md:flex-row items-center justify-center md:justify-start gap-1 md:gap-4 text-xs text-slate-500 dark:text-text-secondary mt-1">
                                            {campaign.scheduledFor ? (
                                                <span className="hidden md:flex items-center gap-1.5 text-yellow-600 dark:text-yellow-500">
                                                    <Calendar className="w-3.5 h-3.5" />
                                                    Scheduled: {formatDate(campaign.scheduledFor)}
                                                </span>
                                            ) : (
                                                <span className="hidden md:flex items-center gap-1.5">
                                                    <Clock className="w-3.5 h-3.5" />
                                                    {formatDate(campaign.date)}
                                                </span>
                                            )}
                                            <span className="hidden md:block w-1 h-1 rounded-full bg-slate-300 dark:bg-white/20"></span>
                                            <span className="flex items-center gap-1.5 w-full md:w-auto justify-center md:justify-start">
                                                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                                                <span className="truncate max-w-[200px] md:max-w-none">Template: <span className="text-slate-700 dark:text-white font-medium">{campaign.template}</span></span>
                                            </span>
                                        </div>
                                    </div>

                                    {/* Stats: same numbers and words as the broadcast page header */}
                                    {(() => {
                                        const b = campaignBreakdown(campaign.counts);
                                        const stat = (label, value, Icon, iconCls, valueCls, hint) => (
                                            <div className="flex flex-col items-center gap-0.5 min-w-[60px]" title={hint}>
                                                <div className="flex items-center gap-1.5">
                                                    <Icon className={`w-4 h-4 ${iconCls}`} />
                                                    <span className={`text-lg font-bold ${valueCls}`}>{value}</span>
                                                </div>
                                                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-text-secondary font-medium">{label}</span>
                                            </div>
                                        );
                                        return (
                                            <div className="flex items-center justify-between sm:justify-around md:justify-center gap-2 sm:gap-6 w-full md:w-auto border-t md:border-t-0 md:border-l border-slate-200 dark:border-white/5 pt-4 md:pt-0 md:pl-6">
                                                {stat('Recipients', b.total, User, 'text-gray-500', 'text-slate-900 dark:text-white', 'Contacts this broadcast was sent to')}
                                                {stat('Delivered', b.delivered, CheckCheck, 'text-gray-500', 'text-slate-900 dark:text-white', 'Delivered to the phone (includes read)')}
                                                {stat('Read', b.read, CheckCheck, 'text-blue-500', 'text-blue-500 dark:text-blue-400', 'Delivered and opened')}
                                                {stat('Failed', b.failed, X, 'text-red-500', 'text-red-500', 'Rejected by WhatsApp')}
                                            </div>
                                        );
                                    })()}

                                    {/* Action */}
                                    <div className="hidden md:flex items-center justify-end w-20">
                                        <button className="p-2 text-slate-400 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg transition-colors">
                                            <ArrowRight className="w-5 h-5" />
                                        </button>
                                    </div>
                                </div>

                                {/* Recipients outside Delivered / Failed, so the card still adds up to Recipients */}
                                {(() => {
                                    const b = campaignBreakdown(campaign.counts);
                                    const chips = [
                                        b.retrying > 0 && { key: 'r', cls: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20', text: `${b.retrying} retry scheduled`, hint: "WhatsApp's marketing message limit for these people was reached; they will be sent again automatically" },
                                        b.awaiting > 0 && { key: 'a', cls: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20', text: `${b.awaiting} awaiting delivery`, hint: 'Accepted by WhatsApp, waiting for the phone to receive it' },
                                        b.notSent > 0 && { key: 'n', cls: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20', text: `${b.notSent} ${b.notSentLabel.toLowerCase()}`, hint: b.notSentLabel === 'Queued' ? 'Not sent yet' : 'Never sent: plan message limit reached, or contact removed before sending' }
                                    ].filter(Boolean);
                                    if (!chips.length) return null;
                                    return (
                                        <div className="mt-3 pt-3 border-t border-slate-200 dark:border-white/5 flex flex-wrap items-center gap-2 text-xs">
                                            {chips.map(c => <span key={c.key} title={c.hint} className={`px-2 py-0.5 rounded-full border font-medium ${c.cls}`}>{c.text}</span>)}
                                        </div>
                                    );
                                })()}

                                {/* Error Details */}
                                {campaign.failed > 0 && campaign.error && (
                                    <div className="mt-3 pt-3 border-t border-slate-200 dark:border-white/5 text-xs text-red-500 dark:text-red-400 flex items-start gap-2">
                                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                        <span>Error: {campaign.error}</span>
                                    </div>
                                )}
                            </Link>
                        ))}
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center h-full text-center p-4 md:p-8 border-2 border-dashed border-slate-200 dark:border-white/5 rounded-2xl bg-slate-50 dark:bg-surface-dark/30">
                        <div className="bg-primary/10 p-4 rounded-full mb-4">
                            <MessageSquare className="w-8 h-8 text-primary" />
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">No broadcasts found</h3>
                        <p className="text-slate-500 dark:text-text-secondary text-sm max-w-xs mb-6">You haven't created any broadcasts yet. Start your first one today!</p>
                        <Link
                            to="/campaigns"
                            className="px-4 md:px-6 py-2.5 text-sm font-bold text-white bg-primary rounded-lg hover:bg-blue-600 transition-colors inline-flex items-center gap-2"
                        >
                            <Plus className="w-4 h-4" />
                            Create Broadcast
                        </Link>
                    </div>
                )}
            </div>
        </div>
    );
}
