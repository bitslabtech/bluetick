import React, { useState, useEffect, useContext } from 'react';
import { Link, useLocation } from 'react-router-dom';
import axios from 'axios';
import { Twitter, Facebook, Linkedin, Instagram, MessageSquare, Loader2 } from 'lucide-react';
import DOMPurify from 'dompurify';
import PublicHeader from './PublicHeader';
import { normalizeEditorHtml } from '../../utils/richContent';
import FloatingChatbot from './FloatingChatbot';
import { PUBLIC_PAGES, SITE_URL } from '../../seo/publicPages';
import { PrerenderContext } from '../../seo/PrerenderContext';

const PublicLayout = ({ children, title, pageKey, fullWidth = false }) => {
    const [config, setConfig] = useState(null);
    const [publicSettings, setPublicSettings] = useState(null);
    const [loading, setLoading] = useState(true);
    const location = useLocation();
    const prerendering = useContext(PrerenderContext);

    useEffect(() => {
        const fetchConfig = async () => {
            try {
                const [landingRes, settingsRes] = await Promise.all([
                    axios.get(`${import.meta.env.VITE_API_URL}/api/landing`),
                    axios.get(`${import.meta.env.VITE_API_URL}/api/settings/public`)
                ]);
                setConfig(landingRes.data);
                setPublicSettings(settingsRes.data);
                if (title) document.title = `${title} - ${settingsRes.data.appName || landingRes.data.brand?.name || 'Platform'}`;
            } catch (err) {
                console.error("Failed to load landing config", err);
            } finally {
                setLoading(false);
            }
        };
        fetchConfig();
    }, [title]);

    // Scroll to top on route change
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [location.pathname]);

    // Keep description / canonical / robots in step with the page when moving around inside the app.
    // The first load already has them in the HTML (see src/seo/publicPages.js).
    useEffect(() => {
        const page = PUBLIC_PAGES[location.pathname.replace(/\/+$/, '')];
        if (!page) return;
        const setTag = (selector, create, attr, value) => {
            let el = document.head.querySelector(selector);
            if (!el) { el = create(); document.head.appendChild(el); }
            el.setAttribute(attr, value);
        };
        const meta = (name) => () => { const m = document.createElement('meta'); m.setAttribute('name', name); return m; };
        setTag('meta[name="description"]', meta('description'), 'content', page.description);
        setTag('meta[name="robots"]', meta('robots'), 'content', page.robots || 'index, follow');
        setTag('link[rel="canonical"]', () => { const l = document.createElement('link'); l.rel = 'canonical'; return l; }, 'href', `${SITE_URL}${location.pathname.replace(/\/+$/, '')}`);
    }, [location.pathname]);

    // Build-time copy (src/seo/prerender.jsx): just the page's own text; the build adds header and footer links
    if (prerendering) {
        return (
            <main className={fullWidth ? 'w-full' : 'pt-32 pb-16 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full'}>
                {title && !fullWidth && <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-slate-900 mb-10 text-center">{title}</h1>}
                <div className={fullWidth ? 'w-full' : 'custom-page-content'}>{children}</div>
            </main>
        );
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-[#F5F5F7] text-slate-900 flex items-center justify-center">
                <Loader2 className="w-12 h-12 animate-spin text-indigo-500" />
            </div>
        );
    }

    if (!config) return <div className="text-center p-4 md:p-20 text-red-500">Failed to load configuration.</div>;

    return (
        <div className="min-h-screen flex flex-col bg-[#F5F5F7] text-slate-900 font-display selection:bg-indigo-500/30 selection:text-indigo-900">
            {/* Global Header */}
            <PublicHeader />

            {/* Main Content */}
            <main className={`flex-1 ${fullWidth ? 'w-full' : 'pt-32 pb-16 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full'}`}>
                {title && !fullWidth && (
                    <header className="mb-10 text-center">
                        <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-slate-900 mb-5">{title}</h1>
                        <div className="w-16 h-1.5 bg-indigo-600 mx-auto rounded-full opacity-80"></div>
                    </header>
                )}
                {/* custom-page-content (index.css) styles headings, lists, links and tables the way the page editor shows them */}
                <div className={fullWidth ? 'w-full' : 'custom-page-content bg-white rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-200/60 p-6 sm:p-10 md:p-14 max-w-none overflow-hidden break-words'}>
                    {(() => {
                        const content = pageKey ? config.publicPages?.[pageKey] : null;
                        const hasRealContent = content && typeof content === 'string' && content.replace(/<[^>]*>?/gm, '').trim().length > 0;
                        
                        if (hasRealContent) {
                            return <div className="max-w-full overflow-x-auto" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(normalizeEditorHtml(content), { ADD_ATTR: ['class', 'style', 'target', 'allow', 'allowfullscreen', 'frameborder', 'scrolling', 'href', 'src', 'alt', 'title'], ADD_TAGS: ['iframe', 'style', 'script'] }) }} />;
                        }
                        return children;
                    })()}
                </div>
            </main>

            {/* Dynamic Footer */}
            <footer className="pt-20 pb-10 border-t border-slate-200 bg-slate-50 transition-colors mt-auto">
                <div className="max-w-7xl mx-auto px-4 md:px-6">
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-10 mb-16">
                        <div className="col-span-2 lg:col-span-2 space-y-6">
                            <div className="flex items-center gap-3 font-extrabold text-2xl tracking-tight text-slate-900">
                                {(publicSettings?.logoUrl || config.brand?.logo) ? (
                                    <img src={publicSettings?.logoUrl || config.brand.logo} alt={publicSettings?.appName || "Logo"} className="h-10 object-contain" />
                                ) : (
                                    <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center shadow-md">
                                        <MessageSquare className="w-5 h-5 text-white" />
                                    </div>
                                )}
                            </div>

                            <div className="flex gap-4">
                                {[
                                    { id: 'twitter', icon: Twitter },
                                    { id: 'facebook', icon: Facebook },
                                    { id: 'linkedin', icon: Linkedin },
                                    { id: 'instagram', icon: Instagram }
                                ].map(({ id, icon: Icon }) => { // eslint-disable-line no-unused-vars
                                    const url = config.seo?.socialLinks?.[id];
                                    if (!url) return null;
                                    return (
                                        <a key={id} href={url} target="_blank" rel="noopener noreferrer" className="w-10 h-10 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 hover:bg-indigo-600 hover:text-white transition-colors">
                                            <Icon className="w-4 h-4" />
                                        </a>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Render Dynamic Footer Columns */}
                        {config.footer?.columns && Array.isArray(config.footer.columns) ? (
                            config.footer.columns.map((col, idx) => (
                                <div key={idx}>
                                    <h4 className="font-bold text-slate-900 mb-6 uppercase tracking-widest text-sm">{col.heading}</h4>
                                    <ul className="space-y-4 text-slate-600 font-medium">
                                        {col.links && col.links.map((link, lIdx) => {
                                            const isExternal = link.href.startsWith('http');
                                            const isAnchor = link.href.startsWith('#');
                                            
                                            // Handle anchor links specially on separate pages
                                            let href = link.href;
                                            if (isAnchor && location.pathname !== '/') {
                                                href = `/${link.href}`;
                                            }

                                            if (isExternal) {
                                                return <li key={lIdx}><a href={href} target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 transition-colors">{link.label}</a></li>;
                                            } else if (isAnchor && location.pathname === '/') {
                                                return <li key={lIdx}><a href={href} className="hover:text-indigo-600 transition-colors">{link.label}</a></li>;
                                            } else {
                                                return <li key={lIdx}><Link to={href} className="hover:text-indigo-600 transition-colors">{link.label}</Link></li>;
                                            }
                                        })}
                                    </ul>
                                </div>
                            ))
                        ) : (
                           // Fallback to static columns if footer config is missing completely
                            <>
                                <div>
                                    <h4 className="font-bold text-slate-900 mb-6 uppercase tracking-widest text-sm">Product</h4>
                                    <ul className="space-y-4 text-slate-600 font-medium">
                                        <li><Link to="/#capabilities-section" className="hover:text-indigo-600 transition-colors">Features</Link></li>
                                        <li><Link to="/#pricing" className="hover:text-indigo-600 transition-colors">Pricing</Link></li>
                                        <li><Link to="/blog" className="hover:text-indigo-600 transition-colors">Blog</Link></li>
                                        <li><Link to="/faq" className="hover:text-indigo-600 transition-colors">FAQ</Link></li>
                                    </ul>
                                </div>
                                <div>
                                    <h4 className="font-bold text-slate-900 mb-6 uppercase tracking-widest text-sm">Company</h4>
                                    <ul className="space-y-4 text-slate-600 font-medium">
                                        <li><Link to="/about" className="hover:text-indigo-600 transition-colors">About Us</Link></li>
                                        <li><Link to="/partner" className="hover:text-indigo-600 transition-colors">Partner with Us</Link></li>
                                        <li><Link to="/contact" className="hover:text-indigo-600 transition-colors">Contact Support</Link></li>
                                    </ul>
                                </div>
                                <div>
                                    <h4 className="font-bold text-slate-900 mb-6 uppercase tracking-widest text-sm">Legal</h4>
                                    <ul className="space-y-4 text-slate-600 font-medium">
                                        <li><Link to="/privacy" className="hover:text-indigo-600 transition-colors">Privacy Policy</Link></li>
                                        <li><Link to="/terms" className="hover:text-indigo-600 transition-colors">Terms of Service</Link></li>
                                        <li><Link to="/refund-policy" className="hover:text-indigo-600 transition-colors">Refund Policy</Link></li>
                                    </ul>
                                </div>
                            </>
                        )}
                    </div>

                    <div className="pt-8 border-t border-slate-200 flex flex-col md:flex-row items-center justify-between gap-4 text-sm font-medium text-slate-500">
                        <div>
                            {config.footer?.bottomBarLeft
                                ? config.footer.bottomBarLeft.replace(/\{year\}/ig, new Date().getFullYear()).replace(/\{brand\}/ig, publicSettings?.appName || config.brand?.name || 'OneDash').replace(config.brand?.name || 'OneDash', publicSettings?.appName || config.brand?.name || 'OneDash')
                                : `© ${new Date().getFullYear()} ${publicSettings?.appName || config.brand?.name || 'OneDash'}. All rights reserved.`
                            }
                        </div>
                        <div className="flex gap-4">
                            {config.footer?.bottomBarRight ? (
                                config.footer.bottomBarRight.split(/•|\|/).map((part, i) => (
                                    <React.Fragment key={i}>
                                        {i > 0 && <span>•</span>}
                                        <span>{part.trim()}</span>
                                    </React.Fragment>
                                ))
                            ) : (
                                <>
                                    <span>Built for Scale</span>
                                    <span>•</span>
                                    <span>99.9% Uptime</span>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </footer>
            {/* Global Chatbot */}
            <FloatingChatbot config={config} />
        </div>
    );
};

export default PublicLayout;
