import React, { useState, useEffect, useRef } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import axios from 'axios';
import { Search, Save, Globe, Code, Image as ImageIcon, Info, ShoppingBag, Copy, CheckCircle2, Circle, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_SIZE_MB = 5;

function validateImageFile(file) {
    const ext = '.' + file.name.split('.').pop().toLowerCase();
    if (!ALLOWED_MIME.includes(file.type) && !ALLOWED_EXT.includes(ext)) {
        return `Invalid format. Allowed: ${ALLOWED_EXT.join(', ')}`;
    }
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
        return `File too large. Max size is ${MAX_SIZE_MB} MB.`;
    }
    return null;
}

function ImageUploader({ label, endpoint, currentUrl, onUploaded }) {
    const inputRef = useRef(null);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState(null);

    const handleFile = async (file) => {
        setError(null);
        const validationError = validateImageFile(file);
        if (validationError) { setError(validationError); return; }

        setUploading(true);
        try {
            const form = new FormData();
            form.append('image', file);
            const res = await axios.post(
                `${import.meta.env.VITE_API_URL}/api/wastore/${endpoint}`,
                form
            );
            onUploaded(res.data.url);
            toast.success(`${label} uploaded successfully!`);
        } catch (err) {
            setError(err.response?.data?.error || 'Upload failed.');
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={uploading}
                    className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-sm font-bold transition-colors"
                >
                    {uploading ? 'Uploading...' : `Upload ${label}`}
                </button>
                {currentUrl && (
                    <button type="button" onClick={() => onUploaded('')} className="w-full sm:w-auto text-rose-500 text-sm hover:underline py-2 sm:py-0 font-medium">
                        Remove Image
                    </button>
                )}
            </div>
            {error && <p className="text-xs text-rose-500">{error}</p>}
            <input 
                ref={inputRef} 
                type="file" 
                accept="image/jpeg,image/png,image/webp" 
                className="hidden" 
                onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} 
            />
        </div>
    );
}

// What each check means for the owner, and where to fix it (paths are relative to this screen)
const READINESS_ITEMS = {
    metaTitle: { label: 'Meta title', hint: 'Fill in "Meta title" below and save.' },
    metaDescription: { label: 'Meta description', hint: 'Fill in "Meta description" below and save.' },
    logo: { label: 'Store logo', hint: 'Upload a logo in Store details.', to: '../details', cta: 'Store details' },
    products: { label: null, hint: null, to: '../products', cta: 'Products' },
};

const READINESS_STATUS = {
    listed: { tone: 'emerald', title: 'Your store can appear on Google' },
    'needs-work': { tone: 'amber', title: 'Not on Google yet' },
    hidden: { tone: 'slate', title: 'Hidden from search engines' },
    inactive: { tone: 'slate', title: 'Store is switched off' },
    plan: { tone: 'slate', title: 'Not on Google: plan does not include the online store' },
};

const TONES = {
    emerald: 'bg-emerald-50 dark:bg-emerald-900/10 border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300',
    amber: 'bg-amber-50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-800/40 text-amber-800 dark:text-amber-300',
    slate: 'bg-slate-50 dark:bg-white/[0.03] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300',
};

function statusText(r) {
    switch (r.status) {
        case 'listed':
            return r.customDomain
                ? 'Your store is on its own domain, so search engines may list it. Submit your domain\'s sitemap in Google Search Console to speed things up.'
                : 'Search engines may list your store and its complete products. New stores can take a few days or weeks to show up.';
        case 'needs-work':
            return 'Customers can still open and buy from your store. To be listed on Google, finish the items below. Google only lists stores that look complete.';
        case 'hidden':
            return '"Hide store from search engines" is ticked below. Untick it and save if you want the store on Google.';
        case 'inactive':
            return 'Switch the store on in Settings to make it visible to customers and search engines.';
        default:
            return 'Upgrade to a plan that includes the online store to have it listed on Google.';
    }
}

