import React, { useState, useEffect, useRef } from 'react';
import { Outlet, NavLink, useParams, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { Package, LayoutTemplate, Settings, ArrowLeft, ExternalLink, Phone, Globe, Info, ShoppingBag, Tag, FileText, Search, BarChart2, X, Camera, Loader2, ArrowRight, Bell, ClipboardList, Image, Megaphone, Users, ShoppingCart, ChevronDown, ChevronUp, AlertCircle, Video, Wand2, ReceiptText } from 'lucide-react';

import toast from 'react-hot-toast';

export default function WaStoreLayout() {
    const params = useParams();
    const slug = params.slug || params.id; // Fallback to id to handle Vite HMR caching of old App.jsx routes
    const navigate = useNavigate();
    const [store, setStore] = useState(null);
    const [loading, setLoading] = useState(true);
    const [coverUploading, setCoverUploading] = useState(false);
    const [coverHover, setCoverHover] = useState(false);
    const [coverDragOver, setCoverDragOver] = useState(false);
    const [debugInfo, setDebugInfo] = useState({});
    const [unreadStoreCounts, setUnreadStoreCounts] = useState({ orders: 0, customers: 0, abandonedCarts: 0 });
    const coverInputRef = useRef(null);
    const location = useLocation();

    const menuGroups = [
        {
            group: 'Overview',
            items: [
                { path: `/online-store/${slug}/analytics`, icon: <BarChart2 className="w-5 h-5" />, label: 'Analytics' }
            ]
        },
        {
            group: 'Catalog',
            items: [
                { path: `/online-store/${slug}/products`, icon: <Package className="w-5 h-5" />, label: 'Products' },
                { path: `/online-store/${slug}/categories`, icon: <Tag className="w-5 h-5" />, label: 'Categories' },
                { path: `/online-store/${slug}/inventory`, icon: <ClipboardList className="w-5 h-5" />, label: 'Inventory' },
                { path: `/online-store/${slug}/media`, icon: <Image className="w-5 h-5" />, label: 'Media Manager' }
            ]
        },
        {
            group: 'Sales & Orders',
            items: [
                { path: `/online-store/${slug}/orders`, icon: <ShoppingBag className="w-5 h-5" />, label: 'Orders' },
                { path: `/online-store/${slug}/quotations`, icon: <ReceiptText className="w-5 h-5" />, label: 'Quotations' },
                { path: `/online-store/${slug}/pos`, icon: <ShoppingBag className="w-5 h-5" />, label: 'POS' }
            ]
        },
        {
            group: 'Customers & CRM',
            items: [
                { path: `/online-store/${slug}/customers`, icon: <Users className="w-5 h-5" />, label: 'Customers' }
            ]
        },
        {
            group: 'Marketing',
            items: [
                { path: `/online-store/${slug}/coupons`, icon: <Tag className="w-5 h-5" />, label: 'Promo Codes' },
                { path: `/online-store/${slug}/notifications`, icon: <Bell className="w-5 h-5" />, label: 'Notifications' },
                { path: `/online-store/${slug}/abandoned-cart`, icon: <ShoppingCart className="w-5 h-5" />, label: 'Abandoned Cart' },
                { path: `/online-store/${slug}/seo`, icon: <Search className="w-5 h-5" />, label: 'SEO & Tracking' }
            ]
        },
        {
            group: 'Store Themes & Menu',
            items: [
                { path: `/online-store/${slug}/themes`, icon: <LayoutTemplate className="w-5 h-5" />, label: 'Themes' },
                { path: `/online-store/${slug}/navigation`, icon: <LayoutTemplate className="w-5 h-5" />, label: 'Navigation' },
                { path: `/online-store/${slug}/shoppable-videos`, icon: <Video className="w-5 h-5" />, label: 'Shoppable Videos' },
                { path: `/online-store/${slug}/mobile-navigation`, icon: <LayoutTemplate className="w-5 h-5" />, label: 'Mobile Navigation' },
                { path: `/online-store/${slug}/topbar`, icon: <Megaphone className="w-5 h-5" />, label: 'Top Bar' }
            ]
        },
        {
            group: 'Store Settings',
            items: [
                { path: `/online-store/${slug}/details`, icon: <Info className="w-5 h-5" />, label: 'Basic Details' },
                { path: `/online-store/${slug}/policies`, icon: <FileText className="w-5 h-5" />, label: 'Pages & Policies' },
                { path: `/online-store/${slug}/settings`, icon: <Settings className="w-5 h-5" />, label: 'Settings' }
            ]
        }
    ];

    // Collapsible sidebar state (collapsed by default unless active)
    const [collapsedGroups, setCollapsedGroups] = useState(() => {
        const initial = {};
        menuGroups.forEach(g => {
            if (g.group === 'Overview') {
                initial[g.group] = false;
            } else {
                const hasActiveItem = g.items.some(item => location.pathname.startsWith(item.path));
                initial[g.group] = !hasActiveItem; // true = collapsed
            }
        });
        return initial;
    });

    const toggleGroup = (groupName) => {
        setCollapsedGroups(prev => ({
            ...prev,
            [groupName]: !prev[groupName]
        }));
    };

    // Scroll to top when changing tabs
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [location.pathname]);

    useEffect(() => {
        const fetchStore = async () => {
            try {
                // DATA-5 FIX: Fetch only this specific store instead of all stores.
                // /api/wastore/by-slug/:slug accepts slug or numeric id.
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/wastore/by-slug/${slug}`);
                setStore(res.data);
            } catch (error) {
                if (error.response?.status === 404) {
                    setDebugInfo({ slug, error: 'Store not found' });
                } else {
                    toast.error("Failed to load store details");
                }
            } finally {
                setLoading(false);
            }
        };
        fetchStore();
    }, [slug]);

    useEffect(() => {
        if (!store?.id) return;
        const fetchStoreUnread = () => {
            axios.get(`${import.meta.env.VITE_API_URL}/api/wastore/unread-count?storeId=${store.id}`)
                .then(res => setUnreadStoreCounts(res.data))
                .catch(() => { });
        };
        fetchStoreUnread();
        const interval = setInterval(fetchStoreUnread, 60000); // 1 min poll
        return () => clearInterval(interval);
    }, [store?.id]);

    // ── Cover image upload handler ──
    const handleCoverFile = async (file) => {
        if (!file) return;
        const ext = '.' + file.name.split('.').pop().toLowerCase();
        const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
        if (!allowed.includes(ext)) {
            toast.error(`Invalid format. Allowed: ${allowed.join(', ')}`);
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            toast.error('File too large. Max 5 MB.');
            return;
        }

        setCoverUploading(true);
        try {
            const form = new FormData();
            form.append('cover', file);
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/wastore/${store.id}/upload/cover`, form, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            const newUrl = res.data.url;

            // Save to store immediately
            await axios.put(`${import.meta.env.VITE_API_URL}/api/wastore/${store.id}`, { coverImage: newUrl });
            setStore(prev => ({ ...prev, coverImage: newUrl }));
            toast.success('Cover image updated!');
        } catch (err) {
            toast.error(err.response?.data?.error || 'Cover upload failed');
        } finally {
            setCoverUploading(false);
        }
    };

    const removeCoverImage = async (e) => {
        e.stopPropagation();
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/wastore/${store.id}`, { coverImage: '' });
            setStore(prev => ({ ...prev, coverImage: '' }));
            toast.success('Cover image removed');
        } catch {
            toast.error('Failed to remove cover image');
        }
    };



    // Flatten for mobile view
    const flatNavItems = menuGroups.flatMap(g => g.items);

    if (loading) return (
        <div className="flex flex-col gap-6 w-full max-w-[1700px] mx-auto px-2 md:px-6 xl:px-10 pb-7 sm:pb-20 mt-6 animate-pulse">
            {/* Top Header Skeleton */}
            <div className="bg-slate-100 dark:bg-slate-800/50 border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm h-48 md:h-64 flex flex-col justify-end p-6">
                <div className="flex items-center gap-4 relative z-10">
                    <div className="w-20 h-20 md:w-24 md:h-24 rounded-2xl bg-slate-200 dark:bg-slate-700"></div>
                    <div className="space-y-3 flex-1">
                        <div className="h-6 w-48 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
                        <div className="h-4 w-32 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
                    </div>
                </div>
            </div>

            {/* Main Content Area Skeleton */}
            <div className="flex flex-col md:flex-row gap-6">
                {/* Sidebar Skeleton */}
                <div className="w-full md:w-64 shrink-0 space-y-3">
                    {[1, 2, 3, 4, 5].map((i) => (
                        <div key={i} className="h-11 w-full bg-slate-100 dark:bg-slate-800/50 rounded-xl"></div>
                    ))}
                </div>

                {/* Content Skeleton */}
                <div className="flex-1 space-y-6">
                    <div className="h-24 w-full bg-slate-100 dark:bg-slate-800/50 rounded-2xl"></div>
                    <div className="h-96 w-full bg-slate-100 dark:bg-slate-800/50 rounded-2xl p-6 space-y-5">
                        <div className="h-8 w-1/4 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
                        <div className="space-y-3">
                            <div className="h-5 w-full bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
                            <div className="h-5 w-5/6 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
                            <div className="h-5 w-2/3 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
    if (!store) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[70vh] px-4">
                <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 p-8 rounded-3xl shadow-xl max-w-md w-full text-center">
                    <div className="w-16 h-16 bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mx-auto mb-6">
                        <AlertCircle className="w-8 h-8" />
                    </div>
                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Store Not Found</h2>
                    <p className="text-slate-600 dark:text-slate-400 mb-8 leading-relaxed">
                        We couldn't find the store you're looking for. It may have been deleted, or your session/impersonation may have timed out.
                    </p>
                    <button
                        onClick={() => navigate('/online-store')}
                        className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-all shadow-lg hover:shadow-indigo-500/25"
                    >
                        <ArrowLeft className="w-5 h-5" /> Back to My Stores
                    </button>
                    {import.meta.env.DEV && (
                        <div className="mt-6 p-4 bg-slate-50 dark:bg-slate-900 rounded-xl text-left border border-slate-200 dark:border-white/10 text-xs text-slate-500 overflow-hidden">
                            <p className="font-bold mb-1 text-slate-700 dark:text-slate-300">Debug Info (Dev Only):</p>
                            <p className="truncate">Slug: {debugInfo.slug || 'UNDEFINED'}</p>
                            <p className="truncate">Path: {window.location.pathname}</p>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    const hasVerifiedDomain = store?.customDomain && store?.domainStatus === 'verified';
    const storeUrl = hasVerifiedDomain ? `https://${store.customDomain}` : `${window.location.origin}/store/${store.slug}`;

    return (
        <div className="flex flex-col gap-6 w-full max-w-[1700px] mx-auto px-2 md:px-6 xl:px-10 pb-7 sm:pb-20">
            {/* Animated Gradient CSS */}
            <style>{`
                @keyframes coverGradientShift {
                    0%   { background-position: 0% 50%; }
                    25%  { background-position: 100% 50%; }
                    50%  { background-position: 100% 100%; }
                    75%  { background-position: 0% 100%; }
                    100% { background-position: 0% 50%; }
                }
                .animated-cover-gradient {
                    background: linear-gradient(135deg, #667eea, #764ba2, #f093fb, #f5576c, #4facfe, #00f2fe, #667eea);
                    background-size: 400% 400%;
                    animation: coverGradientShift 12s ease infinite;
                }
            `}</style>

            {/* Top Detail Menu / Header */}
            <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm relative">
                {/* Cover Image — Interactive Upload Zone */}
                <div
                    className="h-32 md:h-48 w-full relative cursor-pointer group"
                    onMouseEnter={() => setCoverHover(true)}
                    onMouseLeave={() => { setCoverHover(false); setCoverDragOver(false); }}
                    onDragOver={(e) => { e.preventDefault(); setCoverDragOver(true); }}
                    onDragLeave={() => setCoverDragOver(false)}
                    onDrop={(e) => { e.preventDefault(); setCoverDragOver(false); if (e.dataTransfer.files?.[0]) handleCoverFile(e.dataTransfer.files[0]); }}
                    onClick={() => !coverUploading && coverInputRef.current?.click()}
                >
                    {/* Background: image or animated gradient */}
                    {store.coverImage ? (
                        <img src={store.coverImage} alt="Cover" className="w-full h-full object-cover" />
                    ) : (
                        <div className="w-full h-full animated-cover-gradient" />
                    )}

                    {/* Hover / Drag overlay */}
                    <div className={`absolute inset-0 flex flex-col items-center justify-center gap-2 transition-all duration-300 ${coverDragOver
                        ? 'bg-indigo-600/60 backdrop-blur-sm'
                        : coverHover
                            ? 'bg-black/40 backdrop-blur-[2px]'
                            : 'bg-transparent pointer-events-none'
                        }`}>
                        {coverUploading ? (
                            <Loader2 className={`w-8 h-8 text-white animate-spin ${!coverHover && !coverDragOver ? 'opacity-0' : ''}`} />
                        ) : (
                            <div className={`flex flex-col items-center gap-1.5 transition-opacity duration-300 ${coverHover || coverDragOver ? 'opacity-100' : 'opacity-0'}`}>
                                <div className="p-3 bg-white/20 rounded-full backdrop-blur-sm">
                                    <Camera className="w-6 h-6 text-white" />
                                </div>
                                <p className="text-white text-sm font-semibold drop-shadow-md">
                                    {coverDragOver ? 'Drop to upload' : store.coverImage ? 'Change Cover Image' : 'Upload Cover Image'}
                                </p>
                                <p className="text-white/70 text-xs drop-shadow-md">
                                    Recommended: 1200×400px · Max 5 MB
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Remove button — only when image exists */}
                    {store.coverImage && !coverUploading && (
                        <button
                            onClick={removeCoverImage}
                            className="absolute top-3 right-3 p-1.5 bg-black/50 hover:bg-red-500 text-white rounded-full transition-all opacity-0 group-hover:opacity-100 z-10"
                            title="Remove cover image"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}

                    {/* Bottom gradient for text readability */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />

                    {/* Hidden file input */}
                    <input
                        ref={coverInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => { if (e.target.files?.[0]) handleCoverFile(e.target.files[0]); e.target.value = ''; }}
                    />
                </div>

                {/* Store Details */}
                <div className="relative px-6 pb-6 sm:px-4 md:px-8">
                    <div className="flex flex-col sm:flex-row sm:items-end gap-6 -mt-12 sm:-mt-16 mb-4">
                        {store.logo ? (
                            <img src={store.logo} alt="Logo" className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl object-contain p-1 border-4 border-white dark:border-surface-dark shadow-md bg-white" />
                        ) : (
                            <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl border-4 border-white dark:border-surface-dark shadow-md bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center text-indigo-500 font-bold text-3xl">
                                {store.name.charAt(0)}
                            </div>
                        )}
                        <div className="flex-1 space-y-1 mt-4 sm:mt-0 pt-2">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div>
                                    <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white leading-none">
                                        {store.name}
                                    </h1>
                                    <div className="flex items-center gap-2 mt-2">
                                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${store.isActive ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400' : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400'}`}>
                                            {store.isActive ? 'Active' : 'Draft'}
                                        </span>
                                        <span className="text-sm text-slate-500 flex items-center gap-1">
                                            <Globe className="w-4 h-4" /> /{store.slug}
                                        </span>
                                    </div>
                                </div>
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                    <button
                                        onClick={() => navigate(`/online-store/${slug}/visual-editor`)}
                                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl font-semibold transition-all text-sm shadow-lg shadow-indigo-500/25 hover:shadow-indigo-500/40 hover:scale-[1.02] active:scale-95"
                                    >
                                        <Wand2 className="w-4 h-4" /> Visual Editor
                                    </button>
                                    <a
                                        href={storeUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center justify-center w-full sm:w-auto gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-medium transition-colors text-sm shadow-sm"
                                    >
                                        <ExternalLink className="w-4 h-4" /> View Live Store
                                    </a>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-white/5">
                        <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400 text-sm">
                            <div className="p-2 bg-slate-50 dark:bg-white/5 rounded-lg">
                                <Phone className="w-4 h-4 text-indigo-500" />
                            </div>
                            <div>
                                <p className="font-medium text-slate-900 dark:text-slate-200">WhatsApp</p>
                                <p>{store.whatsappNumber || 'Not set'}</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400 text-sm">
                            <div className="p-2 bg-slate-50 dark:bg-white/5 rounded-lg">
                                <LayoutTemplate className="w-4 h-4 text-indigo-500" />
                            </div>
                            <div>
                                <p className="font-medium text-slate-900 dark:text-slate-200">Active Theme</p>
                                <p className="capitalize">{store.themeId || 'Vogue'}</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400 text-sm">
                            <div className="p-2 bg-slate-50 dark:bg-white/5 rounded-lg">
                                <Package className="w-4 h-4 text-indigo-500" />
                            </div>
                            <div>
                                <p className="font-medium text-slate-900 dark:text-slate-200">Currency</p>
                                <p>{store.currency}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Two Column Layout Below Header */}
            <div className="flex flex-col md:flex-row gap-6">
                {/* Sidebar */}
                <div className="w-full md:w-64 flex-shrink-0 self-start sticky top-0">
                    <button
                        onClick={() => navigate('/online-store')}
                        className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white mb-6 transition-colors font-medium px-2"
                    >
                        <ArrowLeft className="w-4 h-4" /> Back to Stores
                    </button>

                    {/* Mobile: Horizontal Swipe Menu */}
                    <div className="md:hidden flex flex-col gap-1.5 mb-4">
                        <div className="flex items-center justify-end px-2">
                            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-1 opacity-80">
                                Swipe Menu <ArrowRight className="w-3 h-3 animate-pulse" />
                            </span>
                        </div>
                        <div className="relative bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl p-1.5 shadow-sm">
                            <div className="absolute right-1 top-1 bottom-1 w-8 bg-gradient-to-l from-white dark:from-surface-dark pointer-events-none rounded-r-xl z-10" />
                            <nav className="flex overflow-x-auto hide-scrollbar gap-1 snap-x px-0.5">
                                {flatNavItems.map((item) => (
                                    <NavLink
                                        key={item.path}
                                        to={item.path}
                                        className={({ isActive }) =>
                                            `flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap transition-all shrink-0 snap-start ${isActive
                                                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400 shadow-sm border border-indigo-100 dark:border-indigo-500/20'
                                                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5 border border-transparent'
                                            }`
                                        }
                                    >
                                        <div className="flex items-center justify-between w-full">
                                            <div className="flex items-center gap-2">
                                                {item.icon}
                                                {item.label}
                                            </div>
                                            {item.label === 'Orders' && unreadStoreCounts.orders > 0 && (
                                                <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center ml-2">
                                                    {unreadStoreCounts.orders}
                                                </span>
                                            )}
                                            {item.label === 'Customers' && unreadStoreCounts.customers > 0 && (
                                                <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center ml-2">
                                                    {unreadStoreCounts.customers}
                                                </span>
                                            )}
                                            {item.label === 'Abandoned Cart' && unreadStoreCounts.abandonedCarts > 0 && (
                                                <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center ml-2">
                                                    {unreadStoreCounts.abandonedCarts}
                                                </span>
                                            )}
                                        </div>
                                    </NavLink>
                                ))}
                            </nav>
                        </div>
                    </div>

                    {/* Desktop: Vertical Sidebar with Categories */}
                    <div className="hidden md:block bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl overflow-y-auto max-h-[calc(100vh-7rem)] shadow-sm">
                        <nav className="flex flex-col">
                            {menuGroups.map((group, groupIdx) => {
                                const isCollapsed = collapsedGroups[group.group];
                                const groupBadgeCount = group.items.reduce((total, item) => {
                                    if (item.label === 'Orders') return total + (unreadStoreCounts.orders || 0);
                                    if (item.label === 'Customers') return total + (unreadStoreCounts.customers || 0);
                                    if (item.label === 'Abandoned Cart') return total + (unreadStoreCounts.abandonedCarts || 0);
                                    return total;
                                }, 0);
                                return (
                                    <div key={group.group} className={`${groupIdx !== 0 ? 'border-t border-slate-100 dark:border-white/5 mt-1 pt-1' : ''}`}>
                                        {group.group !== 'Overview' && (
                                            <button
                                                onClick={() => toggleGroup(group.group)}
                                                className={`w-full flex items-center justify-between px-3 py-2.5 mt-2 transition-colors rounded-xl group/btn ${isCollapsed ? 'hover:bg-slate-50 dark:hover:bg-white/5' : 'bg-slate-50 dark:bg-white/5'}`}
                                            >
                                                <div className="flex items-center gap-2">
                                                    <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                                                        {group.group}
                                                    </p>
                                                    {isCollapsed && groupBadgeCount > 0 && (
                                                        <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center">
                                                            {groupBadgeCount}
                                                        </span>
                                                    )}
                                                </div>
                                                <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${isCollapsed ? '-rotate-90' : 'rotate-0'}`} />
                                            </button>
                                        )}
                                        <div
                                            className={`flex flex-col gap-0.5 px-2 overflow-hidden transition-all duration-300 ease-in-out ${isCollapsed ? 'max-h-0 opacity-0' : 'max-h-[1000px] opacity-100 mt-1 pb-1'}`}
                                        >
                                            {group.items.map((item) => (
                                                <NavLink
                                                    key={item.path}
                                                    to={item.path}
                                                    className={({ isActive }) =>
                                                        `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${isActive
                                                            ? 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                                                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white'
                                                        }`
                                                    }
                                                >
                                                    <div className="flex items-center justify-between w-full">
                                                        <div className="flex items-center gap-3">
                                                            {item.icon}
                                                            {item.label}
                                                        </div>
                                                        {item.label === 'Orders' && unreadStoreCounts.orders > 0 && (
                                                            <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center">
                                                                {unreadStoreCounts.orders}
                                                            </span>
                                                        )}
                                                        {item.label === 'Customers' && unreadStoreCounts.customers > 0 && (
                                                            <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center">
                                                                {unreadStoreCounts.customers}
                                                            </span>
                                                        )}
                                                        {item.label === 'Abandoned Cart' && unreadStoreCounts.abandonedCarts > 0 && (
                                                            <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[1.25rem] text-center">
                                                                {unreadStoreCounts.abandonedCarts}
                                                            </span>
                                                        )}
                                                    </div>
                                                </NavLink>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </nav>
                    </div>
                </div>

                {/* Main Content Area */}
                <div className="flex-1 min-w-0">
                    <Outlet context={{ storeId: store.id, store: store, setParentStore: setStore }} />
                </div>
            </div>
        </div>
    );
}
