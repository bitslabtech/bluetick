import { useState, useEffect, useRef } from 'react';
import TrialBanner from '../components/TrialBanner';
import axios from 'axios';
import DOMPurify from 'dompurify';

import { Save, RefreshCw, LayoutTemplate, MessageSquare, BarChart, Users, Type, Image as ImageIcon, Plus, Trash2, CheckCircle, CheckCircle2, Smartphone, Globe, Monitor, Target, Zap, Tag, DollarSign, Percent, Calendar, FileText, Palette, Key, Server, Edit, X, Phone, Upload, ChevronUp, ChevronDown, Search, ArrowUpRight, ExternalLink, Activity, Eye, ShieldCheck, History, Badge, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import AdminHeader from '../components/AdminHeader';
import ThemeToggle from '../components/ThemeToggle';
import BlogManager from '../components/landing/BlogManager';
import FeaturePagesManager from '../components/landing/FeaturePagesManager';
import SplashScreenSettings from '../components/landing/SplashScreenSettings';
import RichTextEditor from '../components/RichTextEditor';
import { unsupportedHtmlFeatures } from '../utils/richContent';
import { advancedFeatures, FEATURE_CATEGORIES, industries } from './LandingPage';
import { formatDate, formatDateTime } from '../utils/dateFormat';

const InputGroup = ({ label, value, onChange, placeholder, type = "text" }) => (
    <div className="space-y-2">
        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">{label}</label>
        {type === 'textarea' ? (
            <textarea
                className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all resize-none dark:text-white"
                rows={3}
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
            />
        ) : (
            <input
                className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white"
                type={type}
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
            />
        )}
    </div>
);

const MultiSelectDropdown = ({ options, value, onChange, placeholder, allowCreate = false }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState('');
    const dropdownRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const filteredOptions = options.filter(opt => opt.label.toLowerCase().includes(search.toLowerCase()));
    const exactMatch = options.find(o => o.label.toLowerCase() === search.toLowerCase());
    const showCreate = allowCreate && search.trim() !== '' && !exactMatch;

    const handleSelect = (val) => {
        if (value.includes(val)) {
            onChange(value.filter(v => v !== val));
        } else {
            onChange([...value, val]);
        }
    };

    const handleCreate = () => {
        const newVal = search.trim();
        if (!value.includes(newVal)) {
            onChange([...value, newVal]);
        }
        setSearch('');
    };

    const removeValue = (val, e) => {
        e.stopPropagation();
        onChange(value.filter(v => v !== val));
    };

    return (
        <div className="relative w-full" ref={dropdownRef}>
            <div
                onClick={() => setIsOpen(!isOpen)}
                className="w-full min-h-[46px] bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl px-3 py-1.5 flex flex-wrap gap-1 items-center cursor-pointer transition-all focus-within:ring-2 focus-within:ring-indigo-500"
            >
                {value.length === 0 && <span className="text-slate-400 text-sm px-1">{placeholder}</span>}
                {value.map(val => {
                    const opt = options.find(o => o.value === val);
                    return (
                        <span key={val} className="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-xs font-semibold px-2 py-1 rounded-md flex items-center gap-1">
                            {opt?.label || val}
                            <X className="w-3 h-3 hover:text-red-500 cursor-pointer" onClick={(e) => removeValue(val, e)} />
                        </span>
                    );
                })}
            </div>
            {isOpen && (
                <div className="absolute z-50 w-full mt-1 bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-xl shadow-lg max-h-60 flex flex-col overflow-hidden">
                    <div className="sticky top-0 bg-white dark:bg-surface-dark p-2 border-b border-slate-200 dark:border-white/10 z-10">
                        <input
                            type="text"
                            placeholder="Search..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-black/20 text-slate-700 dark:text-white text-sm px-3 py-2 rounded-lg outline-none"
                            onClick={(e) => e.stopPropagation()}
                        />
                    </div>
                    <div className="p-1 overflow-y-auto">
                        {showCreate && (
                            <div
                                onClick={handleCreate}
                                className="px-3 py-2 text-sm text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 cursor-pointer rounded-lg flex items-center gap-2 font-medium"
                            >
                                <Plus className="w-4 h-4" /> Create "{search}"
                            </div>
                        )}
                        {!showCreate && filteredOptions.length === 0 && (
                            <div className="p-2 text-sm text-slate-500 text-center">No results found</div>
                        )}
                        {filteredOptions.map(opt => (
                            <div
                                key={opt.value}
                                onClick={() => handleSelect(opt.value)}
                                className="px-3 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer rounded-lg flex items-center gap-2"
                            >
                                <input type="checkbox" checked={value.includes(opt.value)} readOnly className="rounded border-slate-300 text-indigo-600 focus:ring-0" />
                                <div className="flex items-center gap-2">
                                    {opt.color && <div className="w-3 h-3 rounded-full" style={{ backgroundColor: opt.color }}></div>}
                                    {opt.label}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

const toPageSlug = (value) => String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

const AdminLandingPage = () => {
    const { user } = useAuth();
    const { showModal, showToast } = useUI();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [config, setConfig] = useState(null);
    const [mainTab, setMainTab] = useState('content'); // content | seo | coupons
    const [contentTab, setContentTab] = useState('hero'); // hero | features | testimonials | cta | brand
    const [advFeatureTab, setAdvFeatureTab] = useState('whatsapp');

    // Public Pages Modal State
    const [showPageEditor, setShowPageEditor] = useState(false);
    const [editingPageKey, setEditingPageKey] = useState(null);
    const [pageEditorTitle, setPageEditorTitle] = useState('');
    const [pageEditorContent, setPageEditorContent] = useState('');
    const [showHtmlEditor, setShowHtmlEditor] = useState(false);
    // Policy versioning state
    const [pageEditorVersionNote, setPageEditorVersionNote] = useState('');
    const [policyVersionBumps, setPolicyVersionBumps] = useState({});
    const [showVersionHistory, setShowVersionHistory] = useState(false);
    const [versionHistoryKey, setVersionHistoryKey] = useState(null);
    const [versionHistoryList, setVersionHistoryList] = useState([]);
    const [versionHistoryLoading, setVersionHistoryLoading] = useState(false);
    const [versionContentPreview, setVersionContentPreview] = useState(null);

    // Branding Settings (from /api/settings)
    const [brandingSettings, setBrandingSettings] = useState({
        appName: 'OneDash',
        appTagline: 'Business API',
        supportEmail: '',
        currency: 'USD',
        timezone: 'UTC',
        primaryColor: '#4f46e5',
        logoUrl: '',
        faviconUrl: '',
        registerBannerUrl: '',
    });
    const [logoUploading, setLogoUploading] = useState(false);
    const logoInputRef = useRef(null);
    const [faviconUploading, setFaviconUploading] = useState(false);
    const faviconInputRef = useRef(null);

    const handleLogoUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setLogoUploading(true);
        try {
            const fd = new FormData();
            fd.append('logo', file);
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/settings/upload-logo`, fd, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setBrandingSettings(prev => ({ ...prev, logoUrl: res.data.logoUrl }));
            showToast({ type: 'success', title: 'Logo Uploaded', message: 'Logo uploaded successfully.' });
        } catch (err) {
            showToast({ type: 'error', title: 'Upload Failed', message: err.response?.data?.error || 'Failed to upload logo.' });
        } finally {
            setLogoUploading(false);
        }
    };

    const handleFaviconUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setFaviconUploading(true);
        try {
            const fd = new FormData();
            fd.append('favicon', file);
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/settings/upload-favicon`, fd, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setBrandingSettings(prev => ({ ...prev, faviconUrl: res.data.faviconUrl }));
            showToast({ type: 'success', title: 'Favicon Uploaded', message: 'Favicon uploaded successfully.' });
        } catch (err) {
            showToast({ type: 'error', title: 'Upload Failed', message: err.response?.data?.error || 'Failed to upload favicon.' });
        } finally {
            setFaviconUploading(false);
        }
    };

    const [bannerUploading, setBannerUploading] = useState(false);
    const bannerInputRef = useRef(null);

    const handleBannerUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setBannerUploading(true);
        try {
            const fd = new FormData();
            fd.append('banner', file);
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/settings/upload-register-banner`, fd, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setBrandingSettings(prev => ({ ...prev, registerBannerUrl: res.data.registerBannerUrl }));
            showToast({ type: 'success', title: 'Banner Uploaded', message: 'Register banner uploaded successfully.' });
        } catch (err) {
            showToast({ type: 'error', title: 'Upload Failed', message: err.response?.data?.error || 'Failed to upload register banner.' });
        } finally {
            setBannerUploading(false);
        }
    };

    const [generatingSitemap, setGeneratingSitemap] = useState(false);

    const handleGenerateSitemap = async () => {
        setGeneratingSitemap(true);
        try {
            const apiUrl = import.meta.env.VITE_API_URL || '';
            const res = await axios.post(`${apiUrl}/sitemap.xml/generate`, {
                baseUrl: config?.seo?.canonicalUrl
            }, {
                withCredentials: true
            });
            if (res.data.success) {
                showToast({ 
                    type: 'success', 
                    title: 'Sitemap Generated', 
                    message: res.data.message || 'Sitemap generated successfully.' 
                });
            } else {
                showToast({ 
                    type: 'error', 
                    title: 'Generation Failed', 
                    message: res.data.message || 'Failed to generate sitemap.' 
                });
            }
        } catch (err) {
            console.error('Sitemap Generation Error:', err);
            const errMsg = err.response?.data?.message || err.response?.data?.error || err.message || 'Failed to generate sitemap.';
            showToast({ type: 'error', title: 'Generation Failed', message: errMsg });
        } finally {
            setGeneratingSitemap(false);
        }
    };

    // Coupons & Plans State
    const [coupons, setCoupons] = useState([]);
    const [plans, setPlans] = useState([]);
    const [blogsList, setBlogsList] = useState([]);
    const [showCouponModal, setShowCouponModal] = useState(false);
    const [editingCoupon, setEditingCoupon] = useState(null);
    const [couponForm, setCouponForm] = useState({
        code: '', discountType: 'percentage', discountValue: 0,
        startDate: '', expiryDate: '', maxUses: 0,
        userLimit: 1, minPurchaseAmount: 0, isValidForUpgrades: false,
        isFirstPurchaseOnly: false, validIntervals: '', maxDiscountCap: 0, allowedEmails: '', applicablePlans: []
    });

    const [teamMembers, setTeamMembers] = useState([]);
    const [templates, setTemplates] = useState([]);
    const [crmTagsList, setCrmTagsList] = useState([]);
    const [crmGroupsList, setCrmGroupsList] = useState([]);
    const [crmLinkedUser, setCrmLinkedUser] = useState(null);

    useEffect(() => {
        fetchConfig();
        fetchCoupons();
        fetchPlans();
        fetchBrandingSettings();
        fetchBlogsList();
        fetchTeamAndTemplates();
    }, []);

    const fetchTeamAndTemplates = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/system/crm-data`);
            setCrmLinkedUser(res.data.linkedUserId);
            setTeamMembers(res.data.teamMembers || []);
            setTemplates(res.data.templates || []);
            setCrmTagsList(res.data.crmTags || []);
            setCrmGroupsList(res.data.crmGroups || []);
        } catch (err) {
            console.error("Failed to fetch CRM data for chatbot config", err);
        }
    };

    const fetchPlans = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/plans`);
            setPlans(res.data);
        } catch (err) {
            console.error("Error fetching plans:", err);
        }
    };

    const fetchCoupons = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/coupons`);
            setCoupons(res.data);
        } catch (err) {
            console.error('Failed to fetch coupons:', err);
        }
    };

    const fetchBlogsList = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/landing/blogs?admin=true`);
            setBlogsList(res.data);
        } catch (err) {
            console.error('Failed to fetch blogs:', err);
        }
    };

    // Coupons Helpers

    // Plans a coupon is limited to, as current plan names ([] = all plans). Ids are followed first so
    // a renamed plan stays ticked; a deleted plan's name is kept so saving never widens the coupon.
    const couponPlanNames = (c) => {
        const ids = c.applicablePlanIds || [];
        const names = c.applicablePlans || [];
        const byName = (n) => plans.find(p => p.name === n) || plans.find(p => (p.aliases || []).includes(n));
        if (!ids.length) return [...new Set(names.map(n => byName(n)?.name || n))];
        const current = ids.map(id => plans.find(p => p.id === id)?.name).filter(Boolean);
        const result = [...new Set([...current, ...names.filter(n => !byName(n))])];
        return result.length ? result : names;
    };

    const handleSaveCoupon = async () => {
        try {
            setSaving(true);
            const hdrs = { };
            // Original payload creation
            // const payload = { ...couponForm };
            // if (!payload.startDate) payload.startDate = null;
            // if (!payload.expiryDate) payload.expiryDate = null;

            // Updated payload creation with v2 constraints processing
            const payload = {
                ...couponForm,
                validIntervals: couponForm.validIntervals ? couponForm.validIntervals.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : [],
                allowedEmails: couponForm.allowedEmails ? couponForm.allowedEmails.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : []
            };
            if (!payload.startDate) payload.startDate = null;
            if (!payload.expiryDate) payload.expiryDate = null;


            if (editingCoupon) {
                await axios.put(`${import.meta.env.VITE_API_URL}/api/coupons/${editingCoupon.id}`, payload, hdrs);
                showToast({ type: 'success', title: 'Updated', message: 'Coupon updated!' });
            } else {
                await axios.post(`${import.meta.env.VITE_API_URL}/api/coupons`, payload, hdrs);
                showToast({ type: 'success', title: 'Created', message: 'Coupon created!' });
            }
            setShowCouponModal(false);
            setEditingCoupon(null);
            fetchCoupons();
            setSaving(false);
        } catch (err) {
            setSaving(false);
            showToast({ type: 'error', title: 'Error', message: err.response?.data?.error || 'Failed to save coupon' });
        }
    };

    const handleDeleteCoupon = async (id) => {
        showModal({
            type: 'warning', title: 'Delete Coupon', message: 'Are you sure you want to delete this coupon? This cannot be undone.',
            confirmText: 'Delete', cancelText: 'Cancel',
            onConfirm: async () => {
                try {
                    await axios.delete(`${import.meta.env.VITE_API_URL}/api/coupons/${id}`);
                    showToast({ type: 'success', title: 'Deleted', message: 'Coupon deleted.' });
                    fetchCoupons();
                } catch (err) {
                    showToast({ type: 'error', title: 'Error', message: 'Failed to delete coupon' });
                }
            }
        });
    };

    const handleToggleCoupon = async (id, currentStatus) => {
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/coupons/${id}`, { isActive: !currentStatus });
            fetchCoupons();
            showToast({ type: 'success', title: 'Updated', message: `Coupon turned ${!currentStatus ? 'ON' : 'OFF'}` });
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: 'Failed to update coupon status' });
        }
    };

    const fetchConfig = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/landing`);
            const data = res.data;

            // Auto-migrate to inject the missing 14 advanced features into the admin config
            if (data?.advancedFeatures?.features) {
                const dbFeatures = data.advancedFeatures.features;
                const finalFeatures = [];

                dbFeatures.forEach(dbFeat => {
                    const baseFeat = advancedFeatures.find(af => af.id === dbFeat.id || (af.id === 'analytics_wa' && dbFeat.id === 'analytics'));
                    if (baseFeat) {
                        finalFeatures.push({ ...baseFeat, ...dbFeat, id: baseFeat.id, category: baseFeat.category, preview: baseFeat.preview });
                    }
                });

                advancedFeatures.forEach(af => {
                    if (!finalFeatures.find(f => f.id === af.id || (f.id === 'analytics' && af.id === 'analytics_wa'))) {
                        finalFeatures.push(af);
                    }
                });

                // Group by category to ensure autoplay doesn't jump
                const groupedFeatures = [];
                ['whatsapp', 'meta', 'store', 'vcard'].forEach(cat => {
                    groupedFeatures.push(...finalFeatures.filter(f => f.category === cat));
                });

                data.advancedFeatures.features = groupedFeatures;
            }

            // Auto-migrate industries — always ensure all 16 are present
            if (data?.industries) {
                const dbItems = data.industries.items || [];
                const merged = dbItems.map(dbInd => {
                    const base = industries.find(i => i.id === dbInd.id);
                    return base ? { ...base, ...dbInd } : dbInd;
                });
                // Append any hardcoded industries missing from DB
                industries.forEach(ind => {
                    if (!merged.find(m => m.id === ind.id)) merged.push(ind);
                });
                data.industries.items = merged;
            } else {
                // No industries in DB at all — inject defaults
                data.industries = {
                    title: 'Built for every industry',
                    subtitle: 'See how leading verticals leverage WhatsApp to cut costs and drive unprecedented revenue.',
                    items: industries
                };
            }

            setConfig(data);
            setLoading(false);
        } catch (err) {
            console.error(err);
            setLoading(false);
        }
    };

    const fetchBrandingSettings = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/settings`);
            const d = res.data;
            setBrandingSettings({
                appName: d.appName || 'OneDash',
                appTagline: d.appTagline || 'Business API',
                supportEmail: d.supportEmail || '',
                currency: d.currency || 'USD',
                timezone: d.timezone || 'UTC',
                primaryColor: d.primaryColor || '#4f46e5',
                logoUrl: d.logoUrl || '',
                faviconUrl: d.faviconUrl || '',
                registerBannerUrl: d.registerBannerUrl || '',
            });
        } catch (err) {
            console.error('Failed to fetch branding settings:', err);
        }
    };

    // Feature pages are loaded and saved separately from the rest of the landing config
    const [featurePages, setFeaturePages] = useState([]);
    const [savedFeaturePages, setSavedFeaturePages] = useState(null); // null until loaded, so we never save over them blind
    const [featureStarters, setFeatureStarters] = useState([]);

    useEffect(() => {
        axios.get(`${import.meta.env.VITE_API_URL}/api/landing/feature-pages/admin`)
            .then(res => {
                const loaded = res.data?.pages || [];
                setFeaturePages(loaded);
                setSavedFeaturePages(loaded);
                setFeatureStarters(res.data?.starters || []);
            })
            .catch(err => console.error('Failed to load feature pages:', err));
    }, []);

    const customPages = config?.customPages || [];

    const updateCustomPage = (id, updates) => {
        setConfig(prev => ({
            ...prev,
            customPages: (prev.customPages || []).map(p => p.id === id ? { ...p, ...updates } : p)
        }));
    };

    const handleAddCustomPage = () => {
        const taken = new Set(customPages.map(p => p.slug));
        let slug = 'new-page';
        for (let n = 2; taken.has(slug); n++) slug = `new-page-${n}`;
        const page = { id: `${Date.now()}`, title: 'New Page', slug, content: '' };
        setConfig(prev => ({ ...prev, customPages: [...(prev.customPages || []), page] }));
    };

    const handleDeleteCustomPage = (page) => {
        showModal({
            type: 'warning',
            title: 'Delete Page',
            message: `Delete "${page.title}"? Its link /p/${page.slug} will stop working after you click Save Changes.`,
            confirmText: 'Delete',
            cancelText: 'Cancel',
            onConfirm: () => {
                setConfig(prev => ({ ...prev, customPages: (prev.customPages || []).filter(p => p.id !== page.id) }));
            }
        });
    };

    const handleSave = async () => {
        const seenSlugs = new Set();
        for (const p of customPages) {
            const slug = toPageSlug(p.slug);
            const problem = !p.title?.trim() ? 'Every custom page needs a title.'
                : !slug ? `"${p.title}" needs a URL slug.`
                : seenSlugs.has(slug) ? `Two pages use the URL /p/${slug}. Give each page a different slug.`
                : null;
            if (problem) {
                setContentTab('public_pages');
                showToast({ type: 'error', title: 'Check Custom Pages', message: problem });
                return;
            }
            seenSlugs.add(slug);
        }

        setSaving(true);
        try {
            if (savedFeaturePages && JSON.stringify(featurePages) !== JSON.stringify(savedFeaturePages)) {
                const res = await axios.put(`${import.meta.env.VITE_API_URL}/api/landing/feature-pages`, { pages: featurePages });
                setFeaturePages(res.data.pages);
                setSavedFeaturePages(res.data.pages);
            }
            // Save landing page config (include any pending policy version bumps)
            await axios.put(`${import.meta.env.VITE_API_URL}/api/landing`, {
                ...config,
                ...(Object.keys(policyVersionBumps).length > 0 ? { policyVersionBumps } : {})
            });
            setPolicyVersionBumps({});
            // If on branding tab, also save branding settings
            if (mainTab === 'content' && contentTab === 'brand') {
                await axios.post(`${import.meta.env.VITE_API_URL}/api/settings`, brandingSettings);
            }
            showToast({ type: 'success', title: 'Saved', message: 'Configuration saved successfully.' });
            setTimeout(() => setSaving(false), 800);
        } catch (err) {
            console.error(err);
            setSaving(false);
            showToast({ type: 'error', title: 'Error', message: err.response?.data?.error || 'Failed to save changes' });
        }
    };

    const handleReset = async () => {
        showModal({
            type: 'warning',
            title: 'Reset Configuration',
            message: 'Are you sure? This will reset the landing page to default content.',
            confirmText: 'Reset',
            cancelText: 'Cancel',
            onConfirm: async () => {
                setLoading(true);
                try {
                    const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/landing/reset`);
                    setConfig(res.data);
                    setLoading(false);
                    showToast({ type: 'success', title: 'Reset', message: 'Configuration reset to defaults.' });
                } catch (err) {
                    console.error(err);
                    setLoading(false);
                    showToast({ type: 'error', title: 'Error', message: 'Failed to reset configuration.' });
                }
            }
        });
    };

    if (loading) return <div className="p-4 md:p-10 text-center text-slate-500">Loading configuration...</div>;
    if (!config) return <div className="p-4 md:p-10 text-center text-red-500">Failed to load configuration. Please check backend connection.</div>;

    return (
        <div className="flex flex-col h-full bg-slate-50 dark:bg-background-dark font-display overflow-y-auto">
            {/* Top Bar */}
            {/* Top Bar */}
            <AdminHeader>
                <TrialBanner />
                    <ThemeToggle />
            </AdminHeader>
            <main className="w-full p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-8 pb-32">
                {/* Page Header */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h1 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Landing Page</h1>
                        <p className="text-slate-500 dark:text-slate-400 mt-1">Design your public facing marketing page.</p>
                    </div>
                    <div className="flex flex-wrap gap-3 w-full sm:w-auto">
                        <button
                            onClick={handleReset}
                            className="flex-1 sm:flex-none justify-center px-4 py-2 text-slate-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-xl transition-colors text-sm font-bold flex items-center gap-2"
                        >
                            <RefreshCw className="w-4 h-4" /> Reset Defaults
                        </button>
                        <button
                            onClick={handleSave}
                            disabled={saving}
                            className="flex-1 sm:flex-none justify-center px-4 md:px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-lg shadow-indigo-500/30 transition-all font-bold flex items-center gap-2 disabled:opacity-70"
                        >
                            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                            {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                        <a
                            href="/"
                            target="_blank"
                            className="flex-1 sm:flex-none justify-center px-4 py-2 bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-white rounded-xl font-bold flex items-center gap-2 hover:bg-slate-200 dark:hover:bg-white/20 transition-colors"
                        >
                            <Globe className="w-4 h-4" /> View Live
                        </a>
                    </div>
                </div>

                {/* Main Tabs (Top Level) */}
                <div className="flex gap-4 border-b border-slate-200 dark:border-white/10 overflow-x-auto scrollbar-hide w-full max-w-full">
                    <button
                        onClick={() => setMainTab('content')}
                        className={`px-6 py-4 font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${mainTab === 'content'
                            ? 'text-indigo-600 border-indigo-600'
                            : 'text-slate-500 border-transparent hover:text-slate-700 dark:text-slate-400 dark:hover:text-white'
                            }`}
                    >
                        <LayoutTemplate className="w-5 h-5 shrink-0" /> Landing Page Content
                    </button>
                    <button
                        onClick={() => setMainTab('seo')}
                        className={`px-6 py-4 font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${mainTab === 'seo'
                            ? 'text-indigo-600 border-indigo-600'
                            : 'text-slate-500 border-transparent hover:text-slate-700 dark:text-slate-400 dark:hover:text-white'
                            }`}
                    >
                        <Monitor className="w-5 h-5" /> SEO & Social
                    </button>
                    <button
                        onClick={() => setMainTab('coupons')}
                        className={`px-6 py-4 font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${mainTab === 'coupons'
                            ? 'text-indigo-600 border-indigo-600'
                            : 'text-slate-500 border-transparent hover:text-slate-700 dark:text-slate-400 dark:hover:text-white'
                            }`}
                    >
                        <Tag className="w-5 h-5" /> Coupons
                    </button>
                    <button
                        onClick={() => setMainTab('blogs')}
                        className={`px-6 py-4 font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${mainTab === 'blogs'
                            ? 'text-indigo-600 border-indigo-600'
                            : 'text-slate-500 border-transparent hover:text-slate-700 dark:text-slate-400 dark:hover:text-white'
                            }`}
                    >
                        <FileText className="w-5 h-5 shrink-0" /> Blogs
                    </button>
                </div>

                {/* CONTENT EDITOR TAB */}
                {mainTab === 'content' && (
                    <div className="w-full animate-in fade-in zoom-in-95 duration-300">
                        {/* Vertical split layout */}
                        <div className="w-full flex bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl shadow-sm overflow-hidden" style={{ height: '680px' }}>

                            {/* LEFT: Vertical Tab Nav */}
                            <div className="w-56 shrink-0 flex flex-col border-r border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-black/20 p-2 gap-0.5 overflow-y-auto">
                                <div className="px-3 py-2 mb-1">
                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Sections</span>
                                </div>
                                {[
                                    { id: 'hero', icon: LayoutTemplate, label: 'Hero Section', desc: 'Title, CTA, colors' },
                                    { id: 'book_demo', icon: Phone, label: 'Book Demo Button', desc: 'Demo request modal config' },
                                    { id: 'capabilities', icon: Zap, label: 'Capabilities', desc: 'Bento grid section' },
                                    { id: 'advanced_features', icon: BarChart, label: 'Advanced Features', desc: 'Feature tabs showcase' },
                                    { id: 'industries', icon: Globe, label: 'Industries', desc: 'Built for every industry' },
                                    { id: 'features', icon: BarChart, label: 'Features', desc: 'Feature cards' },
                                    { id: 'feature_pages', icon: FileText, label: 'Feature Pages', desc: 'Pages at /features/…' },
                                    { id: 'steps', icon: Smartphone, label: 'Setup Steps', desc: '"5 minutes" section' },
                                    { id: 'testimonials', icon: MessageSquare, label: 'Testimonials', desc: 'Customer reviews' },
                                    { id: 'faqs', icon: MessageSquare, label: 'FAQs', desc: 'Frequently asked questions' },
                                    { id: 'cta', icon: Zap, label: 'Call to Action', desc: 'Bottom CTA block' },
                                    { id: 'brand', icon: Target, label: 'Branding', desc: 'Name, theme' },
                                    { id: 'splash', icon: Sparkles, label: 'Splash Screen', desc: 'Logo, colours, animation' },
                                    { id: 'footer', icon: LayoutTemplate, label: 'Footer Menu', desc: 'Columns & bottom text' },
                                    { id: 'public_pages', icon: FileText, label: 'Custom Pages', desc: 'About, Privacy, Terms...' },
                                    { id: 'contact_page', icon: Phone, label: 'Contact Settings', desc: 'Email, Address, Phone' },
                                    { id: 'ai_chatbot', icon: MessageSquare, label: 'AI Chatbot', desc: 'Public Gemini assistant' },
                                ].map(tab => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setContentTab(tab.id)}
                                        className={`w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-start gap-3 group ${contentTab === tab.id
                                            ? 'bg-white dark:bg-white/10 shadow-sm border border-slate-200 dark:border-white/10 text-indigo-600 dark:text-indigo-400'
                                            : 'text-slate-500 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-white/5 hover:text-slate-800 dark:hover:text-white border border-transparent'
                                            }`}
                                    >
                                        <tab.icon className={`w-4 h-4 mt-0.5 shrink-0 ${contentTab === tab.id ? 'text-indigo-500' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'}`} />
                                        <div className="min-w-0">
                                            <div className="font-bold text-sm leading-tight">{tab.label}</div>
                                            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 leading-tight">{tab.desc}</div>
                                        </div>
                                        {contentTab === tab.id && (
                                            <div className="ml-auto w-1.5 h-1.5 rounded-full bg-indigo-500 mt-1.5 shrink-0" />
                                        )}
                                    </button>
                                ))}
                            </div>

                            {/* RIGHT: Content Panel */}
                            <div className="flex-1 min-w-0 w-full overflow-y-auto p-4 md:p-8">

                                {contentTab === 'splash' && config.splashScreen && (
                                    <SplashScreenSettings
                                        value={config.splashScreen}
                                        onChange={v => setConfig(prev => ({ ...prev, splashScreen: v }))}
                                        showToast={showToast}
                                    />
                                )}

                                {contentTab === 'feature_pages' && (savedFeaturePages
                                    ? <FeaturePagesManager pages={featurePages} savedPages={savedFeaturePages} starters={featureStarters} onChange={setFeaturePages} />
                                    : <p className="text-sm text-slate-500">Could not load feature pages yet. Reload this screen.</p>)}

                                {/* HERO SECTION */}
                                {contentTab === 'hero' && (
                                    <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div>
                                            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Hero Section</h3>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">The first section visitors see — make it count.</p>
                                        </div>
                                        <div className="grid grid-cols-1 gap-6">
                                            <div>
                                                <label className="text-xs font-bold uppercase text-slate-400 tracking-wider mb-2 block">Layout Style</label>
                                                <div className="flex gap-4">
                                                    <label className={`flex-1 p-4 rounded-xl border-2 cursor-pointer transition-all ${(!config.hero.layout || config.hero.layout === 'type1') ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' : 'border-slate-200 dark:border-white/10 hover:border-slate-300'}`}>
                                                        <input type="radio" name="heroLayout" className="hidden" checked={!config.hero.layout || config.hero.layout === 'type1'} onChange={() => setConfig({ ...config, hero: { ...config.hero, layout: 'type1' } })} />
                                                        <div className="font-bold text-slate-700 dark:text-slate-200 text-center">Type 1 (Side-by-side)</div>
                                                    </label>
                                                    <label className={`flex-1 p-4 rounded-xl border-2 cursor-pointer transition-all ${config.hero.layout === 'type2' ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' : 'border-slate-200 dark:border-white/10 hover:border-slate-300'}`}>
                                                        <input type="radio" name="heroLayout" className="hidden" checked={config.hero.layout === 'type2'} onChange={() => setConfig({ ...config, hero: { ...config.hero, layout: 'type2' } })} />
                                                        <div className="font-bold text-slate-700 dark:text-slate-200 text-center">Type 2 (Centered + Image)</div>
                                                    </label>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                                            <div className="col-span-2">
                                                <InputGroup label="Headline Title" value={config.hero.title}
                                                    onChange={v => setConfig({ ...config, hero: { ...config.hero, title: v } })}
                                                    placeholder="e.g. Connect with Customers" />
                                            </div>
                                            <div className="col-span-2">
                                                <InputGroup label="Subtitle Description" type="textarea" value={config.hero.subtitle}
                                                    onChange={v => setConfig({ ...config, hero: { ...config.hero, subtitle: v } })}
                                                    placeholder="Brief explanation..." />
                                            </div>
                                            <InputGroup label="Primary Button Text" value={config.hero.ctaText}
                                                onChange={v => setConfig({ ...config, hero: { ...config.hero, ctaText: v } })} />
                                            <InputGroup label="Primary Button Link" value={config.hero.ctaLink}
                                                onChange={v => setConfig({ ...config, hero: { ...config.hero, ctaLink: v } })} />
                                        </div>
                                        <div className="pt-6 border-t border-slate-100 dark:border-white/5 space-y-2">
                                            <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Hero Image ({config.hero.layout === 'type2' ? 'Type 2' : 'Type 1'})</label>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">{config.hero.layout === 'type2' ? 'Shows full-width below text in Type 2.' : 'Replaces default mockup on the right side in Type 1.'}</p>
                                            {(config.hero.layout === 'type2' ? config.hero.imageType2 : config.hero.imageType1) ? (
                                                <div className="relative group w-full h-48 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-sm">
                                                    <img src={config.hero.layout === 'type2' ? config.hero.imageType2 : config.hero.imageType1} className="w-full h-full object-cover" alt="Hero" />
                                                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                        <button onClick={() => setConfig({ ...config, hero: { ...config.hero, [config.hero.layout === 'type2' ? 'imageType2' : 'imageType1']: '' } })} className="px-3 py-1.5 bg-red-500 text-white text-xs font-bold rounded-lg hover:bg-red-600 flex items-center gap-2">
                                                            <X className="w-3.5 h-3.5" /> Remove
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <label className="w-full border-2 border-dashed border-slate-200 dark:border-white/10 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/50 dark:hover:bg-indigo-900/20 rounded-xl p-4 md:p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors text-slate-400 hover:text-indigo-500 h-32">
                                                    <Upload className="w-6 h-6 mb-1" />
                                                    <span className="text-sm font-bold">Click to Upload Hero Image ({config.hero.layout === 'type2' ? 'Type 2' : 'Type 1'})</span>
                                                    <span className="text-xs opacity-70">High resolution recommended. PNG, JPG up to 5MB</span>
                                                    <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                                                        const file = e.target.files[0];
                                                        if (!file) return;
                                                        const fd = new FormData();
                                                        fd.append('image', file);
                                                        try {
                                                            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/landing/upload-hero`, fd);
                                                            const key = config.hero.layout === 'type2' ? 'imageType2' : 'imageType1';
                                                            setConfig({ ...config, hero: { ...config.hero, [key]: res.data.imageUrl } });
                                                            showToast({ type: 'success', title: 'Uploaded', message: 'Hero image uploaded.' });
                                                        } catch (err) {
                                                            showToast({ type: 'error', title: 'Error', message: 'Failed to upload image.' });
                                                        }
                                                    }} />
                                                </label>
                                            )}
                                        </div>

                                        <div className="pt-6 border-t border-slate-100 dark:border-white/5">
                                            <h4 className="font-bold text-slate-900 dark:text-white mb-4">Visual Style</h4>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                                <div className="space-y-2">
                                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Gradient Start</label>
                                                    <div className="flex gap-3 items-center">
                                                        <input type="color" value={config.hero.gradientStart}
                                                            onChange={e => setConfig({ ...config, hero: { ...config.hero, gradientStart: e.target.value } })}
                                                            className="w-10 h-10 rounded-lg cursor-pointer border-0 p-0" />
                                                        <span className="text-sm font-mono text-slate-500">{config.hero.gradientStart}</span>
                                                    </div>
                                                </div>
                                                <div className="space-y-2">
                                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Gradient End</label>
                                                    <div className="flex gap-3 items-center">
                                                        <input type="color" value={config.hero.gradientEnd}
                                                            onChange={e => setConfig({ ...config, hero: { ...config.hero, gradientEnd: e.target.value } })}
                                                            className="w-10 h-10 rounded-lg cursor-pointer border-0 p-0" />
                                                        <span className="text-sm font-mono text-slate-500">{config.hero.gradientEnd}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* BOOK DEMO SECTION */}
                                {contentTab === 'book_demo' && (
                                    <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div>
                                            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Book Demo Button</h3>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">Configure the Book Free Demo modal and WhatsApp trigger template.</p>
                                        </div>
                                        
                                        <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl">
                                            <div>
                                                <h4 className="font-bold text-sm text-slate-900 dark:text-white">Enable Book Demo Button</h4>
                                                <p className="text-xs text-slate-500 mt-1">Show the Book Free Demo button on the public homepage</p>
                                            </div>
                                            <label className="relative inline-flex items-center cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    className="sr-only peer"
                                                    checked={config.bookDemo?.enabled !== false}
                                                    onChange={e => setConfig({ ...config, bookDemo: { ...(config.bookDemo || {}), enabled: e.target.checked } })}
                                                />
                                                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-white/10 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-indigo-600"></div>
                                            </label>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                                            <div className="col-span-2 md:col-span-1">
                                                <InputGroup label="Button Text" value={config.bookDemo?.buttonText || 'Book Free Demo'}
                                                    onChange={v => setConfig({ ...config, bookDemo: { ...(config.bookDemo || {}), buttonText: v } })} />
                                            </div>
                                            <div className="col-span-2 md:col-span-1">
                                                <InputGroup label="Modal Title" value={config.bookDemo?.modalTitle || 'Book a Free Demo'}
                                                    onChange={v => setConfig({ ...config, bookDemo: { ...(config.bookDemo || {}), modalTitle: v } })} />
                                            </div>
                                            <div className="col-span-2">
                                                <InputGroup label="Modal Subtitle" type="textarea" value={config.bookDemo?.modalSubtitle || 'Leave your details and our team will get back to you shortly.'}
                                                    onChange={v => setConfig({ ...config, bookDemo: { ...(config.bookDemo || {}), modalSubtitle: v } })} />
                                            </div>
                                            <div className="col-span-2">
                                                <InputGroup label="Success Message" value={config.bookDemo?.successMessage || 'Thank you! We have received your request.'}
                                                    onChange={v => setConfig({ ...config, bookDemo: { ...(config.bookDemo || {}), successMessage: v } })} />
                                            </div>
                                            
                                            <div className="col-span-2 space-y-2">
                                                <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Trigger Template (Sent on submit)</label>
                                                <select
                                                    className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white"
                                                    value={config.bookDemo?.triggerTemplate || ''}
                                                    onChange={e => setConfig({ ...config, bookDemo: { ...(config.bookDemo || {}), triggerTemplate: e.target.value } })}
                                                >
                                                    <option value="">-- No Template Triggered --</option>
                                                    {templates.map(t => (
                                                        <option key={t.id} value={t.name}>{t.name} ({t.language})</option>
                                                    ))}
                                                </select>
                                                <p className="text-[11px] text-slate-500 mt-1">When a user submits the demo form, they will automatically be sent this WhatsApp template (if selected) and added to your CRM with the tag "demo request".</p>
                                            </div>

                                            <div className={`col-span-2 space-y-4 pt-4 border-t border-slate-100 dark:border-white/5 ${!crmLinkedUser ? 'opacity-50 pointer-events-none' : ''}`}>
                                                {!crmLinkedUser && (
                                                    <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-700 dark:text-red-400 p-3 rounded-xl text-sm font-medium mb-4">
                                                        ⚠️ Warning: No System CRM account is linked. Please go to the CRM section and link a Platform CRM account first.
                                                    </div>
                                                )}
                                                
                                                <div className="space-y-2">
                                                    <label className="text-xs font-bold uppercase text-slate-500 tracking-wider">Assign Lead To (Team Member)</label>
                                                    <div className="flex flex-wrap gap-2">
                                                        {teamMembers.map(member => {
                                                            const isSelected = (config.bookDemo?.crmOwners || []).includes(member.id);
                                                            return (
                                                                <button key={member.id} type="button"
                                                                    onClick={() => {
                                                                        const owners = config.bookDemo?.crmOwners || [];
                                                                        if (isSelected) setConfig({ ...config, bookDemo: { ...config.bookDemo, crmOwners: owners.filter(id => id !== member.id) } });
                                                                        else setConfig({ ...config, bookDemo: { ...config.bookDemo, crmOwners: [member.id] } }); // only 1 owner for demo
                                                                    }}
                                                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${isSelected ? 'bg-indigo-600 text-white shadow-md' : 'bg-white dark:bg-black/20 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:border-indigo-400'}`}>
                                                                    {member.name} {isSelected && '✓'}
                                                                </button>
                                                            );
                                                        })}
                                                        {teamMembers.length === 0 && <span className="text-xs text-slate-400">No team members found.</span>}
                                                    </div>
                                                </div>

                                                <div className="space-y-2">
                                                    <label className="text-xs font-bold uppercase text-slate-500 tracking-wider">Assign CRM Tags</label>
                                                    <MultiSelectDropdown
                                                        options={crmTagsList.map(t => ({ value: t, label: t }))}
                                                        value={typeof config.bookDemo?.crmTags === 'string' ? config.bookDemo?.crmTags.split(',').map(t => t.trim()).filter(Boolean) : (config.bookDemo?.crmTags || [])}
                                                        onChange={val => setConfig({ ...config, bookDemo: { ...config.bookDemo, crmTags: val } })}
                                                        placeholder="Select or create tags..."
                                                        allowCreate={true}
                                                    />
                                                </div>

                                                <div className="space-y-2">
                                                    <label className="text-xs font-bold uppercase text-slate-500 tracking-wider">Assign CRM Groups</label>
                                                    <MultiSelectDropdown
                                                        options={crmGroupsList.map(g => ({ value: g.name, label: g.name, color: g.color }))}
                                                        value={typeof config.bookDemo?.crmGroups === 'string' ? config.bookDemo?.crmGroups.split(',').map(t => t.trim()).filter(Boolean) : (config.bookDemo?.crmGroups || [])}
                                                        onChange={val => setConfig({ ...config, bookDemo: { ...config.bookDemo, crmGroups: val } })}
                                                        placeholder="Select groups..."
                                                        allowCreate={false}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* CAPABILITIES SECTION */}
                                {contentTab === 'capabilities' && config.capabilities && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div>
                                            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Capabilities Grid</h3>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">Edit the 5-card Bento grid section.</p>
                                        </div>
                                        <div className="grid grid-cols-1 gap-6">
                                            <InputGroup label="Section Title" value={config.capabilities.title}
                                                onChange={v => setConfig({ ...config, capabilities: { ...config.capabilities, title: v } })} />
                                            <InputGroup label="Section Subtitle" type="textarea" value={config.capabilities.subtitle}
                                                onChange={v => setConfig({ ...config, capabilities: { ...config.capabilities, subtitle: v } })} />
                                        </div>

                                        <div className="pt-6 border-t border-slate-100 dark:border-white/5 space-y-6">
                                            <h4 className="font-bold text-slate-900 dark:text-white">Cards</h4>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                                {config.capabilities.cards.map((card, idx) => (
                                                    <div key={idx} className="p-5 rounded-2xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/5 space-y-3">
                                                        <div className="font-bold text-slate-700 dark:text-slate-300 mb-2 border-b border-slate-200 dark:border-white/10 pb-2">Card: {card.id.toUpperCase()}</div>
                                                        <InputGroup label="Tag" value={card.tag} onChange={v => { const nc = [...config.capabilities.cards]; nc[idx].tag = v; setConfig({ ...config, capabilities: { ...config.capabilities, cards: nc } }); }} />
                                                        <InputGroup label="Title" value={card.title} onChange={v => { const nc = [...config.capabilities.cards]; nc[idx].title = v; setConfig({ ...config, capabilities: { ...config.capabilities, cards: nc } }); }} />

                                                        {card.desc !== undefined && (
                                                            <InputGroup label="Description" type="textarea" value={card.desc} onChange={v => { const nc = [...config.capabilities.cards]; nc[idx].desc = v; setConfig({ ...config, capabilities: { ...config.capabilities, cards: nc } }); }} />
                                                        )}

                                                        <div className="space-y-2">
                                                            <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Linked Article (Learn More)</label>
                                                            <select
                                                                className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white"
                                                                value={card.linkedBlog || ''}
                                                                onChange={e => {
                                                                    const nc = [...config.capabilities.cards];
                                                                    nc[idx].linkedBlog = e.target.value;
                                                                    setConfig({ ...config, capabilities: { ...config.capabilities, cards: nc } });
                                                                }}
                                                            >
                                                                <option value="">-- No Link --</option>
                                                                {blogsList.map(b => (
                                                                    <option key={b.id} value={b.slug}>{b.title}</option>
                                                                ))}
                                                            </select>
                                                        </div>

                                                        <div className="space-y-2 pt-2">
                                                            <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Card Image</label>
                                                            <div className="flex items-center gap-4">
                                                                {card.image ? (
                                                                    <div className="relative group w-full h-32 rounded-xl bg-white dark:bg-black/40 overflow-hidden border border-slate-200 dark:border-white/10 shadow-sm shrink-0">
                                                                        <img src={card.image} className="w-full h-full object-cover" alt="Card" />
                                                                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                                            <button onClick={() => { const nc = [...config.capabilities.cards]; nc[idx].image = ''; setConfig({ ...config, capabilities: { ...config.capabilities, cards: nc } }); }} className="px-3 py-1.5 bg-red-500 text-white text-xs font-bold rounded-lg hover:bg-red-600 shadow-xl flex items-center gap-2">
                                                                                <X className="w-3.5 h-3.5" /> Remove Image
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                ) : (
                                                                    <label className="w-full border-2 border-dashed border-slate-200 dark:border-white/10 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/50 dark:hover:bg-indigo-900/20 rounded-xl p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors text-slate-400 hover:text-indigo-500 h-32">
                                                                        <Upload className="w-6 h-6 mb-1" />
                                                                        <span className="text-xs font-bold">Click to Upload Image</span>
                                                                        <span className="text-[10px] opacity-70">PNG, JPG up to 5MB</span>
                                                                        <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                                                                            const file = e.target.files[0];
                                                                            if (!file) return;
                                                                            const fd = new FormData();
                                                                            fd.append('image', file);
                                                                            try {
                                                                                const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/landing/upload-capability`, fd);
                                                                                const nc = [...config.capabilities.cards];
                                                                                nc[idx].image = res.data.imageUrl;
                                                                                setConfig({ ...config, capabilities: { ...config.capabilities, cards: nc } });
                                                                                showToast({ type: 'success', title: 'Uploaded', message: 'Image uploaded successfully.' });
                                                                            } catch (err) {
                                                                                showToast({ type: 'error', title: 'Error', message: 'Failed to upload image.' });
                                                                            }
                                                                        }} />
                                                                    </label>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* ADVANCED FEATURES SECTION */}
                                {contentTab === 'advanced_features' && config.advancedFeatures && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div>
                                            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Advanced Features Showcase</h3>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">Edit the tabbed feature showcase section — text, stats and optional image override per feature.</p>
                                        </div>
                                        <div className="grid grid-cols-1 gap-5">
                                            <InputGroup label="Section Title" value={config.advancedFeatures.title}
                                                onChange={v => setConfig({ ...config, advancedFeatures: { ...config.advancedFeatures, title: v } })} />
                                            <InputGroup label="Section Subtitle" type="textarea" value={config.advancedFeatures.subtitle}
                                                onChange={v => setConfig({ ...config, advancedFeatures: { ...config.advancedFeatures, subtitle: v } })} />
                                        </div>

                                        <div className="pt-6 border-t border-slate-100 dark:border-white/5 space-y-5">
                                            <div className="flex flex-col gap-4">
                                                <h4 className="font-bold text-slate-900 dark:text-white">Feature Cards</h4>

                                                {/* TABS */}
                                                <div className="flex gap-2 overflow-x-auto hide-scrollbar pb-1">
                                                    {FEATURE_CATEGORIES.map(cat => (
                                                        <button
                                                            key={cat.id}
                                                            onClick={() => setAdvFeatureTab(cat.id)}
                                                            className={`px-4 py-2 rounded-xl text-sm font-bold transition-all whitespace-nowrap flex items-center gap-2 ${advFeatureTab === cat.id
                                                                ? 'bg-indigo-600 text-white shadow-md'
                                                                : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                                                                }`}
                                                        >
                                                            <cat.icon className="w-4 h-4" /> {cat.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            <div className="space-y-4">
                                                {(() => {
                                                    const moveFeature = (currentIndex, direction) => {
                                                        const nf = [...config.advancedFeatures.features];
                                                        let targetIndex = -1;
                                                        if (direction === 'up') {
                                                            for (let i = currentIndex - 1; i >= 0; i--) {
                                                                if (nf[i].category === nf[currentIndex].category) {
                                                                    targetIndex = i;
                                                                    break;
                                                                }
                                                            }
                                                        } else {
                                                            for (let i = currentIndex + 1; i < nf.length; i++) {
                                                                if (nf[i].category === nf[currentIndex].category) {
                                                                    targetIndex = i;
                                                                    break;
                                                                }
                                                            }
                                                        }
                                                        if (targetIndex !== -1) {
                                                            const temp = nf[currentIndex];
                                                            nf[currentIndex] = nf[targetIndex];
                                                            nf[targetIndex] = temp;
                                                            setConfig({ ...config, advancedFeatures: { ...config.advancedFeatures, features: nf } });
                                                        }
                                                    };

                                                    return config.advancedFeatures.features.map((feat, idx) => {
                                                        if (feat.category !== advFeatureTab) return null;

                                                        const updateFeat = (key, val) => {
                                                            const nf = [...config.advancedFeatures.features];
                                                            nf[idx] = { ...nf[idx], [key]: val };
                                                            setConfig({ ...config, advancedFeatures: { ...config.advancedFeatures, features: nf } });
                                                        };
                                                        return (
                                                            <div key={idx} className="p-5 rounded-2xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/5 space-y-4">
                                                                <div className="flex items-center gap-3 mb-1 pb-3 border-b border-slate-200 dark:border-white/10">
                                                                    <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                                                                    <span className="font-bold text-slate-700 dark:text-slate-200 capitalize">{feat.label || feat.id}</span>

                                                                    <div className="ml-auto flex items-center gap-1">
                                                                        <button onClick={() => moveFeature(idx, 'up')} className="p-1.5 hover:bg-slate-200 dark:hover:bg-white/10 rounded transition-colors" title="Move Up">
                                                                            <ChevronUp className="w-4 h-4 text-slate-500" />
                                                                        </button>
                                                                        <button onClick={() => moveFeature(idx, 'down')} className="p-1.5 hover:bg-slate-200 dark:hover:bg-white/10 rounded transition-colors" title="Move Down">
                                                                            <ChevronDown className="w-4 h-4 text-slate-500" />
                                                                        </button>
                                                                    </div>

                                                                    <span className="text-[10px] text-slate-400 font-mono uppercase ml-2">{feat.id}</span>
                                                                </div>
                                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                                    <InputGroup label="Tab Label" value={feat.label} onChange={v => updateFeat('label', v)} />
                                                                    <InputGroup label="Tag" value={feat.tagText} onChange={v => updateFeat('tagText', v)} />
                                                                </div>
                                                                <InputGroup label="Feature Title" value={feat.title} onChange={v => updateFeat('title', v)} />
                                                                <InputGroup label="Description" type="textarea" value={feat.desc} onChange={v => updateFeat('desc', v)} />
                                                                <div className="space-y-1">
                                                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Stats Chips <span className="font-normal normal-case opacity-60">(comma-separated)</span></label>
                                                                    <input
                                                                        className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white text-sm"
                                                                        value={Array.isArray(feat.stats) ? feat.stats.join(', ') : feat.stats}
                                                                        onChange={e => updateFeat('stats', e.target.value)}
                                                                        placeholder="e.g. 98% Open Rate, 45% CTR, 3x Revenue"
                                                                    />
                                                                </div>
                                                                <div className="space-y-2">
                                                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Preview Image <span className="font-normal normal-case opacity-60">(replaces animated mockup)</span></label>
                                                                    {feat.image ? (
                                                                        <div className="relative group w-full h-32 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-sm">
                                                                            <img src={feat.image} className="w-full h-full object-cover" alt="Feature preview" />
                                                                            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                                                <button onClick={() => updateFeat('image', '')} className="px-3 py-1.5 bg-red-500 text-white text-xs font-bold rounded-lg hover:bg-red-600 flex items-center gap-2">
                                                                                    <X className="w-3.5 h-3.5" /> Remove Image
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    ) : (
                                                                        <label className="w-full border-2 border-dashed border-slate-200 dark:border-white/10 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/50 dark:hover:bg-indigo-900/20 rounded-xl p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors text-slate-400 hover:text-indigo-500 h-28">
                                                                            <Upload className="w-6 h-6 mb-1" />
                                                                            <span className="text-xs font-bold">Click to Upload Preview Image</span>
                                                                            <span className="text-[10px] opacity-70">PNG, JPG up to 5MB · Replaces animated mockup</span>
                                                                            <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                                                                                const file = e.target.files[0];
                                                                                if (!file) return;
                                                                                const fd = new FormData();
                                                                                fd.append('image', file);
                                                                                try {
                                                                                    const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/landing/upload-feature`, fd);
                                                                                    updateFeat('image', res.data.imageUrl);
                                                                                    showToast({ type: 'success', title: 'Uploaded', message: 'Image uploaded successfully.' });
                                                                                } catch (err) {
                                                                                    showToast({ type: 'error', title: 'Error', message: 'Failed to upload image.' });
                                                                                }
                                                                            }} />
                                                                        </label>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        );
                                                    });
                                                })()}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* INDUSTRIES SECTION */}
                                {contentTab === 'industries' && config.industries && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div>
                                            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Built for Every Industry</h3>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">Customize the section heading and each industry card's text, metrics, and optional image.</p>
                                        </div>
                                        <div className="grid grid-cols-1 gap-5">
                                            <InputGroup label="Section Title" value={config.industries.title}
                                                onChange={v => setConfig({ ...config, industries: { ...config.industries, title: v } })} />
                                            <InputGroup label="Section Subtitle" type="textarea" value={config.industries.subtitle}
                                                onChange={v => setConfig({ ...config, industries: { ...config.industries, subtitle: v } })} />
                                        </div>

                                        <div className="pt-6 border-t border-slate-100 dark:border-white/5 space-y-4">
                                            <h4 className="font-bold text-slate-900 dark:text-white">Industry Cards</h4>
                                            <div className="space-y-4">
                                                {config.industries.items.map((ind, idx) => {
                                                    const updateInd = (key, val) => {
                                                        const ni = [...config.industries.items];
                                                        ni[idx] = { ...ni[idx], [key]: val };
                                                        setConfig({ ...config, industries: { ...config.industries, items: ni } });
                                                    };
                                                    return (
                                                        <div key={idx} className="p-5 rounded-2xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/5 space-y-4">
                                                            <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
                                                                <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
                                                                <span className="font-bold text-slate-700 dark:text-slate-200">{ind.title}</span>
                                                                <span className="ml-auto text-[10px] text-slate-400 font-mono uppercase">{ind.id}</span>
                                                            </div>
                                                            <InputGroup label="Title" value={ind.title} onChange={v => updateInd('title', v)} />
                                                            <InputGroup label="Description" type="textarea" value={ind.desc} onChange={v => updateInd('desc', v)} />
                                                            <div className="space-y-1">
                                                                <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Metrics <span className="font-normal normal-case opacity-60">(one per line)</span></label>
                                                                <textarea
                                                                    className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white resize-none text-sm"
                                                                    rows={3}
                                                                    value={Array.isArray(ind.metrics) ? ind.metrics.join('\n') : ind.metrics}
                                                                    onChange={e => updateInd('metrics', e.target.value.split('\n').filter(m => m.trim()))}
                                                                    placeholder={`e.g. 80% higher cart recovery\n3x repeat purchase rate`}
                                                                />
                                                            </div>
                                                            <div className="space-y-2">
                                                                <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Illustration Image <span className="font-normal normal-case opacity-60">(replaces color placeholder)</span></label>
                                                                {ind.image ? (
                                                                    <div className="relative group w-full h-28 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-sm">
                                                                        <img src={ind.image} className="w-full h-full object-cover" alt={ind.title} />
                                                                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                                            <button onClick={() => updateInd('image', '')} className="px-3 py-1.5 bg-red-500 text-white text-xs font-bold rounded-lg hover:bg-red-600 flex items-center gap-2">
                                                                                <X className="w-3.5 h-3.5" /> Remove
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                ) : (
                                                                    <label className="w-full border-2 border-dashed border-slate-200 dark:border-white/10 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/50 dark:hover:bg-indigo-900/20 rounded-xl p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors text-slate-400 hover:text-indigo-500 h-24">
                                                                        <Upload className="w-6 h-6 mb-1" />
                                                                        <span className="text-xs font-bold">Click to Upload Illustration</span>
                                                                        <span className="text-[10px] opacity-70">PNG, JPG up to 5MB</span>
                                                                        <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                                                                            const file = e.target.files[0];
                                                                            if (!file) return;
                                                                            const fd = new FormData();
                                                                            fd.append('image', file);
                                                                            try {
                                                                                const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/landing/upload-industry`, fd);
                                                                                updateInd('image', res.data.imageUrl);
                                                                                showToast({ type: 'success', title: 'Uploaded', message: 'Image uploaded successfully.' });
                                                                            } catch (err) {
                                                                                showToast({ type: 'error', title: 'Error', message: 'Failed to upload image.' });
                                                                            }
                                                                        }} />
                                                                    </label>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* FEATURES SECTION */}
                                {contentTab === 'features' && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Feature Cards</h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">Highlight your platform's key capabilities.</p>
                                            </div>
                                            <button onClick={() => setConfig({ ...config, features: [...config.features, { title: 'New Feature', description: 'Description here', icon: 'Star' }] })}
                                                className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-indigo-100 transition-colors shrink-0">
                                                <Plus className="w-3 h-3" /> Add Feature
                                            </button>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                            {config.features.map((feature, idx) => (
                                                <div key={idx} className="relative group p-5 rounded-2xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/5 hover:border-indigo-500/50 transition-colors">
                                                    <button onClick={() => { const nf = config.features.filter((_, i) => i !== idx); setConfig({ ...config, features: nf }); }}
                                                        className="absolute top-2 right-2 p-1.5 bg-white dark:bg-surface-dark rounded-lg text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm">
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                    <div className="space-y-3">
                                                        <InputGroup label="Icon (Lucide)" value={feature.icon} onChange={v => { const nf = [...config.features]; nf[idx].icon = v; setConfig({ ...config, features: nf }); }} />
                                                        <InputGroup label="Title" value={feature.title} onChange={v => { const nf = [...config.features]; nf[idx].title = v; setConfig({ ...config, features: nf }); }} />
                                                        <InputGroup label="Description" type="textarea" value={feature.description} onChange={v => { const nf = [...config.features]; nf[idx].description = v; setConfig({ ...config, features: nf }); }} />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* SETUP STEPS */}
                                {contentTab === 'steps' && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Setup Steps</h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">Edit the "f:\Bitslab\Whatsapp cloud" section on the landing page.</p>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">Edit the "f:\Bitslab\Whatsapp cloud" section on the landing page.</p>
                                            </div>
                                            <button onClick={() => setConfig({ ...config, steps: [...(config.steps || []), { title: 'New Step', description: 'Describe this step.', icon: 'Zap' }] })}
                                                className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-indigo-100 transition-colors shrink-0">
                                                <Plus className="w-3 h-3" /> Add Step
                                            </button>
                                        </div>
                                        <div className="space-y-4">
                                            {(config.steps || []).map((step, idx) => (
                                                <div key={idx} className="p-5 rounded-2xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/5 hover:border-indigo-500/50 transition-colors">
                                                    <div className="flex items-center gap-3 mb-4">
                                                        <div className="w-7 h-7 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">{idx + 1}</div>
                                                        <span className="font-bold text-slate-700 dark:text-slate-300 text-sm">Step {idx + 1}</span>
                                                        <button onClick={() => { const ns = (config.steps || []).filter((_, i) => i !== idx); setConfig({ ...config, steps: ns }); }}
                                                            className="ml-auto p-1.5 bg-white dark:bg-surface-dark rounded-lg text-slate-400 hover:text-red-500 transition-colors shadow-sm border border-slate-200 dark:border-white/10">
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                                        <InputGroup label="Icon (Lucide)" value={step.icon} onChange={v => { const ns = [...(config.steps || [])]; ns[idx] = { ...ns[idx], icon: v }; setConfig({ ...config, steps: ns }); }} placeholder="e.g. Smartphone" />
                                                        <InputGroup label="Title" value={step.title} onChange={v => { const ns = [...(config.steps || [])]; ns[idx] = { ...ns[idx], title: v }; setConfig({ ...config, steps: ns }); }} placeholder="e.g. Create Account" />
                                                        <InputGroup label="Description" type="textarea" value={step.description} onChange={v => { const ns = [...(config.steps || [])]; ns[idx] = { ...ns[idx], description: v }; setConfig({ ...config, steps: ns }); }} placeholder="Brief description..." />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="flex items-center gap-3 p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-500/20 rounded-xl text-amber-700 dark:text-amber-400 text-sm">
                                            <Zap className="w-4 h-4 shrink-0" />
                                            <span>Icons use <strong>Lucide React</strong> names: <code className="bg-white/60 dark:bg-black/20 px-1 rounded">UserPlus</code>, <code className="bg-white/60 dark:bg-black/20 px-1 rounded">Smartphone</code>, <code className="bg-white/60 dark:bg-black/20 px-1 rounded">Send</code>, <code className="bg-white/60 dark:bg-black/20 px-1 rounded">CheckCircle</code></span>
                                        </div>
                                    </div>
                                )}

                                {/* TESTIMONIALS */}
                                {contentTab === 'testimonials' && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Customer Reviews</h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">Social proof testimonials displayed on the landing page.</p>
                                            </div>
                                            <button onClick={() => setConfig({ ...config, testimonials: [...config.testimonials, { name: 'John Doe', role: 'Customer', quote: 'Amazing service!', avatar: '' }] })}
                                                className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-indigo-100 transition-colors shrink-0">
                                                <Plus className="w-3 h-3" /> Add Review
                                            </button>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                            {config.testimonials.map((t, idx) => (
                                                <div key={idx} className="relative group p-5 rounded-2xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/5 hover:border-indigo-500/50 transition-colors">
                                                    <button onClick={() => { const nt = config.testimonials.filter((_, i) => i !== idx); setConfig({ ...config, testimonials: nt }); }}
                                                        className="absolute top-2 right-2 p-1.5 bg-white dark:bg-surface-dark rounded-lg text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm">
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                    <div className="space-y-3">
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                            <InputGroup label="Name" value={t.name} onChange={v => { const nt = [...config.testimonials]; nt[idx].name = v; setConfig({ ...config, testimonials: nt }); }} />
                                                            <InputGroup label="Role" value={t.role} onChange={v => { const nt = [...config.testimonials]; nt[idx].role = v; setConfig({ ...config, testimonials: nt }); }} />
                                                        </div>
                                                        <InputGroup label="Quote" type="textarea" value={t.quote} onChange={v => { const nt = [...config.testimonials]; nt[idx].quote = v; setConfig({ ...config, testimonials: nt }); }} />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* FAQS */}
                                {contentTab === 'faqs' && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">FAQ Section</h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">Add questions and answers that appear in the FAQ accordion on the landing page.</p>
                                            </div>
                                            <button onClick={() => setConfig({ ...config, faqs: [...(config.faqs || []), { question: 'New Question?', answer: 'Your answer here.' }] })}
                                                className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-indigo-100 transition-colors shrink-0">
                                                <Plus className="w-3 h-3" /> Add FAQ
                                            </button>
                                        </div>
                                        <div className="space-y-4">
                                            {(config.faqs || []).map((faq, idx) => (
                                                <div key={idx} className="relative group p-5 rounded-2xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/5 space-y-3">
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <span className="w-6 h-6 rounded-full bg-indigo-500 text-white text-xs font-black flex items-center justify-center shrink-0">{idx + 1}</span>
                                                        <span className="font-bold text-sm text-slate-700 dark:text-slate-300 truncate flex-1">FAQ #{idx + 1}</span>
                                                        <button onClick={() => { const nf = (config.faqs || []).filter((_, i) => i !== idx); setConfig({ ...config, faqs: nf }); }}
                                                            className="p-1.5 bg-white dark:bg-surface-dark rounded-lg text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm border border-slate-200 dark:border-white/10">
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                    <InputGroup label="Question" value={faq.question}
                                                        onChange={v => { const nf = [...(config.faqs || [])]; nf[idx] = { ...nf[idx], question: v }; setConfig({ ...config, faqs: nf }); }}
                                                        placeholder="e.g. Is there a free trial?" />
                                                    <InputGroup label="Answer" type="textarea" value={faq.answer}
                                                        onChange={v => { const nf = [...(config.faqs || [])]; nf[idx] = { ...nf[idx], answer: v }; setConfig({ ...config, faqs: nf }); }}
                                                        placeholder="Your detailed answer..." />
                                                </div>
                                            ))}
                                            {(!config.faqs || config.faqs.length === 0) && (
                                                <div className="text-center py-12 text-slate-400 dark:text-slate-600">
                                                    <MessageSquare className="w-10 h-10 mx-auto mb-3 opacity-40" />
                                                    <p className="font-medium text-sm">No FAQs yet. Click "Add FAQ" to get started.</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* CTA */}
                                {contentTab === 'cta' && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div>
                                            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Call to Action</h3>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">The bottom conversion block encouraging sign-ups.</p>
                                        </div>
                                        <InputGroup label="Heading" value={config.cta.title} onChange={v => setConfig({ ...config, cta: { ...config.cta, title: v } })} />
                                        <InputGroup label="Subtext" type="textarea" value={config.cta.subtitle} onChange={v => setConfig({ ...config, cta: { ...config.cta, subtitle: v } })} />
                                        <InputGroup label="Button Text" value={config.cta.buttonText} onChange={v => setConfig({ ...config, cta: { ...config.cta, buttonText: v } })} />
                                    </div>
                                )}

                                {/* BRANDING */}
                                {contentTab === 'brand' && (
                                    <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div>
                                            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Branding & App Identity</h3>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">Configure your platform's identity, colours, and landing page theme.</p>
                                        </div>

                                        {/* App Identity */}
                                        <div className="space-y-1">
                                            <div className="flex items-center gap-2 mb-4">
                                                <Type className="w-4 h-4 text-indigo-500" />
                                                <span className="font-bold text-sm text-slate-800 dark:text-white uppercase tracking-wider">App Identity</span>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <InputGroup
                                                    label="Application Name"
                                                    value={brandingSettings.appName}
                                                    onChange={v => setBrandingSettings(prev => ({ ...prev, appName: v }))}
                                                    placeholder="e.g. Acme Corp"
                                                />
                                                <InputGroup
                                                    label="App Tagline"
                                                    value={brandingSettings.appTagline}
                                                    onChange={v => setBrandingSettings(prev => ({ ...prev, appTagline: v }))}
                                                    placeholder="e.g. Business API"
                                                />
                                                <InputGroup
                                                    label="Support Email"
                                                    value={brandingSettings.supportEmail}
                                                    onChange={v => setBrandingSettings(prev => ({ ...prev, supportEmail: v }))}
                                                    placeholder="support@example.com"
                                                />
                                                <div className="space-y-2">
                                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Currency</label>
                                                    <select value={brandingSettings.currency}
                                                        onChange={e => setBrandingSettings(prev => ({ ...prev, currency: e.target.value }))}
                                                        className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm">
                                                        <option value="USD">USD ($)</option>
                                                        <option value="EUR">EUR (€)</option>
                                                        <option value="INR">INR (₹)</option>
                                                    </select>
                                                </div>
                                                <div className="space-y-2 md:col-span-2">
                                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Timezone</label>
                                                    <select value={brandingSettings.timezone}
                                                        onChange={e => setBrandingSettings(prev => ({ ...prev, timezone: e.target.value }))}
                                                        className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm">
                                                        <option value="UTC">UTC (Universal Time)</option>
                                                        <option value="IST">IST (Indian Standard Time - GMT+5:30)</option>
                                                        <option value="GMT">GMT (Greenwich Mean Time)</option>
                                                        <option value="CET">CET (Central European Time - GMT+1:00)</option>
                                                        <option value="GST">GST (Gulf Standard Time - GMT+4:00)</option>
                                                        <option value="JST">JST (Japan Standard Time - GMT+9:00)</option>
                                                        <option value="AEST">AEST (Australian Eastern Time - GMT+10:00)</option>
                                                        <option value="PST">PST (Pacific Standard Time - GMT-8:00)</option>
                                                        <option value="EST">EST (Eastern Standard Time - GMT-5:00)</option>
                                                    </select>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Logo */}
                                        <div className="pt-4 border-t border-slate-100 dark:border-white/5 space-y-3">
                                            <div className="flex items-center gap-2 mb-2">
                                                <ImageIcon className="w-4 h-4 text-indigo-500" />
                                                <span className="font-bold text-sm text-slate-800 dark:text-white uppercase tracking-wider">Company Logo</span>
                                            </div>
                                            <div className="flex items-start gap-6">
                                                <div
                                                    onClick={() => logoInputRef.current?.click()}
                                                    className="w-20 h-20 rounded-2xl bg-slate-50 dark:bg-white/5 border-2 border-dashed border-slate-300 dark:border-white/20 flex items-center justify-center relative overflow-hidden group cursor-pointer shrink-0">
                                                    {logoUploading ? (
                                                        <RefreshCw className="w-5 h-5 text-indigo-500 animate-spin" />
                                                    ) : brandingSettings.logoUrl ? (
                                                        <img src={brandingSettings.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                                                    ) : (
                                                        <ImageIcon className="w-7 h-7 text-slate-400" />
                                                    )}
                                                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold">
                                                        {logoUploading ? 'Uploading...' : 'Upload'}
                                                    </div>
                                                </div>
                                                <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={handleLogoUpload} />
                                                <div className="flex-1 space-y-2">
                                                    <p className="text-xs text-slate-500 dark:text-slate-400">Click the preview to upload. PNG, JPG, SVG or WEBP (max 5MB).</p>
                                                    <p className="text-xs text-slate-400">Or paste a direct URL:</p>
                                                    <input
                                                        type="text"
                                                        value={brandingSettings.logoUrl}
                                                        onChange={e => setBrandingSettings(prev => ({ ...prev, logoUrl: e.target.value }))}
                                                        placeholder="https://example.com/logo.png"
                                                        className="w-full px-4 py-2.5 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                                                    />
                                                    {brandingSettings.logoUrl && (
                                                        <button type="button" onClick={() => setBrandingSettings(prev => ({ ...prev, logoUrl: '' }))} className="text-xs text-red-500 hover:text-red-600 font-semibold">Remove Logo</button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Favicon */}
                                        <div className="pt-4 border-t border-slate-100 dark:border-white/5 space-y-3">
                                            <div className="flex items-center gap-2 mb-2">
                                                <Globe className="w-4 h-4 text-indigo-500" />
                                                <span className="font-bold text-sm text-slate-800 dark:text-white uppercase tracking-wider">Site Favicon</span>
                                            </div>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 -mt-1">The small icon shown in browser tabs, bookmarks, and mobile home screens. Recommended: 32×32 or 64×64 PNG/ICO.</p>
                                            <div className="flex items-start gap-6">
                                                <div
                                                    onClick={() => faviconInputRef.current?.click()}
                                                    className="w-16 h-16 rounded-xl bg-slate-50 dark:bg-white/5 border-2 border-dashed border-slate-300 dark:border-white/20 flex items-center justify-center relative overflow-hidden group cursor-pointer shrink-0">
                                                    {faviconUploading ? (
                                                        <RefreshCw className="w-4 h-4 text-indigo-500 animate-spin" />
                                                    ) : brandingSettings.faviconUrl ? (
                                                        <img src={brandingSettings.faviconUrl} alt="Favicon" className="w-full h-full object-contain p-1" />
                                                    ) : (
                                                        <Globe className="w-5 h-5 text-slate-400" />
                                                    )}
                                                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-bold">
                                                        {faviconUploading ? '...' : 'Upload'}
                                                    </div>
                                                </div>
                                                <input ref={faviconInputRef} type="file" accept="image/png,image/x-icon,image/svg+xml,image/webp,image/jpeg,image/ico" className="hidden" onChange={handleFaviconUpload} />
                                                <div className="flex-1 space-y-2">
                                                    <p className="text-xs text-slate-500 dark:text-slate-400">Click the preview to upload. PNG, ICO, SVG or WEBP (max 1MB).</p>
                                                    <p className="text-xs text-slate-400">Or paste a direct URL:</p>
                                                    <input
                                                        type="text"
                                                        value={brandingSettings.faviconUrl}
                                                        onChange={e => setBrandingSettings(prev => ({ ...prev, faviconUrl: e.target.value }))}
                                                        placeholder="https://example.com/favicon.ico"
                                                        className="w-full px-4 py-2.5 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                                                    />
                                                    {brandingSettings.faviconUrl && (
                                                        <button type="button" onClick={() => setBrandingSettings(prev => ({ ...prev, faviconUrl: '' }))} className="text-xs text-red-500 hover:text-red-600 font-semibold">Remove Favicon</button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Register Banner */}
                                        <div className="pt-4 border-t border-slate-100 dark:border-white/5 space-y-3">
                                            <div className="flex items-center gap-2 mb-2">
                                                <ImageIcon className="w-4 h-4 text-emerald-500" />
                                                <span className="font-bold text-sm text-slate-800 dark:text-white uppercase tracking-wider">Register Page Banner</span>
                                            </div>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 -mt-1">Overrides the default glassmorphism layout on the left side of the registration page. Recommended aspect ratio 9:16 or 3:4.</p>
                                            <div className="flex items-start gap-6">
                                                <div
                                                    onClick={() => bannerInputRef.current?.click()}
                                                    className="w-16 h-24 rounded-xl bg-slate-50 dark:bg-white/5 border-2 border-dashed border-slate-300 dark:border-white/20 flex items-center justify-center relative overflow-hidden group cursor-pointer shrink-0">
                                                    {bannerUploading ? (
                                                        <RefreshCw className="w-4 h-4 text-emerald-500 animate-spin" />
                                                    ) : brandingSettings.registerBannerUrl ? (
                                                        <img src={brandingSettings.registerBannerUrl} alt="Banner" className="w-full h-full object-cover" />
                                                    ) : (
                                                        <ImageIcon className="w-5 h-5 text-slate-400" />
                                                    )}
                                                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-bold">
                                                        {bannerUploading ? '...' : 'Upload'}
                                                    </div>
                                                </div>
                                                <input ref={bannerInputRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={handleBannerUpload} />
                                                <div className="flex-1 space-y-2">
                                                    <p className="text-xs text-slate-500 dark:text-slate-400">Click the preview to upload. PNG, JPG, or WEBP (max 5MB).</p>
                                                    <p className="text-xs text-slate-400">Or paste a direct URL:</p>
                                                    <input
                                                        type="text"
                                                        value={brandingSettings.registerBannerUrl}
                                                        onChange={e => setBrandingSettings(prev => ({ ...prev, registerBannerUrl: e.target.value }))}
                                                        placeholder="https://example.com/banner.jpg"
                                                        className="w-full px-4 py-2.5 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 outline-none dark:text-white"
                                                    />
                                                    {brandingSettings.registerBannerUrl && (
                                                        <button type="button" onClick={() => setBrandingSettings(prev => ({ ...prev, registerBannerUrl: '' }))} className="text-xs text-red-500 hover:text-red-600 font-semibold">Remove Banner</button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Visual & Landing */}
                                        <div className="pt-4 border-t border-slate-100 dark:border-white/5">
                                            <div className="flex items-center gap-2 mb-4">
                                                <Palette className="w-4 h-4 text-indigo-500" />
                                                <span className="font-bold text-sm text-slate-800 dark:text-white uppercase tracking-wider">Visual & Landing Page</span>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                                <div className="space-y-2">
                                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Primary Color</label>
                                                    <div className="flex items-center gap-3">
                                                        <input type="color" value={brandingSettings.primaryColor}
                                                            onChange={e => setBrandingSettings(prev => ({ ...prev, primaryColor: e.target.value }))}
                                                            className="w-12 h-12 rounded-xl cursor-pointer border-0 p-0 shrink-0" />
                                                        <span className="font-mono text-sm text-slate-700 dark:text-slate-300">{brandingSettings.primaryColor}</span>
                                                    </div>
                                                </div>
                                                <InputGroup label="Brand Name (Landing Footer)" value={config.brand?.name || ''} onChange={v => setConfig({ ...config, brand: { ...config.brand, name: v } })} />
                                                <InputGroup label="Footer Copyright Text" value={config.brand?.footerText || ''} onChange={v => setConfig({ ...config, brand: { ...config.brand, footerText: v } })} />
                                                <div className="space-y-2">
                                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Landing Page Theme</label>
                                                    <select value={config.theme || 'light'}
                                                        onChange={e => setConfig({ ...config, theme: e.target.value })}
                                                        className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm">
                                                        <option value="light">Light Mode</option>
                                                        <option value="dark">Dark Mode</option>
                                                    </select>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-3 p-4 bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-500/20 rounded-xl text-indigo-700 dark:text-indigo-400 text-sm">
                                            <Save className="w-4 h-4 shrink-0" />
                                            <span>Click <strong>Save Changes</strong> above to apply branding and landing page settings together.</span>
                                        </div>
                                    </div>
                                )}

                                {/* FOOTER */}
                                {contentTab === 'footer' && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Footer Configuration</h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">Manage columns, links, and bottom bar text.</p>
                                            </div>
                                            <button onClick={() => setConfig({ ...config, footer: { ...config.footer, columns: [...(config.footer?.columns || []), { heading: 'New Column', links: [] }] } })}
                                                className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-indigo-100 transition-colors shrink-0">
                                                <Plus className="w-3 h-3" /> Add Column
                                            </button>
                                        </div>

                                        <div className="space-y-6">
                                            {(config.footer?.columns || []).map((col, cIdx) => (
                                                <div key={cIdx} className="p-5 rounded-2xl bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/5 space-y-4">
                                                    <div className="flex justify-between items-center">
                                                        <input
                                                            value={col.heading}
                                                            onChange={e => { const nc = [...config.footer.columns]; nc[cIdx].heading = e.target.value; setConfig({ ...config, footer: { ...config.footer, columns: nc } }); }}
                                                            className="font-bold text-lg bg-transparent border-none outline-none focus:ring-0 text-slate-900 dark:text-white w-[200px] max-w-full"
                                                            placeholder="Column Heading"
                                                        />
                                                        <div className="flex items-center gap-4">
                                                            <button
                                                                onClick={() => { const nc = [...config.footer.columns]; nc[cIdx].links.push({ label: 'New Link', href: '/' }); setConfig({ ...config, footer: { ...config.footer, columns: nc } }); }}
                                                                className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700">
                                                                + Add Link
                                                            </button>
                                                            <button
                                                                onClick={() => { const nc = config.footer.columns.filter((_, i) => i !== cIdx); setConfig({ ...config, footer: { ...config.footer, columns: nc } }); }}
                                                                className="p-1.5 text-slate-400 rounded-lg hover:bg-white dark:hover:bg-surface-dark hover:text-red-500 border border-transparent hover:border-slate-200 dark:hover:border-white/10 transition-all shadow-sm">
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <div className="space-y-3 pl-4 border-l-2 border-slate-200 dark:border-white/10">
                                                        {col.links.length === 0 && <p className="text-sm text-slate-400 italic mb-2">No links in this column.</p>}
                                                        {col.links.map((link, lIdx) => (
                                                            <div key={lIdx} className="flex gap-3 items-center group">
                                                                <input
                                                                    value={link.label}
                                                                    onChange={e => { const nc = [...config.footer.columns]; nc[cIdx].links[lIdx].label = e.target.value; setConfig({ ...config, footer: { ...config.footer, columns: nc } }); }}
                                                                    className="flex-1 px-3 py-2 text-sm bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-lg outline-none focus:border-indigo-500 dark:text-white"
                                                                    placeholder="Link Label"
                                                                />
                                                                <input
                                                                    value={link.href}
                                                                    onChange={e => { const nc = [...config.footer.columns]; nc[cIdx].links[lIdx].href = e.target.value; setConfig({ ...config, footer: { ...config.footer, columns: nc } }); }}
                                                                    className="flex-[1.5] px-3 py-2 text-sm bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-lg outline-none focus:border-indigo-500 text-slate-500 dark:text-slate-400"
                                                                    placeholder="URL or /path"
                                                                />
                                                                <button
                                                                    onClick={() => { const nc = [...config.footer.columns]; nc[cIdx].links = nc[cIdx].links.filter((_, i) => i !== lIdx); setConfig({ ...config, footer: { ...config.footer, columns: nc } }); }}
                                                                    className="p-2 text-slate-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                    <Trash2 className="w-4 h-4" />
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="pt-6 border-t border-slate-100 dark:border-white/5 space-y-4">
                                            <h4 className="font-bold text-slate-900 dark:text-white">Bottom Bar</h4>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <InputGroup label="Left Text (Copyright)" value={config.footer?.bottomBarLeft || ''} onChange={v => setConfig({ ...config, footer: { ...config.footer, bottomBarLeft: v } })} placeholder="© {year} {brand}. All rights reserved." />
                                                <InputGroup label="Right Text (Stats/Links)" value={config.footer?.bottomBarRight || ''} onChange={v => setConfig({ ...config, footer: { ...config.footer, bottomBarRight: v } })} placeholder="Built for Scale • 99.9% Uptime" />
                                            </div>
                                            <p className="text-xs text-slate-400 flex items-center gap-2 mt-2">
                                                <Globe className="w-3.5 h-3.5" /> Note: Social icons are managed from the <strong>SEO & Social</strong> tab.
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {/* PUBLIC PAGES */}
                                {contentTab === 'public_pages' && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div className="flex justify-between items-start gap-4">
                                            <div>
                                                <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Your Custom Pages</h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">Create as many public pages as you need (Careers, Press, SLA...). Each one gets its own link at <span className="font-mono">/p/your-slug</span>. Pages go live after you click Save Changes.</p>
                                            </div>
                                            <button
                                                onClick={handleAddCustomPage}
                                                className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-indigo-100 transition-colors shrink-0"
                                            >
                                                <Plus className="w-3 h-3" /> Add Page
                                            </button>
                                        </div>

                                        {customPages.length === 0 ? (
                                            <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-white/10 text-center text-sm text-slate-500 dark:text-slate-400">
                                                No custom pages yet. Click <strong>Add Page</strong> to create your first one.
                                            </div>
                                        ) : (
                                            <div className="grid grid-cols-1 gap-4">
                                                {customPages.map((page) => (
                                                    <div key={page.id} className="p-5 rounded-2xl bg-white dark:bg-black/20 border border-slate-200 dark:border-white/5 space-y-4 shadow-sm">
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                            <div className="space-y-1.5">
                                                                <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Page Title</label>
                                                                <input
                                                                    value={page.title}
                                                                    onChange={e => {
                                                                        const title = e.target.value;
                                                                        // Keep the slug following the title until the admin edits the slug by hand
                                                                        const followsTitle = !page.slug || page.slug === toPageSlug(page.title) || /^new-page(-\d+)?$/.test(page.slug);
                                                                        updateCustomPage(page.id, followsTitle ? { title, slug: toPageSlug(title) } : { title });
                                                                    }}
                                                                    className="w-full px-4 py-2.5 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                                                                    placeholder="e.g. Careers"
                                                                />
                                                            </div>
                                                            <div className="space-y-1.5">
                                                                <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Page Link</label>
                                                                <div className="flex items-center bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus-within:ring-2 focus-within:ring-indigo-500 overflow-hidden">
                                                                    <span className="pl-4 text-sm font-mono text-slate-400 shrink-0">/p/</span>
                                                                    <input
                                                                        value={page.slug}
                                                                        onChange={e => updateCustomPage(page.id, { slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-') })}
                                                                        onBlur={e => updateCustomPage(page.id, { slug: toPageSlug(e.target.value) })}
                                                                        className="flex-1 min-w-0 px-1 py-2.5 bg-transparent outline-none font-mono text-sm dark:text-white"
                                                                        placeholder="careers"
                                                                    />
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <p className="text-xs text-slate-400">
                                                                {page.content?.replace(/<[^>]*>?/gm, '').trim() ? 'Content added' : 'No content yet — click Edit Content'}
                                                            </p>
                                                            <div className="flex gap-2">
                                                                {page.slug && (
                                                                    <a
                                                                        href={`/p/${page.slug}`}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="px-3 py-2 text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors"
                                                                    >
                                                                        <ExternalLink className="w-4 h-4" /> View
                                                                    </a>
                                                                )}
                                                                <button
                                                                    onClick={() => {
                                                                        setEditingPageKey(`custom:${page.id}`);
                                                                        setPageEditorTitle(page.title);
                                                                        setPageEditorContent(page.content || '');
                                                                        // Open in HTML Source when the visual editor can't keep the page's formatting
                                                                        setShowHtmlEditor(unsupportedHtmlFeatures(page.content || '').length > 0);
                                                                        setShowPageEditor(true);
                                                                    }}
                                                                    className="px-4 py-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
                                                                >
                                                                    <Edit className="w-4 h-4" /> Edit Content
                                                                </button>
                                                                <button
                                                                    onClick={() => handleDeleteCustomPage(page)}
                                                                    className="px-3 py-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors"
                                                                    aria-label={`Delete ${page.title}`}
                                                                >
                                                                    <Trash2 className="w-4 h-4" />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        <div className="pt-4 border-t border-slate-200 dark:border-white/5">
                                            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Company & Legal Pages</h3>
                                            <p className="text-sm text-slate-500 dark:text-slate-400">Edit the content for built-in pages like About Us, Privacy Policy, etc.</p>
                                        </div>
                                        <div className="grid grid-cols-1 gap-4">
                                            {[
                                                { key: 'about', title: 'About Us', path: '/about' },
                                                { key: 'privacy', title: 'Privacy Policy', path: '/privacy' },
                                                { key: 'terms', title: 'Terms of Service', path: '/terms' },
                                                { key: 'refund-policy', title: 'Refund Policy', path: '/refund-policy' }
                                            ].map((page) => {
                                                const verMeta = config.publicPagesVersions?.[page.key];
                                                const hasPendingBump = !!policyVersionBumps[page.key];
                                                return (
                                                <div key={page.key} className="p-5 rounded-2xl bg-white dark:bg-black/20 border border-slate-200 dark:border-white/5 flex items-center justify-between hover:border-indigo-500/30 transition-colors shadow-sm">
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <h4 className="font-bold text-slate-900 dark:text-white">{page.title}</h4>
                                                            {verMeta?.version && (
                                                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${hasPendingBump ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400'}`}>
                                                                    v{verMeta.version}{hasPendingBump ? ' (unsaved)' : ''}
                                                                </span>
                                                            )}
                                                            {!verMeta?.version && (
                                                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-400 dark:bg-white/5 dark:text-slate-500">unversioned</span>
                                                            )}
                                                        </div>
                                                        <p className="text-sm text-slate-500 font-mono mt-1">{page.path}</p>
                                                        {verMeta?.updatedAt && (
                                                            <p className="text-xs text-slate-400 mt-0.5">Updated {formatDate(verMeta.updatedAt)}{verMeta.note ? ` — ${verMeta.note}` : ''}</p>
                                                        )}
                                                    </div>
                                                    <div className="flex gap-2">
                                                        <button
                                                            onClick={async () => {
                                                                setVersionHistoryKey(page.key);
                                                                setVersionHistoryList([]);
                                                                setVersionContentPreview(null);
                                                                setShowVersionHistory(true);
                                                                setVersionHistoryLoading(true);
                                                                try {
                                                                    const r = await axios.get(`${import.meta.env.VITE_API_URL}/api/landing/policy-versions/${page.key}`);
                                                                    setVersionHistoryList(r.data.versions || []);
                                                                } catch (e) { console.error(e); }
                                                                setVersionHistoryLoading(false);
                                                            }}
                                                            className="px-3 py-2 bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 rounded-lg text-sm font-bold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                                                        >
                                                            <History className="w-4 h-4" /> History
                                                        </button>
                                                        <button
                                                            onClick={() => {
                                                                setEditingPageKey(page.key);
                                                                setPageEditorTitle(page.title);
                                                                setPageEditorContent(config.publicPages?.[page.key] || '');
                                                                setPageEditorVersionNote('');
                                                                setShowHtmlEditor(unsupportedHtmlFeatures(config.publicPages?.[page.key] || '').length > 0);
                                                                setShowPageEditor(true);
                                                            }}
                                                            className="px-4 py-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
                                                        >
                                                            <Edit className="w-4 h-4" /> Edit Content
                                                        </button>
                                                    </div>
                                                </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {/* CONTACT SETTINGS */}
                                {contentTab === 'contact_page' && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Contact Information</h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">Configure the details for your public contact page.</p>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="col-span-2">
                                                <InputGroup label="Email Address" value={config.contactInfo?.email || ''}
                                                    onChange={v => setConfig({ ...config, contactInfo: { ...config.contactInfo, email: v } })}
                                                    placeholder="hello@example.com" />
                                            </div>
                                            <div className="col-span-2">
                                                <InputGroup label="Support Email" value={config.contactInfo?.supportEmail || ''}
                                                    onChange={v => setConfig({ ...config, contactInfo: { ...config.contactInfo, supportEmail: v } })}
                                                    placeholder="support@example.com" />
                                            </div>
                                            <div className="col-span-2">
                                                <InputGroup label="Phone Number" value={config.contactInfo?.phone || ''}
                                                    onChange={v => setConfig({ ...config, contactInfo: { ...config.contactInfo, phone: v } })}
                                                    placeholder="+1 234 567 8900" />
                                            </div>
                                            <div className="col-span-2">
                                                <InputGroup label="Headquarters Address Line 1" value={config.contactInfo?.addressLine1 || ''}
                                                    onChange={v => setConfig({ ...config, contactInfo: { ...config.contactInfo, addressLine1: v } })}
                                                    placeholder="Global remote team" />
                                            </div>
                                            <div className="col-span-2">
                                                <InputGroup label="Headquarters Address Line 2" value={config.contactInfo?.addressLine2 || ''}
                                                    onChange={v => setConfig({ ...config, contactInfo: { ...config.contactInfo, addressLine2: v } })}
                                                    placeholder="Building the future of messaging" />
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* AI CHATBOT SETTINGS */}
                                {contentTab === 'ai_chatbot' && (
                                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">AI Chatbot</h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">Configure the public Gemini AI assistant.</p>
                                            </div>
                                            <label className="relative inline-flex items-center cursor-pointer">
                                                <input type="checkbox" className="sr-only peer" checked={config.aiChatbot?.enabled || false}
                                                    onChange={e => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, enabled: e.target.checked } })} />
                                                <div className="w-11 h-6 bg-slate-200 dark:bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                                                <span className="ml-3 text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">{config.aiChatbot?.enabled ? 'Enabled' : 'Disabled'}</span>
                                            </label>
                                        </div>
                                        <div className="grid grid-cols-1 gap-6">
                                            <div className="col-span-1 border border-indigo-100 dark:border-indigo-500/20 p-4 rounded-xl bg-indigo-50/50 dark:bg-indigo-900/10 space-y-4">
                                                <div className="flex items-center justify-between mb-2">
                                                    <div>
                                                        <h4 className="font-bold text-sm text-indigo-900 dark:text-indigo-200">CRM Lead Funnel</h4>
                                                        <p className="text-xs text-indigo-700 dark:text-indigo-400">Capture phone numbers and push directly into Contacts</p>
                                                    </div>
                                                    <label className="relative inline-flex items-center cursor-pointer">
                                                        <input type="checkbox" className="sr-only peer" checked={config.aiChatbot?.leadCaptureEnabled || false}
                                                            onChange={e => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, leadCaptureEnabled: e.target.checked } })} />
                                                        <div className="w-9 h-5 bg-slate-300 dark:bg-white/20 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                                                    </label>
                                                </div>

                                                {config.aiChatbot?.leadCaptureEnabled && !crmLinkedUser && (
                                                    <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-700 dark:text-red-400 p-3 rounded-xl text-sm font-medium mt-4 mb-2">
                                                        ⚠️ Warning: No System CRM account is linked. Please go to the CRM section and link a Platform CRM account first. Lead routing and auto-triggers require a linked CRM.
                                                    </div>
                                                )}

                                                {config.aiChatbot?.leadCaptureEnabled && (
                                                    <div className={`space-y-4 pt-2 border-t border-indigo-100 dark:border-indigo-500/20 ${!crmLinkedUser ? 'opacity-50 pointer-events-none' : ''}`}>
                                                        <div className="space-y-2">
                                                            <label className="text-xs font-bold uppercase text-slate-500 tracking-wider">Assign Chats To (Team Members)</label>
                                                            <div className="flex flex-wrap gap-2">
                                                                {teamMembers.map(member => {
                                                                    const isSelected = (config.aiChatbot?.crmOwners || []).includes(member.id);
                                                                    return (
                                                                        <button key={member.id} type="button"
                                                                            onClick={() => {
                                                                                const owners = config.aiChatbot?.crmOwners || [];
                                                                                if (isSelected) setConfig({ ...config, aiChatbot: { ...config.aiChatbot, crmOwners: owners.filter(id => id !== member.id) } });
                                                                                else setConfig({ ...config, aiChatbot: { ...config.aiChatbot, crmOwners: [...owners, member.id] } });
                                                                            }}
                                                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${isSelected ? 'bg-indigo-600 text-white shadow-md' : 'bg-white dark:bg-black/20 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:border-indigo-400'}`}>
                                                                            {member.name} {isSelected && '✓'}
                                                                        </button>
                                                                    );
                                                                })}
                                                                {teamMembers.length === 0 && <span className="text-xs text-slate-400">No team members found.</span>}
                                                            </div>
                                                        </div>

                                                        <div className="space-y-2">
                                                            <label className="text-xs font-bold uppercase text-slate-500 tracking-wider">CRM Tags</label>
                                                            <MultiSelectDropdown
                                                                options={crmTagsList.map(t => ({ value: t, label: t }))}
                                                                value={typeof config.aiChatbot?.crmTags === 'string' ? config.aiChatbot?.crmTags.split(',').map(t => t.trim()).filter(Boolean) : (config.aiChatbot?.crmTags || [])}
                                                                onChange={val => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, crmTags: val } })}
                                                                placeholder="Select or create tags..."
                                                                allowCreate={true}
                                                            />
                                                        </div>

                                                        <div className="space-y-2">
                                                            <label className="text-xs font-bold uppercase text-slate-500 tracking-wider">CRM Groups</label>
                                                            <MultiSelectDropdown
                                                                options={crmGroupsList.map(g => ({ value: g.name, label: g.name, color: g.color }))}
                                                                value={typeof config.aiChatbot?.crmGroups === 'string' ? config.aiChatbot?.crmGroups.split(',').map(t => t.trim()).filter(Boolean) : (config.aiChatbot?.crmGroups || [])}
                                                                onChange={val => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, crmGroups: val } })}
                                                                placeholder="Select groups..."
                                                                allowCreate={false}
                                                            />
                                                        </div>

                                                        <div className="space-y-2">
                                                            <label className="text-xs font-bold uppercase text-slate-500 tracking-wider flex justify-between items-center">
                                                                <span>Auto-Trigger Template</span>
                                                                <label className="relative inline-flex items-center cursor-pointer">
                                                                    <input type="checkbox" className="sr-only peer" checked={config.aiChatbot?.autoTriggerTemplate || false} onChange={e => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, autoTriggerTemplate: e.target.checked } })} />
                                                                    <div className="w-7 h-4 bg-slate-300 dark:bg-white/20 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-500"></div>
                                                                </label>
                                                            </label>
                                                            {config.aiChatbot?.autoTriggerTemplate && (
                                                                <div className="space-y-2">
                                                                    <select value={config.aiChatbot?.templateName || ''} onChange={e => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, templateName: e.target.value } })}
                                                                        className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white">
                                                                        <option value="">Select a template...</option>
                                                                        {templates.map(tpl => (
                                                                            <option key={tpl.id} value={tpl.name}>{tpl.name} ({tpl.language})</option>
                                                                        ))}
                                                                    </select>
                                                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight bg-slate-50 dark:bg-white/5 p-2 rounded-lg">
                                                                        <span className="font-semibold text-indigo-500">Note:</span> If your selected template contains variables, <code className="px-1 bg-slate-200 dark:bg-black/40 rounded text-slate-700 dark:text-slate-300">{"{{1}}"}</code> will be automatically replaced with the captured Lead's Name. Do not use templates with multiple variables for auto-triggers.
                                                                    </p>
                                                                </div>
                                                            )}
                                                        </div>

                                                        <div className="space-y-2">
                                                            <label className="text-xs font-bold uppercase text-slate-500 tracking-wider">Qualification Questions</label>
                                                            <textarea value={config.aiChatbot?.qualificationQuestions || ''} onChange={e => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, qualificationQuestions: e.target.value } })}
                                                                placeholder="What is your main requirement?\nHow can our platform be helpful to you?" rows={3}
                                                                className="w-full px-4 py-3 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all dark:text-white resize-none" />
                                                            <p className="text-[10px] text-slate-500">The AI will ask these questions naturally before asking for the phone number.</p>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="col-span-1">
                                                <InputGroup label="Bot Name" value={config.aiChatbot?.botName || ''}
                                                    onChange={v => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, botName: v } })}
                                                    placeholder="AI Assistant" />
                                            </div>
                                            <div className="col-span-1">
                                                <InputGroup label="Bot Icon URL (Optional Image Link)" value={config.aiChatbot?.botIconUrl || ''}
                                                    onChange={v => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, botIconUrl: v } })}
                                                    placeholder="https://example.com/bot-avatar.png" />
                                                <p className="text-[10px] text-slate-500 mt-1">Provide a direct link to an image (PNG/JPG) to show as the bot's avatar. Leave empty for default icon.</p>
                                            </div>

                                            {/* Auto Open Settings */}
                                            <div className="col-span-1 md:col-span-2 p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/20 space-y-4">
                                                <div className="flex items-center justify-between">
                                                    <div>
                                                        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Auto-Open Chatbot</h4>
                                                        <p className="text-xs text-slate-500">Automatically pop open the chat window when a visitor lands on the page.</p>
                                                    </div>
                                                    <label className="relative inline-flex items-center cursor-pointer">
                                                        <input type="checkbox" className="sr-only peer"
                                                            checked={config.aiChatbot?.autoOpen || false}
                                                            onChange={e => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, autoOpen: e.target.checked } })} />
                                                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-indigo-600"></div>
                                                    </label>
                                                </div>

                                                {config.aiChatbot?.autoOpen && (
                                                    <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                                                        <InputGroup type="number" label="Delay Before Opening (Seconds)" value={config.aiChatbot?.autoOpenDelay ?? 5}
                                                            onChange={v => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, autoOpenDelay: parseInt(v) || 0 } })}
                                                            placeholder="5" />
                                                        <p className="text-[10px] text-slate-500 mt-1">Wait this many seconds before popping up. Gives the user time to look at the site first.</p>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="col-span-1 md:col-span-2">
                                                <InputGroup label="Welcome Message" value={config.aiChatbot?.welcomeMessage || ''}
                                                    onChange={v => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, welcomeMessage: v } })}
                                                    placeholder="Hi there! How can I help you learn more about our platform?" />
                                            </div>
                                            <div className="col-span-1">
                                                <InputGroup type="textarea" label="Knowledge Base Data (Instructions & Facts)" value={config.aiChatbot?.knowledgeBase || ''}
                                                    onChange={v => setConfig({ ...config, aiChatbot: { ...config.aiChatbot, knowledgeBase: v } })}
                                                    placeholder="Paste all pricing details, features, and FAQs here. The AI will strictly use this data to answer questions." />
                                                <p className="text-xs text-slate-500 mt-2">The Gemini AI model is instructed to strictly answer questions based on this knowledge base and refuse off-topic inquiries.</p>
                                            </div>
                                        </div>
                                    </div>
                                )}

                            </div>{/* end right panel */}
                        </div>{/* end split layout */}
                    </div>
                )}

                {/* SEO TAB */}
                {mainTab === 'seo' && (
                    <div className="w-full bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl shadow-sm overflow-y-auto" style={{ height: '680px' }}>
                        <div className="p-4 md:p-8 w-full space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
                            {/* Intro Header */}
                            <div className="flex items-start gap-4 p-4 bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-500/20 rounded-xl text-indigo-700 dark:text-indigo-300">
                                <Monitor className="w-6 h-6 shrink-0 mt-1" />
                                <div>
                                    <div className="font-bold mb-1">Search Engine Optimization & Webmaster Tracking</div>
                                    <p className="text-sm opacity-80">
                                        Configure Google Search Console, Google Analytics 4, live meta tags, and indexing directives. Ensure your platform ranks high and tracks user conversions without sacrificing site performance.
                                    </p>
                                </div>
                            </div>

                            {/* ── GOOGLE SEARCH CONSOLE & SITE VERIFICATION ── */}
                            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 space-y-5">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                                            <Search className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                Google Search Console
                                                {config.seo?.googleSiteVerification ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                                                        <CheckCircle2 className="w-3 h-3" /> Verification Active
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                                                        Not Connected
                                                    </span>
                                                )}
                                            </h3>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                                Verify domain ownership to index pages and monitor Google Search performance.
                                            </p>
                                        </div>
                                    </div>
                                    <a
                                        href="https://search.google.com/search-console"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-white dark:bg-white/10 text-slate-700 dark:text-white border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/20 transition-colors shadow-sm self-start sm:self-auto"
                                    >
                                        Open Search Console <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                                    </a>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                    <div>
                                        <InputGroup
                                            label="Google Verification Token / HTML Tag"
                                            value={config.seo?.googleSiteVerification || ''}
                                            onChange={v => setConfig({ ...config, seo: { ...config.seo, googleSiteVerification: v } })}
                                            placeholder="Paste verification token or <meta name='google-site-verification' content='...' />"
                                        />
                                        <p className="text-[11px] text-slate-500 mt-1.5">
                                            Copy the <strong>HTML Tag</strong> code in Search Console. Both raw tokens and full <code>&lt;meta&gt;</code> tags are automatically parsed.
                                        </p>
                                    </div>
                                    <div>
                                        <InputGroup
                                            label="Bing Webmaster Verification Code (Optional)"
                                            value={config.seo?.bingSiteVerification || ''}
                                            onChange={v => setConfig({ ...config, seo: { ...config.seo, bingSiteVerification: v } })}
                                            placeholder="e.g. msvalidate.01 token"
                                        />
                                        <p className="text-[11px] text-slate-500 mt-1.5">
                                            For indexing on Bing, Yahoo, and DuckDuckGo search results.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* ── GOOGLE ANALYTICS 4 & SITE TRAFFIC STATS ── */}
                            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 space-y-5">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-white/10">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                                            <Activity className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                Google Analytics 4 & Site Stats
                                                {config.seo?.googleAnalyticsId ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                                                        <CheckCircle2 className="w-3 h-3" /> Tracking Active
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-400">
                                                        Optional
                                                    </span>
                                                )}
                                            </h3>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                                Tracks real-time visitors, bounce rates, and organic search queries via Search Console Insights.
                                            </p>
                                        </div>
                                    </div>
                                    <a
                                        href="https://analytics.google.com/"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-white dark:bg-white/10 text-slate-700 dark:text-white border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/20 transition-colors shadow-sm self-start sm:self-auto"
                                    >
                                        Open Analytics <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                                    </a>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                    <div>
                                        <InputGroup
                                            label="GA4 Measurement ID"
                                            value={config.seo?.googleAnalyticsId || ''}
                                            onChange={v => setConfig({ ...config, seo: { ...config.seo, googleAnalyticsId: v } })}
                                            placeholder="G-XXXXXXXXXX"
                                        />
                                        <p className="text-[11px] text-slate-500 mt-1.5">
                                            Found in GA4 Property Settings &gt; Data Streams &gt; Measurement ID. Loaded asynchronously with zero impact on Lighthouse speed.
                                        </p>
                                    </div>
                                    <div>
                                        <InputGroup
                                            label="Google Tag Manager (GTM) ID (Optional)"
                                            value={config.seo?.googleTagManagerId || ''}
                                            onChange={v => setConfig({ ...config, seo: { ...config.seo, googleTagManagerId: v } })}
                                            placeholder="GTM-XXXXXXX"
                                        />
                                        <p className="text-[11px] text-slate-500 mt-1.5">
                                            Optional container for advanced conversion pixels (Meta Pixel, LinkedIn Insight, TikTok Ads).
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* ── GOOGLE SEARCH SERP PREVIEW ── */}
                            <div className="p-5 rounded-2xl bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase text-slate-400 tracking-wider flex items-center gap-1.5">
                                        <Eye className="w-3.5 h-3.5 text-indigo-500" /> Google Search Preview
                                    </span>
                                    <span className="text-[11px] text-slate-400 font-mono">
                                        {(config.seo?.title || '').length} / 60 chars • {(config.seo?.description || '').length} / 160 chars
                                    </span>
                                </div>
                                <div className="p-4 bg-slate-50 dark:bg-white/[0.02] border border-slate-100 dark:border-white/5 rounded-xl space-y-1">
                                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                                        <div className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px] font-bold">
                                            {config.brand?.name?.charAt(0) || 'O'}
                                        </div>
                                        <span className="font-medium text-slate-800 dark:text-slate-200">{config.brand?.name || 'OneDash'}</span>
                                        <span className="text-slate-400">•</span>
                                        <span className="truncate text-slate-500 font-mono">{config.seo?.canonicalUrl || 'https://bluetick.cloud'}</span>
                                    </div>
                                    <h4 className="text-lg font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer line-clamp-1">
                                        {config.seo?.title || `${config.brand?.name || 'OneDash'} - All-In-One Ecommerce, WhatsApp Automation & CRM Platform`}
                                    </h4>
                                    <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                                        {config.seo?.description || 'All-In-One Ecommerce Platform, WhatsApp Marketing Automation, CRM & Digital Business Cards.'}
                                    </p>
                                </div>
                            </div>

                            {/* ── PRIMARY METADATA ── */}
                            <InputGroup
                                label="Meta Title (Recommended 50–60 characters)"
                                value={config.seo?.title || ''}
                                onChange={v => setConfig({ ...config, seo: { ...config.seo, title: v } })}
                                placeholder="e.g. OneDash - All-In-One Ecommerce & WhatsApp Automation Platform"
                            />

                            <InputGroup
                                label="Meta Description (Recommended 140–160 characters)"
                                type="textarea"
                                value={config.seo?.description || ''}
                                onChange={v => setConfig({ ...config, seo: { ...config.seo, description: v } })}
                                placeholder="A concise, benefit-driven summary for Google searchers and social previews..."
                            />

                            <InputGroup
                                label="Keywords (Comma separated)"
                                value={config.seo?.keywords || ''}
                                onChange={v => setConfig({ ...config, seo: { ...config.seo, keywords: v } })}
                                placeholder="e.g. ecommerce store, whatsapp marketing, bulk sender, automation, crm, vcards"
                            />

                            <InputGroup
                                label="Social Share Image URL (OG:Image - 1200x630 recommended)"
                                value={config.seo?.ogImage || ''}
                                onChange={v => setConfig({ ...config, seo: { ...config.seo, ogImage: v } })}
                                placeholder="https://example.com/share-image.jpg"
                            />

                            {/* ── ADVANCED CRAWL & DIRECTIVES ── */}
                            <div className="pt-8 border-t border-slate-100 dark:border-white/5 space-y-6">
                                <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                    <Zap className="w-4 h-4 text-amber-500" /> Crawl & Indexing Directives
                                </h3>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <InputGroup
                                        label="Canonical Domain URL"
                                        value={config.seo?.canonicalUrl || ''}
                                        onChange={v => setConfig({ ...config, seo: { ...config.seo, canonicalUrl: v } })}
                                        placeholder="https://bluetick.cloud"
                                    />
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Robots Indexing</label>
                                        <select
                                            value={config.seo?.robots || 'index, follow'}
                                            onChange={e => setConfig({ ...config, seo: { ...config.seo, robots: e.target.value } })}
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                                        >
                                            <option value="index, follow">Index, Follow (Standard - Recommended)</option>
                                            <option value="noindex, follow">NoIndex, Follow (Exclude Landing from Google)</option>
                                            <option value="index, nofollow">Index, NoFollow (Do not follow outbound links)</option>
                                            <option value="noindex, nofollow">NoIndex, NoFollow (Strictly Private)</option>
                                        </select>
                                    </div>
                                </div>

                                {/* Social Profiles */}
                                <div className="space-y-4">
                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider block">
                                        Social Profiles (Injected into Google Knowledge Graph Schema)
                                    </label>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <input
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                                            placeholder="Facebook Page URL"
                                            value={config.seo?.socialLinks?.facebook || ''}
                                            onChange={e => setConfig({ ...config, seo: { ...config.seo, socialLinks: { ...config.seo.socialLinks, facebook: e.target.value } } })}
                                        />
                                        <input
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                                            placeholder="Twitter / X Profile URL"
                                            value={config.seo?.socialLinks?.twitter || ''}
                                            onChange={e => setConfig({ ...config, seo: { ...config.seo, socialLinks: { ...config.seo.socialLinks, twitter: e.target.value } } })}
                                        />
                                        <input
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                                            placeholder="Instagram Profile URL"
                                            value={config.seo?.socialLinks?.instagram || ''}
                                            onChange={e => setConfig({ ...config, seo: { ...config.seo, socialLinks: { ...config.seo.socialLinks, instagram: e.target.value } } })}
                                        />
                                        <input
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white"
                                            placeholder="LinkedIn Company URL"
                                            value={config.seo?.socialLinks?.linkedin || ''}
                                            onChange={e => setConfig({ ...config, seo: { ...config.seo, socialLinks: { ...config.seo.socialLinks, linkedin: e.target.value } } })}
                                        />
                                    </div>
                                </div>

                                {/* Google Verification & Analytics */}
                                <div className="pt-4 space-y-4">
                                    <label className="text-xs font-bold uppercase text-slate-400 tracking-wider block">Google Search Console & Analytics</label>
                                    <InputGroup
                                        label="Google Verification Token"
                                        value={config.seo?.googleVerificationToken || ''}
                                        onChange={v => setConfig({ ...config, seo: { ...config.seo, googleVerificationToken: v } })}
                                        placeholder="Paste the content= value from the Google HTML tag e.g. abc123xyz"
                                    />
                                    <p className="text-xs text-slate-500 -mt-2">This injects <code className="bg-slate-100 dark:bg-white/10 px-1 rounded">{'<meta name="google-site-verification" content="...">'}</code> into your site's {'<head>'}.</p>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <InputGroup
                                            label="Google Analytics ID (GA4)"
                                            value={config.seo?.googleAnalyticsId || ''}
                                            onChange={v => setConfig({ ...config, seo: { ...config.seo, googleAnalyticsId: v } })}
                                            placeholder="G-XXXXXXXXXX"
                                        />
                                        <InputGroup
                                            label="Facebook Pixel ID"
                                            value={config.seo?.facebookPixelId || ''}
                                            onChange={v => setConfig({ ...config, seo: { ...config.seo, facebookPixelId: v } })}
                                            placeholder="1234567890"
                                        />
                                    </div>
                                </div>

                                {/* Crawl Endpoints: Sitemap & Robots.txt */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {/* Sitemap Card */}
                                    <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col justify-between gap-3">
                                        <div>
                                            <div className="font-bold text-slate-900 dark:text-white text-sm flex items-center justify-between">
                                                <span>XML Sitemap</span>
                                                <a
                                                    href={`${import.meta.env.VITE_API_URL || ''}/sitemap.xml`}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="text-indigo-600 dark:text-indigo-400 text-xs font-mono underline hover:text-indigo-500"
                                                >
                                                    /sitemap.xml
                                                </a>
                                            </div>
                                            <div className="text-xs text-slate-500 mt-1">
                                                Indexes landing page, public legal pages, published blogs, and all active store products. Submit this URL in Google Search Console.
                                            </div>
                                        </div>
                                        <button 
                                            onClick={handleGenerateSitemap}
                                            disabled={generatingSitemap}
                                            className="w-full sm:w-auto px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-2 shadow-sm"
                                        >
                                            <RefreshCw className={`w-3.5 h-3.5 ${generatingSitemap ? 'animate-spin' : ''}`} /> 
                                            {generatingSitemap ? 'Generating Sitemap...' : 'Generate Latest Sitemap'}
                                        </button>
                                    </div>

                                    {/* Robots.txt Card */}
                                    <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col justify-between gap-3">
                                        <div>
                                            <div className="font-bold text-slate-900 dark:text-white text-sm flex items-center justify-between">
                                                <span>Robots.txt Directives</span>
                                                <a
                                                    href={`${import.meta.env.VITE_API_URL || ''}/robots.txt`}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="text-indigo-600 dark:text-indigo-400 text-xs font-mono underline hover:text-indigo-500"
                                                >
                                                    /robots.txt
                                                </a>
                                            </div>
                                            <div className="text-xs text-slate-500 mt-1">
                                                Instructs Googlebot and search crawlers which paths to index while safeguarding private admin and API routes.
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                            <CheckCircle2 className="w-4 h-4" /> Live &amp; Linked to Sitemap
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* COUPONS TAB */}
                {mainTab === 'coupons' && (
                    <div className="w-full bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl shadow-sm overflow-y-auto" style={{ height: '680px' }}>
                        <div className="p-4 md:p-8">
                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-8 gap-4">
                                <div>
                                    <h3 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                        <Tag className="w-6 h-6 text-indigo-500" /> Discount Coupons
                                    </h3>
                                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Manage promo codes and checkout discounts.</p>
                                </div>
                                <button
                                    onClick={() => {
                                        setEditingCoupon(null);
                                        setCouponForm({
                                            code: '', discountType: 'percentage', discountValue: 0, startDate: '', expiryDate: '',
                                            maxUses: 0, userLimit: 1, minPurchaseAmount: 0, isValidForUpgrades: false,
                                            isFirstPurchaseOnly: false, validIntervals: '', maxDiscountCap: 0, allowedEmails: '', applicablePlans: []
                                        });
                                        setShowCouponModal(true);
                                    }}
                                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-lg shadow-indigo-500/30 transition-all font-bold flex items-center gap-2 whitespace-nowrap"
                                >
                                    <Plus className="w-4 h-4" /> Create Coupon
                                </button>
                            </div>

                            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                                <table className="w-full text-left border-collapse min-w-[700px] max-w-full">
                                    <thead>
                                        <tr className="bg-slate-50 dark:bg-black/20 border-b border-slate-200 dark:border-white/10 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold">
                                            <th className="p-4">Code</th>
                                            <th className="p-4">Discount</th>
                                            <th className="p-4">Global Uses</th>
                                            <th className="p-4">Status</th>
                                            <th className="p-4 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {coupons.length === 0 ? (
                                            <tr><td colSpan="5" className="p-4 md:p-8 text-center text-slate-500 font-medium">No coupons created yet.</td></tr>
                                        ) : coupons.map(c => (
                                            <tr key={c.id} className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50/50 dark:hover:bg-white/5 transition-colors">
                                                <td className="p-4">
                                                    <div className="flex flex-col">
                                                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-white mb-1">{c.code}</span>
                                                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                                            {couponPlanNames(c).length ? `Only: ${couponPlanNames(c).join(', ')}` : 'All plans'}
                                                        </span>
                                                        {(c.startDate || c.expiryDate) && (
                                                            <span className="text-[10px] text-slate-400 flex items-center gap-1">
                                                                <Calendar className="w-3 h-3" />
                                                                {c.expiryDate ? formatDate(c.expiryDate) : 'No expiry'}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="p-4 text-slate-600 dark:text-slate-300 font-bold">
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 rounded-lg text-xs">
                                                        {c.discountType === 'percentage' ? <Percent className="w-3 h-3" /> : <DollarSign className="w-3 h-3" />}
                                                        {c.discountType === 'percentage' ? `${c.discountValue}% Off` : `₹${c.discountValue} Off`}
                                                    </span>
                                                </td>
                                                <td className="p-4">
                                                    <div className="text-slate-700 dark:text-slate-300 text-sm font-bold mb-0.5">{c.usesCount} / {c.maxUses === 0 ? '∞' : c.maxUses}</div>
                                                    <div className="text-[10px] text-slate-400">Limit per user: {c.userLimit}</div>
                                                </td>
                                                <td className="p-4">
                                                    <button onClick={() => handleToggleCoupon(c.id, c.isActive)} className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full focus:outline-none ring-2 ring-transparent transition-colors duration-200 ease-in-out ${c.isActive ? 'bg-indigo-500' : 'bg-slate-300 dark:bg-slate-600'}`}>
                                                        <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${c.isActive ? 'translate-x-2' : '-translate-x-2'}`} />
                                                    </button>
                                                </td>
                                                <td className="p-4">
                                                    <div className="flex justify-end gap-2">
                                                        <button
                                                            onClick={() => {
                                                                setEditingCoupon(c);
                                                                setCouponForm({
                                                                    code: c.code, discountType: c.discountType, discountValue: c.discountValue,
                                                                    startDate: c.startDate ? c.startDate.substring(0, 16) : '',
                                                                    expiryDate: c.expiryDate ? c.expiryDate.substring(0, 16) : '',
                                                                    maxUses: c.maxUses, userLimit: c.userLimit, minPurchaseAmount: c.minPurchaseAmount,
                                                                    isValidForUpgrades: c.isValidForUpgrades || false,
                                                                    isFirstPurchaseOnly: c.isFirstPurchaseOnly || false,
                                                                    validIntervals: c.validIntervals ? c.validIntervals.join(', ') : '',
                                                                    maxDiscountCap: c.maxDiscountCap || 0,
                                                                    allowedEmails: c.allowedEmails ? c.allowedEmails.join(', ') : '',
                                                                    applicablePlans: couponPlanNames(c)
                                                                });
                                                                setShowCouponModal(true);
                                                            }}
                                                            className="p-2 text-slate-400 hover:text-indigo-600 bg-slate-100 hover:bg-indigo-50 dark:bg-black/20 dark:hover:bg-indigo-900/30 rounded-lg transition-colors border border-transparent dark:border-white/5"
                                                        >
                                                            Edit
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeleteCoupon(c.id)}
                                                            className="p-2 text-slate-400 hover:text-red-600 bg-slate-100 hover:bg-red-50 dark:bg-black/20 dark:hover:bg-red-900/30 rounded-lg transition-colors border border-transparent dark:border-white/5"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>{/* end table overflow */}
                        </div>{/* end p-8 */}
                    </div>
                )}


                {/* BLOGS TAB */}
                {mainTab === 'blogs' && (
                    <div className="w-full bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl shadow-sm overflow-y-auto animate-in fade-in slide-in-from-bottom-4 duration-500" style={{ height: '680px' }}>
                        <BlogManager />
                    </div>
                )}

                {/* Coupon Form Modal */}
                {showCouponModal && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
                        <div className="bg-white dark:bg-surface-dark rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 dark:border-white/10 animate-in zoom-in-95 duration-300">
                            <div className="p-4 md:p-6 border-b border-slate-100 dark:border-white/10 flex justify-between items-center bg-slate-50/50 dark:bg-black/10">
                                <h3 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                    <Tag className="w-5 h-5 text-indigo-500" />
                                    {editingCoupon ? 'Edit Coupon' : 'Create New Coupon'}
                                </h3>
                                <button onClick={() => setShowCouponModal(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1">
                                    ✕
                                </button>
                            </div>
                            <div className="p-4 md:p-6 max-h-[70vh] overflow-y-auto space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Coupon Code *</label>
                                        <input
                                            value={couponForm.code}
                                            onChange={e => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase().replace(/\s/g, '') })}
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-mono uppercase text-lg tracking-widest text-indigo-600 dark:text-indigo-400 shadow-sm"
                                            placeholder="e.g. SUMMER2024"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Discount Type</label>
                                        <select
                                            value={couponForm.discountType}
                                            onChange={e => setCouponForm({ ...couponForm, discountType: e.target.value })}
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm"
                                        >
                                            <option value="percentage">Percentage (%)</option>
                                            <option value="fixed">Fixed Amount</option>
                                        </select>
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Discount Value *</label>
                                        <div className="relative">
                                            <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-500 font-bold">
                                                {couponForm.discountType === 'percentage' ? '%' : '₹'}
                                            </span>
                                            <input
                                                type="number"
                                                min="0"
                                                value={couponForm.discountValue}
                                                onChange={e => setCouponForm({ ...couponForm, discountValue: e.target.value })}
                                                className="w-full px-4 py-3 pl-10 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm font-bold"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Start Date</label>
                                        <input
                                            type="datetime-local"
                                            value={couponForm.startDate}
                                            onChange={e => setCouponForm({ ...couponForm, startDate: e.target.value })}
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Expiry Date</label>
                                        <input
                                            type="datetime-local"
                                            value={couponForm.expiryDate}
                                            onChange={e => setCouponForm({ ...couponForm, expiryDate: e.target.value })}
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Global Max Uses (0 = unlimited)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={couponForm.maxUses}
                                            onChange={e => setCouponForm({ ...couponForm, maxUses: e.target.value })}
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Limit Per User</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={couponForm.userLimit}
                                            onChange={e => setCouponForm({ ...couponForm, userLimit: e.target.value })}
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm"
                                        />
                                    </div>
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider flex items-center gap-1">
                                            Min Purchase Amount <span className="text-slate-400 lowercase normal-case text-[10px]">(0 for no minimum)</span>
                                        </label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={couponForm.minPurchaseAmount}
                                            onChange={e => setCouponForm({ ...couponForm, minPurchaseAmount: e.target.value })}
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm"
                                        />
                                    </div>
                                    {couponForm.discountType === 'percentage' && (
                                        <div className="space-y-2">
                                            <label className="text-xs font-bold uppercase text-slate-400 tracking-wider flex items-center gap-1">
                                                Max Discount Cap <span className="text-slate-400 lowercase normal-case text-[10px]">(0 = no limit)</span>
                                            </label>
                                            <div className="relative">
                                                <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-500 font-bold">₹</span>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={couponForm.maxDiscountCap}
                                                    onChange={e => setCouponForm({ ...couponForm, maxDiscountCap: e.target.value })}
                                                    className="w-full px-4 py-3 pl-10 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm font-bold"
                                                />
                                            </div>
                                        </div>
                                    )}
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Applicable Plans</label>
                                        <div className="flex flex-wrap gap-4 mt-2">
                                            {(() => {
                                                const selected = couponForm.applicablePlans || [];
                                                const onSale = plans.filter(p => !p.isInternal && p.isActive !== false).map(p => p.name);
                                                return [...onSale, ...selected.filter(n => !onSale.includes(n))].map(name => (
                                                    <label key={name} className="flex items-center gap-2 cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            checked={selected.includes(name)}
                                                            onChange={(e) => setCouponForm({
                                                                ...couponForm,
                                                                applicablePlans: e.target.checked ? [...selected, name] : selected.filter(n => n !== name)
                                                            })}
                                                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                                                        />
                                                        <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                                                            {name}{!onSale.includes(name) && ' (not on sale)'}
                                                        </span>
                                                    </label>
                                                ));
                                            })()}
                                        </div>
                                        <div className="text-[10px] text-slate-500 mt-1">Leave all unchecked to allow every plan.</div>
                                    </div>
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Valid Billing Cycles</label>
                                        <div className="flex flex-wrap gap-4 mt-2">
                                            {/* Every cycle a plan can be sold on (planRules PLAN_INTERVALS), not just the
                                                plans' legacy single interval, so 6 months is always offered. */}
                                            {[['month', 'Monthly'], ['half-year', 'Half-yearly (6 months)'], ['year', 'Yearly']].map(([interval, label]) => {
                                                const selectedIntervals = couponForm.validIntervals ? couponForm.validIntervals.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : [];
                                                const isChecked = selectedIntervals.includes(interval);

                                                return (
                                                    <label key={interval} className="flex items-center gap-2 cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            checked={isChecked}
                                                            onChange={(e) => {
                                                                if (e.target.checked) {
                                                                    selectedIntervals.push(interval);
                                                                } else {
                                                                    const idx = selectedIntervals.indexOf(interval.toLowerCase());
                                                                    if (idx > -1) selectedIntervals.splice(idx, 1);
                                                                }
                                                                setCouponForm({ ...couponForm, validIntervals: selectedIntervals.join(', ') });
                                                            }}
                                                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                                                        />
                                                        <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                        <div className="text-[10px] text-slate-500 mt-1">Leave all unchecked to allow any billing cycle.</div>
                                    </div>
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-xs font-bold uppercase text-slate-400 tracking-wider">Allowed Emails/Domains (Comma separated)</label>
                                        <input
                                            value={couponForm.allowedEmails}
                                            onChange={e => setCouponForm({ ...couponForm, allowedEmails: e.target.value })}
                                            placeholder="e.g. vip@test.com, @partner.com (Leave blank for all)"
                                            className="w-full px-4 py-3 bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none dark:text-white shadow-sm"
                                        />
                                    </div>
                                    <div className="space-y-2 md:col-span-2 mt-2">
                                        <label className="flex items-center gap-3 cursor-pointer group">
                                            <div className="relative flex items-center">
                                                <input
                                                    type="checkbox"
                                                    className="sr-only"
                                                    checked={couponForm.isFirstPurchaseOnly}
                                                    onChange={e => setCouponForm({ ...couponForm, isFirstPurchaseOnly: e.target.checked })}
                                                />
                                                <div className={`w-11 h-6 rounded-full transition-colors ${couponForm.isFirstPurchaseOnly ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'}`}></div>
                                                <div className={`absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${couponForm.isFirstPurchaseOnly ? 'translate-x-5' : 'translate-x-0'}`}></div>
                                            </div>
                                            <div>
                                                <div className="text-sm font-bold text-slate-900 dark:text-white">First Purchase Only</div>
                                                <div className="text-xs text-slate-500 dark:text-slate-400">If enabled, this coupon can only be used by users with 0 prior successful transactions.</div>
                                            </div>
                                        </label>
                                    </div>
                                    <div className="space-y-2 md:col-span-2 mt-2">
                                        <label className="flex items-center gap-3 cursor-pointer group">
                                            <div className="relative flex items-center">
                                                <input
                                                    type="checkbox"
                                                    className="sr-only"
                                                    checked={couponForm.isValidForUpgrades}
                                                    onChange={e => setCouponForm({ ...couponForm, isValidForUpgrades: e.target.checked })}
                                                />
                                                <div className={`w-11 h-6 rounded-full transition-colors ${couponForm.isValidForUpgrades ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'}`}></div>
                                                <div className={`absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${couponForm.isValidForUpgrades ? 'translate-x-5' : 'translate-x-0'}`}></div>
                                            </div>
                                            <div>
                                                <div className="text-sm font-bold text-slate-900 dark:text-white">Allow usage on Plan Upgrades</div>
                                                <div className="text-xs text-slate-500 dark:text-slate-400">If disabled, this coupon cannot be applied if the user already has pro-rated credit for upgrading logic.</div>
                                            </div>
                                        </label>
                                    </div>
                                </div>
                            </div>
                            <div className="p-4 md:p-6 border-t border-slate-100 dark:border-white/10 flex justify-end gap-3 bg-slate-50/50 dark:bg-black/20">
                                <button
                                    onClick={() => setShowCouponModal(false)}
                                    className="px-4 md:px-6 py-2.5 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 rounded-xl transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSaveCoupon}
                                    disabled={saving || !couponForm.code || couponForm.discountValue <= 0}
                                    className="px-4 md:px-8 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl shadow-lg shadow-indigo-500/30 transition-all font-bold flex items-center gap-2"
                                >
                                    {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                    {saving ? 'Saving...' : 'Save Coupon'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Page Editor Modal */}
                {/* ── Policy Version History Drawer ── */}
                {showVersionHistory && (
                    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4">
                        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm cursor-pointer" onClick={() => { setShowVersionHistory(false); setVersionContentPreview(null); }}></div>
                        <div className="relative bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl w-full sm:w-[70vw] max-w-none h-[85vh] sm:h-[80vh] flex flex-col animate-in zoom-in-95 duration-200">
                            <div className="flex items-center justify-between p-5 border-b border-slate-100 dark:border-white/10">
                                <div>
                                    <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"><History className="w-5 h-5 text-indigo-500" /> Version History</h2>
                                    <p className="text-xs text-slate-500 mt-0.5 font-mono">{versionHistoryKey}</p>
                                </div>
                                <button onClick={() => { setShowVersionHistory(false); setVersionContentPreview(null); }} className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"><X className="w-5 h-5" /></button>
                            </div>
                            <div className="flex flex-1 min-h-0 overflow-hidden">
                                {/* Version list */}
                                <div className="w-44 sm:w-64 shrink-0 border-r border-slate-100 dark:border-white/10 overflow-y-auto p-3 space-y-1">
                                    {versionHistoryLoading && <p className="text-xs text-slate-400 p-2">Loading...</p>}
                                    {!versionHistoryLoading && versionHistoryList.length === 0 && (
                                        <p className="text-xs text-slate-400 p-2">No archived versions yet. Save changes to create the first snapshot.</p>
                                    )}
                                    {versionHistoryList.map(v => (
                                        <button key={v.id} onClick={async () => {
                                            try {
                                                const r = await axios.get(`${import.meta.env.VITE_API_URL}/api/landing/policy-versions/${versionHistoryKey}/${v.version}`);
                                                setVersionContentPreview(r.data.record);
                                            } catch (e) { console.error(e); }
                                        }} className={`w-full text-left p-3 rounded-xl transition-colors ${versionContentPreview?.version === v.version ? 'bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-500/30' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                                            <div className="font-bold text-sm text-slate-900 dark:text-white">v{v.version}</div>
                                            <div className="text-[10px] text-slate-400 mt-0.5">{formatDate(v.publishedAt)}</div>
                                            {v.note && <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{v.note}</div>}
                                        </button>
                                    ))}
                                </div>
                                {/* Content preview */}
                                <div className="flex-1 overflow-y-auto p-5">
                                    {!versionContentPreview && (
                                        <p className="text-sm text-slate-400 italic mt-4">Select a version to preview its content.</p>
                                    )}
                                    {versionContentPreview && (
                                        <>
                                            <div className="flex items-center gap-2 mb-4">
                                                <span className="font-bold text-slate-900 dark:text-white text-base">v{versionContentPreview.version}</span>
                                                <span className="text-xs text-slate-400">{formatDateTime(versionContentPreview.publishedAt)}</span>
                                                {versionContentPreview.note && <span className="text-xs text-slate-500 italic">— {versionContentPreview.note}</span>}
                                            </div>
                                            {versionContentPreview.content ? (
                                                <div
                                                    className="prose prose-sm dark:prose-invert max-w-none text-slate-700 dark:text-slate-300"
                                                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(versionContentPreview.content, { ADD_TAGS: ['iframe', 'style'], ADD_ATTR: ['class', 'style', 'target', 'allow', 'allowfullscreen', 'frameborder', 'scrolling', 'href', 'src', 'alt', 'title'] }) }}
                                                />
                                            ) : (
                                                <p className="text-sm text-slate-400 italic">Content not archived (pre-versioning registration).</p>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {showPageEditor && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm cursor-pointer" onClick={() => setShowPageEditor(false)}></div>
                        <div className="relative bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col flex-shrink-0 animate-in zoom-in-95 duration-200">
                            <div className="flex items-center justify-between p-4 md:p-6 border-b border-slate-100 dark:border-white/10">
                                <div>
                                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">Editing: {pageEditorTitle}</h2>
                                    <p className="text-sm text-slate-500 mt-1">Make changes using the editor below.</p>
                                </div>
                                <div className="flex items-center gap-4">
                                    <div className="flex bg-slate-100 dark:bg-white/5 p-1 rounded-lg">
                                        <button
                                            onClick={() => setShowHtmlEditor(false)}
                                            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${!showHtmlEditor ? 'bg-white dark:bg-surface-dark text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                                        >
                                            Visual
                                        </button>
                                        <button
                                            onClick={() => setShowHtmlEditor(true)}
                                            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${showHtmlEditor ? 'bg-white dark:bg-surface-dark text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                                        >
                                            HTML Source
                                        </button>
                                    </div>
                                    <button
                                        onClick={() => setShowPageEditor(false)}
                                        className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors"
                                    >
                                        <X className="w-5 h-5" />
                                    </button>
                                </div>
                            </div>

                            <div className="p-4 md:p-6 overflow-y-auto flex-1">
                                {!showHtmlEditor ? (
                                    <RichTextEditor
                                        value={pageEditorContent}
                                        onChange={setPageEditorContent}
                                        className="bg-white dark:bg-surface-dark dark:text-white h-[400px] mb-12"
                                    />
                                ) : (
                                    <textarea
                                        value={pageEditorContent}
                                        onChange={(e) => setPageEditorContent(e.target.value)}
                                        className="w-full h-[400px] p-4 font-mono text-sm bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none dark:text-slate-900 dark:text-slate-300"
                                        placeholder="Enter HTML source code here..."
                                    />
                                )}
                            </div>

                            <div className="p-4 md:p-6 border-t border-slate-100 dark:border-white/10 bg-slate-50/50 dark:bg-black/20 rounded-b-2xl space-y-3">
                                <div className="flex items-center gap-3">
                                    <input
                                        type="text"
                                        value={pageEditorVersionNote}
                                        onChange={e => setPageEditorVersionNote(e.target.value)}
                                        placeholder="Version note (optional) — e.g. Added AI data section"
                                        className="flex-1 px-3 py-2 text-sm border border-slate-200 dark:border-white/10 rounded-xl bg-white dark:bg-black/20 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                                <div className="flex justify-end gap-3">
                                    <button
                                        onClick={() => setShowPageEditor(false)}
                                        className="px-4 md:px-6 py-2.5 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 rounded-xl transition-colors"
                                    >
                                        Done
                                    </button>
                                    <button
                                        onClick={() => {
                                            const noteVal = pageEditorVersionNote.trim() || null;
                                            if (editingPageKey?.startsWith('custom:')) {
                                                updateCustomPage(editingPageKey.slice('custom:'.length), { content: pageEditorContent });
                                            } else {
                                                setConfig({
                                                    ...config,
                                                    publicPages: {
                                                        ...config.publicPages,
                                                        [editingPageKey]: pageEditorContent
                                                    }
                                                });
                                            }
                                            // Record version bump to send on next save
                                            setPolicyVersionBumps(prev => ({
                                                ...prev,
                                                [editingPageKey]: { note: noteVal }
                                            }));
                                            setPageEditorVersionNote('');
                                            setShowPageEditor(false);
                                            showToast({ type: 'success', title: 'Content Updated', message: 'Click Save Changes to publish your changes.' });
                                        }}
                                        className="px-4 md:px-8 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl shadow-lg shadow-indigo-500/30 transition-all font-bold flex items-center gap-2"
                                    >
                                        <Save className="w-4 h-4" />
                                        Save to Config
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

            </main>
        </div>
    );
};



export default AdminLandingPage;
