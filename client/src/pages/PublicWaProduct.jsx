import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { ShoppingBag, ShoppingCart, ChevronLeft, Check, Truck, ShieldCheck, ArrowRight, ArrowLeft, Menu, Home, FileText, ChevronDown, ChevronUp, Tag, X, ChevronRight, Search, Minus, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import WaStoreFooter from '../components/WaStoreFooter';
import WaStoreHeader from '../components/WaStoreHeader';
import WaStoreCheckoutModal from '../components/WaStoreCheckoutModal';
import StoreNotFound from '../components/StoreNotFound';
import { getThemeConfig } from '../utils/wastoreThemes';
import { applyProductSeo, cleanupStoreSeo } from '../utils/storeSeo';
import { getStoreRoute, isPlatformDomain } from '../utils/storeRouting';
import { categoryPath } from '../utils/storeCategoryResolve';
import { trackViewItem, trackAddToCart } from '../utils/analytics';
import { StoreCustomerProvider, useStoreCustomer } from '../context/StoreCustomerContext';

// Inner component that reads the customer auth context and injects it into the header
function ProductPageInner({ store, theme, slug, allProducts, categories, cartCount, setIsCartOpen, children }) {
    const { customer, authConfig } = useStoreCustomer();
    const authEnabled = authConfig?.enabled || store?.customerAuthConfig?.enabled || false;
    const isDarkTheme = theme?.pageBg?.includes('900') || theme?.pageBg?.includes('950') || theme?.pageBg?.includes('black') || theme?.pageBg?.includes('zinc');

    return (
        <div className={`flex flex-col min-h-screen overflow-x-hidden w-full ${theme.pageBg} font-sans ${theme.text} selection:bg-black selection:text-white ${isDarkTheme ? 'dark' : ''}`} style={{ fontFamily: theme.fontFamily }}>
            <WaStoreHeader
                store={store}
                theme={theme}
                slug={slug}
                products={allProducts}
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

// Generates a SEO-friendly product URL slug: "blue-cotton-shirt--a1b2c3d4"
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

// Extracts the short ID from a slug like "blue-cotton-shirt--a1b2c3d4"
// Falls back to treating the whole string as an ID (backward compat)
const extractShortId = (slugOrId) => {
    const parts = slugOrId.split('--');
    return parts.length > 1 ? parts[parts.length - 1] : slugOrId;
};


const API_BASE = `${import.meta.env.VITE_API_URL}`;
const imgUrl = (url) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
};

export default function PublicWaProduct({ customSlug }) {
    const params = useParams();
    const slug = customSlug || params.slug;
    const productId = params.productId;
    const navigate = useNavigate();
    const [store, setStore] = useState(null);
    const [product, setProduct] = useState(null);
    const [allProducts, setAllProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [qty, setQty] = useState(1);
    const [cart, setCart] = useState(() => {
        const saved = localStorage.getItem(`wa_cart_${slug}`);
        return saved ? JSON.parse(saved) : [];
    });
    const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
    const [selectedVariants, setSelectedVariants] = useState({});
    const [activeImageIdx, setActiveImageIdx] = useState(0);
    const [isCartOpen, setIsCartOpen] = useState(false);
    const [isLightboxOpen, setIsLightboxOpen] = useState(false);
    const [openAccordions, setOpenAccordions] = useState({
        description: true,
        delivery: false,
        details: false,
    });
    const touchStartX = React.useRef(null);
    const touchEndX = React.useRef(null);
    const crossSellRef = React.useRef(null);
    const [crossSellDotIdx, setCrossSellDotIdx] = React.useState(0);
    const [isDescExpanded, setIsDescExpanded] = React.useState(false);

    const toggleAccordion = (sec) => {
        setOpenAccordions(prev => ({ ...prev, [sec]: !prev[sec] }));
    };

    const getDisplayPrice = React.useCallback((priceVal, prod) => {
        return parseFloat(priceVal) || 0;
    }, [store]);

    // Resolves the correct price for the currently selected variant combo.
    // Falls back to base product.price if no variant override matches.
    const resolveVariantPrice = React.useCallback((prod, selVars) => {
        if (!prod) return 0;
        if (!prod.variants?.length || !Object.keys(selVars || {}).length) {
            return parseFloat(prod.price) || 0;
        }
        const match = prod.variants.find(v =>
            v.combo && Object.entries(selVars).every(([k, val]) => v.combo[k] === val)
        );
        return match?.price != null ? parseFloat(match.price) : (parseFloat(prod.price) || 0);
    }, []);

    const currentVariantPrice = React.useMemo(() =>
        resolveVariantPrice(product, selectedVariants),
        [product, selectedVariants, resolveVariantPrice]
    );

    const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);
    const getItemPrice = React.useCallback((item) => {
        if (item.minWholesaleQty && item.wholesalePrice && item.qty >= parseInt(item.minWholesaleQty)) {
            return parseFloat(item.wholesalePrice);
        }
        return parseFloat(item.price);
    }, []);

    // Note: this cartTotal is mostly unused in PublicWaProduct, but updated for consistency
    const cartSubtotal = cart.reduce((sum, item) => sum + (getItemPrice(item) * item.qty), 0);
    const estimatedTax = (store?.taxConfig?.enabled && store.taxConfig.taxInclusive === false)
        ? cart.reduce((sum, item) => {
            const taxRate = item.taxRate !== null && item.taxRate !== undefined ? parseFloat(item.taxRate) : (parseFloat(store.taxConfig.rate) || 0);
            return sum + (getItemPrice(item) * (taxRate / 100) * item.qty);
          }, 0)
        : 0;
    const drawerCheckoutConfig = store?.checkoutConfig || {};
    const drawerFlatShippingRate = drawerCheckoutConfig.flatShippingRate || 0;
    const drawerFreeShippingThreshold = drawerCheckoutConfig.freeShippingThreshold || 0;
    const shippingCost = (drawerFlatShippingRate > 0 && (drawerFreeShippingThreshold === 0 || (cartSubtotal + estimatedTax) < drawerFreeShippingThreshold)) ? drawerFlatShippingRate : 0;
    const cartTotal = cartSubtotal + shippingCost + estimatedTax;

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

    // Theme
    const theme = React.useMemo(() => getThemeConfig(store?.themeId), [store?.themeId]);

    const categories = React.useMemo(() => {
        const cats = store?.categories || [];
        if (typeof cats === 'string') {
            try { return ['All', ...JSON.parse(cats)]; } catch { return ['All']; }
        }
        return ['All', ...(Array.isArray(cats) ? cats : [])];
    }, [store]);


    // Pre-select first options if available
    useEffect(() => {
        if (product?.options && Array.isArray(product.options)) {
            const initial = {};
            product.options.forEach(opt => {
                if (opt.values && opt.values.length > 0) {
                    initial[opt.name] = opt.values[0];
                }
            });
            setSelectedVariants(initial);
        }
        // Reset image index when product changes
        setActiveImageIdx(0);
    }, [product]);

    // Auto-switch main image when a variant with a linked image is selected
    useEffect(() => {
        if (!product?.variants?.length || !Object.keys(selectedVariants).length) return;
        const match = product.variants.find(v =>
            v.combo && Object.entries(selectedVariants).every(([k, val]) => v.combo[k] === val)
        );
        if (match?.imageUrl) {
            // Find the index of this image in the product's imageUrls array
            const imgUrls = product.imageUrls || [];
            const idx = imgUrls.findIndex(u => u === match.imageUrl);
            if (idx !== -1) {
                setActiveImageIdx(idx);
            }
        } else {
            // No specific image for this variant — stay on current image (don't reset)
            // Only reset if the user switches to a combo with no image after having been on a variant image
        }
    }, [selectedVariants, product]);

    useEffect(() => {
        localStorage.setItem(`wa_cart_${slug}`, JSON.stringify(cart));
    }, [cart, slug]);

    useEffect(() => {
        const fetchProductData = async () => {
            let didRedirect = false;
            try {
                const timestamp = new Date().getTime();
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/wastore/public/${slug}?t=${timestamp}`);
                const s = res.data.store;
                // If store has a verified custom domain and visitor reached via platform domain,
                // redirect to their custom domain product URL
                if (s?.customDomain && s?.domainStatus === 'verified' && isPlatformDomain()) {
                    didRedirect = true;
                    window.location.replace(`https://${s.customDomain}/product/${productId}`);
                    return;
                }

                setStore(res.data.store);
                setAllProducts(res.data.products);

                // Support both slug format ("blue-shirt--a1b2c3d4") and raw UUID (backward compat)
                const shortId = extractShortId(productId);
                const foundProduct = res.data.products.find(p => {
                    // Exact custom slug match
                    if (p.slug && p.slug === productId) return true;
                    // Match by short ID prefix of the UUID
                    const productShortId = p.id.replace(/-/g, '').slice(0, 8);
                    return productShortId === shortId || p.id === productId;
                });
                
                if (foundProduct) {
                    // Strict URL enforcement: if the requested URL doesn't match the expected slug (or raw ID for compat), reject it
                    // Old or wrong address (raw UUID, renamed product): move to the current one so there
                    // is a single URL per product (the Cloudflare Worker does the same with a 301)
                    const expectedSlug = slugifyProduct(foundProduct);
                    if (productId !== expectedSlug) {
                        navigate(getStoreRoute(slug, `/product/${expectedSlug}`), { replace: true });
                    }

                    setProduct(foundProduct);
                    // Apply full product SEO (title, og tags, Product schema, BreadcrumbList)
                    applyProductSeo(foundProduct, res.data.store, window.location.origin);
                    trackViewItem(foundProduct, res.data.store?.currency);
                } else {
                    // product is null, handled by UI below
                }
            } catch (error) {
                toast.error("Failed to load product details");
            } finally {
                if (!didRedirect) setLoading(false);
            }
        };
        fetchProductData();
        
        // Scroll to top on mount
        window.scrollTo(0, 0);
        // Cleanup all injected SEO tags on unmount
        return () => cleanupStoreSeo();
    }, [slug, productId]);

    const getCurrencySymbol = (code) => {
        const symbols = { USD: '$', EUR: '\u20AC', GBP: '\u00A3', INR: '\u20B9' };
        return symbols[code] || code;
    };

    const addToCart = () => {
        if (!product) return;

        // Validate variants
        if (product.options && Array.isArray(product.options)) {
            for (let opt of product.options) {
                if (!selectedVariants[opt.name]) {
                    toast.error(`Please select a ${opt.name}`);
                    return;
                }
            }
        }

        // Create a unique ID for the cart item based on variants
        const variantString = Object.values(selectedVariants).sort().join('-');
        const cartItemId = variantString ? `${product.id}-${variantString}` : product.id;
        // Resolve the correct price for this variant combination
        const resolvedPrice = resolveVariantPrice(product, selectedVariants);

        setCart(prev => {
            const existing = prev.find(item => item.cartItemId === cartItemId);
            if (existing) {
                return prev.map(item => item.cartItemId === cartItemId ? { ...item, qty: item.qty + qty } : item);
            }
            return [...prev, { ...product, price: resolvedPrice, cartItemId, qty, selectedVariants }];
        });
        toast.success(`Added ${qty} ${product.name} to cart`);
        trackAddToCart({ ...product, price: resolvedPrice }, qty, store?.currency);
    };

    const handleBuyNow = () => {
        if (!product || preventAdd) return;

        // Validate variants
        if (product.options && Array.isArray(product.options)) {
            for (let opt of product.options) {
                if (!selectedVariants[opt.name]) {
                    toast.error(`Please select a ${opt.name}`);
                    return;
                }
            }
        }

        const variantString = Object.values(selectedVariants).sort().join('-');
        const cartItemId = variantString ? `${product.id}-${variantString}` : product.id;
        const resolvedPrice = resolveVariantPrice(product, selectedVariants);

        setCart(prev => {
            const existing = prev.find(item => item.cartItemId === cartItemId);
            if (existing) {
                return prev; // Already in cart, we can just proceed
            }
            return [...prev, { ...product, price: resolvedPrice, cartItemId, qty, selectedVariants }];
        });
        
        setIsCheckoutModalOpen(true);
    };

    const handleCheckoutSuccess = () => {
        setCart([]);
    };

    const crossSellProducts = React.useMemo(() => {
        if (!store || store.showCrossSells === false || !product || !product.category || !allProducts.length) return [];
        return allProducts.filter(p => p.category === product.category && p.id !== product.id).slice(0, 8);
    }, [store, product, allProducts]);

    if (loading) return (
        <div className="flex flex-col min-h-screen bg-[#F9F6F3]">
            {/* Skeleton Header */}
            <div className="w-full h-16 bg-white dark:bg-zinc-900 border-b border-gray-100 dark:border-zinc-800 flex items-center px-6 gap-4 sticky top-0 z-40">
                <div className="h-5 w-28 rounded-md bg-gray-200 dark:bg-zinc-800 animate-pulse" />
                <div className="flex-1" />
                <div className="h-8 w-8 rounded-full bg-gray-200 dark:bg-zinc-800 animate-pulse" />
            </div>
            {/* Breadcrumb */}
            <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-6 lg:px-12 pt-6 flex gap-2 items-center">
                <div className="h-3 w-16 bg-gray-200 rounded animate-pulse" />
                <div className="h-3 w-3 bg-gray-200 rounded animate-pulse" />
                <div className="h-3 w-24 bg-gray-200 rounded animate-pulse" />
                <div className="h-3 w-3 bg-gray-200 rounded animate-pulse" />
                <div className="h-3 w-32 bg-gray-200 rounded animate-pulse" />
            </div>
            {/* Product layout: image left, details right */}
            <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-6 lg:px-12 py-8 flex flex-col md:flex-row gap-8 md:gap-12">
                {/* Image column */}
                <div className="w-full md:w-1/2 flex flex-col gap-3">
                    <div className="w-full aspect-square bg-gray-200 rounded-2xl animate-pulse" />
                    <div className="flex gap-2">
                        {[...Array(4)].map((_, i) => (
                            <div key={i} className="w-16 h-16 bg-gray-200 rounded-xl animate-pulse" style={{animationDelay:`${i*0.08}s`}} />
                        ))}
                    </div>
                </div>
                {/* Details column */}
                <div className="w-full md:w-1/2 flex flex-col gap-4 pt-2">
                    <div className="h-3 w-20 bg-gray-200 rounded animate-pulse" />
                    <div className="h-8 w-3/4 bg-gray-200 rounded-lg animate-pulse" />
                    <div className="h-8 w-2/4 bg-gray-200 rounded-lg animate-pulse" />
                    <div className="h-6 w-28 bg-gray-200 rounded animate-pulse mt-2" />
                    <div className="flex flex-col gap-2 mt-3">
                        <div className="h-3 w-16 bg-gray-200 rounded animate-pulse" />
                        <div className="flex gap-2">
                            {[...Array(4)].map((_,i)=><div key={i} className="h-9 w-16 bg-gray-200 rounded-lg animate-pulse" />)}
                        </div>
                    </div>
                    <div className="h-12 w-full bg-gray-200 rounded-xl animate-pulse mt-4" />
                    <div className="h-12 w-full bg-gray-200 rounded-xl animate-pulse" />
                    <div className="mt-4 flex flex-col gap-2">
                        <div className="h-3 w-full bg-gray-200 rounded animate-pulse" />
                        <div className="h-3 w-5/6 bg-gray-200 rounded animate-pulse" />
                        <div className="h-3 w-4/6 bg-gray-200 rounded animate-pulse" />
                    </div>
                </div>
            </div>
        </div>
    );
    
    if (!store) return <StoreNotFound slug={slug} />;
    
    if (!product) {
        return (
            <StoreCustomerProvider slug={slug}>
                <div className={`flex flex-col min-h-screen overflow-x-hidden w-full ${theme.pageBg} font-sans ${theme.text} selection:bg-black selection:text-white pb-[140px] md:pb-0`} style={{ fontFamily: theme.fontFamily }}>
                    <ProductPageInner store={store} theme={theme} slug={slug} allProducts={allProducts} categories={categories} cartCount={cartCount} setIsCartOpen={setIsCartOpen}>
                        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 md:px-8 lg:px-12 flex flex-col items-center justify-center min-h-[50vh]">
                            <div className="flex flex-col items-center justify-center py-32 text-center space-y-5">
                                <div className="w-20 h-20 rounded-full flex items-center justify-center bg-gray-50 dark:bg-zinc-800 shadow-sm border border-gray-200 dark:border-zinc-700 mb-2">
                                    <ShoppingBag className={`w-10 h-10 ${theme.textMuted} opacity-75`} />
                                </div>
                                <h1 className={`text-3xl font-black tracking-tight ${theme.text}`}>Product Not Found</h1>
                                <p className={`text-base ${theme.textMuted} max-w-sm`}>The product you are looking for is unavailable or has been removed.</p>
                                <button onClick={() => navigate(getStoreRoute(slug))} className={`h-[42px] px-6 text-[11px] font-bold uppercase tracking-widest rounded-xl flex items-center justify-center gap-2 mt-4 bg-black text-white hover:bg-neutral-800 shadow-md transition-all`}>
                                    <ArrowLeft className="w-4 h-4" /> Back to Store
                                </button>
                            </div>
                        </main>
                        <WaStoreFooter store={store} theme={theme} />
                    </ProductPageInner>
                </div>
            </StoreCustomerProvider>
        );
    }

    const isOutOfStock = product.trackQuantity ? product.stockQuantity <= 0 : !product.inStock;
    const preventAdd = store.inventoryConfig?.preventCartAdd && isOutOfStock;
    const showLowStock = store.inventoryConfig?.showLowStock && product.trackQuantity && product.stockQuantity > 0 && product.stockQuantity <= product.lowStockThreshold;

    const checkoutConfig = store.checkoutConfig || {};
    const flatShippingRate = checkoutConfig.flatShippingRate || 0;
    const freeShippingThreshold = checkoutConfig.freeShippingThreshold || 0;
    const minOrderValue = checkoutConfig.minOrderValue || 0;

    const currentCart = cart.length > 0 ? cart : [{ ...product, cartItemId: product.id, qty, selectedVariants }];
    const checkoutSubtotal = currentCart.reduce((sum, item) => sum + (getDisplayPrice(getItemPrice(item), item) * item.qty), 0);
    const checkoutEstimatedTax = (store?.taxConfig?.enabled && store.taxConfig.taxInclusive === false)
        ? currentCart.reduce((sum, item) => {
            const taxRate = item.taxRate !== null && item.taxRate !== undefined ? parseFloat(item.taxRate) : (parseFloat(store.taxConfig.rate) || 0);
            return sum + (getDisplayPrice(getItemPrice(item), item) * (taxRate / 100) * item.qty);
          }, 0)
        : 0;
    const checkoutShippingCost = (flatShippingRate > 0 && (freeShippingThreshold === 0 || (checkoutSubtotal + checkoutEstimatedTax) < freeShippingThreshold)) ? flatShippingRate : 0;
    const checkoutTotal = checkoutSubtotal + checkoutShippingCost;

    return (
        <StoreCustomerProvider slug={slug}>
        <div className={`flex flex-col min-h-screen overflow-x-hidden w-full ${theme.pageBg} font-sans ${theme.text} selection:bg-black selection:text-white pb-[140px] md:pb-0`} style={{ fontFamily: theme.fontFamily }}>
            {/* ─── MODERN HEADER ─── */}
            <ProductPageInner store={store} theme={theme} slug={slug} allProducts={allProducts} categories={categories} cartCount={cartCount} setIsCartOpen={setIsCartOpen}>
            <main className="max-w-[1440px] w-full min-w-0 overflow-hidden mx-auto px-4 md:px-8 lg:px-12 pt-4 pb-10 md:py-10">
                
                {/* ─── VISUAL BREADCRUMB ─── */}
                <nav aria-label="Breadcrumb" className="mb-4 md:mb-8">
                    <ol className="flex items-center gap-1.5 flex-wrap text-xs font-semibold uppercase tracking-wider">
                        <li>
                            <button
                                onClick={() => navigate(getStoreRoute(slug))}
                                className={`flex items-center gap-1 hover:opacity-80 transition-opacity ${theme.textMuted}`}
                            >
                                <Home className="w-3.5 h-3.5" />
                                <span>{store.name}</span>
                            </button>
                        </li>
                        {product.category && (
                            <>
                                <li className={theme.textMuted}><ChevronRight className="w-3 h-3" /></li>
                                <li>
                                    <Link
                                        to={getStoreRoute(slug, categoryPath(store, product.category))}
                                        className={`hover:opacity-80 transition-opacity ${theme.textMuted}`}
                                    >
                                        {product.category}
                                    </Link>
                                </li>
                            </>
                        )}
                        <li className={theme.textMuted}><ChevronRight className="w-3 h-3" /></li>
                        <li>
                            <span className={`${theme.text} font-bold line-clamp-1 normal-case capitalize tracking-normal`}>{product.name}</span>
                        </li>
                    </ol>
                </nav>

                <style>{`
                    @media (min-width: 1024px) {
                        .product-detail-grid {
                            display: grid !important;
                            grid-template-columns: 7fr 5fr !important;
                            gap: 4rem !important;
                            align-items: start !important;
                        }
                        .product-detail-grid > * {
                            min-width: 0 !important;
                            overflow: hidden !important;
                        }
                        .product-detail-grid > .mobile-thumb-strip {
                            display: none !important;
                        }
                    }
                    .product-accordion-content {
                        width: 100% !important;
                        overflow: hidden !important;
                        word-break: break-word !important;
                        overflow-wrap: break-word !important;
                        box-sizing: border-box !important;
                    }
                `}</style>
                <div className="product-detail-grid grid grid-cols-1 gap-8 items-start w-full min-w-0 overflow-hidden">
                    
                    {/* Left: Immersive Image Gallery */}
                    <div className="flex flex-col lg:flex-row gap-6 lg:justify-center lg:self-start lg:items-start w-full min-w-0 overflow-hidden">
                        {/* Desktop Vertical Thumbnails */}
                        {product.imageUrls && product.imageUrls.length > 1 && (
                            <div className="hidden lg:flex flex-col gap-3 w-20 shrink-0 select-none">
                                {product.imageUrls.map((url, idx) => {
                                    // Check if this image is linked to any variant
                                    const linkedVariant = (product.variants || []).find(v => v.imageUrl === url);
                                    const linkedLabel = linkedVariant ? Object.values(linkedVariant.combo).join(' / ') : null;
                                    return (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => setActiveImageIdx(idx)}
                                            title={linkedLabel ? `Variant: ${linkedLabel}` : ''}
                                            className={`w-20 h-20 rounded-xl overflow-hidden bg-white isolate border transition-all duration-300 relative ${
                                                activeImageIdx === idx
                                                    ? 'border-black ring-1 ring-black scale-[1.02]'
                                                    : 'border-gray-200 opacity-60 hover:opacity-100'
                                            }`}
                                        >
                                            <img
                                                src={imgUrl(url)}
                                                alt={`Thumbnail ${idx + 1}`}
                                                className="w-full h-full object-contain mix-blend-multiply"
                                                onError={e => e.target.style.display = 'none'}
                                            />
                                            {linkedLabel && (
                                                <div className="absolute bottom-1 left-1 right-1">
                                                    <span className="block text-center text-[8px] font-bold bg-black/70 text-white px-1 py-0.5 rounded truncate">
                                                        {linkedLabel}
                                                    </span>
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {/* Main Image Viewport */}
                        <div 
                            className="w-full min-w-0 lg:flex-1 max-w-[500px] mx-auto lg:mx-0 aspect-square bg-white dark:bg-zinc-900 isolate border border-gray-100 dark:border-zinc-800 rounded-2xl overflow-hidden relative group flex items-center justify-center cursor-zoom-in cursor-pointer" 
                            onClick={() => setIsLightboxOpen(true)}
                            onTouchStart={(e) => {
                                touchStartX.current = e.targetTouches[0].clientX;
                            }}
                            onTouchMove={(e) => {
                                touchEndX.current = e.targetTouches[0].clientX;
                            }}
                            onTouchEnd={(e) => {
                                if (!touchStartX.current || !touchEndX.current) return;
                                const diff = touchStartX.current - touchEndX.current;
                                if (Math.abs(diff) > 50 && product.imageUrls?.length > 1) {
                                    // Prevent lightbox click on swipe
                                    e.preventDefault();
                                    if (diff > 0) {
                                        // Swipe left -> next image
                                        setActiveImageIdx(prev => prev === product.imageUrls.length - 1 ? 0 : prev + 1);
                                    } else {
                                        // Swipe right -> prev image
                                        setActiveImageIdx(prev => prev === 0 ? product.imageUrls.length - 1 : prev - 1);
                                    }
                                }
                                touchStartX.current = null;
                                touchEndX.current = null;
                            }}
                        >
                            {product.imageUrls && product.imageUrls[activeImageIdx] ? (
                                <img
                                    key={activeImageIdx}
                                    src={imgUrl(product.imageUrls[activeImageIdx])}
                                    alt={`${product.name} - Image ${activeImageIdx + 1}`}
                                    className="w-full h-full object-contain mix-blend-multiply transition-transform duration-700 hover:scale-[1.04]"
                                    onError={e => e.target.style.display = 'none'}
                                />
                            ) : (
                                <ShoppingBag className={`w-20 h-20 ${theme.textMuted}`} />
                            )}
                            
                            {product.compareAtPrice && (
                                <div className={`absolute top-6 left-6 ${theme.badgeStyle} shadow-md z-10`}>Sale</div>
                            )}
                            
                            {/* Navigation Arrows */}
                            {product.imageUrls && product.imageUrls.length > 1 && (
                                <>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setActiveImageIdx(prev => prev === 0 ? product.imageUrls.length - 1 : prev - 1);
                                        }}
                                        className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 backdrop-blur-sm text-black rounded-full flex items-center justify-center shadow-md opacity-0 group-hover:opacity-100 transition-opacity hover:bg-white z-10"
                                        aria-label="Previous image"
                                    >
                                        <ChevronLeft className="w-5 h-5" />
                                    </button>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setActiveImageIdx(prev => prev === product.imageUrls.length - 1 ? 0 : prev + 1);
                                        }}
                                        className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 backdrop-blur-sm text-black rounded-full flex items-center justify-center shadow-md opacity-0 group-hover:opacity-100 transition-opacity hover:bg-white z-10"
                                        aria-label="Next image"
                                    >
                                        <ChevronRight className="w-5 h-5" />
                                    </button>
                                    
                                    {/* Image counter badge */}
                                    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-md text-white text-[11px] font-medium tracking-widest px-3 py-1.5 rounded-full z-10">
                                        {activeImageIdx + 1} / {product.imageUrls.length}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Mobile Thumbnail Strip (hidden on desktop) */}
                    {product.imageUrls && product.imageUrls.length > 1 && (
                        <div className="lg:hidden w-full min-w-0 mt-2 flex justify-center overflow-hidden">
                            <div className="mobile-thumb-strip flex gap-3 overflow-x-auto pb-2 scrollbar-hide snap-x w-full px-1" style={{ touchAction: 'pan-x' }}>
                                {product.imageUrls.map((url, idx) => {
                                    const linkedVariant = (product.variants || []).find(v => v.imageUrl === url);
                                    const linkedLabel = linkedVariant ? Object.values(linkedVariant.combo).join(' / ') : null;
                                    return (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => setActiveImageIdx(idx)}
                                            title={linkedLabel ? `Variant: ${linkedLabel}` : ''}
                                            className={`shrink-0 w-16 h-16 rounded-xl overflow-hidden bg-white isolate border snap-start relative ${
                                                activeImageIdx === idx
                                                    ? 'border-black ring-1 ring-black'
                                                    : 'border-transparent opacity-60'
                                            }`}
                                        >
                                            <img
                                                src={imgUrl(url)}
                                                alt={`Thumbnail ${idx + 1}`}
                                                className="w-full h-full object-contain mix-blend-multiply"
                                                onError={e => e.target.style.display = 'none'}
                                            />
                                            {linkedLabel && (
                                                <div className="absolute bottom-0.5 left-0.5 right-0.5">
                                                    <span className="block text-center text-[7px] font-bold bg-black/70 text-white px-0.5 py-0.5 rounded truncate">
                                                        {linkedLabel}
                                                    </span>
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Right: Sticky Details Panel */}
                    <div className="lg:sticky lg:top-28 lg:self-start flex flex-col w-full min-w-0 overflow-hidden">
                        
                        {/* Title Section */}
                        <div className="pb-6 border-b border-gray-100">
                            {product.category && (
                                <span className="text-[10px] tracking-[0.25em] font-semibold text-gray-400 uppercase mb-2.5 block">
                                    {product.category}
                                </span>
                            )}
                            <h1 className={`text-3xl lg:text-4xl font-normal tracking-tight ${theme.text} leading-tight mb-3 capitalize`}>
                                {product.name}
                            </h1>
                            
                            {/* Pricing & Savings & Status */}
                            <div className="flex flex-wrap items-center gap-4">
                                <span className={`text-2xl font-semibold ${theme.text}`}>
                                    {getCurrencySymbol(store.currency)}{getDisplayPrice(currentVariantPrice, product).toFixed(2)}
                                    {store?.taxConfig?.enabled && (
                                        <span className="text-sm font-medium text-gray-500 ml-2 opacity-80">
                                            {store.taxConfig.taxInclusive ? '(incl. taxes)' : '(excl. taxes)'}
                                        </span>
                                    )}
                                </span>
                                {product.compareAtPrice && (
                                    <>
                                        <span className="text-lg text-gray-400 line-through font-normal">
                                            {getCurrencySymbol(store.currency)}{getDisplayPrice(product.compareAtPrice, product).toFixed(2)}
                                        </span>
                                        {(() => {
                                            const discountPercent = Math.round(((parseFloat(product.compareAtPrice) - currentVariantPrice) / parseFloat(product.compareAtPrice)) * 100);
                                            if (discountPercent > 0) {
                                                return (
                                                    <span className="bg-red-50 text-red-600 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">
                                                        Save {discountPercent}%
                                                    </span>
                                                );
                                            }
                                            return null;
                                        })()}
                                    </>
                                )}

                                {/* Availability Dot Indicator */}
                                <div className="ml-auto flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                                    {isOutOfStock ? (
                                        <>
                                            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                                            <span className="text-rose-600">Out of Stock</span>
                                        </>
                                    ) : showLowStock ? (
                                        <>
                                            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                                            <span className="text-amber-600">Only {product.stockQuantity} Left</span>
                                        </>
                                    ) : (
                                        <>
                                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                            <span className="text-emerald-600">In Stock</span>
                                        </>
                                    )}
                                </div>
                            </div>
                            
                            {/* Wholesale Badge - moved to next line */}
                            {product.wholesalePrice && product.minWholesaleQty && (
                                <div className="mt-3">
                                    <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">
                                        Wholesale: {getCurrencySymbol(store.currency)}{parseFloat(product.wholesalePrice).toFixed(2)} (Min {product.minWholesaleQty})
                                    </span>
                                </div>
                            )}

                        </div>

                        {/* Variant Selector */}
                        {product.options && Array.isArray(product.options) && product.options.length > 0 && (
                            <div className="py-6 border-b border-gray-100 space-y-5">
                                {product.options.map((option, idx) => (
                                    <div key={idx} className="flex flex-col">
                                        <h3 className={`text-xs font-bold uppercase tracking-wider ${theme.text} mb-2.5`}>{option.name}</h3>
                                        <div className="flex flex-wrap gap-2">
                                            {option.values.map(val => {
                                                const isActive = selectedVariants[option.name] === val;
                                                return (
                                                    <button
                                                        key={val}
                                                        onClick={() => setSelectedVariants(prev => ({ ...prev, [option.name]: val }))}
                                                        className={`px-4.5 py-2 text-xs font-semibold uppercase tracking-wider transition-all duration-200 border ${
                                                            isActive
                                                                ? (theme.id === 'amber' ? 'bg-[#382215] text-[#FAF7F2] border-[#382215] shadow-sm scale-[1.02]' : 'bg-black text-white border-black shadow-sm scale-[1.02] dark:bg-white dark:text-black dark:border-white')
                                                                : (theme.id === 'amber' ? 'bg-[#FAF7F2] text-[#382215] border-[#EAE2D5] hover:border-[#A86F3D] hover:scale-[1.01]' : 'bg-white text-black border-gray-200 hover:border-black hover:scale-[1.01] dark:bg-slate-900 dark:text-white dark:border-slate-800 dark:hover:border-white')
                                                        } rounded-xl`}
                                                    >
                                                        {val}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Quantity & Actions */}
                        <div className="hidden md:block py-6 space-y-4 max-w-[280px]">
                            <div className="flex items-center justify-between">
                                <span className={`text-xs font-bold uppercase tracking-wider ${theme.text}`}>Quantity</span>
                                <div className="flex items-center bg-gray-50 dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 rounded-xl p-1 shrink-0">
                                    <button 
                                        onClick={() => setQty(Math.max(1, qty - 1))} 
                                        className="w-8 h-8 flex items-center justify-center hover:bg-white dark:hover:bg-zinc-700 text-gray-500 dark:text-zinc-400 rounded-lg transition-all"
                                    >
                                        <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className={`w-10 text-center font-bold text-sm ${theme.text}`}>{qty}</span>
                                    <button 
                                        onClick={() => setQty(qty + 1)} 
                                        className="w-8 h-8 flex items-center justify-center hover:bg-white dark:hover:bg-zinc-700 text-gray-500 dark:text-zinc-400 rounded-lg transition-all"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>

                            <div className="flex flex-col gap-3">
                                <button 
                                    onClick={addToCart}
                                    disabled={preventAdd}
                                    className={`w-full max-w-[280px] py-3.5 text-xs font-bold uppercase tracking-widest transition-all duration-200 flex items-center justify-center gap-2 rounded-xl border ${
                                        preventAdd 
                                            ? 'bg-gray-100 dark:bg-zinc-800 text-gray-400 dark:text-zinc-500 border-gray-200 cursor-not-allowed'
                                            : (theme.id === 'amber' ? 'bg-[#382215] text-[#FAF7F2] border-[#382215] hover:bg-[#25160D] shadow-sm' : 'bg-white text-black border-black hover:bg-black hover:text-white shadow-sm')
                                    }`}
                                >
                                    <ShoppingBag className="w-4 h-4 stroke-[2]" /> 
                                    {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
                                </button>
                                <button 
                                    onClick={handleBuyNow}
                                    disabled={preventAdd}
                                    className={`w-full max-w-[280px] py-3.5 text-white text-xs font-bold uppercase tracking-widest rounded-xl transition-all shadow-md flex items-center justify-center gap-2 group ${
                                        preventAdd 
                                            ? 'bg-gray-200 text-gray-400 cursor-not-allowed shadow-none' 
                                            : (theme.id === 'amber' ? 'bg-[#A86F3D] hover:bg-[#8C532B] hover:shadow-lg shadow-[#A86F3D]/20' : 'bg-[#25D366] hover:bg-[#128C7E] hover:shadow-lg shadow-green-500/10')
                                    }`}
                                >
                                    <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                                        <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.37 9.864-9.799.002-2.63-1.023-5.101-2.885-6.963C16.588 2.019 14.12 1.01 11.52 1.01c-5.442 0-9.866 4.372-9.87 9.802 0 1.688.451 3.336 1.307 4.795l-.986 3.6 3.69-.968zm11.396-6.49c-.274-.137-1.62-.8-1.87-.892-.252-.093-.437-.137-.62.137-.183.274-.707.892-.867 1.075-.16.183-.32.206-.594.069-.274-.137-1.157-.426-2.202-1.358-.814-.726-1.364-1.622-1.524-1.896-.16-.274-.017-.422.12-.559.124-.124.274-.32.411-.48.137-.16.183-.274.274-.457.09-.183.046-.343-.023-.48-.069-.137-.62-1.494-.85-2.043-.224-.54-.449-.467-.62-.476-.16-.008-.343-.01-.527-.01-.183 0-.48.069-.73.343-.252.274-.96 1.006-.96 2.455 0 1.449 1.052 2.846 1.198 3.043.147.197 2.07 3.16 5.016 4.434.701.303 1.248.485 1.674.621.706.224 1.349.193 1.856.117.566-.084 1.62-.662 1.85-1.3.23-.637.23-1.182.162-1.296-.069-.115-.252-.183-.527-.32z"/>
                                    </svg>
                                    Buy Now
                                </button>
                            </div>
                        </div>

                        {/* Collapsible Accordions Removed - Moved below grid */}

                    </div>
                </div>

                {/* ─── FULL WIDTH DESCRIPTION ─── */}
                <div className="w-full mt-10 md:mt-16 pt-8 md:pt-12 border-t border-gray-100">
                    <div className="w-full max-w-5xl">
                        <h2 className={`text-sm md:text-base font-bold uppercase tracking-widest ${theme.text} mb-6`}>Product Description</h2>
                        {(() => {
                            const descText = product.description || product.name || '';
                            const shouldClamp = descText.length > 250 || descText.split('\n').length > 6;
                            return (
                                <div>
                                    <div 
                                        className={`text-sm md:text-base leading-relaxed ${theme.textMuted} whitespace-pre-line ${!isDescExpanded && shouldClamp ? 'line-clamp-6' : ''}`} 
                                        style={{overflowWrap:'break-word', wordBreak:'break-word'}}
                                    >
                                        {descText}
                                    </div>
                                    {shouldClamp && (
                                        <button 
                                            onClick={() => setIsDescExpanded(!isDescExpanded)} 
                                            className={`mt-3 font-semibold text-sm ${theme.text} hover:opacity-70 transition-opacity`}
                                        >
                                            {isDescExpanded ? 'Show Less' : 'Read More'}
                                        </button>
                                    )}
                                </div>
                            );
                        })()}
                    </div>
                </div>

            </main>

            {/* ─── CROSS-SELLS (outside main to avoid overflow-hidden clipping the scroll) ─── */}
            {crossSellProducts.length > 0 && (() => {
                // All cards including the "View All" card
                const totalCards = crossSellProducts.length + 1;
                return (
                    <div className="max-w-[1440px] w-full mx-auto px-4 md:px-8 lg:px-12 mt-0 pb-10">
                        <div className="pt-8 border-t border-gray-100 w-full">
                            <h4 className={`text-sm font-bold uppercase tracking-widest ${theme.text} mb-6`}>You May Also Like</h4>

                            {/* Scroll Container */}
                            <div
                                ref={crossSellRef}
                                onScroll={() => {
                                    const el = crossSellRef.current;
                                    if (!el) return;
                                    const cardWidth = el.scrollWidth / totalCards;
                                    const idx = Math.round(el.scrollLeft / cardWidth);
                                    setCrossSellDotIdx(Math.min(idx, totalCards - 1));
                                }}
                                className="crosssell-scroll flex gap-4 overflow-x-auto pb-3 snap-x snap-mandatory w-full"
                                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', WebkitOverflowScrolling: 'touch' }}
                            >
                                <style>{`
                                    .crosssell-scroll::-webkit-scrollbar { display: none; }
                                `}</style>
                                {crossSellProducts.map(p => (
                                    <div
                                        key={p.id}
                                        onClick={() => {
                                            navigate(getStoreRoute(slug, `/product/${slugifyProduct(p)}`));
                                        }}
                                        className="shrink-0 w-36 cursor-pointer group/cs snap-start"
                                    >
                                        <div className="aspect-square rounded-2xl overflow-hidden bg-white dark:bg-zinc-900 isolate border border-gray-100 dark:border-zinc-800 mb-3 relative">
                                            {p.imageUrls && p.imageUrls[0] ? (
                                                <img
                                                    src={imgUrl(p.imageUrls[0])}
                                                    alt={p.name}
                                                    className="w-full h-full object-contain mix-blend-multiply group-hover/cs:scale-105 transition-transform duration-500"
                                                    onError={e => e.target.style.display = 'none'}
                                                />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center"><ShoppingBag className="w-8 h-8 text-gray-200" /></div>
                                            )}
                                            {p.compareAtPrice && (
                                                <div className="absolute top-2 left-2 bg-red-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider">Sale</div>
                                            )}
                                        </div>
                                        <p className={`text-sm font-medium ${theme.text} line-clamp-2 leading-snug mb-1 opacity-80 group-hover/cs:opacity-100`}>{p.name}</p>
                                        <p className={`text-sm font-bold ${theme.text}`}>
                                            {getCurrencySymbol(store.currency)}{getDisplayPrice(p.price, p).toFixed(2)}
                                        </p>
                                    </div>
                                ))}
                                {/* View All Card */}
                                <div
                                    onClick={() => navigate(getStoreRoute(slug, categoryPath(store, product.category)))}
                                    className="shrink-0 w-36 cursor-pointer group/cs snap-start flex flex-col"
                                >
                                    <div className="aspect-square w-full rounded-2xl overflow-hidden bg-gray-50 dark:bg-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-700 border border-gray-100 dark:border-zinc-800 mb-3 flex flex-col items-center justify-center transition-colors">
                                        <ArrowRight className="w-6 h-6 text-gray-400 group-hover/cs:text-black mb-2 transition-colors" />
                                        <span className="text-xs font-bold uppercase tracking-widest text-gray-500 group-hover/cs:text-black transition-colors">View All</span>
                                    </div>
                                    {/* Spacer rows to match product card height */}
                                    <p className={`text-sm font-medium ${theme.text} leading-snug mb-1 opacity-0 select-none`}>—</p>
                                    <p className={`text-sm font-bold ${theme.text} opacity-0 select-none`}>—</p>
                                </div>
                            </div>

                            {/* Dot Indicators — visible only on mobile */}
                            <div className="md:hidden flex items-center justify-center gap-2 mt-4 w-full">
                                {Array.from({ length: totalCards }).map((_, idx) => (
                                    <button
                                        key={idx}
                                        onClick={() => {
                                            const el = crossSellRef.current;
                                            if (!el) return;
                                            const cardWidth = el.scrollWidth / totalCards;
                                            el.scrollTo({ left: cardWidth * idx, behavior: 'smooth' });
                                            setCrossSellDotIdx(idx);
                                        }}
                                        className={`rounded-full transition-all duration-300 ${
                                            crossSellDotIdx === idx
                                                ? 'w-5 h-2 bg-black dark:bg-white'
                                                : 'w-2 h-2 bg-gray-300 dark:bg-white/30 hover:bg-gray-400'
                                        }`}
                                        aria-label={`Go to item ${idx + 1}`}
                                    />
                                ))}
                            </div>
                        </div>
                    </div>
                );
            })()}
            {/* ─── CHECKOUT MODAL ─── */}
            {isCheckoutModalOpen && (
                <WaStoreCheckoutModal 
                    store={store} 
                    cart={currentCart} 
                    cartSubtotal={checkoutSubtotal}
                    shippingCost={checkoutShippingCost}
                    cartTotal={checkoutTotal} 
                    onClose={() => setIsCheckoutModalOpen(false)} 
                    onCheckoutSuccess={handleCheckoutSuccess} 
                />
            )}
            {/* ─── CART DRAWER ─── */}
            <AnimatePresence>
                {isCartOpen && (
                    <div className="fixed inset-0 z-[90] flex justify-end">
                        {/* Backdrop */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="absolute inset-0 bg-black/40 backdrop-blur-sm cursor-pointer"
                            onClick={() => setIsCartOpen(false)}
                        />
                        
                        {/* Slide-in Drawer Container */}
                        <motion.div
                            initial={{ x: '100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '100%' }}
                            transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
                            className={`w-full max-w-md ${theme?.mobileNavBg || theme?.pageBg} h-full relative z-10 flex flex-col shadow-2xl`}
                        >
                            
                            <div className={`px-6 py-5 border-b border-black/5 dark:border-white/10 flex items-center justify-between ${theme?.mobileNavBg || theme?.pageBg}`}>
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
                                        <button onClick={() => setIsCartOpen(false)} className="px-4 md:px-6 py-2 bg-gray-100 dark:bg-zinc-800 text-gray-900 dark:text-zinc-100 dark:text-zinc-100 text-sm font-medium rounded-full mt-4 hover:bg-gray-200 dark:hover:bg-zinc-700 transition-colors">Start Shopping</button>
                                    </div>
                                ) : (
                                    <div className="space-y-6">
                                        {cart.map(item => (
                                            <div key={item.cartItemId || item.id} className="flex gap-4 items-start">
                                                <div className="w-20 h-20 bg-gray-50 dark:bg-zinc-800/50 rounded-xl overflow-hidden border border-gray-100 dark:border-zinc-800 shrink-0 flex items-center justify-center">
                                                    {(() => {
                                                        let rawUrl = null;
                                                        if (Array.isArray(item.imageUrls) && item.imageUrls.length > 0) rawUrl = item.imageUrls[0];
                                                        else if (typeof item.imageUrls === 'string') {
                                                            try { const p = JSON.parse(item.imageUrls); if (Array.isArray(p)) rawUrl = p[0]; }
                                                            catch (e) { rawUrl = item.imageUrls; }
                                                        }
                                                        else if (item.imageUrl) rawUrl = item.imageUrl;

                                                        if (!rawUrl) return <ShoppingBag className="w-6 h-6 text-gray-300 dark:text-zinc-600" />;
                                                        const cleanUrl = imgUrl(encodeURI(rawUrl.replace(/\\/g, '/')));
                                                        return (
                                                            <img 
                                                                src={cleanUrl} 
                                                                alt={item.name} 
                                                                className="w-full h-full object-contain"
                                                                onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'block'; }}
                                                            />
                                                        );
                                                    })()}
                                                    <ShoppingBag className="w-6 h-6 text-gray-300 dark:text-zinc-600 hidden" />
                                                </div>
                                                <div className="flex-1 min-w-0 pt-1">
                                                    <h4 className={`font-semibold text-sm ${theme.text} truncate`}>{item.name}</h4>
                                                    {item.selectedVariants && Object.keys(item.selectedVariants).length > 0 && (
                                                        <div className={`text-[11px] ${theme.textMuted} mt-0.5`}>
                                                            {Object.entries(item.selectedVariants).map(([k, v]) => `${k}: ${v}`).join(' | ')}
                                                        </div>
                                                    )}
                                                    <div className={`font-medium text-sm ${theme.textMuted} mt-1 flex flex-wrap items-center gap-2`}>
                                                        {item.wholesalePrice && item.minWholesaleQty && item.qty >= parseInt(item.minWholesaleQty) ? (
                                                            <>
                                                                <span className="line-through opacity-60 text-xs">{getCurrencySymbol(store.currency)}{getDisplayPrice(getItemPrice(item), item).toFixed(2)}</span>
                                                                <span className="text-emerald-600 font-bold">{getCurrencySymbol(store.currency)}{getDisplayPrice(getItemPrice(item), item).toFixed(2)}</span>
                                                                <span className="text-[9px] font-bold bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded uppercase tracking-wider">Wholesale Rate Applied</span>
                                                            </>
                                                        ) : (
                                                            <span>{getCurrencySymbol(store.currency)}{getDisplayPrice(getItemPrice(item), item).toFixed(2)}</span>
                                                        )}
                                                    </div>
                                                    
                                                    <div className="flex items-center justify-between gap-3 mt-3">
                                                        <div className="flex items-center bg-gray-100 dark:bg-zinc-800 rounded-lg p-1">
                                                            <button onClick={() => updateQty(item.cartItemId || item.id, -1)} className="w-6 h-6 flex items-center justify-center hover:bg-white dark:hover:bg-zinc-700 rounded-md transition-colors text-gray-600 dark:text-zinc-300"><Minus className="w-3 h-3" /></button>
                                                            <span className="w-8 text-center text-xs font-semibold text-gray-900 dark:text-zinc-100">{item.qty}</span>
                                                            <button onClick={() => updateQty(item.cartItemId || item.id, 1)} className="w-6 h-6 flex items-center justify-center hover:bg-white dark:hover:bg-zinc-700 rounded-md transition-colors text-gray-600 dark:text-zinc-300"><Plus className="w-3 h-3" /></button>
                                                        </div>
                                                        <div className={`font-bold text-sm ${theme.text}`}>
                                                            {getCurrencySymbol(store.currency)}{(getDisplayPrice(getItemPrice(item), item) * item.qty).toFixed(2)}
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
                                    {(drawerFlatShippingRate > 0 || shippingCost > 0) && (
                                        <div className="flex justify-between items-center mb-2">
                                            <span className={theme.textMuted}>Shipping</span>
                                            <span className={`text-lg font-bold ${shippingCost === 0 ? 'text-emerald-500' : theme.text}`}>
                                                {shippingCost === 0 ? 'Free' : `${getCurrencySymbol(store.currency)}${shippingCost.toFixed(2)}`}
                                            </span>
                                        </div>
                                    )}
                                    {store?.taxConfig?.enabled && store.taxConfig.taxInclusive === false && estimatedTax > 0 && (
                                        <div className="flex justify-between items-center mb-2">
                                            <span className={theme.textMuted}>Estimated Tax</span>
                                            <span className={`text-lg font-bold ${theme.text}`}>{getCurrencySymbol(store.currency)}{estimatedTax.toFixed(2)}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between items-center mb-6 pt-2 border-t border-black/5 dark:border-white/10">
                                        <span className={theme.textMuted}>Total</span>
                                        <span className={`text-xl font-bold ${theme.text}`}>{getCurrencySymbol(store.currency)}{cartTotal.toFixed(2)}</span>
                                    </div>
                                    {(cartSubtotal + estimatedTax) < minOrderValue ? (
                                        <div className="text-center p-3 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-xl mb-4 text-sm font-medium">
                                            Minimum order value is {getCurrencySymbol(store.currency)}{minOrderValue}. Add {getCurrencySymbol(store.currency)}{(minOrderValue - (cartSubtotal + estimatedTax)).toFixed(2)} more to checkout.
                                        </div>
                                    ) : (
                                        <button 
                                            onClick={() => setIsCheckoutModalOpen(true)}
                                            className={`w-full py-4 ${theme.buttonStyle} !text-base !font-bold flex items-center justify-center gap-2 shadow-lg`}
                                        >
                                            <ShoppingBag className="w-5 h-5" /> Proceed to Checkout
                                        </button>
                                    )}
                                </div>
                            )}
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
            {/* ─── FULLSCREEN LIGHTBOX MODAL ─── */}
            <AnimatePresence>
                {isLightboxOpen && product.imageUrls && product.imageUrls[activeImageIdx] && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-md flex flex-col items-center justify-center select-none cursor-pointer"
                        onClick={() => setIsLightboxOpen(false)}
                    >
                        {/* Close button */}
                        <button
                            onClick={() => setIsLightboxOpen(false)}
                            className="absolute top-6 right-6 p-3 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors z-20"
                            aria-label="Close fullscreen"
                        >
                            <X className="w-6 h-6" />
                        </button>

                        {/* Image Container */}
                        <div className="relative w-full max-w-4xl h-[70vh] flex items-center justify-center p-4 cursor-pointer" onClick={e => e.stopPropagation()}>
                            <img
                                src={imgUrl(product.imageUrls[activeImageIdx])}
                                alt={product.name}
                                className="max-w-full max-h-full object-contain rounded-lg"
                            />
                            
                            {/* Navigation Arrows inside Lightbox */}
                            {product.imageUrls.length > 1 && (
                                <>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setActiveImageIdx(prev => prev === 0 ? product.imageUrls.length - 1 : prev - 1);
                                        }}
                                        className="absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 bg-white/10 hover:bg-white/20 text-white rounded-full flex items-center justify-center transition-colors"
                                        aria-label="Previous image"
                                    >
                                        <ChevronLeft className="w-6 h-6" />
                                    </button>
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setActiveImageIdx(prev => prev === product.imageUrls.length - 1 ? 0 : prev + 1);
                                        }}
                                        className="absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 bg-white/10 hover:bg-white/20 text-white rounded-full flex items-center justify-center transition-colors"
                                        aria-label="Next image"
                                    >
                                        <ChevronRight className="w-6 h-6" />
                                    </button>
                                </>
                            )}
                        </div>

                        {/* Bottom Thumbnail Strip for Lightbox */}
                        {product.imageUrls.length > 1 && (
                            <div className="absolute bottom-8 flex gap-2 overflow-x-auto max-w-[80vw] px-4 py-2 scrollbar-hide z-10 cursor-pointer" onClick={e => e.stopPropagation()}>
                                {product.imageUrls.map((url, idx) => (
                                    <button
                                        key={idx}
                                        onClick={() => setActiveImageIdx(idx)}
                                        className={`shrink-0 w-16 h-16 rounded-lg overflow-hidden bg-white/10 border-2 transition-all ${
                                            activeImageIdx === idx ? 'border-white scale-105' : 'border-transparent opacity-50 hover:opacity-100'
                                        }`}
                                    >
                                        <img src={imgUrl(url)} alt="" className="w-full h-full object-contain" />
                                    </button>
                                ))}
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
            <WaStoreFooter store={store} theme={theme} />
            {/* Sticky Mobile Add To Cart / Checkout Bar */}
            <div 
                className={`md:hidden fixed left-0 w-full ${theme.id === 'amber' ? 'bg-[#FAF7F2]/95 border-[#EAE2D5]' : 'bg-white/95 dark:bg-slate-900/95 border-gray-200 dark:border-slate-700'} backdrop-blur-md border-t px-2 py-3 z-30 flex items-center gap-1.5 sm:gap-2 shadow-[0_-8px_20px_rgba(0,0,0,0.08)] overflow-x-auto hide-scrollbar`}
                style={{ bottom: 'calc(env(safe-area-inset-bottom) + 55px)' }}
            >
                {/* Price Display */}
                <div className="flex flex-col justify-center shrink-0 mr-auto pl-1">
                    <span className="text-[10px] text-gray-500 dark:text-gray-400 font-bold uppercase tracking-wider leading-none mb-1">Total</span>
                    <span className={`text-base sm:text-lg font-extrabold ${theme.id === 'amber' ? 'text-[#2C1810]' : 'text-black dark:text-white'} leading-none whitespace-nowrap`}>
                        {getCurrencySymbol(store.currency)}{(getDisplayPrice(currentVariantPrice, product) * qty).toFixed(2)}
                    </span>
                </div>

                {/* Quantity Selector */}
                <div className={`flex items-center ${theme.id === 'amber' ? 'bg-[#F5EFEB] border-[#EAE2D5]' : 'bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10'} border rounded-xl p-0.5 shrink-0 h-[38px] sm:h-[42px]`}>
                    <button 
                        onClick={() => setQty(Math.max(1, qty - 1))} 
                        className="w-7 sm:w-8 h-full flex items-center justify-center hover:bg-white dark:hover:bg-white/10 text-gray-500 dark:text-gray-400 rounded-lg transition-all"
                    >
                        <Minus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    </button>
                    <span className={`w-4 sm:w-6 text-center font-bold text-[11px] sm:text-xs ${theme.id === 'amber' ? 'text-[#2C1810]' : 'text-black dark:text-white'}`}>{qty}</span>
                    <button 
                        onClick={() => setQty(qty + 1)} 
                        className="w-7 sm:w-8 h-full flex items-center justify-center hover:bg-white dark:hover:bg-white/10 text-gray-500 dark:text-gray-400 rounded-lg transition-all"
                    >
                        <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    </button>
                </div>

                {/* Add to Cart button */}
                <button 
                    onClick={addToCart}
                    disabled={preventAdd}
                    className={`h-[38px] sm:h-[42px] px-3 sm:px-4 text-[10px] font-bold uppercase tracking-widest rounded-xl flex items-center justify-center shrink-0 ${
                        preventAdd 
                            ? 'bg-gray-100 dark:bg-zinc-800 text-gray-400 dark:text-zinc-500 cursor-not-allowed'
                            : (theme.id === 'amber' ? 'bg-[#382215] text-[#FAF7F2] hover:bg-[#25160D] shadow-sm' : 'bg-black text-white hover:bg-neutral-800 shadow-md')
                    }`}
                >
                    <span className="truncate whitespace-nowrap">{isOutOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
                </button>

                {/* Buy Now button */}
                <button 
                    onClick={handleBuyNow}
                    disabled={preventAdd}
                    className={`h-[38px] sm:h-[42px] px-3 sm:px-4 text-[10px] font-bold uppercase tracking-widest rounded-xl flex items-center justify-center gap-1.5 shrink-0 ${
                        preventAdd 
                            ? 'bg-gray-200 text-gray-400 cursor-not-allowed shadow-none' 
                            : (theme.id === 'amber' ? 'bg-[#A86F3D] text-white hover:bg-[#8C532B] shadow-[#A86F3D]/20' : 'bg-[#25D366] text-white hover:bg-[#128C7E] hover:shadow-lg shadow-green-500/10')
                    }`}
                >
                    <span className="truncate">Buy Now</span>
                </button>
            </div>
        </ProductPageInner>
        </div>
        </StoreCustomerProvider>
    );
}