function SearchReadiness({ readiness, checking, onRecheck }) {
    if (!readiness) return null;
    const status = READINESS_STATUS[readiness.status] || READINESS_STATUS.plan;
    const showChecks = !readiness.customDomain && readiness.status !== 'inactive' && readiness.status !== 'plan';
    return (
        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-4 md:px-6 py-4 border-b border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-white/[0.02] flex items-center justify-between gap-3">
                <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 whitespace-nowrap">
                    <Search className="w-4 h-4 text-indigo-400" /> Google readiness
                </h3>
                <button
                    type="button"
                    onClick={onRecheck}
                    disabled={checking}
                    className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg text-sm font-bold whitespace-nowrap shrink-0 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 disabled:opacity-60"
                >
                    <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} /> {checking ? 'Checking…' : 'Check again'}
                </button>
            </div>
            <div className="p-4 md:p-6 space-y-4">
                <div className={`p-4 rounded-xl border ${TONES[status.tone]}`}>
                    <p className="font-bold text-sm">{status.title}</p>
                    <p className="text-sm mt-1 opacity-90">{statusText(readiness)}</p>
                </div>
                {showChecks && (
                    <ul className="divide-y divide-slate-100 dark:divide-white/5 border border-slate-200 dark:border-white/10 rounded-xl">
                        {readiness.checks.map(check => {
                            const item = READINESS_ITEMS[check.key] || {};
                            const label = check.key === 'products'
                                ? `At least ${readiness.minProducts} in-stock products with an image and a description`
                                : item.label;
                            const hint = check.key === 'products'
                                ? `${readiness.completeProducts} of ${readiness.minProducts} done. Each product needs at least one image and a description of ${readiness.minDescriptionChars}+ characters, and must be in stock.`
                                : item.hint;
                            return (
                                <li key={check.key} className="flex items-start gap-3 p-3 sm:p-4">
                                    {check.ok
                                        ? <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-500" aria-label="Done" />
                                        : <Circle className="w-5 h-5 shrink-0 text-slate-300 dark:text-slate-600" aria-label="To do" />}
                                    <div className="flex-1 min-w-0">
                                        <p className={`text-sm font-bold ${check.ok ? 'text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'}`}>{label}</p>
                                        {!check.ok && <p className="text-xs text-slate-500 mt-0.5">{hint}</p>}
                                    </div>
                                    {!check.ok && item.to && (
                                        <Link to={item.to} relative="path" className="shrink-0 text-sm font-bold text-indigo-600 dark:text-indigo-400 hover:underline py-0.5">
                                            {item.cta}
                                        </Link>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
                {showChecks && readiness.status === 'listed' && readiness.completeProducts > 0 && (
                    <p className="text-xs text-slate-500">
                        Products without an image or description stay off Google until you complete them.
                    </p>
                )}
            </div>
        </div>
    );
}

export default function WaStoreSEO() {
    const { storeId } = useOutletContext();
    const [store, setStore] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [seo, setSeo] = useState({
        metaTitle: '',
        metaDescription: '',
        metaKeywords: '',
        ogImage: '',
        googleAnalyticsId: '',
        facebookPixelId: ''
    });

    const [readiness, setReadiness] = useState(null);
    const [checking, setChecking] = useState(false);

    const checkReadiness = async () => {
        setChecking(true);
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/wastore/${storeId}/search-readiness`);
            setReadiness(res.data);
        } catch {
            // optional: the rest of the screen works without it
        } finally {
            setChecking(false);
        }
    };

    useEffect(() => { checkReadiness(); }, [storeId]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const fetchStore = async () => {
            try {
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/wastore`);
                const myStore = res.data.find(s => s.id === storeId);
                setStore(myStore);
                if (myStore?.seoConfig) {
                    setSeo(prev => ({ ...prev, ...myStore.seoConfig }));
                }
            } catch (error) {
                toast.error('Failed to load SEO settings');
            } finally {
                setLoading(false);
            }
        };
        fetchStore();
    }, [storeId]);

    const handleSave = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/wastore/${storeId}`, {
                seoConfig: seo
            });
            toast.success('SEO Settings saved successfully!');
            checkReadiness();
        } catch (error) {
            toast.error(error.response?.data?.error || 'Failed to save SEO settings');
        } finally {
            setSaving(false);
        }
    };



    return (
        <div className="max-w-4xl space-y-6 pb-7 sm:pb-20">
            <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Search className="w-5 h-5 text-indigo-500" />
                    Advanced SEO & Tracking
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                    Optimize how your store appears on Google and social media, and track your visitors.
                </p>
            </div>

            {loading ? (
                <div className="space-y-6 animate-pulse">
                    {[1, 2].map(i => (
                        <div key={i} className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl p-4 md:p-6 space-y-5">
                            <div className="h-6 w-48 bg-slate-200 dark:bg-slate-700 rounded mb-4" />
                            <div className="h-32 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-100 dark:border-slate-700" />
                            <div className="space-y-4">
                                <div>
                                    <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded mb-2" />
                                    <div className="h-10 w-full bg-slate-100 dark:bg-slate-800 rounded-xl" />
                                </div>
                                <div>
                                    <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded mb-2" />
                                    <div className="h-24 w-full bg-slate-100 dark:bg-slate-800 rounded-xl" />
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
            <form onSubmit={handleSave} className="space-y-6">
                <SearchReadiness readiness={readiness} checking={checking} onRecheck={checkReadiness} />

                {/* Search Engine Optimization */}
                <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm">
                    <div className="px-4 md:px-6 py-4 border-b border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-white/[0.02]">
                        <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <Globe className="w-4 h-4 text-indigo-400" /> Search Engine Details
                        </h3>
                    </div>
                    <div className="p-4 md:p-6 space-y-5">
                        <div className="p-4 bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-800/30 rounded-xl mb-4">
                            <h4 className="text-xs font-bold text-indigo-800 dark:text-indigo-300 uppercase tracking-wider mb-2">Search Engine Preview</h4>
                            <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm">
                                <div className="text-[#1a0dab] dark:text-[#8ab4f8] text-lg cursor-pointer hover:underline truncate">
                                    {seo.metaTitle || store?.name || 'Your Store Name'}
                                </div>
                                <div className="text-[#006621] dark:text-[#81c995] text-sm mb-1 flex items-center gap-1">
                                    {window.location.origin}/store/{store?.slug}
                                </div>
                                <div className="text-[#545454] dark:text-[#bdc1c6] text-sm line-clamp-2">
                                    {seo.metaDescription || store?.description || 'Add a meta description to see how it looks here.'}
                                </div>
                            </div>
                        </div>

                        <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={!!seo.noindex}
                                onChange={e => setSeo({ ...seo, noindex: e.target.checked })}
                                className="mt-0.5 w-4 h-4 accent-indigo-600"
                            />
                            <span>
                                <span className="block text-sm font-bold text-slate-900 dark:text-white">Hide store from search engines</span>
                                <span className="block text-xs text-slate-500 mt-0.5">
                                    Asks Google and other search engines not to list this store (adds "noindex" and removes it from the sitemap).
                                    Use it for test or demo stores. Visitors with the link can still open it.
                                </span>
                            </span>
                        </label>

                        <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Meta Title</label>
                            <input
                                type="text"
                                placeholder="e.g. Premium Footwear & Accessories | John's Shoes"
                                value={seo.metaTitle}
                                onChange={e => setSeo({ ...seo, metaTitle: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-slate-900 dark:text-white text-sm"
                            />
                            <p className="text-xs text-slate-500 mt-1.5">Recommended length: 50-60 characters</p>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Meta Description</label>
                            <textarea
                                rows={3}
                                placeholder="Write a compelling description of your store to encourage clicks..."
                                value={seo.metaDescription}
                                onChange={e => setSeo({ ...seo, metaDescription: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-slate-900 dark:text-white text-sm resize-none"
                            ></textarea>
                            <p className="text-xs text-slate-500 mt-1.5">Recommended length: 150-160 characters</p>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Meta Keywords</label>
                            <input
                                type="text"
                                placeholder="shoes, sneakers, online store, fashion"
                                value={seo.metaKeywords}
                                onChange={e => setSeo({ ...seo, metaKeywords: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-slate-900 dark:text-white text-sm"
                            />
                            <p className="text-xs text-slate-500 mt-1.5">Separate keywords with commas.</p>
                        </div>
                    </div>
                </div>

                {/* Social Sharing */}
                <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm">
                    <div className="px-4 md:px-6 py-4 border-b border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-white/[0.02]">
                        <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <ImageIcon className="w-4 h-4 text-indigo-400" /> Social Media Sharing (Open Graph)
                        </h3>
                    </div>
                    <div className="p-4 md:p-6">
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Social Share Image</label>
                        <p className="text-xs text-slate-500 mb-3">This image appears when your store link is shared on WhatsApp, Facebook, or Twitter. Supported formats: JPG, PNG, WEBP (Max 5MB).</p>
                        
                        <div className="mb-4">
                            <ImageUploader 
                                label="OG Image"
                                endpoint={`${storeId}/upload/seo`}
                                currentUrl={seo.ogImage}
                                onUploaded={(url) => setSeo({ ...seo, ogImage: url })}
                            />
                        </div>
                        {seo.ogImage && (
                            <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden max-w-sm">
                                <img src={seo.ogImage} alt="Social Share Preview" className="w-full h-48 object-cover" onError={(e) => e.target.src = 'https://placehold.co/600x400?text=Invalid+Image'} />
                                <div className="p-3 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700">
                                    <div className="font-bold text-sm text-slate-900 dark:text-white truncate">{seo.metaTitle || store?.name}</div>
                                    <div className="text-xs text-slate-500 truncate mt-0.5">{seo.metaDescription || store?.description || window.location.hostname}</div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Tracking & Analytics */}
                <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm">
                    <div className="px-4 md:px-6 py-4 border-b border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-white/[0.02]">
                        <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <Code className="w-4 h-4 text-indigo-400" /> Tracking & Analytics
                        </h3>
                    </div>
                    <div className="p-4 md:p-6 space-y-5">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Google Analytics (GA4) Measurement ID</label>
                            <input
                                type="text"
                                placeholder="G-XXXXXXXXXX"
                                value={seo.googleAnalyticsId}
                                onChange={e => setSeo({ ...seo, googleAnalyticsId: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-slate-900 dark:text-white font-mono text-sm uppercase"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Facebook Pixel ID</label>
                            <input
                                type="text"
                                placeholder="123456789012345"
                                value={seo.facebookPixelId}
                                onChange={e => setSeo({ ...seo, facebookPixelId: e.target.value })}
                                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none text-slate-900 dark:text-white font-mono text-sm"
                            />
                        </div>
                    </div>
                </div>

                {/* Product feeds for Google Merchant Center and Meta catalogues */}
                {store?.slug && (() => {
                    const apiBase = (import.meta.env.VITE_API_URL || window.location.origin).replace(/\/+$/, '');
                    const feedUrl = `${apiBase}/api/feeds/${store.slug}/products.xml`;
                    const copyFeed = () => navigator.clipboard?.writeText(feedUrl)
                        .then(() => toast.success('Feed link copied'))
                        .catch(() => toast.error('Could not copy. Select the link and copy it.'));
                    return (
                        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm">
                            <div className="px-4 md:px-6 py-4 border-b border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-white/[0.02]">
                                <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                    <ShoppingBag className="w-4 h-4 text-indigo-400" /> Product Feed
                                </h3>
                            </div>
                            <div className="p-4 md:p-6 space-y-4">
                                <p className="text-sm text-slate-600 dark:text-slate-400">
                                    Show your products in Google Shopping and in Facebook and Instagram shops. Add this link as a scheduled feed in
                                    {' '}<strong>Google Merchant Center</strong> (Products → Add products → Add from a file → Enter a link) and in
                                    {' '}<strong>Meta Commerce Manager</strong> (Catalogue → Data sources → Data feed → Scheduled feed). It updates on its own as you change products.
                                </p>
                                <div className="flex flex-col sm:flex-row gap-2">
                                    <input
                                        type="text"
                                        readOnly
                                        value={feedUrl}
                                        onFocus={e => e.target.select()}
                                        aria-label="Product feed link"
                                        className="flex-1 min-w-0 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm font-mono"
                                    />
                                    <button
                                        type="button"
                                        onClick={copyFeed}
                                        className="flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
                                    >
                                        <Copy className="w-4 h-4" /> Copy link
                                    </button>
                                </div>
                                <p className="text-xs text-slate-500">
                                    Products need a price and at least one image to be included. Prices include GST when your store adds tax at checkout.
                                    {seo.noindex && <strong className="block mt-1 text-amber-600">The feed is switched off while "Hide store from search engines" is on.</strong>}
                                </p>
                            </div>
                        </div>
                    );
                })()}

                <div className="flex justify-end pt-4">
                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 md:px-6 py-3.5 sm:py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl font-bold transition-all shadow-sm"
                    >
                        <Save className="w-4 h-4" />
                        {saving ? 'Saving Settings...' : 'Save SEO & Tracking Settings'}
                    </button>
                </div>
            </form>
            )}
        </div>
    );
}
