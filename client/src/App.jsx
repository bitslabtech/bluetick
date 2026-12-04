import React, { Suspense, useEffect, useState } from 'react';
import axios from 'axios';
import { BrowserRouter as Router, Routes, Route, useLocation, useNavigate, Navigate, useParams } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import GuestRoute from './components/GuestRoute';
import { UIProvider } from './context/UIContext';
import { NotificationProvider } from './context/NotificationContext';
import { SocketProvider } from './context/SocketContext';
import { PaymentRedirectHandler } from './components/PaymentRedirectHandler';
import { StoreCustomerProvider } from './context/StoreCustomerContext';
import AnalyticsListener from './components/AnalyticsListener';
import { isPlatformDomain } from './utils/storeRouting';

// ── Code-Split Pages & Layouts (React.lazy) ──────────────────────────────────
// Each page/layout loads as a separate JS chunk only when navigated to.
// This ensures authenticated dashboard components (Layout, Sidebar, etc.)
// are NEVER loaded on public routes like the landing page.
const Layout = React.lazy(() => import('./components/Layout'));
const Setup = React.lazy(() => import('./pages/Setup'));
const Dashboard = React.lazy(() => import('./pages/Dashboard'));
const Contacts = React.lazy(() => import('./pages/Contacts'));
const Templates = React.lazy(() => import('./pages/Templates'));
const Campaigns = React.lazy(() => import('./pages/Campaigns'));
const Reports = React.lazy(() => import('./pages/Reports'));
const Settings = React.lazy(() => import('./pages/Settings'));
const Marketplace = React.lazy(() => import('./pages/Marketplace'));
const AddonDetail = React.lazy(() => import('./pages/AddonDetail'));
const Integrations = React.lazy(() => import('./pages/Integrations'));
const WhatsAppInbox = React.lazy(() => import('./pages/WhatsAppInbox'));
const WhatsAppSettings = React.lazy(() => import('./pages/WhatsAppSettings'));
const WhatsAppUsage = React.lazy(() => import('./pages/WhatsAppUsage'));
const Calls = React.lazy(() => import('./pages/Calls'));
const PublicForm = React.lazy(() => import('./pages/PublicForm'));
const Login = React.lazy(() => import('./pages/Login'));
const ForgotPassword = React.lazy(() => import('./pages/ForgotPassword'));
const Register = React.lazy(() => import('./pages/Register'));
const SuperAdminDashboard = React.lazy(() => import('./pages/SuperAdminDashboard'));
const AdminUsers = React.lazy(() => import('./pages/AdminUsers'));
const AdminPlans = React.lazy(() => import('./pages/AdminPlans'));
const AdminPurchases = React.lazy(() => import('./pages/AdminPurchases'));
const AdminPurchasesInvoices = React.lazy(() => import('./pages/AdminPurchasesInvoices'));
const AdminNotifications = React.lazy(() => import('./pages/AdminNotifications'));
const AdminActivityLogs = React.lazy(() => import('./pages/AdminActivityLogs'));
const AdminAITokenUsers = React.lazy(() => import('./pages/AdminAITokenUsers'));
const AdminTechPartners = React.lazy(() => import('./pages/AdminTechPartners'));
const AdminNfcManager = React.lazy(() => import('./pages/AdminNfcManager'));
const AdminInvoices = React.lazy(() => import('./pages/AdminInvoices'));
const Team = React.lazy(() => import('./pages/Team'));
const TeamMemberAnalytics = React.lazy(() => import('./pages/TeamMemberAnalytics'));
const AdminSupport = React.lazy(() => import('./pages/AdminSupport'));
const AdminLandingPage = React.lazy(() => import('./pages/AdminLandingPage'));
const AdminMessages = React.lazy(() => import('./pages/AdminMessages'));
const AdminAddons = React.lazy(() => import('./pages/AdminAddons'));
const AdminAddonConfig = React.lazy(() => import('./pages/AdminAddonConfig'));
const AiBotSettings = React.lazy(() => import('./pages/AiBotSettings'));
const WhatsAppFormsBuilder = React.lazy(() => import('./pages/addons/WhatsAppFormsBuilder'));
const StorePage = React.lazy(() => import('./pages/Store'));
const FlowBotBuilder = React.lazy(() => import('./pages/FlowBot'));
const FlowList = React.lazy(() => import('./pages/FlowBot/FlowList'));
const AdminSystemControls = React.lazy(() => import('./pages/AdminSystemControls'));
const AdminReferralSettings = React.lazy(() => import('./pages/AdminReferralSettings'));
const Support = React.lazy(() => import('./pages/Support'));
const UserNotifications = React.lazy(() => import('./pages/UserNotifications'));
const AdminAlerts = React.lazy(() => import('./pages/AdminAlerts'));
const CampaignList = React.lazy(() => import('./pages/CampaignList'));
const CampaignDetails = React.lazy(() => import('./pages/CampaignDetails'));
const LandingPage = React.lazy(() => import('./pages/LandingPage'));
const BlogList = React.lazy(() => import('./pages/BlogList'));
const BlogPost = React.lazy(() => import('./pages/BlogPost'));
const Checkout = React.lazy(() => import('./pages/Checkout'));
const ManualPaymentPending = React.lazy(() => import('./pages/ManualPaymentPending'));
const Billing = React.lazy(() => import('./pages/Billing'));
const UpgradeFunnel = React.lazy(() => import('./pages/UpgradeFunnel'));
const AiTokenHistory = React.lazy(() => import('./pages/AiTokenHistory'));
const Referrals = React.lazy(() => import('./pages/Referrals'));
const TechPartner = React.lazy(() => import('./pages/TechPartner'));
const NfcSetup = React.lazy(() => import('./pages/NfcSetup'));
const CTWAAnalytics = React.lazy(() => import('./pages/CTWAAnalytics'));
const GoogleRelay = React.lazy(() => import('./pages/GoogleRelay'));
const WALinksGenerator = React.lazy(() => import('./pages/WALinksGenerator'));
const MetaAdsDashboard = React.lazy(() => import('./pages/MetaAdsManager/MetaAdsDashboard'));
const MetaAdsWizard = React.lazy(() => import('./pages/MetaAdsManager/MetaAdsWizard'));
const MetaAdCampaignDetails = React.lazy(() => import('./pages/MetaAdsManager/MetaAdCampaignDetails'));
const GrowthHub = React.lazy(() => import('./pages/GrowthHub/GrowthHub'));
const WaStoreList = React.lazy(() => import('./pages/WaStoreManager/WaStoreList'));
const WaStoreLayout = React.lazy(() => import('./pages/WaStoreManager/WaStoreLayout'));
const WaProductList = React.lazy(() => import('./pages/WaStoreManager/WaProductList'));
const WaStoreThemes = React.lazy(() => import('./pages/WaStoreManager/WaStoreThemes'));
const WaStoreSettings = React.lazy(() => import('./pages/WaStoreManager/WaStoreSettings'));
const WaStoreInventory = React.lazy(() => import('./pages/WaStoreManager/WaStoreInventory'));
const WaStoreBasicDetails = React.lazy(() => import('./pages/WaStoreManager/WaStoreBasicDetails'));
const WaStoreOrders = React.lazy(() => import('./pages/WaStoreManager/WaStoreOrders'));
const WaStorePOS = React.lazy(() => import('./pages/WaStoreManager/WaStorePOS'));
const WaStoreCategories = React.lazy(() => import('./pages/WaStoreManager/WaStoreCategories'));
const WaStoreCoupons = React.lazy(() => import('./pages/WaStoreManager/WaStoreCoupons'));
const WaStoreSEO = React.lazy(() => import('./pages/WaStoreManager/WaStoreSEO'));
const WaStoreNavigation = React.lazy(() => import('./pages/WaStoreManager/WaStoreNavigation'));
const WaStoreMobileNavigation = React.lazy(() => import('./pages/WaStoreManager/WaStoreMobileNavigation'));
const WaStoreTopBar = React.lazy(() => import('./pages/WaStoreManager/WaStoreTopBar'));
const WaStorePolicies = React.lazy(() => import('./pages/WaStoreManager/WaStorePolicies'));
const WaStoreAnalytics = React.lazy(() => import('./pages/WaStoreManager/WaStoreAnalytics'));
const WaStoreNotifications = React.lazy(() => import('./pages/WaStoreManager/WaStoreNotifications'));
const WaStoreCustomers = React.lazy(() => import('./pages/WaStoreManager/WaStoreCustomers'));
const WaStoreAbandonedCart = React.lazy(() => import('./pages/WaStoreManager/WaStoreAbandonedCart'));
const WaStoreShoppableVideos = React.lazy(() => import('./pages/WaStoreManager/WaStoreShoppableVideos'));
const WaStoreVisualEditor = React.lazy(() => import('./pages/WaStoreManager/WaStoreVisualEditor'));
const QuotationList = React.lazy(() => import('./pages/WaStoreManager/Quotations/QuotationList'));
const QuotationEditor = React.lazy(() => import('./pages/WaStoreManager/Quotations/QuotationEditor'));
const QuotationDetail = React.lazy(() => import('./pages/WaStoreManager/Quotations/QuotationDetail'));
const QuotationSettings = React.lazy(() => import('./pages/WaStoreManager/Quotations/QuotationSettings'));

