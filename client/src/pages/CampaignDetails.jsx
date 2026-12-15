import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { useSocket } from '../context/SocketContext';
import {
    CheckCircle2,
    ArrowLeft,
    Check,
    CheckCheck,
    X,
    Clock,
    Search,
    Filter,
    Download,
    MessageSquare,
    Loader2,
    Users,
    Calendar,
    AlertCircle,
    ChevronDown,
    Trash2,
    Tag,
    Tags,
    RefreshCcw
} from 'lucide-react';
import { 
    ComposedChart, Area, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
    BarChart, ReferenceLine
} from 'recharts';
import { formatDateTime, formatShortDate, formatTime, getDateConfig } from '../utils/dateFormat';
import { campaignBreakdown } from '../utils/campaignCounts';

// Recipients skipped because the plan's message limit was reached are logged as FAILED with this reason,
// but they were never sent, so they belong under "Not sent", not "Failed"
const isPlanLimitLog = (log) => /message limit/i.test(log.error || '');

// The buttons a recipient pressed, each once, in the order first pressed. With latestOnly: just the last one pressed
// (right for a Yes / No question; the default keeps every answer, right for "pick the cities you like")
const pressedNames = (log, latestOnly = false) => {
    const all = [...new Set((log.clickedButtons || []).map(c => c.button).filter(Boolean))];
    if (!all.length && log.clickedButton) all.push(log.clickedButton);
    if (!latestOnly) return all;
    const last = log.clickedButton || all[all.length - 1];
    return last ? [last] : [];
};


