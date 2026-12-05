import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import axios from 'axios';
import { ShoppingBag, ShoppingCart, X, Plus, Minus, Search, Home, ChevronRight, Menu, Filter, MessageCircle, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import WaStoreFooter from '../components/WaStoreFooter';
import WaStoreHeader from '../components/WaStoreHeader';
import WaStoreCheckoutModal from '../components/WaStoreCheckoutModal';
import StoreNotFound from '../components/StoreNotFound';
import { getThemeConfig } from '../utils/wastoreThemes';
import { applyStoreSeo, cleanupStoreSeo } from '../utils/storeSeo';
import { getStoreRoute } from '../utils/storeRouting';
import { resolveCategoryName, resolveSubcategoryName, categoryPath, categorySlug } from '../utils/storeCategoryResolve';
import { StoreCustomerProvider, useStoreCustomer } from '../context/StoreCustomerContext';
import { trackAddToCart } from '../utils/analytics';

// Inner component that reads customer auth context and injects it into the header
function CategoryPageInner({ store, theme, slug, products, categories, cartCount, setIsCartOpen, children }) {
    const { customer, authConfig } = useStoreCustomer();
    const authEnabled = authConfig?.enabled || store?.customerAuthConfig?.enabled || false;
    const isDarkTheme = theme?.pageBg?.includes('900') || theme?.pageBg?.includes('950') || theme?.pageBg?.includes('black') || theme?.pageBg?.includes('zinc');

    return (
        <div className={`flex flex-col min-h-screen overflow-x-hidden w-full ${theme.pageBg} font-sans ${theme.text} selection:bg-black selection:text-white ${isDarkTheme ? 'dark' : ''}`} style={{ fontFamily: theme.fontFamily }}>
            <WaStoreHeader
                store={store}
                theme={theme}
                slug={slug}
                products={products}
                categories={categories}
                cartCount={cartCount}
                setIsCartOpen={setIsCartOpen}
                authEnabled={authEnabled}
                storeCustomer={customer}
            />
            {children}
        </div>
    );
}

const slugifyProduct = (productOrName, id) => {
    let name = productOrName;
    if (productOrName && typeof productOrName === 'object') {
        if (productOrName.slug) return productOrName.slug;
        name = productOrName.name;
        id = productOrName.id;
    }
    const nameSlug = (name || '')
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 60);
    const shortId = id ? id.replace(/-/g, '').slice(0, 8) : '';
    return shortId ? `${nameSlug}--${shortId}` : nameSlug;
};

const API_BASE = `${import.meta.env.VITE_API_URL}`;
const imgUrl = (url) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
};