const PublicWaStore = React.lazy(() => import('./pages/PublicWaStore'));
const PublicWaStoreCategories = React.lazy(() => import('./pages/PublicWaStoreCategories'));
const PublicWaStoreCategory = React.lazy(() => import('./pages/PublicWaStoreCategory'));
const PublicWaStorePage = React.lazy(() => import('./pages/PublicWaStorePage'));
const PublicWaProduct = React.lazy(() => import('./pages/PublicWaProduct'));
const PublicWaStoreVerify = React.lazy(() => import('./pages/PublicWaStoreVerify'));
const PublicWaStoreOrderSuccess = React.lazy(() => import('./pages/PublicWaStoreOrderSuccess'));
const StoreLoginPage = React.lazy(() => import('./pages/StoreCustomer/StoreLoginPage'));
const StoreRegisterPage = React.lazy(() => import('./pages/StoreCustomer/StoreRegisterPage'));
const StoreAccountPage = React.lazy(() => import('./pages/StoreCustomer/StoreAccountPage'));
const StoreForgotPasswordPage = React.lazy(() => import('./pages/StoreCustomer/StoreForgotPasswordPage'));
const StoreResetPasswordPage = React.lazy(() => import('./pages/StoreCustomer/StoreResetPasswordPage'));
const VcardLayout = React.lazy(() => import('./pages/VcardManager/VcardLayout'));
const VcardDashboard = React.lazy(() => import('./pages/VcardManager/VcardDashboard'));
const VcardList = React.lazy(() => import('./pages/VcardManager/VcardList'));
const VcardEnquiries = React.lazy(() => import('./pages/VcardManager/VcardEnquiries'));
const VcardBookings = React.lazy(() => import('./pages/VcardManager/VcardBookings'));
const VcardSettings = React.lazy(() => import('./pages/VcardManager/VcardSettings'));
const VcardBuilder = React.lazy(() => import('./pages/VcardManager/VcardBuilder'));
const PublicVcard = React.lazy(() => import('./pages/PublicVcard'));
const PrivacyPolicy = React.lazy(() => import('./pages/PrivacyPolicy'));
const TermsOfService = React.lazy(() => import('./pages/TermsOfService'));
const RefundPolicy = React.lazy(() => import('./pages/RefundPolicy'));
const AboutUs = React.lazy(() => import('./pages/AboutUs'));
const ContactUs = React.lazy(() => import('./pages/ContactUs'));
const Pricing = React.lazy(() => import('./pages/Pricing'));
const FAQ = React.lazy(() => import('./pages/FAQ'));
const PartnerWithUs = React.lazy(() => import('./pages/PartnerWithUs'));
const CustomPublicPage = React.lazy(() => import('./pages/CustomPublicPage'));
const FeaturePage = React.lazy(() => import('./pages/FeaturePage'));
const MediaGallery = React.lazy(() => import('./pages/MediaGallery'));
const NotFound404 = React.lazy(() => import('./pages/NotFound404'));
const StoreNotFound = React.lazy(() => import('./components/StoreNotFound'));