export default function CampaignDetails() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const teamPolicy = user?.teamPolicy || { inboxVisibility: 'see_all', phonePrivacy: 'visible' };
    const isSubMember = !!user?.parentUserId;
    const { showModal, showToast } = useUI();
    const [campaign, setCampaign] = useState(null);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [isFilterOpen, setIsFilterOpen] = useState(false);
    const [selectedLogs, setSelectedLogs] = useState([]);
    const [latestOnly, setLatestOnly] = useState(false); // button tabs: only each person's last answer
    const [visibleLines, setVisibleLines] = useState({
        delivered: true,
        read: true,
        clicked: true,
        failed: true
    });
    const { socket } = useSocket();
    
    // Calculate Chart Data
    const generateChartData = () => {
        if (!campaign) return { timeSeries: [], readDistribution: [], peakSummary: null };

        // ── Resolve all timestamps to ms ──────────────────────────────────────
        // Prefer the server's events for every recipient; the loaded log list is only one page.
        const logsWithTs = Array.isArray(campaign.chartEvents)
            ? campaign.chartEvents.map(([status, sec]) => ({ status, tsMs: sec * 1000 })).filter(e => !isNaN(e.tsMs))
            : (campaign.processedLogs || [])
            .map(log => {
                if (!log.timestamp) return null;
                const ts = typeof log.timestamp === 'string' && log.timestamp.includes('-')
                    ? new Date(log.timestamp).getTime()
                    : parseInt(log.timestamp) * 1000;
                return isNaN(ts) ? null : { ...log, tsMs: ts };
            })
            .filter(Boolean);

        if (logsWithTs.length === 0) return { timeSeries: [], readDistribution: [], peakSummary: null };

        // ── Adaptive bucket size: always target ~8 data points ───────────────
        // Span = first activity → last activity (covers retries automatically)
        const TARGET_POINTS = 8;
        const allTs = logsWithTs.map(l => l.tsMs);
        const spanMs = Math.max(Math.max(...allTs) - Math.min(...allTs), 60 * 1000); // min 1min span

        // Raw bucket size in ms, rounded up to a clean human-readable interval
        const rawBucketMs = spanMs / TARGET_POINTS;
        const INTERVALS_MS = [
            5 * 60 * 1000,    //  5 min
            10 * 60 * 1000,   // 10 min
            15 * 60 * 1000,   // 15 min
            30 * 60 * 1000,   // 30 min
            60 * 60 * 1000,   //  1 hour
            2 * 3600 * 1000,  //  2 hours
            3 * 3600 * 1000,  //  3 hours
            4 * 3600 * 1000,  //  4 hours
            6 * 3600 * 1000,  //  6 hours
            12 * 3600 * 1000, // 12 hours
            24 * 3600 * 1000, //  1 day
        ];
        const bucketMs = INTERVALS_MS.find(i => i >= rawBucketMs) || INTERVALS_MS[INTERVALS_MS.length - 1];

        // ── Format label for bucket start time based on bucket size ──────────
        const formatLabel = (tsMs) => {
            const d = new Date(tsMs);
            if (bucketMs >= 24 * 3600 * 1000) {
                // daily: "Sep 23"
                return formatShortDate(d);
            } else if (bucketMs >= 3600 * 1000) {
                // hourly+: "23 Sep 10:00 AM"
                return `${formatShortDate(d)} ${formatTime(d)}`;
            } else {
                // sub-hour: "10:15 AM"
                return formatTime(d);
            }
        };

        // ── 1. Group into adaptive buckets ────────────────────────────────────
        const timeseriesMap = new Map();
        logsWithTs.forEach(log => {
            const bucketStart = Math.floor(log.tsMs / bucketMs) * bucketMs;
            const label = formatLabel(bucketStart);
            if (!timeseriesMap.has(bucketStart)) {
                timeseriesMap.set(bucketStart, { timeLabel: label, delivered: 0, read: 0, clicked: 0, failed: 0, sortKey: bucketStart });
            }
            const bucket = timeseriesMap.get(bucketStart);
            if (log.status === 'DELIVERED') bucket.delivered++;
            if (['READ', 'CLICKED'].includes(log.status)) { bucket.read++; bucket.delivered++; }
            if (log.status === 'CLICKED') bucket.clicked++;
            if (log.status === 'FAILED') bucket.failed++;
        });

        // ── Sort + cumulate ───────────────────────────────────────────────────
        const sorted = Array.from(timeseriesMap.values()).sort((a, b) => a.sortKey - b.sortKey);
        let cumDel = 0, cumRead = 0, cumClick = 0, cumFail = 0;
        const timeSeries = sorted.map(bucket => {
            cumDel   += bucket.delivered;
            cumRead  += bucket.read;
            cumClick += bucket.clicked;
            cumFail  += bucket.failed;
            const denominator = cumDel + cumFail;
            const readRate = denominator > 0 ? parseFloat(((cumRead / denominator) * 100).toFixed(1)) : 0;
            return { timeLabel: bucket.timeLabel, delivered: cumDel, read: cumRead, clicked: cumClick, failed: cumFail, readRate };
        });

        // ── 2. Read Distribution by hour-of-day ───────────────────────────────
        const readHoursMap = new Map();
        let totalReads = 0;
        let peakHour = null;
        let peakCount = -1;

        logsWithTs.forEach(log => {
            if (['READ', 'CLICKED'].includes(log.status)) {
                const d = new Date(log.tsMs);
                const hour = d.getHours();
                const hourLabel = `${hour === 0 ? 12 : hour > 12 ? hour - 12 : hour} ${hour >= 12 ? 'PM' : 'AM'}`;
                if (!readHoursMap.has(hourLabel)) readHoursMap.set(hourLabel, { hourLabel, count: 0, sortKey: hour });
                readHoursMap.get(hourLabel).count++;
                totalReads++;
            }
        });

        const readDistribution = Array.from(readHoursMap.values()).sort((a, b) => a.sortKey - b.sortKey);
        readDistribution.forEach(item => {
            if (item.count > peakCount) { peakCount = item.count; peakHour = item.hourLabel; }
        });

        let peakSummary = null;
        if (peakHour) {
            const percentage = totalReads > 0 ? Math.round((peakCount / totalReads) * 100) : 0;
            peakSummary = `Peak read activity at ${peakHour} — ${peakCount} reads (${percentage}% of all reads).`;
        } else {
            peakSummary = 'Not enough read data to determine peak time.';
        }

        return { timeSeries, readDistribution, peakSummary };
    };


    const renderName = (name, phone) => {

        const isActuallyPhone = !name || name === phone || /^\d+$/.test(name.replace(/\D/g, ''));
        if (isActuallyPhone && isSubMember) {
            if (teamPolicy.phonePrivacy === 'blurred') return <span className="blur-sm select-none">{phone || name}</span>;
            if (teamPolicy.phonePrivacy === 'masked') return `****${(phone || name)?.slice(-4)}`;
        }
        return name || phone;
    };

    // ── Live data ─────────────────────────────────────────────────────────────
    // 1. Full load once (GET /api/messages/:id).
    // 2. The server pushes "campaign_update" (at most one per broadcast every 3s) when any message of
    //    this broadcast changes; we then fetch only what changed (GET /api/messages/:id/live?since=).
    // 3. Fallback poll in case the socket is down: 10s while sending, 60s for 3 days after, then stop.
    //    Nothing is fetched while the tab is hidden; one refresh runs when it becomes visible again.
    useEffect(() => {
        let cancelled = false;
        let since = 0;                 // server time of the last load; the next live call asks for changes after it
        const chart = new Map();       // key -> [STATUS, unix seconds] for every recipient with a charted status
        let logsById = new Map();      // recipient rows currently shown
        let createdAtMs = 0;
        let status = '';
        let inFlight = false;
        let again = false;             // another refresh was asked for while one was running
        let dirty = false;             // a refresh was skipped because the tab was hidden
        let debounceTimer = null;
        let pollTimer = null;

        const normalizeLog = (l, fallbackTs) => ({
            ...l,
            status: (l.status || '').toUpperCase(),
            // Use metaTimestamp from Meta (reliable), fallback to updatedAt
            timestamp: l.metaTimestamp || l.updatedAt || fallbackTs
        });

        const isSending = () => ['sending', 'active', 'queued', 'scheduled'].includes(status);

        // Counts come from the server (all recipients, same definitions as Dashboard/Reports).
        // The log list itself is paginated, so counting it here was wrong above 1,000 recipients.
        // Every recipient is in exactly one tab, so the tabs add up to "All Recipients" (the contacts
        // targeted when the broadcast was created). Same breakdown as the Broadcast History card.
        const buildStats = (msg) => ({
            ...campaignBreakdown(msg),
            clicked: msg.clickedCount ?? 0
        });

        const sortedLogs = () => [...logsById.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        const loadFull = async () => {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/messages/${id}`);
            if (cancelled) return;
            const msg = res.data;
            since = msg.serverTime || Date.now();
            createdAtMs = new Date(msg.createdAt).getTime() || Date.now();
            status = (msg.status || '').toLowerCase();
            chart.clear();
            (msg.chartEvents || []).forEach(([st, sec, key], i) => chart.set(key || `i${i}`, [st, sec]));
            logsById = new Map((msg.logs || []).map(l => [l.id, normalizeLog(l, msg.createdAt)]));
            const logs = sortedLogs();
            setCampaign({ ...msg, chartEvents: [...chart.values()], processedLogs: logs, stats: buildStats(msg) });
        };

        const loadChanges = async () => {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/messages/${id}/live`, { params: { since } });
            if (cancelled) return;
            const d = res.data;
            if (d.reload) return loadFull(); // too much changed at once (e.g. mass sending)
            since = d.serverTime;
            status = (d.status || '').toLowerCase();
            (d.chart || []).forEach(([st, sec, key]) => { if (st) chart.set(key, [st, sec]); else chart.delete(key); });
            // A message sent again after a frequency-cap failure is a new row; the old attempt comes as RETRIED and is dropped
            (d.logs || []).forEach(l => { if (String(l.status).toUpperCase() === 'RETRIED') logsById.delete(l.id); else logsById.set(l.id, normalizeLog(l, l.createdAt)); });
            const changedLogs = (d.logs || []).length > 0;
            setCampaign(prev => {
                if (!prev) return prev;
                const logs = changedLogs ? sortedLogs() : prev.processedLogs;
                const { chart: _c, logs: _l, serverTime: _s, ...counts } = d;
                const merged = { ...prev, ...counts, chartEvents: [...chart.values()], processedLogs: logs };
                return { ...merged, stats: buildStats(merged) };
            });
        };

        const refresh = async () => {
            if (cancelled) return;
            if (document.hidden && since) { dirty = true; return; } // the first load always runs
            if (inFlight) { again = true; return; }
            inFlight = true;
            try {
                await (since ? loadChanges() : loadFull());
            } catch (err) {
                console.error('Error fetching campaign details:', err);
            } finally {
                inFlight = false;
                setLoading(false);
                schedulePoll();
                if (again) { again = false; requestRefresh(); }
            }
        };

        // Many viewers get the same event at the same moment: spread their requests over ~1s
        const requestRefresh = () => {
            if (debounceTimer) return;
            debounceTimer = setTimeout(() => { debounceTimer = null; refresh(); }, 400 + Math.random() * 800);
        };

        const schedulePoll = () => {
            clearTimeout(pollTimer);
            if (cancelled) return;
            const ageMs = Date.now() - createdAtMs;
            let wait = null;
            if (isSending()) wait = 10000;
            else if (ageMs < 3 * 24 * 3600 * 1000) wait = 60000;
            if (wait) pollTimer = setTimeout(refresh, wait);
        };

        const onUpdate = (p) => { if (p?.campaignId === id) requestRefresh(); };
        const onVisible = () => { if (!document.hidden && dirty) { dirty = false; requestRefresh(); } };
        const onReconnect = () => { if (since) requestRefresh(); }; // catch up on anything missed while disconnected

        socket?.on('campaign_update', onUpdate);
        socket?.on('connect', onReconnect);
        document.addEventListener('visibilitychange', onVisible);
        refresh();

        return () => {
            cancelled = true;
            clearTimeout(debounceTimer);
            clearTimeout(pollTimer);
            socket?.off('campaign_update', onUpdate);
            socket?.off('connect', onReconnect);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [id, socket]);

    const getStatusIcon = (status) => {
        switch (status) {
            case 'CLICKED': return <CheckCheck className="w-4 h-4 text-purple-500" />;
            case 'READ': return <CheckCheck className="w-4 h-4 text-blue-500" />;
            case 'DELIVERED': return <CheckCheck className="w-4 h-4 text-gray-400" />;
            case 'SENT': return <Check className="w-4 h-4 text-gray-400" />;
            case 'FAILED': return <X className="w-4 h-4 text-red-500" />;
            case 'RETRY_PENDING': return <RefreshCcw className="w-4 h-4 text-amber-500 animate-spin" style={{ animationDuration: '3s' }} />;
            default: return <Clock className="w-4 h-4 text-yellow-500" />;
        }
    };

    const getStatusBadge = (status) => {
        const styles = {
            CLICKED: "bg-purple-500/10 text-purple-500 border-purple-500/20",
            READ: "bg-blue-500/10 text-blue-500 border-blue-500/20",
            DELIVERED: "bg-green-500/10 text-green-500 border-green-500/20",
            SENT: "bg-gray-500/10 text-gray-500 border-gray-500/20",
            FAILED: "bg-red-500/10 text-red-500 border-red-500/20",
            PENDING: "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
            RETRY_PENDING: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
            COMPLETED: "bg-green-500/10 text-green-500 border-green-500/20"
        };
        return styles[status] || styles[status.toUpperCase()] || styles.PENDING;
    };

    if (loading) return (
        <div className="flex h-full items-center justify-center bg-background-dark">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
    );

    if (!campaign) return (
        <div className="flex flex-col h-full items-center justify-center bg-background-dark text-white gap-4">
            <AlertCircle className="w-12 h-12 text-red-500" />
            <h2 className="text-xl font-bold">Campaign Not Found</h2>
            <Link to="/campaign-list" className="text-primary hover:underline">Return to Campaigns</Link>
        </div>
    );

    // Initial "Sent" is total - failed, conceptually for "Success Rate"
    // But sticking to raw counters for clarity
    const filteredLogs = campaign.processedLogs.filter(log => {
        const matchesSearch = (log.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            (log.phone || '').includes(searchTerm);
        let matchesStatus = false;
        if (statusFilter === 'all') matchesStatus = true;
        else if (statusFilter.startsWith('btn_')) matchesStatus = log.status === 'CLICKED' && pressedNames(log, latestOnly).includes(statusFilter.substring(4));
        else if (statusFilter === 'CLICKED_OTHER') matchesStatus = log.status === 'CLICKED' && pressedNames(log).length === 0; // clicks saved without the button's name
        // Hierarchical matching: DELIVERED includes READ & CLICKED; READ includes CLICKED
        else if (statusFilter === 'DELIVERED') matchesStatus = log.status === 'DELIVERED';
        else if (statusFilter === 'READ') matchesStatus = ['READ', 'CLICKED'].includes(log.status);
        else if (statusFilter === 'FAILED') matchesStatus = log.status === 'FAILED' && !isPlanLimitLog(log);
        else if (statusFilter === 'NOT_SENT') matchesStatus = log.status === 'FAILED' && isPlanLimitLog(log);
        else matchesStatus = log.status === statusFilter;
        return matchesSearch && matchesStatus;
    });

    // True when someone pressed more than one different button: only then does the switch matter
    const multiPress = campaign.processedLogs.some(l => l.status === 'CLICKED' && pressedNames(l).length > 1);

    const getTabsConfigs = () => {
        const st = campaign.stats;
        // One tab per group; together they add up to All Recipients
        const baseTabs = [
            { id: 'all', label: 'All Recipients', icon: Users, count: st.total, color: 'text-slate-600', hint: 'Contacts this broadcast was sent to' },
            { id: 'READ', label: 'Read', icon: CheckCheck, count: st.read, color: 'text-blue-500', hint: 'Delivered and opened' },
            { id: 'DELIVERED', label: 'Delivered, unread', icon: CheckCheck, count: st.unread, color: 'text-green-500', hint: 'Delivered, not opened yet' },
            ...(st.awaiting > 0 ? [{ id: 'SENT', label: 'Awaiting delivery', icon: Check, count: st.awaiting, color: 'text-slate-500', hint: 'Accepted by WhatsApp, waiting for the phone to receive it' }] : []),
            { id: 'FAILED', label: 'Failed', icon: X, count: st.failed, color: 'text-red-500', hint: 'Rejected by WhatsApp' },
            ...(st.retrying > 0 ? [{ id: 'RETRY_PENDING', label: 'Retry scheduled', icon: RefreshCcw, count: st.retrying, color: 'text-amber-500', hint: "WhatsApp's marketing message limit for this person was reached; it will be sent again automatically" }] : []),
            ...(st.notSent > 0 ? [{ id: 'NOT_SENT', label: st.notSentLabel, icon: Clock, count: st.notSent, color: 'text-slate-500', hint: st.notSentLabel === 'Queued' ? 'Not sent yet' : 'Never sent: plan message limit reached, or contact removed before sending' }] : [])
        ];

        // Compute unique clicked buttons
        const buttonCounts = {};
        let totalClicks = 0;
        campaign.processedLogs.forEach(l => {
            if (l.status === 'CLICKED') {
                totalClicks++;
                // each person counts once per button, however many times they pressed it
                for (const name of pressedNames(l, latestOnly)) buttonCounts[name] = (buttonCounts[name] || 0) + 1;
            }
        });

        // One tab per button that was pressed, right after Read, so each count reads as an answer
        // ("Yes" 12, "No" 3). Clicks saved without the button's name get one "Other" tab; "All clicked"
        // appears only when there are two or more of these tabs (with one it would be the same list).
        const unnamedClicks = campaign.processedLogs.filter(l => l.status === 'CLICKED' && pressedNames(l).length === 0).length;
        const clickTabs = Object.entries(buttonCounts).map(([btnName, count]) => ({
            id: `btn_${btnName}`,
            label: `👆 ${btnName}`,
            icon: Tag,
            count: count,
            color: 'text-purple-600 dark:text-purple-400',
            hint: `People who pressed "${btnName}"`,
            isDynamic: true
        }));
        if (unnamedClicks > 0) {
            clickTabs.push({ id: 'CLICKED_OTHER', label: '👆 Other', icon: Tag, count: unnamedClicks, color: 'text-purple-600 dark:text-purple-400', hint: 'Pressed a button, but which one was not saved', isDynamic: true });
        }
        if (clickTabs.length >= 2) {
            clickTabs.unshift({ id: 'CLICKED', label: 'All clicked', icon: Tags, count: totalClicks, color: 'text-purple-500', hint: 'Everyone who pressed any button', isDynamic: true });
        }
        baseTabs.splice(2, 0, ...clickTabs);

        return baseTabs;
    };

    const { timeSeries, readDistribution, peakSummary } = generateChartData();
    const enableCharts = timeSeries.length > 0;
    
    const toggleLine = (dataKey) => {
        setVisibleLines(prev => ({ ...prev, [dataKey]: !prev[dataKey] }));
    };

    const renderChartLegend = (props) => {
        const { payload } = props;
        return (
            <div className="flex justify-center gap-6 mt-2">
                {payload.map((entry, index) => (
                    <div 
                        key={`item-${index}`} 
                        className={`flex items-center gap-2 cursor-pointer transition-opacity duration-200 hover:opacity-80 ${visibleLines[entry.dataKey] ? 'opacity-100' : 'opacity-40 grayscale'} cursor-pointer`}
                        onClick={() => toggleLine(entry.dataKey)}
                    >
                        <div className="w-3 h-3 rounded-full shadow-sm" style={{ backgroundColor: entry.color }} />
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-300 capitalize">{entry.value}</span>
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div className="flex flex-col h-full bg-background-light dark:bg-background-dark text-slate-900 dark:text-white font-display overflow-y-auto transition-colors duration-300">
            {/* Header */}
            <div className="px-4 md:px-8 py-6 border-b border-slate-200 dark:border-surface-dark bg-white/90 dark:bg-background-dark/90 sticky top-0 z-10 backdrop-blur-md transition-colors duration-300">
                <div className="flex items-center gap-4 mb-4">
                    <Link to="/campaign-list" className="p-2 -ml-2 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-slate-500 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white transition-colors">
                        <ArrowLeft className="w-5 h-5" />
                    </Link>
                    <div className="flex-1">
                        <div className="flex items-center gap-3">
                            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                                {campaign.campaignName || (campaign.Template?.name ? `${campaign.Template.name} Campaign` : 'Campaign Details')}
                            </h1>
                            <span className={`text-xs px-2.5 py-0.5 rounded-full border font-medium uppercase tracking-wide ${getStatusBadge(campaign.status)}`}>
                                {campaign.status}
                            </span>
                            {campaign.stats.retrying > 0 && (
                                <span className="flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full border font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20" title="WhatsApp's marketing message limit for these people was reached; they will be sent again automatically">
                                    <RefreshCcw className="w-3 h-3" />
                                    {campaign.stats.retrying} {campaign.stats.retrying === 1 ? 'retry' : 'retries'} scheduled
                                </span>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-4 mt-1 text-sm text-slate-500 dark:text-text-secondary">
                            {campaign.scheduledFor && campaign.status === 'SCHEDULED' ? (
                                <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-500 font-bold bg-amber-50 dark:bg-amber-900/10 px-2.5 py-0.5 rounded-lg border border-amber-200 dark:border-amber-800/30">
                                    <Calendar className="w-4 h-4" />
                                    Scheduled for {formatDateTime(campaign.scheduledFor)}
                                </span>
                            ) : (
                                <span className="flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors">
                                    <Calendar className="w-4 h-4" />
                                    {formatDateTime(campaign.createdAt)}
                                </span>
                            )}
                            <span className="flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors">
                                <Users className="w-4 h-4" />
                                {campaign.stats.total} Recipients
                            </span>
                            {/* Same numbers, same words as the Broadcast History card */}
                            <span className="flex items-center gap-1.5">
                                <CheckCheck className="w-4 h-4 text-green-500" />{campaign.stats.delivered} Delivered
                            </span>
                            <span className="flex items-center gap-1.5">
                                <CheckCheck className="w-4 h-4 text-blue-500" />{campaign.stats.read} Read
                            </span>
                            <span className="flex items-center gap-1.5">
                                <X className="w-4 h-4 text-red-500" />{campaign.stats.failed} Failed
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Insights Dashboard */}
            <div className="px-4 md:px-8 mt-6 shrink-0">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Main Engagement Graph */}
                    <div className="lg:col-span-2 bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl p-4 md:p-6 shadow-sm flex flex-col">
                        <div className="flex items-center justify-between mb-1">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Engagement Over Time</h3>
                            <span className="text-[10px] font-semibold text-blue-500 bg-blue-50 dark:bg-blue-900/20 px-2 py-0.5 rounded-full border border-blue-100 dark:border-blue-900/30">Read Rate % →</span>
                        </div>
                        <p className="text-[10px] text-slate-400 mb-3">Cumulative delivery progress &amp; read-rate % over time</p>
                        {enableCharts ? (
                            <div className="h-64 w-full mt-1">
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={timeSeries} margin={{ top: 5, right: 28, left: 0, bottom: 5 }}>
                                        <defs>
                                            <linearGradient id="gradDelivered" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#22c55e" stopOpacity={0.18} />
                                                <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                                            </linearGradient>
                                            <linearGradient id="gradFailed" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#ef4444" stopOpacity={0.18} />
                                                <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.15} />
                                        <XAxis dataKey="timeLabel" tick={{ fontSize: 9 }} axisLine={false} tickLine={false} tickMargin={8} stroke="#64748b" />
                                        {/* Left axis — message counts */}
                                        <YAxis yAxisId="left" tick={{ fontSize: 9 }} axisLine={false} tickLine={false} tickMargin={8} stroke="#64748b" width={36} />
                                        {/* Right axis — read rate % */}
                                        <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9, fill: '#3b82f6' }} axisLine={false} tickLine={false} tickMargin={8} stroke="#3b82f6" width={32} unit="%" domain={[0, 100]} />
                                        <Tooltip
                                            contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.15)', fontSize: '11px' }}
                                            labelStyle={{ fontWeight: 'bold', color: '#64748b', marginBottom: '6px' }}
                                            formatter={(value, name) => {
                                                if (name === 'Read Rate') return [`${value}%`, name];
                                                return [value, name];
                                            }}
                                        />
                                        <Legend content={renderChartLegend} />

                                        {/* Delivered — stacked area bars for volume context */}
                                        {visibleLines.delivered && (
                                            <Area yAxisId="left" type="monotone" dataKey="delivered" name="Delivered" stroke="#22c55e" strokeWidth={2} fill="url(#gradDelivered)" animationDuration={1200} dot={false} activeDot={{ r: 5, strokeWidth: 0 }} />
                                        )}
                                        {/* Failed — subtle red area */}
                                        {visibleLines.failed && (
                                            <Area yAxisId="left" type="monotone" dataKey="failed" name="Failed" stroke="#ef4444" strokeWidth={2} fill="url(#gradFailed)" animationDuration={1200} dot={false} activeDot={{ r: 5, strokeWidth: 0 }} />
                                        )}
                                        {/* Read count — solid line on left axis */}
                                        {visibleLines.read && (
                                            <Line yAxisId="left" type="monotone" dataKey="read" name="Read" stroke="#60a5fa" strokeWidth={2.5} dot={false} animationDuration={1200} activeDot={{ r: 6, fill: '#3b82f6', strokeWidth: 0 }} strokeDasharray="0" />
                                        )}
                                        {/* Read Rate % — prominent glowing line on right axis */}
                                        {visibleLines.read && (
                                            <Line yAxisId="right" type="monotone" dataKey="readRate" name="Read Rate" stroke="#3b82f6" strokeWidth={3} dot={false} animationDuration={1400} activeDot={{ r: 7, fill: '#3b82f6', stroke: '#bfdbfe', strokeWidth: 3 }} />
                                        )}
                                        {/* Clicked — purple line */}
                                        {visibleLines.clicked && campaign.stats?.clicked > 0 && (
                                            <Line yAxisId="left" type="monotone" dataKey="clicked" name="Clicked" stroke="#a855f7" strokeWidth={2.5} dot={false} animationDuration={1200} activeDot={{ r: 5, fill: '#a855f7', strokeWidth: 0 }} />
                                        )}
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                        ) : (
                            <div className="h-64 w-full flex flex-col items-center justify-center text-slate-400 opacity-50">
                                <Clock className="w-10 h-10 mb-2" />
                                <span className="text-sm">Awaiting engagement data...</span>
                            </div>
                        )}
                    </div>

                    {/* Peak Read Times & Health */}
                    <div className="flex flex-col gap-6">
                        {/* Peak Time Graph */}
                        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl p-4 md:p-6 shadow-sm flex-1 flex flex-col">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2 flex items-center justify-between">
                                Peak Read Times
                                <Clock className="w-4 h-4 text-primary" />
                            </h3>
                            {readDistribution.length > 0 ? (
                                <>
                                    <div className="h-28 w-full mt-2 -ml-2">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={readDistribution} margin={{top: 5, right: 5, left: -25, bottom: 0}}>
                                                <XAxis dataKey="hourLabel" tick={{fontSize: 9}} axisLine={false} tickLine={false} stroke="#64748b" />
                                                <YAxis tick={{fontSize: 9}} axisLine={false} tickLine={false} stroke="#64748b" />
                                                <Tooltip 
                                                    cursor={{fill: 'rgba(59, 130, 246, 0.1)'}} 
                                                    contentStyle={{ borderRadius: '8px', border: 'none', padding: '8px' }}
                                                />
                                                <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Reads" />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                    <div className="mt-3 bg-blue-50 dark:bg-blue-900/10 rounded-xl p-3 border border-blue-100 dark:border-blue-900/20">
                                        <p className="text-xs text-blue-800 dark:text-blue-300 leading-relaxed font-medium">
                                            {peakSummary}
                                        </p>
                                    </div>
                                </>
                            ) : (
                                <div className="flex-1 flex flex-col items-center justify-center text-slate-400 opacity-50">
                                    <span className="text-xs">No read data recorded yet.</span>
                                </div>
                            )}
                        </div>

                        {/* Health Diagnostics - Minified */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl px-4 py-4 shadow-sm flex flex-col justify-center relative overflow-hidden group">
                                {campaign.stats.failed > 0 ? (
                                    <>
                                        <div className="flex items-center gap-2 text-red-500 mb-1">
                                            <AlertCircle className="w-4 h-4" />
                                            <h3 className="font-bold text-[10px] uppercase tracking-wider">Failures</h3>
                                        </div>
                                        <h4 className="text-xl font-bold text-slate-900 dark:text-white">{campaign.stats.failed}</h4>
                                    </>
                                ) : (
                                    <>
                                        <div className="flex items-center gap-2 text-green-500 mb-1">
                                            <CheckCircle2 className="w-4 h-4" />
                                            <h3 className="font-bold text-[10px] uppercase tracking-wider">Failures</h3>
                                        </div>
                                        <h4 className="text-xl font-bold text-slate-900 dark:text-white">0</h4>
                                    </>
                                )}
                            </div>

                            <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl px-4 py-4 shadow-sm flex flex-col justify-center relative overflow-hidden group">
                                {campaign.stats.optOuts > 0 ? (
                                    <>
                                        <div className="flex items-center gap-2 text-amber-500 mb-1">
                                            <AlertCircle className="w-4 h-4" />
                                            <h3 className="font-bold text-[10px] uppercase tracking-wider">Opt-Outs</h3>
                                        </div>
                                        <h4 className="text-xl font-bold text-slate-900 dark:text-white">
                                            {campaign.stats.optOuts}
                                            <span className="text-xs font-normal text-slate-500 ml-1">
                                                ({((campaign.stats.optOuts / Math.max(campaign.stats.total, 1)) * 100).toFixed(1)}%)
                                            </span>
                                        </h4>
                                    </>
                                ) : (
                                    <>
                                        <div className="flex items-center gap-2 text-slate-400 mb-1">
                                            <CheckCircle2 className="w-4 h-4 text-green-500" />
                                            <h3 className="font-bold text-[10px] uppercase tracking-wider">Opt-Outs</h3>
                                        </div>
                                        <h4 className="text-xl font-bold text-slate-900 dark:text-white">0</h4>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Content Body */}
            <div className="p-4 md:p-8 flex flex-col lg:flex-row gap-8">

                {/* Main: Message Logs */}
                <div className="flex-1 bg-white dark:bg-surface-dark/50 border border-slate-200 dark:border-white/5 rounded-2xl overflow-hidden flex flex-col h-[600px] shadow-sm transition-colors duration-300">
                    {/* Log Filters & Retargeting Tabs */}
                    <div className="p-4 border-b border-slate-200 dark:border-white/5 flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar pb-2 sm:pb-0 w-full sm:w-auto">
                            {getTabsConfigs().map(tab => {
                                const pct = campaign.stats.total > 0 ? ((tab.count / campaign.stats.total) * 100).toFixed(0) : 0;
                                const isActive = statusFilter === tab.id;
                                const Icon = tab.icon;
                                return (
                                    <button
                                        key={tab.id}
                                        title={tab.hint}
                                        onClick={() => { setStatusFilter(tab.id); setSelectedLogs([]); }}
                                        className={`flex-shrink-0 flex flex-col items-start gap-1 p-3 rounded-xl min-w-[130px] transition-all border ${isActive
                                            ? tab.isDynamic 
                                                ? 'bg-purple-500/10 border-purple-500 shadow-sm ring-1 ring-purple-500/20' 
                                                : 'bg-primary/5 border-primary shadow-sm ring-1 ring-primary/20'
                                            : 'bg-slate-50 dark:bg-background-dark border-transparent hover:border-slate-200 dark:hover:border-white/10'}`}
                                    >
                                        <div className="flex items-center justify-between w-full">
                                            <span className={`text-xs font-bold uppercase tracking-wider ${isActive ? (tab.isDynamic ? 'text-purple-600 dark:text-purple-400' : 'text-primary') : 'text-slate-500 dark:text-text-secondary'}`}>
                                                {tab.label}
                                            </span>
                                            <Icon className={`w-4 h-4 ${isActive ? (tab.isDynamic ? 'text-purple-600 dark:text-purple-400' : 'text-primary') : 'text-slate-400'}`} />
                                        </div>
                                        <div className="flex items-baseline gap-2 mt-1 w-full relative">
                                            <span className="text-xl font-bold text-slate-900 dark:text-white">{tab.count}</span>
                                            {!tab.isDynamic && (
                                                <div className="flex items-center gap-1 flex-1 absolute right-0">
                                                    <div className="w-8 h-1.5 bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
                                                        <div className={`h-full ${tab.id === 'all' ? 'bg-slate-500' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
                                                    </div>
                                                    <span className="text-[10px] font-medium text-slate-500">{pct}%</span>
                                                </div>
                                            )}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                        <div className="flex items-center justify-end gap-3 self-end sm:self-auto shrink-0 mt-2 sm:mt-0 w-full sm:w-auto">
                            {statusFilter !== 'all' && (
                                <button
                                    onClick={() => {
                                        let retStatus = statusFilter;
                                        let retargetLabel = null; // shown in the new broadcast's name, e.g. [Retarget - Yes]
                                        // A button tab (or Other) retargets exactly the people on it (or the ticked ones)
                                        let explicitlySelectedLogIds = selectedLogs.length > 0 ? selectedLogs : null;
                                        if (statusFilter.startsWith('btn_') || statusFilter === 'CLICKED_OTHER') {
                                            retStatus = 'CLICKED';
                                            retargetLabel = statusFilter.startsWith('btn_') ? statusFilter.substring(4) : 'Clicked, other';
                                            if (!explicitlySelectedLogIds) explicitlySelectedLogIds = filteredLogs.map(l => l.id);
                                        }
                                        // "Not sent" rows are FAILED logs with the plan-limit reason: pass them by id
                                        if (statusFilter === 'NOT_SENT') {
                                            retStatus = 'FAILED';
                                            if (!explicitlySelectedLogIds) explicitlySelectedLogIds = filteredLogs.map(l => l.id);
                                        }

                                        navigate(`/campaigns?retargetCampaignId=${campaign.id}&retargetStatus=${retStatus}&sourceName=${encodeURIComponent(campaign.campaignName || '')}`, {
                                            state: { retargetLogIds: explicitlySelectedLogIds, retargetLabel }
                                        });
                                    }}
                                    className="flex items-center gap-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-4 py-2.5 rounded-xl text-sm font-bold hover:shadow-lg hover:shadow-blue-500/30 transition-all active:scale-95 whitespace-nowrap"
                                >
                                    <Tag className="w-4 h-4" />
                                    Retarget {statusFilter.startsWith('btn_') ? statusFilter.substring(4) : statusFilter === 'CLICKED_OTHER' ? 'Other' : statusFilter === 'CLICKED' ? 'all clicked' : statusFilter.toLowerCase()} ({selectedLogs.length > 0 ? selectedLogs.length : filteredLogs.length})
                                </button>
                            )}
                            {multiPress && (
                                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-text-secondary cursor-pointer whitespace-nowrap" title="Some people pressed more than one button. On: each person appears only under the last button they pressed (a Yes / No question). Off: under every button they pressed.">
                                    <input type="checkbox" className="w-4 h-4 rounded accent-primary cursor-pointer" checked={latestOnly}
                                        onChange={(e) => {
                                            setLatestOnly(e.target.checked);
                                            if (statusFilter.startsWith('btn_')) setStatusFilter('all'); // the tab may no longer exist
                                            setSelectedLogs([]);
                                        }} />
                                    Latest answer only
                                </label>
                            )}
                            <div className="relative">
                                <Search className="absolute left-3 top-3 w-4 h-4 text-slate-400 dark:text-text-secondary" />
                                <input
                                    type="text"
                                    placeholder="Search details..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="w-full sm:w-48 bg-slate-100 dark:bg-background-dark border border-transparent focus:border-primary rounded-xl pl-9 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none transition-colors duration-300 shadow-sm"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Table */}
                    <div className="flex-1 overflow-y-auto">
                        <table className="w-full text-left border-collapse">
                            <thead className="bg-slate-50 dark:bg-white/5 sticky top-0 backdrop-blur-sm z-10">
                                <tr>
                                    <th className="px-4 md:px-6 py-3 w-10">
                                        {statusFilter !== 'all' && (
                                            <input
                                                type="checkbox"
                                                className="w-4 h-4 rounded border-gray-600 text-primary focus:ring-0 cursor-pointer accent-primary"
                                                checked={filteredLogs.length > 0 && selectedLogs.length === filteredLogs.length}
                                                onChange={(e) => {
                                                    if (e.target.checked) setSelectedLogs(filteredLogs.map(l => l.id));
                                                    else setSelectedLogs([]);
                                                }}
                                            />
                                        )}
                                    </th>
                                    <th className="px-4 md:px-6 py-3 text-xs font-semibold text-slate-500 dark:text-text-secondary uppercase tracking-wider">Recipient</th>
                                    <th className="px-4 md:px-6 py-3 text-xs font-semibold text-slate-500 dark:text-text-secondary uppercase tracking-wider">Status</th>
                                    <th className="px-4 md:px-6 py-3 text-xs font-semibold text-slate-500 dark:text-text-secondary uppercase tracking-wider">Time</th>
                                    <th className="px-4 md:px-6 py-3 text-xs font-semibold text-slate-500 dark:text-text-secondary uppercase tracking-wider">Details</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                {filteredLogs.length > 0 ? (
                                    filteredLogs.map((log, index) => (
                                        <tr key={index} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                                            <td className="px-4 md:px-6 py-4">
                                                {statusFilter !== 'all' && (
                                                    <input
                                                        type="checkbox"
                                                        className="w-4 h-4 rounded border-gray-600 text-primary focus:ring-0 cursor-pointer accent-primary"
                                                        checked={selectedLogs.includes(log.id)}
                                                        onChange={(e) => {
                                                            if (e.target.checked) {
                                                                setSelectedLogs(prev => [...prev, log.id]);
                                                            } else {
                                                                setSelectedLogs(prev => prev.filter(id => id !== log.id));
                                                            }
                                                        }}
                                                    />
                                                )}
                                            </td>
                                            <td className="px-4 md:px-6 py-4">
                                                <div className="flex flex-col">
                                                    <span className="font-medium text-slate-900 dark:text-white">{renderName(log.name, log.phone)}</span>
                                                    <span className="text-xs text-slate-500 dark:text-text-secondary font-mono mt-0.5">
                                                        <span className={isSubMember && teamPolicy.phonePrivacy === 'blurred' ? 'blur-sm select-none' : ''}>
                                                            {isSubMember && teamPolicy.phonePrivacy === 'masked'
                                                                ? `****${log.phone?.slice(-4) || ''}`
                                                                : log.phone
                                                            }
                                                        </span>
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-4 md:px-6 py-4">
                                                <div className="flex items-center gap-2">
                                                    {getStatusIcon(log.status)}
                                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${getStatusBadge(log.status)}`}>
                                                        {log.status}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-4 md:px-6 py-4 text-sm text-slate-500 dark:text-text-secondary">
                                                {log.status !== 'FAILED' && log.timestamp ? (
                                                    formatTime(parseInt(log.timestamp) * 1000)
                                                ) : (
                                                    <span className="opacity-30 text-xs">--:--</span>
                                                )}
                                            </td>
                                            <td className="px-4 md:px-6 py-4">
                                                {log.status === 'FAILED' ? (
                                                    <span className="text-xs text-red-500 dark:text-red-400 flex items-center gap-1">
                                                        <AlertCircle className="w-3 h-3" />
                                                        {log.error || 'Unknown Error'}
                                                    </span>
                                                ) : log.status === 'RETRY_PENDING' ? (
                                                    <span className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                                        <RefreshCcw className="w-3 h-3" />
                                                        {log.retryAfter ? (() => {
                                                            const d = new Date(log.retryAfter);
                                                            const timeStr = formatTime(d);
                                                            const dateStr = formatShortDate(d);
                                                            const tzStr = getDateConfig().timeZone;
                                                            return `Retry at ${timeStr} · ${dateStr} (${tzStr})`;
                                                        })() : 'Retry scheduled'}
                                                    </span>
                                                ) : log.status === 'CLICKED' && pressedNames(log).length > 0 ? (
                                                    <span className="text-xs text-purple-600 dark:text-purple-400" title="Every button this person pressed (the last one in bold)">
                                                        👆 {pressedNames(log).map((n, i) => (
                                                            <span key={n}>{i > 0 && ', '}{n === (log.clickedButton || pressedNames(log).slice(-1)[0]) && pressedNames(log).length > 1 ? <strong>{n}</strong> : n}</span>
                                                        ))}
                                                    </span>
                                                ) : (
                                                    <span className="text-xs text-slate-300 dark:text-text-secondary">-</span>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan="5" className="px-4 md:px-6 py-12 text-center text-slate-500 dark:text-text-secondary">
                                            <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-20" />
                                            No messages found matching your filters.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Sidebar: Template & Info */}
                <div className="w-full lg:w-80 max-w-full shrink-0 flex flex-col gap-6">
                    <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl p-4 md:p-6 shadow-sm transition-colors duration-300">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                            <MessageSquare className="w-4 h-4 text-primary" />
                            Message Template
                        </h3>
                        <div className="bg-[#E9EDEF] rounded-lg p-3 text-black text-sm relative rounded-tl-none mt-2 shadow-sm border border-slate-200">
                            <div className="absolute -top-2 -left-[1px] w-3 h-3 bg-[#E9EDEF] [clip-path:polygon(0_0,100%_100%,100%_0)] rotate-180 border-t border-l border-slate-200"></div>
                            {/* Simple text info about template, since we don't have full preview logic here easily */}
                            <p className="font-medium text-black/80">{campaign.Template?.name}</p>
                            <div className="mt-2 text-xs text-gray-500 whitespace-pre-wrap">
                                {campaign.Template?.content || '(No content preview available)'}
                            </div>
                            <div className="mt-2 flex justify-end">
                                <span className="text-[10px] text-gray-500">12:00 PM</span>
                            </div>
                        </div>
                    </div>

                    <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl p-4 md:p-6 shadow-sm transition-colors duration-300">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                            <Filter className="w-4 h-4 text-slate-500 dark:text-text-secondary" />
                            Config
                        </h3>
                        <div className="space-y-4">
                            <div>
                                <label className="text-xs text-slate-500 dark:text-text-secondary block mb-1">Language</label>
                                <div className="text-sm font-medium text-slate-900 dark:text-white uppercase">{campaign.Template?.language || 'EN'}</div>
                            </div>
                            <div>
                                <label className="text-xs text-slate-500 dark:text-text-secondary block mb-1">Total Audience</label>
                                <div className="text-sm font-medium text-slate-900 dark:text-white">{campaign.recipientCount} Contacts</div>
                            </div>
                            {campaign.targetConfig?.description && (
                                <div>
                                    <label className="text-xs text-slate-500 dark:text-text-secondary block mb-1">Description</label>
                                    <div className="text-sm font-medium text-slate-900 dark:text-white bg-slate-50 dark:bg-background-dark p-2 rounded-lg border border-slate-200 dark:border-white/5">{campaign.targetConfig.description}</div>
                                </div>
                            )}
                            {campaign.targetConfig?.tag && (
                                <div>
                                    <label className="text-xs text-slate-500 dark:text-text-secondary block mb-1">Tag</label>
                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400">
                                        <Tags className="w-3 h-3" />
                                        {campaign.targetConfig.tag}
                                    </div>
                                </div>
                            )}
                        </div>

                    </div>

                    <button
                        onClick={async () => {
                            showModal({
                                type: 'error',
                                title: 'Delete Campaign',
                                message: 'Are you sure you want to delete this campaign? This action cannot be undone.',
                                confirmText: 'Delete Forever',
                                cancelText: 'Cancel',
                                onConfirm: async () => {
                                    try {
                                        await axios.delete(`${import.meta.env.VITE_API_URL}/api/messages/${id}`);
                                        showToast({ type: 'success', title: 'Deleted', message: 'Campaign deleted successfully' });
                                        navigate('/campaigns');
                                    } catch (err) {
                                        console.error("Error deleting campaign:", err);
                                        showToast({ type: 'error', title: 'Error', message: "Failed to delete campaign" });
                                    }
                                }
                            });
                        }}
                        className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-50 dark:bg-red-900/10 text-red-600 dark:text-red-400 font-medium rounded-xl hover:bg-red-100 dark:hover:bg-red-900/20 transition-colors border border-transparent hover:border-red-200 dark:hover:border-red-900/30"
                    >
                        <Trash2 className="w-4 h-4" />
                        Delete Campaign
                    </button>
                </div>
            </div>

        </div>
    );
}