export default function PublicWaStoreCategory({ customSlug }) {
    const params = useParams();
    const slug = customSlug || params.slug;
    const urlCategoryName = decodeURIComponent(params.categoryName || '');
    const navigate = useNavigate();

    const [store, setStore] = useState(null);
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isCartOpen, setIsCartOpen] = useState(false);
    const [cart, setCart] = useState(() => {
        const saved = localStorage.getItem(`wa_cart_${slug}`);
        return saved ? JSON.parse(saved) : [];
    });
    const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
    const [sortBy, setSortBy] = useState('newest');
    // The category's current name, also when the link spells it differently or uses its slug
    const categoryName = useMemo(() => resolveCategoryName(store, urlCategoryName), [store, urlCategoryName]);

    // Theme
    const theme = useMemo(() => getThemeConfig(store?.themeId), [store?.themeId]);

    useEffect(() => {
        const fetchStore = async () => {
            try {
                const timestamp = new Date().getTime();
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/wastore/public/${slug}?t=${timestamp}`);
                setStore(res.data.store);
                setProducts(res.data.products);
            } catch (error) {
                toast.error("Failed to load store");
            } finally {
                setLoading(false);
            }
        };
        fetchStore();
        return () => cleanupStoreSeo();
    }, [slug]);

    useEffect(() => {
        localStorage.setItem(`wa_cart_${slug}`, JSON.stringify(cart));
    }, [cart, slug]);

    // Subcategories under this category
    const categorySubcategories = useMemo(() => {
        if (!store?.subcategories) return [];
        let subs = store.subcategories;
        if (typeof subs === 'string') {
            try { subs = JSON.parse(subs); } catch (e) { subs = {}; }
        }
        const list = subs[categoryName];
        return Array.isArray(list) ? list : [];
    }, [store?.subcategories, categoryName]);

    const [selectedSubCategory, setSelectedSubCategory] = useState(() => {
        const urlParams = new URLSearchParams(window.location.search);
        return urlParams.get('sub') || '';
    });

    // A menu link can move between subcategories while this page stays open
    const location = useLocation();
    useEffect(() => {
        setSelectedSubCategory(resolveSubcategoryName(store, categoryName, new URLSearchParams(location.search).get('sub') || ''));
    }, [location.key, location.search, categoryName, store]);

    // Show the address the category lives at: its slug in a converted store (a name, an old name or
    // another spelling in the link moves there), its current name otherwise
    useEffect(() => {
        if (!store) return;
        const urlPart = categorySlug(store, categoryName) || categoryName;
        if (urlPart !== urlCategoryName) {
            navigate(`${getStoreRoute(slug, categoryPath(store, categoryName))}${location.search}`, { replace: true });
        }
    }, [store, categoryName, urlCategoryName, slug, location.search, navigate]);

    const handleSelectSubCategory = (subName) => {
        const next = subName === selectedSubCategory ? '' : subName;
        setSelectedSubCategory(next);
        const newUrl = new URL(window.location);
        if (next) {
            newUrl.searchParams.set('sub', next);
        } else {
            newUrl.searchParams.delete('sub');
        }
        window.history.replaceState({}, '', newUrl);
    };

    const categoryProducts = useMemo(() => {
        return products.filter(p => p.category === categoryName);
    }, [products, categoryName]);

    const subCategoryCounts = useMemo(() => {
        const counts = {};
        categoryProducts.forEach(p => {
            let subs = [];
            if (Array.isArray(p.subCategories)) subs = p.subCategories;
            else if (typeof p.subCategories === 'string') {
                try { subs = JSON.parse(p.subCategories); } catch { subs = p.subCategories.split(',').map(s => s.trim()); }
            }
            if (Array.isArray(subs)) {
                subs.forEach(sub => {
                    counts[sub] = (counts[sub] || 0) + 1;
                });
            }
        });
        return counts;
    }, [categoryProducts]);

    useEffect(() => {
        if (store) {
            applyStoreSeo(store, categoryName, categoryProducts, window.location.origin);
            
            let pageTitle = selectedSubCategory
                ? `${selectedSubCategory} - ${categoryName} - ${store.name}`
                : `${categoryName} - ${store.name}`;
            let pageDesc = `Browse our collection of ${selectedSubCategory ? `${selectedSubCategory} in ` : ''}${categoryName} at ${store.name}.`;
            try {
                const parsedDetails = typeof store.categoryDetails === 'string' ? JSON.parse(store.categoryDetails) : (store.categoryDetails || {});
                const details = parsedDetails[categoryName] || {};
                pageTitle = (!selectedSubCategory && details.metaTitle) ? details.metaTitle : pageTitle;
                pageDesc = details.metaDesc || details.description || pageDesc;
            } catch(e) {}
            
            document.title = pageTitle;
            let metaDesc = document.querySelector('meta[name="description"]');
            if (!metaDesc) {
                metaDesc = document.createElement('meta');
                metaDesc.name = 'description';
                document.head.appendChild(metaDesc);
            }
            metaDesc.content = pageDesc;
        }
    }, [store, categoryName, selectedSubCategory, categoryProducts]);

    const filteredAndSortedProducts = useMemo(() => {
        let result = categoryProducts;
        if (selectedSubCategory) {
            result = result.filter(p => {
                if (!p.subCategories) return false;
                if (Array.isArray(p.subCategories)) return p.subCategories.includes(selectedSubCategory);
                if (typeof p.subCategories === 'string') {
                    try {
                        const arr = JSON.parse(p.subCategories);
                        return Array.isArray(arr) && arr.includes(selectedSubCategory);
                    } catch {
                        return p.subCategories.split(',').map(s => s.trim()).includes(selectedSubCategory);
                    }
                }
                return false;
            });
        }

        return [...result].sort((a, b) => {
            if (sortBy === 'price-asc') return parseFloat(a.price) - parseFloat(b.price);
            if (sortBy === 'price-desc') return parseFloat(b.price) - parseFloat(a.price);
            return new Date(b.createdAt) - new Date(a.createdAt);
        });
    }, [categoryProducts, selectedSubCategory, sortBy]);

    const categories = useMemo(() => {
        const fromProducts = products.map(p => p.category).filter(Boolean);
        const adminCats = Array.isArray(store?.categories) ? store.categories : [];
        const merged = [...new Set([...adminCats, ...fromProducts])];
        return merged;
    }, [products, store]);

    const addToCart = (product, qty = 1) => {
        if (product.options && Array.isArray(product.options) && product.options.length > 0) {
            navigate(getStoreRoute(slug, `/product/${slugifyProduct(product)}`));
            return;
        }
        
        setCart(prev => {
            const targetId = product.cartItemId || product.id;
            const existing = prev.find(item => (item.cartItemId || item.id) === targetId);
            if (existing) {
                return prev.map(item => (item.cartItemId || item.id) === targetId ? { ...item, qty: item.qty + qty } : item);
            }
            return [...prev, { ...product, cartItemId: targetId, qty }];
        });
        toast.success(`Added ${product.name} to cart`);
        trackAddToCart(product, qty, store?.currency);
    };

    const updateQty = (cartItemId, delta) => {
        setCart(prev => {
            const updated = prev.map(item => {
                if ((item.cartItemId || item.id) === cartItemId) {
                    const newQty = item.qty + delta;
                    return newQty > 0 ? { ...item, qty: newQty } : null;
                }
                return item;
            });
            return updated.filter(Boolean);
        });
    };

    const getItemPrice = useCallback((item) => {
        if (item.minWholesaleQty && item.wholesalePrice && item.qty >= parseInt(item.minWholesaleQty)) {
            return parseFloat(item.wholesalePrice);
        }
        return parseFloat(item.price);
    }, []);

    const cartSubtotal = cart.reduce((sum, item) => sum + (getItemPrice(item) * item.qty), 0);
    const checkoutConfig = store?.checkoutConfig || {};
    const flatShippingRate = checkoutConfig.flatShippingRate || 0;
    const freeShippingThreshold = checkoutConfig.freeShippingThreshold || 0;
    const minOrderValue = checkoutConfig.minOrderValue || 0;
    const estimatedTax = (store?.taxConfig?.enabled && store.taxConfig.taxInclusive === false)
        ? cart.reduce((sum, item) => {
            const taxRate = item.taxRate !== null && item.taxRate !== undefined ? parseFloat(item.taxRate) : (parseFloat(store.taxConfig.rate) || 0);
            return sum + (getItemPrice(item) * (taxRate / 100) * item.qty);
          }, 0)
        : 0;
    // Same free-shipping rule as the main store page and the server (subtotal + exclusive tax)
    const shippingCost = (flatShippingRate > 0 && (freeShippingThreshold === 0 || (cartSubtotal + estimatedTax) < freeShippingThreshold)) ? flatShippingRate : 0;
    const cartTotal = cartSubtotal + shippingCost + estimatedTax;
    const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);

    const getCurrencySymbol = (code) => {
        const symbols = { USD: '$', EUR: '\u20AC', GBP: '\u00A3', INR: '\u20B9' };
        return symbols[code] || code;
    };

    const handleCheckoutSuccess = () => {
        setCart([]);
        setIsCartOpen(false);
    };

    if (loading) return (
        <div className="flex flex-col min-h-screen bg-[#F9F6F3]">
            {/* Skeleton Header */}
            <div className="w-full h-16 bg-white dark:bg-zinc-900 border-b border-gray-100 dark:border-zinc-800 flex items-center px-6 gap-4 sticky top-0 z-40">
                <div className="h-5 w-28 rounded-md bg-gray-200 dark:bg-zinc-800 animate-pulse" />
                <div className="flex-1" />
                <div className="h-5 w-32 rounded-full bg-gray-200 dark:bg-zinc-800 animate-pulse hidden md:block" />
                <div className="h-8 w-8 rounded-full bg-gray-200 dark:bg-zinc-800 animate-pulse" />
            </div>
            <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
                {/* Breadcrumb skeleton */}
                <div className="flex gap-2 items-center mb-6">
                    <div className="h-3 w-16 bg-gray-200 rounded animate-pulse" />
                    <div className="h-3 w-3 bg-gray-200 rounded animate-pulse" />
                    <div className="h-3 w-24 bg-gray-200 rounded animate-pulse" />
                </div>
                {/* Category title */}
                <div className="h-8 w-48 bg-gray-200 rounded-lg animate-pulse mb-8" />
                {/* Sub-category pills */}
                <div className="flex gap-2 mb-8 overflow-hidden">
                    {[72, 88, 64, 96, 80].map((w, i) => (
                        <div key={i} className="h-8 rounded-full bg-gray-200 dark:bg-zinc-800 animate-pulse shrink-0" style={{width: w}} />
                    ))}
                </div>
                {/* Product grid */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
                    {[...Array(8)].map((_, i) => (
                        <div key={i} className="flex flex-col bg-white dark:bg-zinc-900 rounded-xl overflow-hidden shadow-sm">
                            <div className="w-full aspect-[4/5] bg-gray-200 dark:bg-zinc-800 animate-pulse" style={{animationDelay:`${i*0.07}s`}} />
                            <div className="p-3 flex flex-col gap-2">
                                <div className="h-3 w-16 bg-gray-200 rounded animate-pulse" />
                                <div className="h-4 w-full bg-gray-200 rounded animate-pulse" />
                                <div className="h-5 w-20 bg-gray-200 rounded animate-pulse" />
                                <div className="h-9 w-full bg-gray-200 rounded-lg animate-pulse" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );

    if (!store) return <StoreNotFound slug={slug} />;

    return (
        <StoreCustomerProvider slug={slug}>
        <div className={`flex flex-col min-h-screen overflow-x-hidden w-full ${theme.pageBg} font-sans ${theme.text} selection:bg-black selection:text-white pb-20 md:pb-0`} style={{ fontFamily: theme.fontFamily, scrollbarGutter: 'stable' }}>
            <CategoryPageInner store={store} theme={theme} slug={slug} products={products} categories={categories} cartCount={cartCount} setIsCartOpen={setIsCartOpen}>
            <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
                <nav aria-label="Breadcrumb" className="mb-6">
                    <ol className="flex items-center gap-1.5 flex-wrap text-sm">
                        <li>
                            <button
                                onClick={() => navigate(getStoreRoute(slug))}
                                className={`flex items-center gap-1 hover:underline font-medium ${theme.textMuted} hover:${theme.text} transition-colors`}
                            >
                                <Home className="w-3.5 h-3.5" />
                                <span>{store.name}</span>
                            </button>
                        </li>
                        <li className={theme.textMuted}><ChevronRight className="w-3.5 h-3.5" /></li>
                        <li>
                            {selectedSubCategory ? (
                                <button
                                    onClick={() => handleSelectSubCategory('')}
                                    className={`hover:underline font-medium ${theme.textMuted} hover:${theme.text} transition-colors`}
                                >
                                    {categoryName}
                                </button>
                            ) : (
                                <span className={`font-semibold ${theme.text}`}>{categoryName}</span>
                            )}
                        </li>
                        {selectedSubCategory && (
                            <>
                                <li className={theme.textMuted}><ChevronRight className="w-3.5 h-3.5" /></li>
                                <li>
                                    <span className={`font-semibold ${theme.text}`}>{selectedSubCategory}</span>
                                </li>
                            </>
                        )}
                    </ol>
                </nav>

                {/* ─── SUBCATEGORIES SHOWCASE ─── */}
                {categorySubcategories.length > 0 && (
                    <div className={`mb-8 w-full ${theme.id === 'amber' ? 'bg-[#F5EFEB] border-[#EAE2D5]' : 'bg-slate-50/70 dark:bg-zinc-800/40 border-slate-200/60 dark:border-white/5'} border rounded-2xl p-4 sm:p-6`}>
                        <div className="flex items-center justify-between mb-4">
                            <div>
                                <h2 className={`text-base sm:text-lg font-bold ${theme.text}`}>Explore {categoryName} Subcategories</h2>
                                <p className={`text-xs ${theme.textMuted} mt-0.5`}>Select a subcategory to browse products</p>
                            </div>
                            {selectedSubCategory && (
                                <button
                                    onClick={() => handleSelectSubCategory('')}
                                    className="text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                                >
                                    View All ({categoryProducts.length})
                                </button>
                            )}
                        </div>

                        <div className="flex overflow-x-auto hide-scrollbar gap-3 sm:gap-4 py-2">
                            {categorySubcategories.map(sub => {
                                const isSelected = selectedSubCategory === sub.name;
                                const count = subCategoryCounts[sub.name] || 0;
                                const shapeClass = store.categoryDisplayConfig?.shape === 'circle' ? 'rounded-full' : 'rounded-2xl';

                                return (
                                    <button
                                        key={sub.name}
                                        onClick={() => handleSelectSubCategory(sub.name)}
                                        className={`flex flex-col items-center gap-2 shrink-0 group w-24 sm:w-28 md:w-32 transition-transform cursor-pointer text-left focus:outline-none`}
                                    >
                                        <div className={`w-full aspect-square ${shapeClass} overflow-hidden flex items-center justify-center transition-all duration-300 relative bg-white dark:bg-zinc-800 border-2 ${
                                            isSelected
                                                ? (theme.id === 'amber' ? 'border-[#382215] ring-2 ring-[#A86F3D]/40 shadow-md scale-105' : 'border-indigo-600 ring-2 ring-indigo-500/40 shadow-md scale-105')
                                                : (theme.id === 'amber' ? 'border-[#EAE2D5] group-hover:border-[#A86F3D] group-hover:scale-105' : 'border-slate-200 dark:border-white/10 group-hover:border-indigo-400 group-hover:scale-105')
                                        }`}>
                                            {sub.image ? (
                                                <img
                                                    src={imgUrl(sub.image)}
                                                    alt={sub.name}
                                                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                                                />
                                            ) : (
                                                <span className="text-xl font-bold text-zinc-400">{sub.name.substring(0, 1)}</span>
                                            )}
                                            {isSelected && (
                                                <div className="absolute top-1.5 right-1.5 bg-indigo-600 text-white rounded-full p-0.5 shadow-sm">
                                                    <Check className="w-3 h-3" />
                                                </div>
                                            )}
                                        </div>
                                        <div className="text-center w-full">
                                            <span className={`text-xs sm:text-sm font-semibold truncate block transition-colors ${
                                                isSelected ? 'text-indigo-600 dark:text-indigo-400 font-bold' : `${theme.text} group-hover:text-indigo-600`
                                            }`}>
                                                {sub.name}
                                            </span>
                                            <span className="text-[10px] text-slate-400 font-normal">
                                                {count} {count === 1 ? 'item' : 'items'}
                                            </span>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="flex flex-row items-center justify-between gap-2 sm:gap-4 mb-4">
                    <div>
                        <h1 className={`text-2xl sm:text-3xl font-bold ${theme.text}`}>
                            {selectedSubCategory ? `${categoryName}: ${selectedSubCategory}` : categoryName}
                        </h1>
                        <p className={`text-xs sm:text-sm ${theme.textMuted} mt-1`}>
                            Showing {filteredAndSortedProducts.length} product{filteredAndSortedProducts.length !== 1 ? 's' : ''}
                        </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <Filter className="w-4 h-4 text-gray-400" />
                        <select 
                            value={sortBy} onChange={(e) => setSortBy(e.target.value)}
                            className="bg-transparent text-sm font-medium text-gray-700 dark:text-gray-300 dark:text-zinc-600 outline-none cursor-pointer py-1"
                        >
                            <option value="newest">New Arrivals</option>
                            <option value="price-asc">Price: Low to High</option>
                            <option value="price-desc">Price: High to Low</option>
                        </select>
                    </div>
                </div>

                {/* Subcategory Quick Filter Pills */}
                {categorySubcategories.length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-2 mb-6">
                        <button
                            onClick={() => handleSelectSubCategory('')}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                                !selectedSubCategory
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-zinc-700'
                            }`}
                        >
                            All ({categoryProducts.length})
                        </button>
                        {categorySubcategories.map(sub => {
                            const isSelected = selectedSubCategory === sub.name;
                            const count = subCategoryCounts[sub.name] || 0;
                            return (
                                <button
                                    key={sub.name}
                                    onClick={() => handleSelectSubCategory(sub.name)}
                                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                                        isSelected
                                            ? 'bg-indigo-600 text-white shadow-sm'
                                            : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-zinc-700'
                                    }`}
                                >
                                    <span>{sub.name}</span>
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-zinc-700 text-slate-500 dark:text-slate-400'}`}>
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {filteredAndSortedProducts.length > 0 ? (() => {
                    const desktopCols = store.gridColumns?.desktop || 4;
                    const mobileCols = store.gridColumns?.mobile || 2;
                    const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
                    const cols = isMobile ? mobileCols : desktopCols;
                    return (
                        <div
                            className="grid gap-4 sm:gap-6"
                            style={{ gridTemplateColumns: `repeat(${mobileCols}, minmax(0, 1fr))` }}
                            ref={el => {
                                if (!el) return;
                                const update = () => {
                                    const w = window.innerWidth;
                                    const c = w < 640 ? (store.gridColumns?.mobile || 2)
                                            : w < 1024 ? Math.min(store.gridColumns?.desktop || 4, 3)
                                            : (store.gridColumns?.desktop || 4);
                                    el.style.gridTemplateColumns = `repeat(${c}, minmax(0, 1fr))`;
                                };
                                update();
                                window.addEventListener('resize', update);
                                el._cleanupGrid = () => window.removeEventListener('resize', update);
                            }}
                        >
                            {filteredAndSortedProducts.map(product => {
                                const isOutOfStock = product.trackQuantity ? product.stockQuantity <= 0 : !product.inStock;
                                const preventAdd = store.inventoryConfig?.preventCartAdd && isOutOfStock;
                                const showLowStock = store.inventoryConfig?.showLowStock && product.trackQuantity && product.stockQuantity > 0 && product.stockQuantity <= product.lowStockThreshold;

                                return (
                                    <div key={product.id} className={`group cursor-pointer flex flex-col ${theme.cardStyle} h-full cursor-pointer`} onClick={() => navigate(getStoreRoute(slug, `/product/${slugifyProduct(product)}`))}>
                                        <div className={`relative overflow-hidden shrink-0 ${theme.cardImageStyle}`}>
                                            {product.imageUrls && product.imageUrls[0] ? (
                                                <img src={imgUrl(product.imageUrls[0])} alt={product.name} className="w-full h-full object-contain mix-blend-multiply group-hover:scale-105 transition-transform duration-500" onError={e => e.target.style.display = 'none'} />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center"><ShoppingBag className={`w-12 h-12 ${theme.textMuted}`} /></div>
                                            )}
                                            {isOutOfStock ? (
                                                <div className="absolute top-2 right-2 px-2.5 py-1 bg-red-500/90 text-white text-[10px] font-bold uppercase tracking-wider rounded-md backdrop-blur-sm shadow-sm">Out of Stock</div>
                                            ) : product.compareAtPrice && parseFloat(product.compareAtPrice) > parseFloat(product.price) ? (
                                                <div className={`absolute top-2 left-2 px-2.5 py-1 ${theme.saleBadge} text-[10px] font-bold uppercase tracking-wider rounded-md backdrop-blur-sm shadow-sm`}>
                                                    Sale {Math.round((1 - parseFloat(product.price) / parseFloat(product.compareAtPrice)) * 100)}%
                                                </div>
                                            ) : null}
                                        </div>
                                        <div className={`p-3 md:p-4 flex flex-col flex-1 ${theme.cardBodyStyle}`}>
                                            <div className="flex-1">
                                                <p className={`text-[9px] md:text-[11px] font-medium tracking-wider uppercase mb-1 md:mb-1.5 leading-none ${theme.textMuted}`}>{product.category}</p>
                                                <h3 className={`font-bold text-base md:text-[17px] leading-tight mb-1.5 md:mb-2 ${theme.text} line-clamp-2 capitalize`}><Link to={getStoreRoute(slug, `/product/${slugifyProduct(product)}`)} onClick={e => e.stopPropagation()}>{product.name}</Link></h3>
                                            </div>
                                            <div className="mt-auto">
                                                <div className="flex items-end gap-1.5 md:gap-2 mb-2 md:mb-3">
                                                    <span className={`font-bold text-base md:text-lg ${theme.text}`}>
                                                        {getCurrencySymbol(store.currency)}{(() => { const n = parseFloat(product.price); return n % 1 === 0 ? n.toLocaleString() : n.toFixed(2); })()}
                                                    </span>
                                                    {product.compareAtPrice && parseFloat(product.compareAtPrice) > parseFloat(product.price) && (
                                                        <span className={`text-xs md:text-sm line-through ${theme.textMuted} mb-0 md:mb-0.5`}>{getCurrencySymbol(store.currency)}{(() => { const n = parseFloat(product.compareAtPrice); return n % 1 === 0 ? n.toLocaleString() : n.toFixed(2); })()}</span>
                                                    )}
                                                </div>
                                                {showLowStock && (
                                                    <p className="text-orange-500 text-[10px] md:text-xs font-medium mb-2 md:mb-3 leading-tight">Only {product.stockQuantity} left!</p>
                                                )}
                                                <button 
                                                    onClick={(e) => { e.stopPropagation(); if(!preventAdd) addToCart(product); }}
                                                    disabled={preventAdd}
                                                    className={`w-full py-2 md:py-2.5 text-[12px] md:text-sm font-semibold rounded-lg flex items-center justify-center gap-1.5 md:gap-2 transition-all ${preventAdd ? 'bg-gray-100 dark:bg-zinc-800 text-gray-400 dark:text-zinc-500 cursor-not-allowed' : theme.buttonStyle}`}
                                                >
                                                    {preventAdd ? 'Out of Stock' : (
                                                        <><Plus className="w-3.5 h-3.5 md:w-4 md:h-4" /> Add to Cart</>
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    );
                })() : (
                    <div className={`text-center py-24 ${theme.cardStyle} rounded-3xl shadow-sm border border-transparent`}>
                        <ShoppingBag className={`w-12 h-12 ${theme.textMuted} mx-auto mb-4`} />
                        <h2 className={`text-lg font-semibold ${theme.text} mb-2`}>No products found</h2>
                        <p className={`text-sm ${theme.textMuted}`}>Try adjusting your filters or search query.</p>
                    </div>
                )}
            </main>
            {/* CART DRAWER */}
            <AnimatePresence>
                {isCartOpen && (
                    <div className="fixed inset-0 z-[90] flex justify-end">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="absolute inset-0 bg-black/40 backdrop-blur-sm cursor-pointer"
                            onClick={() => setIsCartOpen(false)}
                        />
                        <motion.div
                            initial={{ x: '100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '100%' }}
                            transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
                            className={`w-full max-w-md ${theme.pageBg} h-full relative z-10 flex flex-col shadow-2xl`}
                        >
                            <div className={`px-6 py-5 border-b border-black/5 dark:border-white/10 flex items-center justify-between ${theme.pageBg}`}>
                                <h2 className={`text-lg font-semibold flex items-center gap-2 ${theme.text}`}>
                                    <ShoppingBag className="w-5 h-5" /> Your Cart
                                </h2>
                                <button onClick={() => setIsCartOpen(false)} className={`p-2 hover:opacity-70 rounded-full transition-colors ${theme.textMuted}`}><X className="w-5 h-5" /></button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-4 md:p-6">
                                {cart.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center text-gray-400 dark:text-zinc-500 space-y-4">
                                        <ShoppingBag className="w-16 h-16 opacity-20" />
                                        <p className="font-medium">Your cart is empty</p>
                                    </div>
                                ) : (
                                    <div className="space-y-6">
                                        {cart.map(item => (
                                            <div key={item.cartItemId || item.id} className="flex gap-4 items-start">
                                                <div className="w-20 h-20 bg-gray-50 dark:bg-zinc-800/50 rounded-xl overflow-hidden border border-gray-100 dark:border-zinc-800 shrink-0">
                                                    {item.imageUrls && item.imageUrls[0] && (
                                                        <img src={imgUrl(item.imageUrls[0])} alt={item.name} className="w-full h-full object-contain" />
                                                    )}
                                                </div>
                                                <div className="flex-1 min-w-0 pt-1">
                                                    <h4 className={`font-semibold text-sm ${theme.text} truncate`}>{item.name}</h4>
                                                    <div className={`font-medium text-sm ${theme.textMuted} mt-1`}>{getCurrencySymbol(store.currency)}{getItemPrice(item).toFixed(2)}</div>
                                                    <div className="flex items-center justify-between gap-3 mt-3">
                                                        <div className="flex items-center bg-gray-100 dark:bg-zinc-800 rounded-lg p-1">
                                                            <button onClick={() => updateQty(item.cartItemId || item.id, -1)} className="w-6 h-6 flex items-center justify-center hover:bg-white dark:hover:bg-zinc-700 rounded-md transition-colors text-gray-600 dark:text-zinc-300"><Minus className="w-3 h-3" /></button>
                                                            <span className="w-8 text-center text-xs font-semibold text-gray-900 dark:text-zinc-100">{item.qty}</span>
                                                            <button onClick={() => updateQty(item.cartItemId || item.id, 1)} className="w-6 h-6 flex items-center justify-center hover:bg-white dark:hover:bg-zinc-700 rounded-md transition-colors text-gray-600 dark:text-zinc-300"><Plus className="w-3 h-3" /></button>
                                                        </div>
                                                        <div className={`font-bold text-sm ${theme.text}`}>
                                                            {getCurrencySymbol(store.currency)}{(getItemPrice(item) * item.qty).toFixed(2)}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {cart.length > 0 && (
                                <div className={`p-6 ${theme.pageBg} border-t border-black/5 dark:border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.03)]`}>
                                    <div className="flex justify-between items-center mb-2">
                                        <span className={theme.textMuted}>Subtotal</span>
                                        <span className={`text-lg font-bold ${theme.text}`}>{getCurrencySymbol(store.currency)}{cartSubtotal.toFixed(2)}</span>
                                    </div>
                                    {shippingCost > 0 && (
                                        <div className="flex justify-between items-center mb-2">
                                            <span className={theme.textMuted}>Shipping</span>
                                            <span className={`text-lg font-bold ${theme.text}`}>{getCurrencySymbol(store.currency)}{shippingCost.toFixed(2)}</span>
                                        </div>
                                    )}
                                    {store?.taxConfig?.enabled && store.taxConfig.taxInclusive === false && estimatedTax > 0 && (
                                        <div className="flex justify-between items-center mb-2">
                                            <span className={theme.textMuted}>Estimated Tax</span>
                                            <span className={`text-lg font-bold ${theme.text}`}>{getCurrencySymbol(store.currency)}{estimatedTax.toFixed(2)}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between items-center mb-6 pt-2 border-t border-gray-100">
                                        <span className={theme.textMuted}>Total</span>
                                        <span className={`text-xl font-bold ${theme.text}`}>{getCurrencySymbol(store.currency)}{cartTotal.toFixed(2)}</span>
                                    </div>

                                    {cartSubtotal < minOrderValue ? (
                                        <div className="text-center p-3 bg-red-50 text-red-600 rounded-xl mb-4 text-sm font-medium">
                                            Minimum order value is {getCurrencySymbol(store.currency)}{minOrderValue}. Add {getCurrencySymbol(store.currency)}{(minOrderValue - cartSubtotal).toFixed(2)} more to checkout.
                                        </div>
                                    ) : (
                                        <>
                                            <button 
                                                onClick={() => { setIsCartOpen(false); setIsCheckoutModalOpen(true); }}
                                                className="w-full py-4 bg-[#25D366] hover:bg-[#128C7E] text-white font-bold rounded-xl transition-all shadow-lg shadow-green-500/20 flex items-center justify-center gap-2"
                                            >
                                                <MessageCircle className="w-5 h-5" /> Proceed to Checkout
                                            </button>
                                            <p className="text-center text-xs text-gray-400 mt-4 flex items-center justify-center gap-1">
                                                <Check className="w-3 h-3" /> Secure checkout via WhatsApp
                                            </p>
                                        </>
                                    )}
                                </div>
                            )}
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
            {isCheckoutModalOpen && (
                <WaStoreCheckoutModal 
                    store={store} 
                    cart={cart} 
                    cartSubtotal={cartSubtotal}
                    shippingCost={shippingCost}
                    cartTotal={cartTotal} 
                    onClose={() => setIsCheckoutModalOpen(false)} 
                    onCheckoutSuccess={handleCheckoutSuccess} 
                />
            )}
            <WaStoreFooter store={store} theme={theme} />
            </CategoryPageInner>
        </div>
        </StoreCustomerProvider>
    );
}