// Simple Loading Component
const Loading = () => (
    <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
    </div>
);

// ── Global Referral Code Capture ──────────────────────────────────────────────
// Persists ?ref= from ANY page into localStorage for 30 days.
// So even if a user clicks a referral link that goes to the homepage or blog,
// the code is captured and used automatically when they later register.
const REF_KEY = 'referral_code';
const REF_EXPIRY_KEY = 'referral_code_expiry';
const REF_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const PARTNER_KEY = 'partner_code';
const PARTNER_EXPIRY_KEY = 'partner_code_expiry';
const PARTNER_TTL_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

function UiScale() {
    const { pathname } = useLocation();
    useEffect(() => {
        const isPublicPage = pathname.startsWith('/store/') || pathname.startsWith('/vecards/') || !isPlatformDomain(window.location.hostname);
        document.documentElement.toggleAttribute('data-no-scale', isPublicPage);
    }, [pathname]);
    return null;
}

function ReferralCapture() {
    const location = useLocation();
    useEffect(() => {
        const params = new URLSearchParams(location.search);

        // Capture ?ref= for user-to-user referral
        const ref = params.get('ref');
        if (ref) {
            localStorage.setItem(REF_KEY, ref);
            localStorage.setItem(REF_EXPIRY_KEY, (Date.now() + REF_TTL_MS).toString());
        }

        // Capture ?partner= for B2B Tech Partner attribution
        const partner = params.get('partner');
        if (partner) {
            localStorage.setItem(PARTNER_KEY, partner.toUpperCase());
            localStorage.setItem(PARTNER_EXPIRY_KEY, (Date.now() + PARTNER_TTL_MS).toString());
        }
    }, [location.search]);
    return null;
}
// ─────────────────────────────────────────────────────────────────────────────

