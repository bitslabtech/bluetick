import { useEffect, useState, useCallback, useRef } from 'react';
import axios from 'axios';
import { useLatest } from '../utils/useLatest';
import {
    Search, Bell, HelpCircle, Wallet, Plus,
    Send, CheckCheck, Eye, MessageSquare, Users,
    UserPlus, FilePlus, CreditCard, MoreVertical, FileText,
    Calendar, ChevronDown, CheckCircle2, AlertTriangle, XCircle, Info, MessageCircle, Zap,
    ShoppingBag, ShieldCheck, Activity, BarChart2, BadgeCheck, Smartphone
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import TopHeader from '../components/TopHeader';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { useNavigate } from 'react-router-dom';
// eslint-disable-next-line no-unused-vars
import { AnimatePresence, motion } from 'framer-motion';
import EmbeddedSignupChecklist from '../components/EmbeddedSignupChecklist';
import StoreAnalytics from './StoreAnalytics';
import UsageBreakdownModal from '../components/UsageBreakdownModal';
import { formatDate, formatDateTime } from '../utils/dateFormat';
import { graphVersion, loadGraphVersion } from '../utils/metaGraph';

const WhatsAppEmptyState = ({ onConnect, loading }) => (
    <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl p-8 sm:p-12 shadow-sm text-center max-w-3xl mx-auto my-6 animate-in fade-in zoom-in-95 duration-500">
        <div className="w-16 h-16 rounded-2xl bg-[#1877F2]/10 text-[#1877F2] flex items-center justify-center mx-auto mb-5 shadow-lg shadow-blue-500/20">
            <MessageCircle className="w-8 h-8" />
        </div>
        <h3 className="text-2xl font-black text-slate-900 dark:text-white mb-2">
            Connect WhatsApp Business API
        </h3>
        <p className="text-slate-500 dark:text-text-secondary text-sm max-w-lg mx-auto mb-8 leading-relaxed">
            Send automated campaigns, recover abandoned carts, and manage customer support directly on WhatsApp. Connect your account in minutes.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8 text-left">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-background-dark border border-slate-100 dark:border-white/5">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-[#1877F2] flex items-center justify-center mb-2 font-bold text-xs">
                    1
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Connect Meta</p>
                <p className="text-[11px] text-slate-500 dark:text-text-secondary mt-0.5">Log in with Facebook to link your business portfolio</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-background-dark border border-slate-100 dark:border-white/5">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-[#1877F2] flex items-center justify-center mb-2 font-bold text-xs">
                    2
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Verify Business</p>
                <p className="text-[11px] text-slate-500 dark:text-text-secondary mt-0.5">Confirm your business details with Meta</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-background-dark border border-slate-100 dark:border-white/5">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-[#1877F2] flex items-center justify-center mb-2 font-bold text-xs">
                    3
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Add Number</p>
                <p className="text-[11px] text-slate-500 dark:text-text-secondary mt-0.5">Register a valid phone number for WhatsApp</p>
            </div>
        </div>

        <button
            onClick={onConnect}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#1877F2] hover:bg-[#166FE5] active:bg-[#1465D8] text-white font-bold rounded-xl shadow-lg shadow-blue-500/25 hover:shadow-blue-500/40 transition-all text-sm disabled:opacity-75 disabled:cursor-not-allowed"
        >
            {loading ? (
                <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin"></div>
            ) : (
                <MessageSquare className="w-4 h-4" />
            )}
            {loading ? 'Connecting...' : 'Connect WhatsApp Business'}
        </button>
    </div>
);

const Dashboard = () => {
    const { user, isImpersonating, fetchUser } = useAuth();
    const { showToast, showModal } = useUI();
    const navigate = useNavigate();

    // Redirect Superadmin to their dashboard if they land here (but NOT when impersonating)
    useEffect(() => {
        if (user?.isAdmin && !isImpersonating) {
            navigate('/superadmin', { replace: true });
        }
    }, [user, isImpersonating, navigate]);

    const [stats, setStats] = useState({
        contactsCount: 0,
        templatesCount: 0,
        totalMessages: 0,
        deliveredCount: 0,
        readCount: 0,
        readRate: 0,
        recentCampaigns: [],
        isWhatsappConfigured: !!user?.metaPhoneNumberId,
        monthlyUsageCount: 0,
        aiTokenBalance: 0,
        aiTokensAllowance: 0,
        waAccountStatus: 'DISCONNECTED',
        waAccountQuality: 'UNKNOWN',
        waMessagingTier: 'N/A',
        waMessagingThreshold: 0,
        waDisplayName: null,
        waDisplayNameStatus: 'UNKNOWN'
    });
    const [chartData, setChartData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [chartLoading, setChartLoading] = useState(true); // Separate loading for chart
    const [fbLoading, setFbLoading] = useState(false);
    const [showChecklistModal, setShowChecklistModal] = useState(false);
    const [showUsageModal, setShowUsageModal] = useState(false);

    // Filter State
    const [dateRange, setDateRange] = useState('7d'); // 1d, 7d, 1m, 3m, custom
    const [customStart, setCustomStart] = useState(new Date(new Date().setDate(new Date().getDate() - 7)));
    const [customEnd, setCustomEnd] = useState(new Date());
    const [refreshingStatus, setRefreshingStatus] = useState(false);
    // Payment method on the WhatsApp account, from Meta: true / false, null = unknown, undefined = loading
    const [waPaymentMethod, setWaPaymentMethod] = useState(undefined);
    const fetchPaymentMethod = useCallback(async (force = false) => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/whatsapp/payment-method${force ? '?force=1' : ''}`);
            setWaPaymentMethod(res.data?.hasPaymentMethod ?? null);
        } catch {
            setWaPaymentMethod(null);
        }
    }, []);
    useEffect(() => { fetchPaymentMethod(); }, [fetchPaymentMethod]);
    const [activeTab, setActiveTab] = useState('whatsapp');

    // ── Quality Insights Modal state ──────────────────────────────────────────
    const [showQualityModal, setShowQualityModal] = useState(false);
    const [qualityInsights, setQualityInsights] = useState(null);
    const [qualityInsightsLoading, setQualityInsightsLoading] = useState(false);
    const [showRecoverySection, setShowRecoverySection] = useState(false);
    const recoveryEndRef = useRef(null);

    useEffect(() => {
        if (showRecoverySection && recoveryEndRef.current) {
            setTimeout(() => {
                recoveryEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
            }, 100);
        }
    }, [showRecoverySection]);

    const fetchQualityInsights = async () => {
        setQualityInsightsLoading(true);
        setShowQualityModal(true);
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/whatsapp/quality-insights`);
            setQualityInsights(res.data);
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: err.response?.data?.error || 'Could not load quality insights.' });
            setShowQualityModal(false);
        } finally {
            setQualityInsightsLoading(false);
        }
    };

    useEffect(() => {
        // Initialize Facebook JS SDK for Connect Button
        const initFBSDK = () => {

            return new Promise((resolve, reject) => {
                if (window.FB) {
                    window.FB.init({
                        appId: import.meta.env.VITE_FB_APP_ID,
                        cookie: true,
                        xfbml: true,
                        version: graphVersion()
                    });
                    window.__fbSDKReady = true;
                    resolve();
                    return;
                }

                window.fbAsyncInit = function () {
                    window.FB.init({
                        appId: import.meta.env.VITE_FB_APP_ID,
                        cookie: true,
                        xfbml: true,
                        version: graphVersion()
                    });
                    window.__fbSDKReady = true;
                    resolve();
                };

                if (!document.getElementById('facebook-jssdk')) {
                    const js = document.createElement('script');
                    js.id = 'facebook-jssdk';
                    js.src = 'https://connect.facebook.net/en_US/sdk.js';
                    js.async = true;
                    js.onload = () => {
                    };
                    js.onerror = (e) => {
                        window.__fbSDKFailed = true;
                        reject(new Error('FB SDK script failed to load'));
                    };
                    document.body.appendChild(js);
                } else {
                    let pollCount = 0;
                    const checkFB = setInterval(() => {
                        pollCount++;
                        if (window.FB) {
                            clearInterval(checkFB);
                            window.FB.init({
                                appId: import.meta.env.VITE_FB_APP_ID,
                                cookie: true,
                                xfbml: true,
                                version: graphVersion()
                            });
                            window.__fbSDKReady = true;
                            resolve();
                        }
                    }, 200);
                    setTimeout(() => {
                        clearInterval(checkFB);
                        if (!window.FB) {
                            window.__fbSDKFailed = true;
                            reject(new Error('FB SDK timed out'));
                        }
                    }, 15000);
                }
            });
        };
        loadGraphVersion().then(initFBSDK).catch(err => console.warn('[FB DEBUG] initFBSDK promise rejected:', err.message));
    }, []);

    const handleRefreshWaStatus = async () => {
        try {
            setRefreshingStatus(true);
            await axios.get(`${import.meta.env.VITE_API_URL}/api/whatsapp/status`);
            localStorage.setItem('lastWaStatusSync', Date.now().toString());
            showToast({ type: 'success', title: 'WhatsApp', message: 'Status refreshed from Meta successfully' });
            fetchStats(); // re-fetch stats to update UI
            fetchPaymentMethod(); // the status call above already re-checked Meta
        } catch (err) {
            console.error(err);
            showToast({ type: 'error', title: 'WhatsApp', message: 'Failed to refresh status' });
        } finally {
            setRefreshingStatus(false);
        }
    };

    const statsRequest = useLatest();
    const chartRequest = useLatest();
    const fetchStats = useCallback(async () => {
        const isLatest = statsRequest.next();
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/dashboard/stats?range=${dateRange}${dateRange === 'custom' ? `&startDate=${customStart.toISOString()}&endDate=${customEnd.toISOString()}` : ''}`);
            if (!isLatest()) return;
            setStats(prev => ({
                ...prev,
                ...res.data,
                totalMessages: res.data.totalMessages ?? res.data.campaignsCount ?? 0,
                deliveryRate: res.data.deliveryRate ?? 0,
                readRate: res.data.readRate ?? 0,
                deliveredCount: res.data.deliveredCount ?? 0,
                readCount: res.data.readCount ?? 0,
                isWhatsappConfigured: res.data.isWhatsappConfigured ?? false,
                monthlyUsageCount: res.data.monthlyUsageCount ?? 0,
                waAccountStatus: res.data.waAccountStatus ?? 'DISCONNECTED',
                waAccountQuality: res.data.waAccountQuality ?? 'UNKNOWN',
                waMessagingTier: res.data.waMessagingTier ?? 'N/A',
                waMessagingThreshold: res.data.waMessagingThreshold ?? 0,
                waDisplayName: res.data.waDisplayName ?? null,
                waDisplayNameStatus: res.data.waDisplayNameStatus ?? 'UNKNOWN'
            }));
        } catch (err) {
            if (!isLatest()) return;
            console.error("Error fetching stats:", err);
        } finally {
            if (isLatest()) setLoading(false);
        }
    }, [dateRange, customStart, customEnd, statsRequest]);

    useEffect(() => {
        fetchStats();

        // Auto-sync WA status once every 24 hours
        const autoSyncWaStatus = async () => {
            const lastSync = localStorage.getItem('lastWaStatusSync');
            const now = Date.now();
            if (!lastSync || now - parseInt(lastSync) > 24 * 60 * 60 * 1000) {
                try {
                    await axios.get(`${import.meta.env.VITE_API_URL}/api/whatsapp/status`);
                    localStorage.setItem('lastWaStatusSync', now.toString());
                    fetchStats(); // Re-fetch stats after silent background sync
                } catch (err) {
                    // Not connected (400): try again tomorrow, not on every dashboard load (database plan, Phase 4.3)
                    if (err.response?.status === 400) localStorage.setItem('lastWaStatusSync', now.toString());
                    else console.error('Silent auto-sync of WA status failed:', err);
                }
            }
        };
        autoSyncWaStatus();
    }, [fetchStats]);

    useEffect(() => {
        const fetchChartData = async () => {
            const isLatest = chartRequest.next();
            setChartLoading(true);
            try {
                const params = { range: dateRange };
                if (dateRange === 'custom') {
                    params.startDate = customStart.toISOString();
                    params.endDate = customEnd.toISOString();
                }
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/dashboard/chart`, { params });
                if (!isLatest()) return;
                setChartData(res.data);
            } catch (err) {
                if (!isLatest()) return;
                console.error("Error fetching chart data:", err);
            } finally {
                if (isLatest()) setChartLoading(false);
            }
        };
        fetchChartData();
    }, [dateRange, customStart, customEnd, chartRequest]);

    const exchangeFbCode = async (code, capturedWabaId = null, capturedPhoneNumberId = null) => {
        try {
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/exchange-token`, {
                code,
                // Only reachable after ticking the Meta terms box in the setup checklist; the server records it
                consent: { accepted: true },
                hintWabaId: capturedWabaId,
                hintPhoneNumberId: capturedPhoneNumberId
            });

            showToast({ type: 'success', title: 'WhatsApp Connected', message: res.data.message });

            setStats(prev => ({ ...prev, isWhatsappConfigured: true }));

            // Refresh AuthContext so Settings page sees the updated User model
            await fetchUser();
        } catch (error) {
            const errorMessage = error.response?.data?.error || error.response?.data?.details || 'Failed to connect WhatsApp account.';
            // Log exchange-token failure to activity log for superadmin visibility
            axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, {
                errorPayload: {
                    error_message: `exchange-token API call failed: ${errorMessage}`,
                    response_status: error.response?.status || 'network_error',
                    response_data: error.response?.data || null
                }
            }, { withCredentials: true }).catch(console.error);
            showModal({ type: 'error', title: 'Connection Failed', message: errorMessage, confirmText: 'Close' });
        } finally {
            setFbLoading(false);
        }
    };

    const handleFacebookLogin = () => {

        if (window.__fbSDKFailed) {
            showModal({
                type: 'error',
                title: 'Facebook SDK Blocked',
                message: 'The Facebook SDK could not be loaded. This is usually caused by an ad blocker or browser privacy extension. Please disable your ad blocker for this site and refresh the page, then try again.',
                confirmText: 'OK'
            });
            return;
        }

        if (!window.FB) {
            showToast({ type: 'error', title: 'SDK Not Ready', message: 'Facebook SDK is still loading. Please wait a moment and try again.' });
            return;
        }

        // Captured IDs from Meta's postMessage (sessionInfoVersion: 3)
        let capturedWabaId = null;
        let capturedPhoneNumberId = null;
        let capturedCode = null;
        let exchangeAlreadyTriggered = false;

        // Helper: trigger exchange once both code + postMessage have resolved
        const tryExchange = (source) => {
            if (exchangeAlreadyTriggered) return;
            if (!capturedCode) {
                return;
            }
            exchangeAlreadyTriggered = true;
            window.removeEventListener('message', fbMessageListener);
            window.removeEventListener('error', fbErrorListener);
            exchangeFbCode(capturedCode, capturedWabaId, capturedPhoneNumberId);
        };

        // postMessage listener (MOST RELIABLE for IDs and FINISH signal)
        const fbMessageListener = (event) => {
            if (!event.origin || (!event.origin.includes('facebook.com') && !event.origin.includes('fb.com'))) return;
            try {
                const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;

                if (data?.type === 'WA_EMBEDDED_SIGNUP') {
                    if (data.event === 'FINISH') {
                        capturedPhoneNumberId = data.data?.phone_number_id || null;
                        capturedWabaId = data.data?.waba_id || null;
                        setTimeout(() => tryExchange('postMessage-FINISH-timeout'), 800);
                    } else if (data.event === 'CANCEL') {
                        window.removeEventListener('message', fbMessageListener);
                        window.removeEventListener('error', fbErrorListener);
                        setFbLoading(false);
                    } else if (data.event === 'ERROR') {
                        // Log error to backend ActivityLog
                        axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, { errorPayload: data }).catch(console.error);

                        window.removeEventListener('message', fbMessageListener);
                        window.removeEventListener('error', fbErrorListener);
                        setFbLoading(false);
                    }
                }
            } catch (e) {
                // Not a JSON message or unrelated — ignore
            }
        };
        window.addEventListener('message', fbMessageListener);

        // Global error listener
        const fbErrorListener = (errorEvent) => {
        };
        window.addEventListener('error', fbErrorListener);

        const loginOptions = {
            config_id: import.meta.env.VITE_FB_CONFIG_ID,
            response_type: 'code',
            override_default_response_type: true,
            extras: {
                setup: {},
                featureType: '',
                sessionInfoVersion: '3'
            }
        };

        try {
            window.FB.login(function (response) {

                const authRes = response?.authResponse;
                if (authRes && (authRes.code || authRes.accessToken)) {
                    capturedCode = authRes.code || authRes.accessToken;
                    tryExchange('FB.login-callback');
                } else {
                    window.removeEventListener('message', fbMessageListener);
                    window.removeEventListener('error', fbErrorListener);
                    setFbLoading(false);
                    if (response.status === 'unknown') {
                        // Log popup blocked / unknown error to activity log
                        axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, {
                            errorPayload: { error_message: 'FB.login returned status "unknown" — popup was likely blocked or closed by browser', response_status: response.status }
                        }, { withCredentials: true }).catch(console.error);
                        showToast({ type: 'warning', title: 'Popup Blocked?', message: 'The login popup may have been blocked. Please allow popups for this site and try again.' });
                    } else {
                        // Log cancellation/no-auth to activity log
                        axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, {
                            errorPayload: { error_message: 'FB.login completed without authResponse — user cancelled or denied permissions', response_status: response.status || 'no_status' }
                        }, { withCredentials: true }).catch(console.error);
                        showToast({ type: 'warning', message: 'WhatsApp connection was cancelled.' });
                    }
                }
            }, loginOptions);
        } catch (err) {
            window.removeEventListener('message', fbMessageListener);
            window.removeEventListener('error', fbErrorListener);
            // Log FB.login JS exception to activity log
            axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, {
                errorPayload: { error_message: `FB.login threw exception: ${err.message || err}`, stack: err.stack || '' }
            }, { withCredentials: true }).catch(console.error);
        }


        setFbLoading(true);
        showToast({ type: 'info', title: 'Connecting...', message: 'Opening WhatsApp Setup. Please allow popups if blocked.' });

    };




    // Helper for status badge
    const getStatusBadge = (status) => {
        switch (status) {
            case 'COMPLETED':
            case 'DELIVERED':
            case 'READ':
                return (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-500/10 text-green-400 border border-green-500/20">
                        <div className="size-1.5 rounded-full bg-green-400"></div>Completed
                    </span>
                );
            case 'SENDING':
            case 'QUEUED':
                return (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        <div className="size-1.5 rounded-full bg-blue-400 animate-pulse"></div>Sending
                    </span>
                );
            case 'FAILED':
                return (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-red-500/10 text-red-400 border border-red-500/20">
                        <div className="size-1.5 rounded-full bg-red-400"></div>Failed
                    </span>
                );
            default:
                return (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-yellow-500/10 text-yellow-400 border border-yellow-500/20">
                        <div className="size-1.5 rounded-full bg-yellow-400"></div>{status}
                    </span>
                );
        }
    };

    const CustomTooltip = ({ active, payload, label }) => {
        if (active && payload && payload.length) {
            return (
                <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 p-3 rounded-lg shadow-xl transition-colors duration-300">
                    <p className="text-slate-500 dark:text-text-secondary text-xs mb-1">{label}</p>
                    <p className="text-primary font-bold text-sm">
                        {payload[0].value} Messages
                    </p>
                </div>
            );
        }
        return null;
    };

    const getRateStatus = (rate) => {
        const val = parseFloat(rate);
        if (val >= 50) return { label: 'Excellent', color: 'bg-green-500', text: 'text-green-600 dark:text-[#0bda5b]', bg: 'bg-green-100 dark:bg-[#0bda5b]/10' };
        if (val >= 31) return { label: 'Good', color: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-100 dark:bg-blue-500/10' };
        if (val >= 21) return { label: 'Average', color: 'bg-yellow-500', text: 'text-yellow-600 dark:text-yellow-400', bg: 'bg-yellow-100 dark:bg-yellow-400/10' };
        return { label: 'Low', color: 'bg-red-500', text: 'text-red-600 dark:text-red-400', bg: 'bg-red-100 dark:bg-red-500/10' };
    };

    const getUpgradeCriteria = (threshold, isVerified) => {
        if (threshold <= 250) {
            return isVerified
                ? "Your Meta Business Page is verified. To reach the 1K limit, simply continue sending messages. Meta will automatically upgrade your limit based on quality and volume."
                : "To increase your limit to 1K, you MUST complete Meta Business Verification in your Facebook Business Manager. Until then, you are restricted to 250 messages per 24 hours.";
        }
        if (threshold === 1000) {
            return "To upgrade to the 10K limit, you must send messages to at least 500 unique customers within a rolling 7-day period while maintaining a High or Medium quality rating.";
        }
        if (threshold === 10000) {
            return "To upgrade to the 100K limit, you must send messages to at least 5,000 unique customers within a rolling 7-day period while maintaining a High or Medium quality rating.";
        }
        if (threshold === 100000) {
            return "To upgrade to Unlimited messaging, you must send messages to at least 50,000 unique customers within a rolling 7-day period while maintaining a High or Medium quality rating.";
        }
        return "You currently have the maximum messaging capacity (Unlimited).";
    };

    return (
        <div className="flex flex-col h-full bg-background-light dark:bg-background-dark text-slate-900 dark:text-white font-display transition-colors duration-300">
            <TopHeader
                title={`Welcome back, ${user?.name?.split(' ')[0]}`}
                subtitle={activeTab === 'whatsapp' ? "Here is your messaging performance overview." : "Here is your online storefront performance and sales metrics."}
            />

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 scroll-smooth">
                
                {/* Top Action Row: Tabs, Banner & New Campaign */}
                <div className="flex flex-col xl:flex-row justify-between items-center gap-4 w-full mb-6">
                    {/* Left Area (Empty for centering) */}
                    <div className="flex-1 flex justify-start w-full xl:w-auto">
                    </div>

                    {/* Tabs UI (Centered) */}
                    <div className="shrink-0 flex items-center justify-center gap-2 p-1 bg-slate-100 dark:bg-surface-dark rounded-xl border border-slate-200 dark:border-white/10 w-fit">
                        <button
                            type="button"
                            onClick={() => setActiveTab('whatsapp')}
                            className={`flex items-center gap-2 px-4 py-2 text-sm font-bold rounded-lg transition-all ${
                                activeTab === 'whatsapp'
                                    ? 'bg-white dark:bg-primary text-primary dark:text-white shadow-sm'
                                    : 'text-slate-500 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white'
                            }`}
                        >
                            <MessageSquare className="w-4 h-4" />
                            <span>WhatsApp</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('store')}
                            className={`flex items-center gap-2 px-4 py-2 text-sm font-bold rounded-lg transition-all ${
                                activeTab === 'store'
                                    ? 'bg-white dark:bg-emerald-600 text-emerald-600 dark:text-white shadow-sm'
                                    : 'text-slate-500 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white'
                            }`}
                        >
                            <ShoppingBag className="w-4 h-4" />
                            <span>Online Store</span>
                        </button>
                    </div>

                    {/* Right Area (Action Buttons) */}
                    <div className="flex-1 flex justify-end w-full xl:w-auto">
                        {activeTab === 'whatsapp' && stats.isWhatsappConfigured && (
                            <div className="shrink-0 w-full xl:w-auto flex items-center justify-end gap-3">
                                <button
                                    onClick={() => navigate('/store')}
                                    className="flex items-center justify-center gap-2 h-11 px-4 md:px-6 bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold rounded-xl transition-all shadow-lg shadow-emerald-500/20 w-full sm:w-auto"
                                >
                                    <Wallet className="w-5 h-5" /> Top-up Store
                                </button>
                                <button
                                    onClick={() => navigate('/campaigns')}
                                    className="flex items-center justify-center gap-2 h-11 px-4 md:px-6 bg-primary hover:bg-blue-600 text-white text-sm font-bold rounded-xl transition-colors shadow-lg shadow-blue-500/20 w-full sm:w-auto"
                                >
                                    <Plus className="w-5 h-5" /> New Campaign
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {activeTab === 'store' && <StoreAnalytics />}

                <div className="w-full flex flex-col gap-8" style={{ display: activeTab === 'whatsapp' ? 'flex' : 'none' }}>
                    {!stats.isWhatsappConfigured ? (
                        <WhatsAppEmptyState 
                            onConnect={() => setShowChecklistModal(true)} 
                            loading={fbLoading} 
                        />
                    ) : (
                        <>
                            {/* Stats Grid */}
                            <div className="grid grid-cols-2 lg:grid-cols-3 min-[80rem]:grid-cols-6 gap-3 2xl:gap-4">
                                {/* Stat 1: Messages Sent / Plan Limit */}
                        <div className="bg-white dark:bg-surface-dark rounded-xl p-4 2xl:p-5 min-w-0 border border-slate-200 dark:border-[#2f455a] shadow-sm transition-colors duration-300">
                            <div className="flex items-start justify-between gap-2 mb-3 2xl:mb-4">
                                <div className="shrink-0 p-2 rounded-lg bg-slate-100 dark:bg-background-dark text-primary">
                                    <MessageSquare className="w-5 h-5 2xl:w-6 2xl:h-6" />
                                </div>
                                <span className="text-slate-500 dark:text-text-secondary text-xs font-bold bg-slate-100 dark:bg-background-dark px-2 py-1 rounded border truncate min-w-0 border-slate-200 dark:border-[#2f455a]" title={`Plan: ${stats.planName || 'Free'}`}>Plan: {stats.planName || 'Free'}</span>
                            </div>
                            <p className="text-slate-500 dark:text-text-secondary text-xs font-medium mb-1 uppercase tracking-wide 2xl:tracking-wider">This Month's Usage</p>
                            <div className="flex flex-wrap items-end gap-x-1">
                                <p className="text-slate-900 dark:text-white text-xl 2xl:text-2xl font-bold">{stats.monthlyUsageCount.toLocaleString()}</p>
                                <span className="text-slate-400 dark:text-text-secondary text-sm mb-1 pb-0.5">/ {stats.monthlyLimit === -1 ? 'Unlimited' : stats.monthlyLimit?.toLocaleString() || 30}</span>
                            </div>
                            <div className="w-full bg-slate-100 dark:bg-background-dark h-1.5 rounded-full mt-3 overflow-hidden">
                                <div
                                    className={`h-full rounded-full transition-colors ${stats.monthlyLimit === -1
                                        ? 'bg-green-500 dark:bg-green-400'
                                        : ((stats.monthlyUsageCount / (stats.monthlyLimit || 30)) * 100) < 60
                                            ? 'bg-green-500 dark:bg-green-400'
                                            : ((stats.monthlyUsageCount / (stats.monthlyLimit || 30)) * 100) < 85
                                                ? 'bg-orange-500 dark:bg-orange-400'
                                                : 'bg-red-500 dark:bg-red-400'
                                        }`}
                                    style={{ width: stats.monthlyLimit === -1 ? '0%' : `${Math.min((stats.monthlyUsageCount / (stats.monthlyLimit || 30)) * 100, 100)}%` }}
                                ></div>
                            </div>
                            <button
                                onClick={() => setShowUsageModal(true)}
                                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-indigo-500 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
                            >
                                <Eye className="w-3.5 h-3.5" /> View Usage
                            </button>
                        </div>

                        {/* Stat 2: Delivery Rate */}
                        <div className="bg-white dark:bg-surface-dark rounded-xl p-4 2xl:p-5 min-w-0 border border-slate-200 dark:border-[#2f455a] shadow-sm transition-colors duration-300">
                            <div className="flex items-start justify-between gap-2 mb-3 2xl:mb-4">
                                <div className="shrink-0 p-2 rounded-lg bg-slate-50 dark:bg-background-dark text-green-500 dark:text-green-400">
                                    <CheckCheck className="w-5 h-5 2xl:w-6 2xl:h-6" />
                                </div>
                                <span className={`text-xs font-bold px-2 py-1 rounded flex items-center gap-1 ${getRateStatus(stats.deliveryRate).text} ${getRateStatus(stats.deliveryRate).bg}`}>
                                    <div className={`size-1.5 rounded-full ${getRateStatus(stats.deliveryRate).color}`}></div>
                                    {getRateStatus(stats.deliveryRate).label}
                                </span>
                            </div>
                            <p className="text-slate-500 dark:text-text-secondary text-xs font-medium mb-1 uppercase tracking-wide 2xl:tracking-wider">Delivery Rate</p>
                            <p className="text-slate-900 dark:text-white text-xl 2xl:text-2xl font-bold">{stats.deliveryRate}%</p>
                            <p className="text-slate-500 dark:text-text-secondary text-xs mt-1 font-medium">{stats.deliveredCount} delivered</p>
                        </div>

                        {/* Stat 3: Read Rate */}
                        <div className="bg-white dark:bg-surface-dark rounded-xl p-4 2xl:p-5 min-w-0 border border-slate-200 dark:border-[#2f455a] shadow-sm transition-colors duration-300">
                            <div className="flex items-start justify-between gap-2 mb-3 2xl:mb-4">
                                <div className="shrink-0 p-2 rounded-lg bg-slate-50 dark:bg-background-dark text-blue-500 dark:text-blue-400">
                                    <Eye className="w-5 h-5 2xl:w-6 2xl:h-6" />
                                </div>
                                <span className={`text-xs font-bold px-2 py-1 rounded flex items-center gap-1 ${getRateStatus(stats.readRate).text} ${getRateStatus(stats.readRate).bg}`}>
                                    <div className={`size-1.5 rounded-full ${getRateStatus(stats.readRate).color}`}></div>
                                    {getRateStatus(stats.readRate).label}
                                </span>
                            </div>
                            <p className="text-slate-500 dark:text-text-secondary text-xs font-medium mb-1 uppercase tracking-wide 2xl:tracking-wider">Read Rate</p>
                            <p className="text-slate-900 dark:text-white text-xl 2xl:text-2xl font-bold">{stats.readRate}%</p>
                            <p className="text-slate-500 dark:text-text-secondary text-xs mt-1">{stats.readCount} read</p>
                        </div>

                        {/* Stat 4: Contacts */}
                        <div className="bg-white dark:bg-surface-dark rounded-xl p-4 2xl:p-5 min-w-0 border border-slate-200 dark:border-[#2f455a] shadow-sm transition-colors duration-300">
                            <div className="flex items-start justify-between gap-2 mb-3 2xl:mb-4">
                                <div className="shrink-0 p-2 rounded-lg bg-slate-50 dark:bg-background-dark text-purple-500 dark:text-purple-400">
                                    <Users className="w-5 h-5 2xl:w-6 2xl:h-6" />
                                </div>
                            </div>
                            <p className="text-slate-500 dark:text-text-secondary text-xs font-medium mb-1 uppercase tracking-wide 2xl:tracking-wider">Total Contacts</p>
                            <div className="flex flex-wrap items-end gap-x-1">
                                <p className="text-slate-900 dark:text-white text-xl 2xl:text-2xl font-bold">{stats.contactsCount.toLocaleString()}</p>
                                <span className="text-slate-400 dark:text-text-secondary text-sm mb-1 pb-0.5">/ {stats.contactLimit === -1 ? 'Unlimited' : stats.contactLimit?.toLocaleString() || 10}</span>
                            </div>
                            <div className="w-full bg-slate-100 dark:bg-background-dark h-1.5 rounded-full mt-3 overflow-hidden">
                                <div
                                    className={`h-full rounded-full transition-colors ${stats.contactLimit === -1
                                        ? 'bg-green-500 dark:bg-green-400'
                                        : ((stats.contactsCount / (stats.contactLimit || 10)) * 100) < 60
                                            ? 'bg-green-500 dark:bg-green-400'
                                            : ((stats.contactsCount / (stats.contactLimit || 10)) * 100) < 85
                                                ? 'bg-orange-500 dark:bg-orange-400'
                                                : 'bg-red-500 dark:bg-red-400'
                                        }`}
                                    style={{ width: stats.contactLimit === -1 ? '0%' : `${Math.min((stats.contactsCount / (stats.contactLimit || 10)) * 100, 100)}%` }}
                                ></div>
                            </div>
                        </div>

                        {/* Stat 5: Total Templates */}
                        <div className="bg-white dark:bg-surface-dark rounded-xl p-4 2xl:p-5 min-w-0 border border-slate-200 dark:border-[#2f455a] shadow-sm transition-colors duration-300">
                            <div className="flex items-start justify-between gap-2 mb-3 2xl:mb-4">
                                <div className="shrink-0 p-2 rounded-lg bg-slate-50 dark:bg-background-dark text-orange-500 dark:text-orange-400">
                                    <FileText className="w-5 h-5 2xl:w-6 2xl:h-6" />
                                </div>
                                <span className="text-orange-600 dark:text-orange-400 text-xs font-bold bg-orange-100 dark:bg-orange-500/10 px-2 py-1 rounded border border-orange-200 dark:border-orange-500/20">All</span>
                            </div>
                            <p className="text-slate-500 dark:text-text-secondary text-xs font-medium mb-1 uppercase tracking-wide 2xl:tracking-wider">Templates</p>
                            <div className="flex flex-wrap items-end gap-x-1">
                                <p className="text-slate-900 dark:text-white text-xl 2xl:text-2xl font-bold">{stats.templatesCount.toLocaleString()}</p>
                                <span className="text-slate-400 dark:text-text-secondary text-sm mb-1 pb-0.5">/ {stats.templateLimit === -1 ? 'Unlimited' : stats.templateLimit?.toLocaleString() || 2}</span>
                            </div>
                            <div className="w-full bg-slate-100 dark:bg-background-dark h-1.5 rounded-full mt-3 overflow-hidden">
                                <div
                                    className={`h-full rounded-full transition-colors ${stats.templateLimit === -1
                                        ? 'bg-green-500 dark:bg-green-400'
                                        : ((stats.templatesCount / (stats.templateLimit || 2)) * 100) < 60
                                            ? 'bg-green-500 dark:bg-green-400'
                                            : ((stats.templatesCount / (stats.templateLimit || 2)) * 100) < 85
                                                ? 'bg-orange-500 dark:bg-orange-400'
                                                : 'bg-red-500 dark:bg-red-400'
                                        }`}
                                    style={{ width: stats.templateLimit === -1 ? '0%' : `${Math.min((stats.templatesCount / (stats.templateLimit || 2)) * 100, 100)}%` }}
                                ></div>
                            </div>
                        </div>

                        <div className="bg-white dark:bg-surface-dark rounded-xl p-4 2xl:p-5 min-w-0 border border-slate-200 dark:border-[#2f455a] shadow-sm transition-colors duration-300">
                            <div className="flex items-start justify-between gap-2 mb-3 2xl:mb-4">
                                <div className="shrink-0 p-2 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 text-indigo-500 dark:text-indigo-400">
                                    <Zap className="w-5 h-5 2xl:w-6 2xl:h-6" />
                                </div>
                                <span className={`text-xs font-bold px-2 py-1 rounded flex items-center gap-1 ${stats.aiTokenBalance >= 1000
                                    ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-500/10'
                                    : stats.aiTokenBalance > 0
                                        ? 'text-yellow-600 dark:text-yellow-400 bg-yellow-100 dark:bg-yellow-400/10'
                                        : 'text-red-600 dark:text-red-400 bg-red-100 dark:bg-red-400/10'
                                    }`}>
                                    <div className={`size-1.5 rounded-full ${stats.aiTokenBalance >= 1000 ? 'bg-indigo-500' : stats.aiTokenBalance > 0 ? 'bg-yellow-500' : 'bg-red-500'
                                        }`}></div>
                                    {stats.aiTokenBalance >= 1000 ? 'Good' : stats.aiTokenBalance > 0 ? 'Low' : 'Empty'}
                                </span>
                            </div>
                            <p className="text-slate-500 dark:text-text-secondary text-xs font-medium mb-1 uppercase tracking-wide 2xl:tracking-wider">
                                <span className="md:hidden">AI Token Available</span>
                                <span className="hidden md:inline">AI Tokens</span>
                            </p>
                            <div className="flex flex-wrap items-end gap-x-1 mb-4">
                                <p className="text-slate-900 dark:text-white text-xl 2xl:text-2xl font-bold">{(stats.aiTokenBalance || 0).toLocaleString()}</p>
                            </div>
                            <div className="flex flex-col md:flex-row min-[80rem]:flex-col 2xl:flex-row items-stretch md:items-center min-[80rem]:items-stretch 2xl:items-center justify-between pt-2 border-t border-slate-100 dark:border-white/5 gap-2 md:gap-0">
                                <p className="hidden md:block min-[80rem]:hidden 2xl:block text-slate-500 dark:text-text-secondary text-xs font-medium">Available Balance</p>
                                <button
                                    onClick={() => navigate('/store')}
                                    className={`w-full md:w-auto min-[80rem]:w-full 2xl:w-auto justify-center flex items-center gap-1 text-[10px] md:text-[10px] font-bold px-3 py-1.5 md:px-2 md:py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shadow-sm shadow-indigo-500/30 ${stats.aiTokenBalance < 1000 ? 'animate-pulse' : ''}`}
                                >
                                    <Zap className="w-3 h-3" />
                                    Buy More Tokens
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Middle Section: Chart & Quick Actions (Chart Visual Mocked for design) */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {/* Chart Area */}
                        <div className="lg:col-span-2 bg-white dark:bg-surface-dark rounded-xl p-4 md:p-6 border border-slate-200 dark:border-[#2f455a] flex flex-col min-h-[400px] shadow-sm transition-colors duration-300">
                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                                <h3 className="text-slate-900 dark:text-white text-lg font-bold">Message Volume</h3>

                                <div className="flex items-center bg-slate-100 dark:bg-background-dark rounded-lg p-1 border border-slate-200 dark:border-white/5 overflow-x-auto w-full md:w-auto hide-scrollbar whitespace-nowrap">
                                    {[
                                        { id: '1d', label: '1D' },
                                        { id: '7d', label: '7D' },
                                        { id: '1m', label: '1M' },
                                        { id: 'this_month', label: 'This Month' },
                                        { id: '3m', label: '3M' },
                                        { id: 'custom', label: 'Custom' },
                                    ].map((filter) => (
                                        <button
                                            key={filter.id}
                                            onClick={() => setDateRange(filter.id)}
                                            className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${dateRange === filter.id
                                                ? 'bg-white dark:bg-surface-dark text-slate-900 dark:text-white shadow-sm border border-slate-200 dark:border-white/10'
                                                : 'text-slate-500 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white'
                                                }`}
                                        >
                                            {filter.label}
                                        </button>
                                    ))}
                                </div>

                                {dateRange === 'custom' && (
                                    <div className="flex items-center gap-2">
                                        <div className="relative">
                                            <DatePicker
                                                selected={customStart}
                                                onChange={(date) => setCustomStart(date)}
                                                selectsStart
                                                startDate={customStart}
                                                endDate={customEnd}
                                                className="bg-background-dark border border-white/10 text-white text-xs rounded-lg px-3 py-1.5 w-24 focus:outline-none focus:border-primary"
                                            />
                                        </div>
                                        <span className="text-text-secondary text-xs">-</span>
                                        <div className="relative">
                                            <DatePicker
                                                selected={customEnd}
                                                onChange={(date) => setCustomEnd(date)}
                                                selectsEnd
                                                startDate={customStart}
                                                endDate={customEnd}
                                                minDate={customStart}
                                                className="bg-background-dark border border-white/10 text-white text-xs rounded-lg px-3 py-1.5 w-24 focus:outline-none focus:border-primary"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Area Chart */}
                            <div className="flex-1 w-full h-[300px] min-h-[300px]">
                                {chartLoading ? (
                                    <div className="h-full flex items-center justify-center text-text-secondary text-sm">Loading chart data...</div>
                                ) : chartData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height={300}>
                                        <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                            <defs>
                                                <linearGradient id="colorMessages" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                                                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#2f455a" vertical={false} />
                                            <XAxis
                                                dataKey="name"
                                                stroke="#94a3b8"
                                                tick={{ fontSize: 12 }}
                                                tickLine={false}
                                                axisLine={false}
                                                dy={10}
                                            />
                                            <YAxis
                                                stroke="#94a3b8"
                                                tick={{ fontSize: 12 }}
                                                tickLine={false}
                                                axisLine={false}
                                            />
                                            <Tooltip content={<CustomTooltip />} />
                                            <Area
                                                type="monotone"
                                                dataKey="messages"
                                                stroke="#3b82f6"
                                                strokeWidth={2}
                                                fillOpacity={1}
                                                fill="url(#colorMessages)"
                                            />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex flex-col items-center justify-center text-text-secondary">
                                        <div className="bg-surface-dark border border-dashed border-white/10 rounded-full p-4 mb-3">
                                            <Calendar className="w-6 h-6 text-text-secondary" />
                                        </div>
                                        <p className="text-sm">No data available for this period</p>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Right Column: WA Stats & Quick Actions */}
                        <div className="flex flex-col gap-6">

                            {/* WhatsApp Account Stats (2x2) */}
                            <div className="flex flex-col gap-3">
                                <div className="flex items-center justify-between w-full">
                                    <h3 className="text-slate-900 dark:text-white text-lg font-bold">WhatsApp Stats</h3>
                                    <button
                                        onClick={handleRefreshWaStatus}
                                        disabled={refreshingStatus}
                                        className="text-primary hover:text-blue-600 bg-primary/10 hover:bg-primary/20 p-1.5 px-2 rounded-lg transition-colors flex items-center gap-1.5 text-[11px] font-bold"
                                        title="Sync latest WhatsApp Status from Meta"
                                    >
                                        <svg className={`w-3 h-3 ${refreshingStatus ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                        </svg>
                                        {refreshingStatus ? 'Syncing...' : 'Sync Meta'}
                                    </button>
                                </div>
                                <div className="grid grid-cols-3 gap-3">

                                    {/* 1. Account Status */}
                                    <div className="flex flex-col items-start p-3 bg-slate-50 dark:bg-[#1a2634] rounded-xl border border-slate-200 dark:border-[#2f455a] relative overflow-hidden group hover:border-blue-400/50 transition-colors">
                                        <div className="absolute -right-4 -top-4 w-16 h-16 bg-blue-500/5 rounded-full blur-xl group-hover:bg-blue-500/10 transition-colors pointer-events-none"></div>
                                        <p className="text-slate-500 dark:text-text-secondary text-[10px] font-medium uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                            API Connection
                                            <span title="Indicates if the system holds valid Meta Access Tokens and Phone Number IDs." className="cursor-help flex items-center">
                                                <Info className="w-3.5 h-3.5 text-slate-400 hover:text-primary transition-colors" />
                                            </span>
                                        </p>
                                        <div className="flex items-center gap-2 mt-auto">
                                            {stats.waAccountStatus === 'CONNECTED' ? (
                                                <div className="flex items-center gap-1.5 px-2 py-1 bg-green-100 dark:bg-green-500/10 text-green-600 dark:text-green-400 rounded-md text-[11px] font-bold border border-green-200 dark:border-green-500/20 shadow-sm">
                                                    <div className="size-1.5 rounded-full bg-green-500 animate-pulse"></div>
                                                    Configured
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-1.5 px-2 py-1 bg-red-100 dark:bg-red-500/10 text-red-600 dark:text-red-400 rounded-md text-[11px] font-bold border border-red-200 dark:border-red-500/20 shadow-sm">
                                                    <div className="size-1.5 rounded-full bg-red-500"></div>
                                                    Disconnected
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* 2. Account Quality */}
                                    <div className="flex flex-col items-start p-3 bg-slate-50 dark:bg-[#1a2634] rounded-xl border border-slate-200 dark:border-[#2f455a] relative overflow-hidden group hover:border-emerald-400/50 transition-colors">
                                        <div className="absolute -right-4 -top-4 w-16 h-16 bg-emerald-500/5 rounded-full blur-xl group-hover:bg-emerald-500/10 transition-colors pointer-events-none"></div>
                                        <p className="text-slate-500 dark:text-text-secondary text-[10px] font-medium uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                            Quality Rating
                                            <span title="Meta's quality rating for your phone number based on recent customer feedback. High quality reduces the chance of rate limits." className="cursor-help flex items-center">
                                                <Info className="w-3.5 h-3.5 text-slate-400 hover:text-primary transition-colors" />
                                            </span>
                                        </p>
                                        <div className="flex items-center mt-auto w-full gap-1">
                                            <div className={(stats.waAccountQuality === 'YELLOW' || stats.waAccountQuality === 'RED') ? "w-[65%]" : "w-full"}>
                                                {stats.waAccountQuality === 'GREEN' ? (
                                                    <div className="flex items-center justify-center gap-1.5 px-1 py-1 bg-emerald-100 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-md text-[11px] font-bold w-full truncate border border-emerald-200 dark:border-emerald-500/20 shadow-sm">
                                                        <Activity className="w-3 h-3 shrink-0" /> High
                                                    </div>
                                                ) : stats.waAccountQuality === 'YELLOW' ? (
                                                    <div className="flex items-center justify-center gap-1.5 px-1 py-1 bg-yellow-100 dark:bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 rounded-md text-[11px] font-bold w-full truncate border border-yellow-200 dark:border-yellow-500/20 shadow-sm">
                                                        <Activity className="w-3 h-3 shrink-0" /> Medium
                                                    </div>
                                                ) : stats.waAccountQuality === 'RED' ? (
                                                    <div className="flex items-center justify-center gap-1.5 px-1 py-1 bg-red-100 dark:bg-red-500/10 text-red-600 dark:text-red-400 rounded-md text-[11px] font-bold w-full truncate border border-red-200 dark:border-red-500/20 shadow-sm">
                                                        <AlertTriangle className="w-3 h-3 shrink-0" /> Low
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center justify-center gap-1.5 px-1 py-1 bg-slate-200 dark:bg-white/5 text-slate-500 dark:text-slate-400 rounded-md text-[11px] font-bold w-full truncate border border-slate-300 dark:border-white/10 shadow-sm">
                                                        <Activity className="w-3 h-3 shrink-0" /> N/A
                                                    </div>
                                                )}
                                            </div>
                                            {/* Show insights button only when quality is degraded */}
                                            {(stats.waAccountQuality === 'YELLOW' || stats.waAccountQuality === 'RED') && (
                                                <div className="w-[35%]">
                                                    <button
                                                        id="quality-insights-btn"
                                                        onClick={fetchQualityInsights}
                                                        className="flex items-center justify-center gap-1 px-1 py-1 w-full bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 rounded-md text-[10px] font-semibold hover:bg-slate-100 dark:hover:bg-white/10 transition-all shadow-sm truncate"
                                                        title="View block reasons & improvement tips"
                                                    >
                                                        <Info className="w-3 h-3 shrink-0" /> Details
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* 3. Display Name Status */}
                                    <div className="flex flex-col items-start p-3 bg-slate-50 dark:bg-[#1a2634] rounded-xl border border-slate-200 dark:border-[#2f455a] relative overflow-hidden group hover:border-purple-400/50 transition-colors">
                                        <div className="absolute -right-4 -top-4 w-16 h-16 bg-purple-500/5 rounded-full blur-xl group-hover:bg-purple-500/10 transition-colors pointer-events-none"></div>
                                        <p className="text-slate-500 dark:text-text-secondary text-[10px] font-medium uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                            Display Name
                                            <span title="The current approved display name and the status of any recent name change requests from Meta." className="cursor-help flex items-center">
                                                <Info className="w-3.5 h-3.5 text-slate-400 hover:text-primary transition-colors" />
                                            </span>
                                        </p>
                                        
                                        {stats.waDisplayName && (
                                            <div className="text-[12px] font-bold text-slate-700 dark:text-slate-200 truncate w-full mb-1" title={stats.waDisplayName}>
                                                {stats.waDisplayName}
                                            </div>
                                        )}
                                        
                                        <div className="flex items-center gap-2 mt-auto">
                                            {stats.waDisplayNameStatus === 'APPROVED' || stats.waDisplayNameStatus === 'AVAILABLE_WITHOUT_REVIEW' ? (
                                                <div className="flex items-center gap-1.5 px-2 py-1 bg-purple-100 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400 rounded-md text-[10px] font-bold border border-purple-200 dark:border-purple-500/20 shadow-sm">
                                                    <BadgeCheck className="w-3 h-3" /> {stats.waDisplayNameStatus === 'APPROVED' ? 'Approved' : 'Active, no review needed'}
                                                </div>
                                            ) : stats.waDisplayNameStatus === 'PENDING_REVIEW' ? (
                                                <div className="flex items-center gap-1.5 px-2 py-1 bg-yellow-100 dark:bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 rounded-md text-[10px] font-bold border border-yellow-200 dark:border-yellow-500/20 shadow-sm">
                                                    <Info className="w-3 h-3" /> In Review
                                                </div>
                                            ) : stats.waDisplayNameStatus === 'DECLINED' ? (
                                                <div className="flex items-center gap-1.5 px-2 py-1 bg-red-100 dark:bg-red-500/10 text-red-600 dark:text-red-400 rounded-md text-[10px] font-bold border border-red-200 dark:border-red-500/20 shadow-sm">
                                                    <AlertTriangle className="w-3 h-3" /> Rejected
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-1.5 px-2 py-1 bg-slate-200 dark:bg-white/5 text-slate-500 dark:text-slate-400 rounded-md text-[10px] font-bold border border-slate-300 dark:border-white/10 shadow-sm">
                                                    <Info className="w-3 h-3" /> {{ NONE: 'Not submitted', EXPIRED: 'Certificate expired' }[stats.waDisplayNameStatus] || 'Unknown'}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* 4. Payment Method on Meta */}
                                    <div className="col-span-3 flex justify-between items-center gap-3 p-3 bg-slate-50 dark:bg-[#1a2634] rounded-xl border border-slate-200 dark:border-[#2f455a]">
                                        <div className="min-w-0">
                                            <p className="text-slate-500 dark:text-text-secondary text-[10px] font-medium uppercase tracking-wider flex items-center gap-1.5 mb-1">
                                                Meta Payment Method
                                                <span title="Whether a payment method is added to your WhatsApp account on Meta. Without one, Meta delivers only free replies and paid templates fail. Meta does not share the balance, so a payment method with no funds left still shows as added." className="cursor-help flex items-center">
                                                    <Info className="w-3.5 h-3.5 text-slate-400 hover:text-primary transition-colors" />
                                                </span>
                                            </p>
                                            <div className="text-[12px] text-slate-600 dark:text-slate-400">
                                                {waPaymentMethod === false ? (
                                                    <>Paid messages will fail.{' '}
                                                        <a href="https://business.facebook.com/billing_hub/payment_methods" target="_blank" rel="noopener noreferrer" className="text-primary font-semibold hover:underline">Add one in Meta Billing Hub</a>
                                                    </>
                                                ) : waPaymentMethod === true ? 'Meta can charge for paid messages.'
                                                  : waPaymentMethod === undefined ? 'Checking with Meta...'
                                                  : stats.waAccountStatus === 'CONNECTED' ? 'Could not check with Meta right now.' : 'Connect WhatsApp to check.'}
                                            </div>
                                        </div>
                                        {waPaymentMethod === true ? (
                                            <div className="flex items-center gap-1.5 px-2 py-1 bg-green-100 dark:bg-green-500/10 text-green-600 dark:text-green-400 rounded-md text-[11px] font-bold border border-green-200 dark:border-green-500/20 shadow-sm shrink-0">
                                                <CreditCard className="w-3 h-3" /> Added
                                            </div>
                                        ) : waPaymentMethod === false ? (
                                            <div className="flex items-center gap-1.5 px-2 py-1 bg-red-100 dark:bg-red-500/10 text-red-600 dark:text-red-400 rounded-md text-[11px] font-bold border border-red-200 dark:border-red-500/20 shadow-sm shrink-0">
                                                <AlertTriangle className="w-3 h-3" /> Missing
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-1.5 px-2 py-1 bg-slate-200 dark:bg-white/5 text-slate-500 dark:text-slate-400 rounded-md text-[11px] font-bold border border-slate-300 dark:border-white/10 shadow-sm shrink-0">
                                                <Info className="w-3 h-3" /> {waPaymentMethod === undefined ? 'Checking' : 'Unknown'}
                                            </div>
                                        )}
                                    </div>

                                    {/* 5. Messaging Limit & Progress */}
                                    <div className="col-span-3 flex flex-col p-3 bg-slate-50 dark:bg-[#1a2634] rounded-xl border border-slate-200 dark:border-[#2f455a] relative overflow-hidden justify-center">
                                        <div className="flex justify-between items-center w-full">
                                            <div>
                                                <p className="text-slate-500 dark:text-text-secondary text-[10px] font-medium uppercase tracking-wider flex items-center gap-1.5 mb-1">
                                                    Rolling Messaging Limit
                                                    <span title="Meta enforces a rolling 24-hour limit on the number of unique users you can message. Meta does not provide a real-time counter for this." className="cursor-help flex items-center">
                                                        <Info className="w-3.5 h-3.5 text-slate-400 hover:text-primary transition-colors" />
                                                    </span>
                                                </p>
                                                <div className="text-[12px] text-slate-600 dark:text-slate-400">
                                                    <span className="text-slate-900 dark:text-white font-bold text-sm mr-1">{stats.waMessagingTier === 'Unlimited' ? '∞' : stats.waMessagingThreshold ? stats.waMessagingThreshold.toLocaleString() : '—'}</span>
                                                    unique users per 24 hours
                                                </div>
                                            </div>
                                            <span className="text-primary font-bold text-xs bg-primary/10 px-3 py-1.5 rounded-md self-center">{stats.waMessagingTier}</span>
                                        </div>
                                    </div>


                                </div>
                            </div>

                            {/* Quick Actions (2x2) */}
                            <div className="flex flex-col gap-3">
                                <h3 className="text-slate-900 dark:text-white text-lg font-bold">Quick Actions</h3>
                                <div className="grid grid-cols-2 gap-3">
                                    <button
                                        onClick={() => navigate('/contacts', { state: { openAddContact: true } })}
                                        className="flex flex-col items-start p-3 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-[#2f455a] rounded-xl border border-slate-200 dark:border-[#2f455a] transition-all group shadow-sm"
                                    >
                                        <div className="p-2 bg-primary/10 text-primary rounded-lg group-hover:bg-primary group-hover:text-white transition-colors mb-2">
                                            <UserPlus className="w-5 h-5" />
                                        </div>
                                        <div className="text-left">
                                            <p className="text-slate-900 dark:text-white font-bold text-xs leading-tight mb-1">Add Contact</p>
                                            <p className="text-slate-500 dark:text-text-secondary text-[10px] leading-tight">CSV or manual</p>
                                        </div>
                                    </button>
                                    <button
                                        onClick={() => navigate('/templates', { state: { openCreateTemplate: true } })}
                                        className="flex flex-col items-start p-3 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-[#2f455a] rounded-xl border border-slate-200 dark:border-[#2f455a] transition-all group shadow-sm"
                                    >
                                        <div className="p-2 bg-purple-500/10 text-purple-600 dark:text-purple-400 rounded-lg group-hover:bg-purple-500 group-hover:text-white transition-colors mb-2">
                                            <FilePlus className="w-5 h-5" />
                                        </div>
                                        <div className="text-left">
                                            <p className="text-slate-900 dark:text-white font-bold text-xs leading-tight mb-1">Create Template</p>
                                            <p className="text-slate-500 dark:text-text-secondary text-[10px] leading-tight">Submit to Meta</p>
                                        </div>
                                    </button>
                                    <button
                                        onClick={() => navigate('/marketplace')}
                                        className="flex flex-col items-start p-3 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-[#2f455a] rounded-xl border border-slate-200 dark:border-[#2f455a] transition-all group shadow-sm"
                                    >
                                        <div className="p-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-lg group-hover:bg-emerald-500 group-hover:text-white transition-colors mb-2">
                                            <ShoppingBag className="w-5 h-5" />
                                        </div>
                                        <div className="text-left">
                                            <p className="text-slate-900 dark:text-white font-bold text-xs leading-tight mb-1">Addon Market</p>
                                            <p className="text-slate-500 dark:text-text-secondary text-[10px] leading-tight">Unlock powerful tools</p>
                                        </div>
                                    </button>
                                    <button
                                        onClick={() => navigate('/support')}
                                        className="flex flex-col items-start p-3 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-[#2f455a] rounded-xl border border-slate-200 dark:border-[#2f455a] transition-all group shadow-sm"
                                    >
                                        <div className="p-2 bg-rose-500/10 text-rose-600 dark:text-rose-400 rounded-lg group-hover:bg-rose-500 group-hover:text-white transition-colors mb-2">
                                            <HelpCircle className="w-5 h-5" />
                                        </div>
                                        <div className="text-left">
                                            <p className="text-slate-900 dark:text-white font-bold text-xs leading-tight mb-1">Support</p>
                                            <p className="text-slate-500 dark:text-text-secondary text-[10px] leading-tight">Get assistance</p>
                                        </div>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Recent Activity Table */}
                    <div className="flex flex-col gap-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-slate-900 dark:text-white text-lg font-bold">Recent Campaigns</h3>
                            <button
                                onClick={() => navigate('/campaign-list')}
                                className="text-primary text-sm font-medium hover:text-blue-400"
                            >
                                View All
                            </button>
                        </div>
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-surface-dark shadow-sm">
                            <table className="w-full text-left border-collapse bg-white dark:bg-surface-dark transition-colors duration-300">
                                <thead className="bg-slate-50 dark:bg-background-dark text-slate-500 dark:text-text-secondary text-xs uppercase font-medium">
                                    <tr>
                                        <th className="px-4 md:px-6 py-4">Campaign Name</th>
                                        <th className="px-4 md:px-6 py-4">Status</th>
                                        <th className="px-4 md:px-6 py-4">Template</th>
                                        <th className="px-4 md:px-6 py-4">Recipients</th>
                                        <th className="px-4 md:px-6 py-4">Date</th>
                                        <th className="px-4 md:px-6 py-4 text-right">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="text-sm divide-y divide-slate-100 dark:divide-background-dark">
                                    {loading ? (
                                        <tr><td colSpan="6" className="p-4 text-center text-slate-500 dark:text-text-secondary">Loading...</td></tr>
                                    ) : stats.recentCampaigns.length === 0 ? (
                                        <tr><td colSpan="6" className="p-4 text-center text-slate-500 dark:text-text-secondary">No campaigns yet</td></tr>
                                    ) : (
                                        stats.recentCampaigns.map((campaign) => (
                                            <tr key={campaign.id} className="hover:bg-slate-50 dark:hover:bg-[#2f455a] transition-colors text-slate-900 dark:text-white">
                                                <td className="px-4 md:px-6 py-4 font-medium">{campaign.campaignName || 'Untitled Campaign'}</td>
                                                <td className="px-4 md:px-6 py-4">
                                                    {getStatusBadge(campaign.status)}
                                                </td>
                                                <td className="px-4 md:px-6 py-4 text-slate-500 dark:text-text-secondary">{campaign.Template?.name}</td>
                                                <td className="px-4 md:px-6 py-4 text-slate-500 dark:text-text-secondary">{campaign.recipientCount}</td>
                                                <td className="px-4 md:px-6 py-4 text-slate-500 dark:text-text-secondary">{formatDate(campaign.createdAt)}</td>
                                                <td className="px-4 md:px-6 py-4 text-right">
                                                    <button
                                                        onClick={() => navigate(`/campaign-details/${campaign.id}`)}
                                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-text-secondary hover:bg-primary hover:text-white dark:hover:bg-primary dark:hover:text-white transition-all text-xs font-bold group/btn"
                                                    >
                                                        <Eye className="w-4 h-4 transition-transform group-hover/btn:scale-110" />
                                                        View
                                                    </button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {/* View Full AI Token Usage History Button */}
                        <div className="flex justify-end mt-3">
                            <button
                                onClick={() => navigate('/ai-token-history')}
                                className="flex items-center gap-2 px-4 py-2 bg-indigo-50 dark:bg-indigo-900/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 rounded-xl text-sm font-bold transition-all group"
                            >
                                <Zap className="w-4 h-4" />
                                View AI Token Usage History
                                <span className="text-indigo-400 dark:text-indigo-500 group-hover:translate-x-0.5 transition-transform">→</span>
                            </button>
                        </div>
                    </div>
                        </>
                    )}
                </div>
            </div>
            <EmbeddedSignupChecklist
                isOpen={showChecklistModal}
                onClose={() => setShowChecklistModal(false)}
                onProceed={() => {
                    setShowChecklistModal(false);
                    handleFacebookLogin();
                }}
                fbLoading={fbLoading}
            />

            {showUsageModal && <UsageBreakdownModal onClose={() => setShowUsageModal(false)} />}

            {/* ── Quality Insights Modal ────────────────────────────────────────── */}
            <AnimatePresence>
                {showQualityModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                        onClick={(e) => { if (e.target === e.currentTarget) setShowQualityModal(false); }}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.92, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.92, y: 20 }}
                            transition={{ type: 'spring', stiffness: 300, damping: 28 }}
                            className="bg-white dark:bg-[#0f1923] rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-[#1e3048]"
                        >
                            {/* Modal Header */}
                            <div className="sticky top-0 flex items-center justify-between p-5 border-b border-slate-100 dark:border-[#1e3048] bg-white dark:bg-[#0f1923] rounded-t-2xl z-10">
                                <div className="flex items-center gap-3">
                                    <div className={`p-2 rounded-xl ${qualityInsights?.score === 'RED' ? 'bg-red-100 dark:bg-red-500/10' :
                                        qualityInsights?.score === 'YELLOW' ? 'bg-yellow-100 dark:bg-yellow-500/10' :
                                            'bg-slate-100 dark:bg-white/5'
                                        }`}>
                                        <Activity className={`w-5 h-5 ${qualityInsights?.score === 'RED' ? 'text-red-500' :
                                            qualityInsights?.score === 'YELLOW' ? 'text-yellow-500' :
                                                'text-slate-400'
                                            }`} />
                                    </div>
                                    <div>
                                        <h2 className="font-bold text-slate-900 dark:text-white text-base">Quality Rating Insights</h2>
                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                            {qualityInsights?.displayPhoneNumber ? `Phone: ${qualityInsights.displayPhoneNumber}` : 'WhatsApp Number'}
                                        </p>
                                    </div>
                                </div>
                                <button id="close-quality-modal" onClick={() => setShowQualityModal(false)} className="p-2 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg transition-colors">
                                    <XCircle className="w-5 h-5 text-slate-400" />
                                </button>
                            </div>

                            {/* Modal Body */}
                            <div className="p-5 space-y-6">
                                {qualityInsightsLoading ? (
                                    <div className="flex flex-col items-center justify-center py-12 gap-3">
                                        <div className="w-10 h-10 border-4 border-primary/30 border-t-primary rounded-full animate-spin"></div>
                                        <p className="text-sm text-slate-500 dark:text-slate-400">Fetching live data from Meta...</p>
                                    </div>
                                ) : qualityInsights ? (
                                    <>
                                        {/* API error banner */}
                                        {qualityInsights.apiError && (
                                            <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl">
                                                <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                                                <p className="text-xs text-amber-700 dark:text-amber-400">{qualityInsights.apiError}</p>
                                            </div>
                                        )}

                                        {/* Current Score */}
                                        <div className="flex flex-col items-center p-6 mb-6 rounded-2xl border border-slate-100 dark:border-[#1e3048] bg-slate-50 dark:bg-[#0a1520] w-full max-w-sm mx-auto">
                                            <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2 font-medium">Current Score</p>
                                            <div className={`text-4xl font-black ${qualityInsights.score === 'RED' ? 'text-red-500' :
                                                qualityInsights.score === 'YELLOW' ? 'text-yellow-500' :
                                                    qualityInsights.score === 'GREEN' ? 'text-emerald-500' :
                                                        'text-slate-400'
                                                }`}>
                                                {qualityInsights.score === 'RED' ? 'Low' :
                                                    qualityInsights.score === 'YELLOW' ? 'Medium' :
                                                        qualityInsights.score === 'GREEN' ? 'High' : 'Unknown'}
                                            </div>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-3 text-center">
                                                Last checked:<br />
                                                {qualityInsights.fetchedAt ? formatDateTime(qualityInsights.fetchedAt) : '—'}
                                            </p>
                                        </div>

                                        {/* Block Reasons (Vertical Cards) */}
                                        <div className="mb-6">
                                            <p className="text-base font-bold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2">
                                                <AlertTriangle className="w-5 h-5 text-amber-500" />
                                                Block Category Specific
                                            </p>
                                            {qualityInsights.reasons && qualityInsights.reasons.length > 0 ? (
                                                <div className="flex flex-col gap-4">
                                                    {qualityInsights.reasons.map((reason, idx) => (
                                                        <div key={idx} className="flex flex-col p-5 rounded-2xl bg-white dark:bg-[#152330] border border-slate-200 dark:border-[#1e3048] shadow-sm hover:shadow-md transition-shadow">
                                                            <div className="flex items-center gap-2 mb-3">
                                                                <span className={`text-xs font-bold px-2.5 py-1 rounded-md ${reason.severity === 'high' ? 'bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-400' :
                                                                    reason.severity === 'medium' ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400' :
                                                                        'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300'
                                                                    }`}>
                                                                    {idx + 1}. {reason.severity?.toUpperCase()}
                                                                </span>
                                                                <span className="font-bold text-lg text-slate-900 dark:text-white" title={reason.label}>
                                                                    {reason.label}
                                                                </span>
                                                            </div>
                                                            <div className="space-y-4">
                                                                <div>
                                                                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Details</p>
                                                                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{reason.description}</p>
                                                                </div>
                                                                <div className="pt-3 border-t border-slate-100 dark:border-white/5">
                                                                    <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-1 flex items-center gap-1">
                                                                        <ShieldCheck className="w-3.5 h-3.5" /> Prevention
                                                                    </p>
                                                                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{reason.prevention}</p>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="p-6 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200 dark:border-white/10 text-center">
                                                    <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                                                    <p className="text-base font-semibold text-slate-800 dark:text-slate-200">No specific block reasons returned by Meta.</p>
                                                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto">This usually happens when your rating just dropped and data is still aggregating, or your volume is too low to pinpoint a specific cause.</p>
                                                </div>
                                            )}
                                        </div>

                                        {/* Paused Templates */}
                                        {qualityInsights.pausedTemplates && qualityInsights.pausedTemplates.length > 0 && (
                                            <div>
                                                <p className="text-base font-bold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2">
                                                    <XCircle className="w-5 h-5 text-red-500" />
                                                    Paused Templates Requiring Attention
                                                </p>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                    {qualityInsights.pausedTemplates.map((t) => (
                                                        <div key={t.id} className="flex flex-col p-4 bg-red-50 dark:bg-red-500/5 border border-red-200 dark:border-red-500/20 rounded-2xl">
                                                            <div className="flex justify-between items-start mb-2">
                                                                <p className="text-base font-bold text-slate-900 dark:text-white">{t.name}</p>
                                                                <span className="text-xs px-2 py-1 bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-400 font-bold rounded-md uppercase">PAUSED</span>
                                                            </div>
                                                            <p className="text-sm text-slate-600 dark:text-slate-400 mb-3 flex-1">
                                                                {t.pauseReason ? `Reason: ${t.pauseReason}` : 'Paused by Meta due to poor user feedback.'}
                                                            </p>
                                                            <button
                                                                onClick={() => { setShowQualityModal(false); navigate('/templates'); }}
                                                                className="w-full py-2 bg-white dark:bg-[#1a2936] text-sm text-slate-800 dark:text-slate-200 font-bold rounded-xl border border-slate-200 dark:border-white/10 hover:border-primary hover:text-primary transition-colors"
                                                            >
                                                                Review & Edit Template
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Expandable Recovery Section */}
                                        <div className="mt-6 border border-primary/20 rounded-2xl bg-primary/5 dark:bg-primary/10 overflow-hidden">
                                            <button
                                                onClick={() => setShowRecoverySection(!showRecoverySection)}
                                                className="w-full p-5 flex items-center justify-between text-left hover:bg-primary/10 transition-colors"
                                            >
                                                <div className="flex items-center gap-2">
                                                    <ShieldCheck className="w-5 h-5 text-primary" />
                                                    <span className="text-sm font-bold text-slate-800 dark:text-slate-200">How to Recover Your Rating</span>
                                                </div>
                                                <ChevronDown className={`w-5 h-5 text-slate-500 transition-transform ${showRecoverySection ? 'rotate-180' : ''}`} />
                                            </button>
                                            <AnimatePresence>
                                                {showRecoverySection && (
                                                    <motion.div
                                                        initial={{ height: 0, opacity: 0 }}
                                                        animate={{ height: 'auto', opacity: 1 }}
                                                        exit={{ height: 0, opacity: 0 }}
                                                        className="overflow-hidden"
                                                    >
                                                        <div className="p-5 pt-0">
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                                                                <ul className="space-y-3">
                                                                    <li className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                                                                        <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0"></div>
                                                                        <span>Pause all promotional broadcasts immediately.</span>
                                                                    </li>
                                                                    <li className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                                                                        <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0"></div>
                                                                        <span>Limit messaging to transactional (OTPs, updates) for now.</span>
                                                                    </li>
                                                                </ul>
                                                                <ul className="space-y-3">
                                                                    <li className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                                                                        <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0"></div>
                                                                        <span>Clean contact lists of unengaged or non-opted-in users.</span>
                                                                    </li>
                                                                    <li className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                                                                        <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0"></div>
                                                                        <span>Ensure an explicit "Opt-out" button exists in future marketing.</span>
                                                                    </li>
                                                                </ul>
                                                            </div>
                                                            <div className="p-3 bg-white dark:bg-black/20 rounded-xl border border-slate-200 dark:border-white/10 flex items-start gap-3">
                                                                <Info className="w-5 h-5 text-blue-500 mt-0.5 flex-shrink-0" />
                                                                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                                                    <strong>Did you know?</strong> WhatsApp quality ratings are calculated based on the past 7 days of message quality. By strictly following best practices now, your score will naturally reset and recover within the next 7 days.
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>
                                        <div ref={recoveryEndRef} />
                                    </>
                                ) : null}
                            </div>

                            {/* Modal Footer */}
                            <div className="sticky bottom-0 flex items-center justify-between p-4 border-t border-slate-100 dark:border-[#1e3048] bg-white dark:bg-[#0f1923] rounded-b-2xl">
                                <button
                                    onClick={fetchQualityInsights}
                                    disabled={qualityInsightsLoading}
                                    className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-primary border border-primary/30 rounded-xl hover:bg-primary/5 transition-all disabled:opacity-50"
                                >
                                    <svg className={`w-4 h-4 ${qualityInsightsLoading ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                                    Refresh
                                </button>
                                <button
                                    onClick={() => setShowQualityModal(false)}
                                    className="px-5 py-2 text-sm font-bold bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl hover:opacity-90 transition-opacity"
                                >
                                    Close
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

        </div>
    );
};

export default Dashboard;