// ── Setup Redirect ────────────────────────────────────────────────────────────
// Checks if the app has been configured. If not, redirects to /setup.
// Skipped on public-facing routes that don't require setup to function.
function SetupRedirect() {
    const navigate = useNavigate();
    const location = useLocation();
    useEffect(() => {
        // Skip on /setup (already there) and public-facing routes that need no check
        const publicPrefixes = ['/store/', '/v/', '/n/', '/form/', '/verify', '/blog', '/faq', '/pricing', '/features/', '/whatsapp-business-api'];
        if (location.pathname === '/setup') return;
        if (publicPrefixes.some(prefix => location.pathname.startsWith(prefix))) return;
        axios.get(`${import.meta.env.VITE_API_URL}/api/setup/status`)
            .then(r => {
                if (!r.data.setupComplete) {
                    navigate('/setup', { replace: true });
                }
            })
            .catch(() => {
                // If backend is unreachable, let app load normally
            });
    }, []); // eslint-disable-line
    return null;
}
// ─────────────────────────────────────────────────────────────────────────────

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null, isChunkLoadError: false };
    }

    static getDerivedStateFromError(error) {
        const isChunkLoadError = error?.name === 'ChunkLoadError' || 
            (error?.message && (
                error.message.includes('Failed to fetch dynamically imported module') ||
                error.message.includes('Importing a module script failed')
            ));
        return { hasError: true, error, isChunkLoadError };
    }

    componentDidCatch(error, errorInfo) {
        if (this.state.isChunkLoadError) {
            const lastReload = parseInt(sessionStorage.getItem('last_chunk_error_reload') || '0', 10);
            const now = Date.now();
            if (now - lastReload > 10000) {
                sessionStorage.setItem('last_chunk_error_reload', now.toString());
                window.location.reload(true);
                return; // ← skip crash report — this is a self-healing deploy update, not a real crash
            }
            // If we already reloaded recently and still failing, fall through and report it
        }
        
        console.error("Uncaught error:", error, errorInfo);
        this.setState({ errorInfo });

        // Report crash to backend silently (skip for chunk load errors — they self-heal via reload)
        if (!this.state.isChunkLoadError) {
            try {
                axios.post(`${import.meta.env.VITE_API_URL}/api/admin-notifications/public/crash-report`, {
                    message: error.toString(),
                    stack: errorInfo.componentStack,
                    url: window.location.href,
                    userId: localStorage.getItem('user_id') || 'unknown'
                }).catch(e => console.error("Failed to report crash:", e));
            } catch (e) {
                // Ignore reporting errors to avoid infinite loops
            }
        }
    }

    render() {
        if (this.state.hasError) {
            if (this.state.isChunkLoadError) {
                return (
                    <div className="flex items-center justify-center min-h-screen">
                        <div className="text-center">
                            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto mb-4"></div>
                            <p className="text-gray-600">Updating application to the latest version...</p>
                        </div>
                    </div>
                );
            }
            return (
                <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-background-dark p-4">
                    <div className="bg-white dark:bg-surface-dark p-8 rounded-2xl shadow-xl max-w-md w-full text-center border border-slate-200 dark:border-white/5">
                        <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
                            <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
                            </svg>
                        </div>
                        <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-3">Oops! Something went wrong.</h1>
                        <p className="text-slate-500 dark:text-slate-400 mb-8 leading-relaxed">
                            We've been notified about this issue and our team is looking into it. Please try reloading the page or return to your dashboard.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-3 justify-center">
                            <button
                                onClick={() => window.location.reload()}
                                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-medium transition-colors"
                            >
                                Reload Page
                            </button>
                            <button
                                onClick={() => window.location.href = '/dashboard'}
                                className="px-5 py-2.5 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-white border border-slate-200 dark:border-white/10 rounded-xl font-medium transition-colors"
                            >
                                Go to Dashboard
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}


/**
 * StoreAuthRoute — wraps store customer account pages with StoreCustomerProvider.
 * Also loads the store data so we can pass it (theme color, logo) to auth pages.
 */
function StoreAuthRoute({ page, customSlug }) {
    const params = useParams();
    const slug = customSlug || params.slug;
    const [store, setStore] = useState(null);
    const [products, setProducts] = useState([]);

    useEffect(() => {
        axios.get(`${import.meta.env.VITE_API_URL}/api/wastore/public/${slug}`)
            .then(res => {
                setStore(res.data.store);
                setProducts(res.data.products || []);
            })
            .catch(() => {});
    }, [slug]);

    const pageMap = {
        login:    <StoreLoginPage store={store} products={products} />,
        register: <StoreRegisterPage store={store} products={products} />,
        account:  <StoreAccountPage store={store} products={products} />,
        forgot:   <StoreForgotPasswordPage store={store} products={products} />,
        reset:    <StoreResetPasswordPage store={store} products={products} />,
    };

    return (
        <StoreCustomerProvider slug={slug}>
            <Suspense fallback={null}>
                {pageMap[page]}
            </Suspense>
        </StoreCustomerProvider>
    );
}

function CustomDomainRouter({ children }) {
    const [storeSlug, setStoreSlug] = useState(null);
    const [loading, setLoading] = useState(true);
    const [domainError, setDomainError] = useState(false);

    useEffect(() => {
        const hostname = window.location.hostname;
        // Ignore platform domains (localhost, IP, sslip.io, VITE_PLATFORM_DOMAIN, etc.)
        // isPlatformDomain reads VITE_PLATFORM_DOMAIN — change only the env var, never the code.
        if (isPlatformDomain(hostname)) {
            setLoading(false);
            return;
        }

        // It's a custom domain, check backend to see if it maps to any store
        axios.get(`${import.meta.env.VITE_API_URL}/api/wastore/public/domain/${hostname}`)
            .then(res => {
                setStoreSlug(res.data.store.slug);
            })
            .catch((err) => {
                console.warn('Custom domain not recognized by platform or store is inactive/expired');
                // If it's a 403 (expired plan) or 404 (store not found on this domain),
                // we should show the StoreNotFound page instead of the SaaS platform.
                if (err.response && (err.response.status === 403 || err.response.status === 404)) {
                    setDomainError(true);
                } else {
                    // For other generic network errors, we might still want to show an error,
                    // but falling back to domainError ensures it doesn't bleed into the SaaS platform.
                    setDomainError(true);
                }
            })
            .finally(() => {
                setLoading(false);
            });
    }, []);

    if (loading) return <Loading />;

    if (domainError) {
        return (
            <Routes>
                <Route path="*" element={<StoreNotFound slug="custom-domain" />} />
            </Routes>
        );
    }

    if (storeSlug) {
        // Render custom domain store routing
        return (
            <Routes>
                <Route path="/verify" element={<PublicWaStoreVerify />} />
                <Route path="/order-success" element={<PublicWaStoreOrderSuccess />} />
                <Route path="/product/:productId" element={<PublicWaProduct customSlug={storeSlug} />} />
                <Route path="/categories" element={<PublicWaStoreCategories customSlug={storeSlug} />} />
                <Route path="/category/:categoryName" element={<PublicWaStoreCategory customSlug={storeSlug} />} />
                <Route path="/pages/:pageType" element={<PublicWaStorePage customSlug={storeSlug} />} />
                
                {/* Custom Domain Customer Account Routes */}
                <Route path="/account/login" element={<StoreAuthRoute page="login" customSlug={storeSlug} />} />
                <Route path="/account/register" element={<StoreAuthRoute page="register" customSlug={storeSlug} />} />
                <Route path="/account" element={<StoreAuthRoute page="account" customSlug={storeSlug} />} />
                <Route path="/account/forgot-password" element={<StoreAuthRoute page="forgot" customSlug={storeSlug} />} />
                <Route path="/account/reset-password" element={<StoreAuthRoute page="reset" customSlug={storeSlug} />} />
                <Route path="/" element={<PublicWaStore customSlug={storeSlug} />} />
                <Route path="*" element={<PublicWaStorePage customPageType="404" customSlug={storeSlug} />} />
            </Routes>
        );
    }

    return children;
}

// Sync visual editor iframes routes
function EditorSync() {
    const location = useLocation();
    const navigate = useNavigate();
    
    const [isEditor] = useState(() => {
        if (window.self === window.top) return false;
        return new URLSearchParams(window.location.search).get('editor') === 'true';
    });

    useEffect(() => {
        if (!isEditor) return;

        window.__VSE_IFRAME_ID = window.__VSE_IFRAME_ID || Math.random().toString(36).substr(2, 9);
        window.parent.postMessage({
            type: 'VSE_ROUTE_CHANGE',
            pathname: location.pathname,
            search: location.search,
            senderId: window.__VSE_IFRAME_ID
        }, window.location.origin);
    }, [location.pathname, location.search, isEditor]);

    useEffect(() => {
        if (!isEditor) return;
        
        let isSyncingScroll = false;
        let syncTimeout = null;

        const SECTION_DOM_IDS = {
            hero:        'section-hero',
            categories:  'section-categories',
            collections: 'section-collections',
            videos:      'section-videos',
            trending:    'section-trending',
            products:    'all-products-grid',
            topbar:      'store-topbar',
            footer:      'store-footer',
        };
        
        const handleMessage = (event) => {
            if (event.origin !== window.location.origin) return;
            if (event.data?.type === 'VSE_SYNC_ROUTE') {
                if (event.data.senderId === window.__VSE_IFRAME_ID) return;
                if (location.pathname !== event.data.pathname || location.search !== event.data.search) {
                    navigate(event.data.pathname + (event.data.search || ''), { replace: true });
                }
            }
            if (event.data?.type === 'VSE_SYNC_SCROLL') {
                if (event.data.senderId === window.__VSE_IFRAME_ID) return;
                isSyncingScroll = true;
                
                let targetTop = 0;
                let foundSection = false;
                const maxScrollable = document.documentElement.scrollHeight - window.innerHeight;
                
                if (event.data.currentId && event.data.nextId) {
                    const { currentId, nextId, fraction } = event.data;
                    
                    let y1 = 0;
                    if (currentId === 'bottom') y1 = maxScrollable;
                    else if (currentId !== 'top') {
                        const el = document.getElementById(currentId);
                        if (el) y1 = window.scrollY + el.getBoundingClientRect().top;
                    }
                    
                    let y2 = maxScrollable;
                    if (nextId === 'top') y2 = 0;
                    else if (nextId !== 'bottom') {
                        const el = document.getElementById(nextId);
                        if (el) y2 = window.scrollY + el.getBoundingClientRect().top;
                    }
                    
                    targetTop = y1 + (y2 - y1) * fraction;
                    foundSection = true;
                }
                if (!foundSection && event.data.scrollPercent !== undefined) {
                    targetTop = maxScrollable > 0 ? event.data.scrollPercent * maxScrollable : 0;
                }
                
                // Clamp targetTop to valid bounds
                targetTop = Math.max(0, Math.min(targetTop, maxScrollable));

                window.scrollTo({ top: targetTop, behavior: 'instant' });

                // Fallback: If an inner wrapper is the actual scroll container, scroll it too
                const innerWrapper = document.getElementById('root')?.firstElementChild;
                if (innerWrapper && innerWrapper.scrollHeight > innerWrapper.clientHeight) {
                    const innerScrollable = innerWrapper.scrollHeight - innerWrapper.clientHeight;
                    let innerTarget = foundSection ? targetTop : (event.data.scrollPercent || 0) * innerScrollable;
                    innerTarget = Math.max(0, Math.min(innerTarget, innerScrollable));
                    innerWrapper.scrollTo({ top: innerTarget, behavior: 'instant' });
                }

                clearTimeout(syncTimeout);
                syncTimeout = setTimeout(() => { isSyncingScroll = false; }, 50);
            }
        };

        const handleScroll = (e) => {
            if (isSyncingScroll) return;
            
            // Get scroll position from whichever element is scrolling
            const target = e.target === document ? document.documentElement : e.target;
            
            // Only sync if the scroll came from the main window or the root layout wrapper
            const isMainScroll = target === document.documentElement || target === document.body || target.id === 'root' || target === document.getElementById('root')?.firstElementChild;
            if (!isMainScroll) return;

            const scrollTop = target.scrollTop || window.scrollY || 0;
            const scrollHeight = target.scrollHeight || document.documentElement.scrollHeight;
            const clientHeight = target.clientHeight || window.innerHeight;
            
            const scrollable = scrollHeight - clientHeight;
            if (scrollable <= 0) return; // Prevent horizontal slider scrolls from resetting to top
            
            const positions = [];
            positions.push({ id: 'top', y: 0 });
            
            const elements = Object.values(SECTION_DOM_IDS)
                .map(id => document.getElementById(id))
                .filter(el => el);
            
            for (const el of elements) {
                positions.push({ id: el.id, y: window.scrollY + el.getBoundingClientRect().top });
            }
            
            positions.push({ id: 'bottom', y: scrollable });
            
            // Sort ascending by Y coordinate
            positions.sort((a, b) => a.y - b.y);
            
            let currentId = 'top';
            let nextId = 'bottom';
            let fraction = 0;
            
            for (let i = 0; i < positions.length - 1; i++) {
                const p1 = positions[i];
                let p2 = null;
                for (let j = i + 1; j < positions.length; j++) {
                    if (positions[j].y > p1.y) {
                        p2 = positions[j];
                        break;
                    }
                }
                
                if (!p2) break;
                
                if (scrollTop >= p1.y && scrollTop <= p2.y) {
                    currentId = p1.id;
                    nextId = p2.id;
                    fraction = (scrollTop - p1.y) / (p2.y - p1.y);
                    break;
                }
            }

            const scrollPercent = scrollTop / scrollable;
            
            window.parent.postMessage({ 
                type: 'VSE_SCROLL', 
                scrollPercent, 
                currentId,
                nextId,
                fraction,
                senderId: window.__VSE_IFRAME_ID 
            }, window.location.origin);
        };

        window.addEventListener('message', handleMessage);
        window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
        
        return () => {
            window.removeEventListener('message', handleMessage);
            window.removeEventListener('scroll', handleScroll, { capture: true });
            clearTimeout(syncTimeout);
        };
    }, [location.pathname, location.search, navigate, isEditor]);

    return null;
}

function App() {
    return (
        <ThemeProvider>
            <ErrorBoundary>
                <AuthProvider>
                    <UIProvider>
                        <SocketProvider>
                            <NotificationProvider>
                            <Router>
                                <AnalyticsListener />
                                <EditorSync />
                                <UiScale />
                                <ReferralCapture />
                                <Toaster position="top-right" />
                                <PaymentRedirectHandler />
                                <Suspense fallback={<Loading />}>
                                    <SetupRedirect />
                                    <CustomDomainRouter>
                                        <Routes>
                                        <Route path="/setup" element={<Setup />} />
                                        <Route path="/" element={<LandingPage />} />
                                        <Route path="/blog" element={<BlogList />} />
                                        <Route path="/blog/:slug" element={<BlogPost />} />
                                        <Route path="/f/:id" element={<PublicForm />} /> {/* NEW: Public form viewer */}
                                        <Route path="/vecards/:slug" element={<PublicVcard />} /> {/* NEW: Public Digital Business Card */}
                                        <Route path="/nfc/setup/:shortCode" element={<NfcSetup />} /> {/* NEW: NFC Setup */}
                                        <Route path="/store/:slug" element={<PublicWaStore />} /> {/* Public WhatsApp Store */}
                                        <Route path="/store/:slug/verify" element={<PublicWaStoreVerify />} />
                                        <Route path="/store/:slug/order-success" element={<PublicWaStoreOrderSuccess />} />
                                        <Route path="/store/:slug/product/:productId" element={<PublicWaProduct />} /> {/* Single Product */}
                                        <Route path="/store/:slug/categories" element={<PublicWaStoreCategories />} /> {/* All Categories Page */}
                                        <Route path="/store/:slug/category/:categoryName" element={<PublicWaStoreCategory />} /> {/* Category Page */}
                                        <Route path="/store/:slug/pages/:pageType" element={<PublicWaStorePage />} /> {/* Dedicated Policy Page */}
                                        {/* Store Customer Account Routes - wrapped with auth context */}
                                        <Route path="/store/:slug/account/login" element={<StoreAuthRoute page="login" />} />
                                        <Route path="/store/:slug/account/register" element={<StoreAuthRoute page="register" />} />
                                        <Route path="/store/:slug/account" element={<StoreAuthRoute page="account" />} />
                                        <Route path="/store/:slug/account/forgot-password" element={<StoreAuthRoute page="forgot" />} />
                                        <Route path="/store/:slug/account/reset-password" element={<StoreAuthRoute page="reset" />} />
                                        
                                        {/* Catch-all for invalid paths inside a store */}
                                        <Route path="/store/:slug/*" element={<PublicWaStorePage customPageType="404" />} />

                                        <Route element={<GuestRoute />}>
                                            <Route path="/login" element={<Login />} />
                                            <Route path="/forgot-password" element={<ForgotPassword />} />
                                            <Route path="/register" element={<Register />} />
                                        </Route>
                                        <Route path="/privacy" element={<PrivacyPolicy />} />
                                        <Route path="/terms" element={<TermsOfService />} />
                                        <Route path="/refund-policy" element={<RefundPolicy />} />
                                        <Route path="/about" element={<AboutUs />} />
                                        <Route path="/contact" element={<ContactUs />} />
                                        <Route path="/faq" element={<FAQ />} />
                                        <Route path="/pricing" element={<Pricing />} />
                                        <Route path="/partner" element={<PartnerWithUs />} />
                                        <Route path="/p/:slug" element={<CustomPublicPage />} />
                                        <Route path="/features/:slug" element={<FeaturePage />} />
                                        <Route path="/whatsapp-business-api" element={<FeaturePage pillar />} />

                                        {/* Google OAuth Relay — must be public, no auth */}
                                        <Route path="/google-relay" element={<GoogleRelay />} />

                                        <Route element={<ProtectedRoute />}>
                                            <Route element={<Layout />}>
                                                <Route path="/locked-feature" element={<UpgradeFunnel />} />
                                                <Route path="/dashboard" element={<Dashboard />} /> {/* Changed default dashboard path */}
                                                <Route path="/contacts" element={<Contacts />} />
                                                <Route path="/templates" element={<Templates />} />
                                                <Route path="/campaigns" element={<Campaigns />} />
                                                <Route path="/campaign-list" element={<CampaignList />} />
                                                <Route path="/campaign-details/:id" element={<CampaignDetails />} />
                                                <Route path="/growth-hub" element={<GrowthHub />} />
                                                <Route path="/ctwa-analytics" element={<CTWAAnalytics />} />
                                                <Route path="/meta-ads" element={<MetaAdsDashboard />} />
                                                <Route path="/meta-ads/wizard" element={<MetaAdsWizard />} />
                                                <Route path="/meta-ads/campaigns/:id" element={<MetaAdCampaignDetails />} />
                                                <Route path="/vcards" element={<VcardLayout />}>
                                                    <Route index element={<VcardDashboard />} />
                                                    <Route path="list" element={<VcardList />} />
                                                    <Route path="enquiries" element={<VcardEnquiries />} />
                                                    <Route path="bookings" element={<VcardBookings />} />
                                                    <Route path="settings" element={<VcardSettings />} />
                                                </Route>
                                                <Route path="/vcards/builder" element={<VcardBuilder />} />
                                                <Route path="/vcards/builder/:id" element={<VcardBuilder />} />
                                                <Route path="/online-store" element={<WaStoreList />} />
                                                <Route path="/online-store/:slug" element={<WaStoreLayout />}>
                                                    <Route index element={<Navigate to="analytics" replace />} />
                                                    <Route path="analytics" element={<WaStoreAnalytics />} />
                                                    <Route path="details" element={<WaStoreBasicDetails />} />
                                                    <Route path="products" element={<WaProductList />} />
                                                    <Route path="inventory" element={<WaStoreInventory />} />
                                                    <Route path="categories" element={<WaStoreCategories />} />
                                                    <Route path="orders" element={<WaStoreOrders />} />
                                                    <Route path="quotations" element={<QuotationList />} />
                                                    <Route path="quotations/new" element={<QuotationEditor />} />
                                                    <Route path="quotations/settings" element={<QuotationSettings />} />
                                                    <Route path="quotations/:quotationId" element={<QuotationDetail />} />
                                                    <Route path="quotations/:quotationId/edit" element={<QuotationEditor />} />
                                                    <Route path="customers" element={<WaStoreCustomers />} />
                                                    <Route path="pos" element={<WaStorePOS />} />
                                                    <Route path="notifications" element={<WaStoreNotifications />} />
                                                    <Route path="coupons" element={<WaStoreCoupons />} />
                                                    <Route path="abandoned-cart" element={<WaStoreAbandonedCart />} />

                                                    <Route path="seo" element={<WaStoreSEO />} />
                                                    <Route path="themes" element={<WaStoreThemes />} />
                                                    <Route path="shoppable-videos" element={<WaStoreShoppableVideos />} />
                                                    <Route path="navigation" element={<WaStoreNavigation />} />
                                                    <Route path="mobile-navigation" element={<WaStoreMobileNavigation />} />
                                                    <Route path="topbar" element={<WaStoreTopBar />} />
                                                    <Route path="policies" element={<WaStorePolicies />} />
                                                    <Route path="media" element={<MediaGallery accessMode="restricted" />} />
                                                    <Route path="settings" element={<WaStoreSettings />} />
                                                </Route>
                                                <Route path="/wa-links" element={<WALinksGenerator />} />
                                                <Route path="/reports" element={<Reports />} />
                                                <Route path="/settings" element={<Settings />} />
                                                <Route path="/whatsapp" element={<WhatsAppInbox />} />
                                                <Route path="/whatsapp-settings" element={<WhatsAppSettings />} />
                                                <Route path="/whatsapp-usage" element={<WhatsAppUsage />} />
                                                <Route path="/calls" element={<Calls />} />
                                                <Route path="/marketplace" element={<Marketplace />} />
                                                <Route path="/integrations" element={<Integrations />} />
                                                <Route path="/marketplace/:id" element={<AddonDetail />} />
                                                <Route path="/store" element={<StorePage />} />
                                                <Route path="/addons/ai_bot" element={<AiBotSettings />} />
                                                <Route path="/addons/forms" element={<WhatsAppFormsBuilder />} />
                                                <Route path="/flowbot" element={<FlowList />} />
                                                <Route path="/flowbot/create" element={<FlowBotBuilder />} />
                                                <Route path="/flowbot/edit/:id" element={<FlowBotBuilder />} />
                                                <Route path="/team" element={<Team />} />
                                                <Route path="/team/:id/analytics" element={<TeamMemberAnalytics />} />
                                                <Route path="/superadmin" element={<SuperAdminDashboard />} />
                                                <Route path="/superadmin/users" element={<AdminUsers />} />
                                                <Route path="/superadmin/plans" element={<AdminPlans />} />
                                                <Route path="/superadmin/purchases" element={<Navigate to="/superadmin/purchases-invoices" replace />} />
                                                <Route path="/superadmin/invoices" element={<Navigate to="/superadmin/purchases-invoices" replace />} />
                                                <Route path="/superadmin/purchases-invoices" element={<AdminPurchasesInvoices />} />
                                                <Route path="/superadmin/notifications" element={<AdminNotifications />} />
                                                <Route path="/superadmin/alerts" element={<AdminAlerts />} />
                                                <Route path="/superadmin/activity-logs" element={<AdminActivityLogs />} />
                                                <Route path="/superadmin/ai-tokens" element={<AdminAITokenUsers />} />
                                                <Route path="/superadmin/tech-partners" element={<AdminTechPartners />} />
                                                <Route path="/superadmin/nfc" element={<AdminNfcManager />} />
                                                <Route path="/superadmin/addons" element={<AdminAddons />} />
                                                <Route path="/superadmin/addons/:id/config" element={<AdminAddonConfig />} />
                                                <Route path="/superadmin/support" element={<AdminSupport />} />
                                                <Route path="/superadmin/landing-page" element={<AdminLandingPage />} />
                                                <Route path="/superadmin/messages" element={<AdminMessages />} />

                                                <Route path="/superadmin/system-control" element={<AdminSystemControls />} />
                                                <Route path="/superadmin/referral-settings" element={<AdminReferralSettings />} />
                                                <Route path="/support" element={<Support />} />
                                                <Route path="/referrals" element={<Referrals />} />
                                                <Route path="/tech-partner" element={<TechPartner />} />
                                                
                                                <Route path="/notifications" element={<UserNotifications />} />
                                                <Route path="/checkout" element={<Checkout />} />
                                                <Route path="/payment-pending" element={<ManualPaymentPending />} />
                                                <Route path="/billing" element={<Billing />} />
                                                 <Route path="/ai-token-history" element={<AiTokenHistory />} />
                                                 <Route path="/media-gallery" element={<MediaGallery />} />
                                             </Route>
                                             {/* Visual Editor — full-screen, outside Layout so no sidebars appear */}
                                             <Route path="/online-store/:slug/visual-editor" element={<WaStoreVisualEditor />} />
                                        </Route>
                                        <Route path="*" element={<NotFound404 />} />
                                    </Routes>
                                    </CustomDomainRouter>
                                </Suspense>
                            </Router>
                            </NotificationProvider>
                        </SocketProvider>
                    </UIProvider>
                </AuthProvider>
            </ErrorBoundary>
        </ThemeProvider>
    );
}

export default App;

