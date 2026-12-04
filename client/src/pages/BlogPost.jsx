import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import axios from 'axios';
import { ChevronLeft, Calendar, Share2, Facebook, Twitter, Linkedin, Link as LinkIcon, Loader2, User } from 'lucide-react';
import { motion } from 'framer-motion';
import { useUI } from '../context/UIContext';
import PublicLayout from '../components/landing/PublicLayout';
import 'react-quill-new/dist/quill.snow.css'; // Import quill styles for correct rendering of editor content
import DOMPurify from 'dompurify';
import { formatDate } from '../utils/dateFormat';
import { normalizeEditorHtml } from '../utils/richContent';

// The post title is the page's only <h1>, so headings written as H1 in the editor become H2.
// Pasted text often joins words with non-breaking spaces, which stopped long headings from
// wrapping and made the page scroll sideways on phones.
const articleHtml = (html) => normalizeEditorHtml(html)
    .replace(/<h1(\s[^>]*)?>/gi, '<h2$1>')
    .replace(/<\/h1\s*>/gi, '</h2>')
    .replace(/&nbsp;|\u00a0/g, ' ');

const BlogPost = () => {
    const { slug } = useParams();
    const { showToast } = useUI();
    const [blog, setBlog] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchBlog();
        // eslint-disable-next-line
    }, [slug]);

    const fetchBlog = async () => {
        try {
            // view=true increments the view counter
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/landing/blogs/${slug}?view=true`);
            const data = res.data;
            setBlog(data);
            setLoading(false);

            // Inject SEO Meta Tags dynamically
            document.title = data.metaTitle || data.title + " | Our Blog";
            
            // Helper to set or create meta tags
            const setMetaTag = (name, content, attribute = 'name') => {
                let element = document.querySelector(`meta[${attribute}="${name}"]`);
                if (!element) {
                    element = document.createElement('meta');
                    element.setAttribute(attribute, name);
                    document.head.appendChild(element);
                }
                element.setAttribute('content', content);
            };

            if (data.metaDescription) setMetaTag('description', data.metaDescription);
            if (data.keywords && data.keywords.length > 0) setMetaTag('keywords', data.keywords.join(', '));
            setMetaTag('robots', 'index, follow');

            // Canonical
            const blogUrl = `${window.location.origin}${window.location.pathname}`; // no ?utm_… in the canonical
            let canonEl = document.querySelector('link[rel="canonical"]');
            if (!canonEl) { canonEl = document.createElement('link'); canonEl.rel = 'canonical'; document.head.appendChild(canonEl); }
            canonEl.href = blogUrl;

            // Open Graph (Social Sharing — Facebook, WhatsApp, LinkedIn)
            setMetaTag('og:title', data.metaTitle || data.title, 'property');
            setMetaTag('og:description', data.metaDescription || data.excerpt || '', 'property');
            setMetaTag('og:image', data.coverImage || '', 'property');
            setMetaTag('og:type', 'article', 'property');
            setMetaTag('og:url', blogUrl, 'property');

            // Twitter Card
            setMetaTag('twitter:card', 'summary_large_image');
            setMetaTag('twitter:title', data.metaTitle || data.title);
            setMetaTag('twitter:description', data.metaDescription || data.excerpt || '');
            setMetaTag('twitter:image', data.coverImage || '');

            // JSON-LD: Article schema
            let ldEl = document.querySelector('script[type="application/ld+json"][data-blog-ld]');
            if (!ldEl) { ldEl = document.createElement('script'); ldEl.type = 'application/ld+json'; ldEl.setAttribute('data-blog-ld', 'true'); document.head.appendChild(ldEl); }
            ldEl.textContent = JSON.stringify({
                '@context': 'https://schema.org',
                '@type': 'BlogPosting',
                headline: data.metaTitle || data.title,
                description: data.metaDescription || data.excerpt || '',
                image: data.coverImage ? [data.coverImage] : [],
                url: blogUrl,
                datePublished: data.createdAt,
                dateModified: data.updatedAt,
                author: data.author?.name ? { '@type': 'Person', name: data.author.name } : { '@type': 'Organization', name: 'OneDash' },
                publisher: { '@type': 'Organization', name: 'OneDash', url: window.location.origin },
                keywords: data.keywords ? data.keywords.join(', ') : '',
            });

        } catch (err) {
            console.error('Failed to load blog', err);
            setLoading(false);
        }
    };

    const handleShare = async () => {
        if (navigator.share) {
            try {
                await navigator.share({
                    title: blog.title,
                    text: blog.metaDescription || blog.excerpt,
                    url: window.location.href,
                });
            } catch (err) {
                console.log('Share error', err);
            }
        } else {
            navigator.clipboard.writeText(window.location.href);
            showToast({ type: 'success', title: 'Copied', message: 'Link copied to clipboard!' });
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-[#F5F5F7] text-slate-900 flex items-center justify-center">
                <Loader2 className="w-12 h-12 animate-spin text-indigo-500" />
            </div>
        );
    }

    if (!blog) {
        return (
            <div className="min-h-screen bg-[#F5F5F7] text-slate-900 flex flex-col items-center justify-center p-4 md:p-6 text-center">
                <h1 className="text-4xl font-bold mb-4">Post Not Found</h1>
                <p className="text-slate-500 mb-8 max-w-md">The article you're looking for was either removed or doesn't exist.</p>
                <Link to="/blog" className="px-4 md:px-6 py-3 bg-black text-white rounded-full font-bold hover:scale-105 transition-transform">Return to Blog</Link>
            </div>
        );
    }

    return (
        <PublicLayout pageKey="blog" fullWidth={true}>
            <div className="bg-white text-slate-900 font-display selection:bg-indigo-500/30 selection:text-indigo-900">

            <article className="pt-32 pb-40">
                {/* Article Header */}
                <header className="max-w-4xl mx-auto px-4 md:px-6 text-center mb-16">
                    <Link to="/blog" className="inline-flex items-center gap-2 text-sm font-bold tracking-tight hover:text-indigo-600 transition-colors mb-12 bg-slate-100 px-5 min-h-11 rounded-full">
                        <ChevronLeft className="w-4 h-4" /> Back to Blog
                    </Link>
                    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap justify-center items-center gap-x-2 gap-y-1 text-indigo-600 font-bold uppercase tracking-wider text-[13px] mb-6">
                        <Calendar className="w-4 h-4" /> {formatDate(blog.createdAt)}
                        <span className="mx-2 text-slate-300">•</span>
                        <User className="w-4 h-4" /> {blog.author?.name || 'Admin'}
                        <span className="mx-2 text-slate-300">•</span>
                        {blog.views} Views
                    </motion.div>
                    <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="text-3xl md:text-4xl lg:text-5xl font-extrabold tracking-[-0.02em] leading-tight mb-6">
                        {blog.title}
                    </motion.h1>
                    {blog.excerpt && (
                        <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="text-lg md:text-xl text-slate-500 font-medium max-w-3xl mx-auto leading-relaxed">
                            {blog.excerpt}
                        </motion.p>
                    )}
                </header>

                {/* Hero Image */}
                {blog.coverImage && (
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3, duration: 0.7 }} className="w-full lg:w-[70%] mx-auto px-4 md:px-6 mb-16">
                        <div className="rounded-[2rem] overflow-hidden shadow-2xl relative bg-slate-100 flex items-center justify-center">
                            <img src={blog.coverImage} className="w-full h-auto max-h-[70vh] object-contain" alt={blog.title} />
                        </div>
                    </motion.div>
                )}

                {/* Rich Text Content */}
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} className="w-full lg:w-[70%] mx-auto px-4 md:px-6">
                    <style dangerouslySetInnerHTML={{__html: `
                        .blog-content-wrapper p:has(br:only-child) { min-height: 1.5rem; }
                        .blog-content-wrapper p:empty { min-height: 1.5rem; }
                        .blog-content-wrapper { overflow-wrap: anywhere; color-scheme: light; }
                        .blog-content-wrapper img, .blog-content-wrapper iframe, .blog-content-wrapper video { max-width: 100%; height: auto; }
                        .blog-content-wrapper table { width: 100%; font-size: 0.9em; }
                        .blog-content-wrapper table :is(th, td) { overflow-wrap: normal; word-break: normal; min-width: 6rem; vertical-align: top; }
                        @media (max-width: 639px) { .blog-content-wrapper table { display: block; max-width: 100%; overflow-x: auto; font-size: 0.8125em; line-height: 1.5; } }
                        .blog-content-wrapper table::-webkit-scrollbar { height: 6px; }
                        .blog-content-wrapper table::-webkit-scrollbar-track { background: transparent; }
                        .blog-content-wrapper table::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 3px; }
                        /* Reading sizes in px: the app's fluid root font (13-16px) is tuned for the dashboard */
                        .blog-content-wrapper.is-article { font-size: 17px; line-height: 1.75; }
                        @media (min-width: 1024px) { .blog-content-wrapper.is-article { font-size: 18px; } }
                        .blog-content-wrapper.is-article h2 { font-size: 1.5em; }
                        .blog-content-wrapper.is-article h3 { font-size: 1.25em; }
                        .blog-content-wrapper.is-article h4 { font-size: 1.1em; }
                    `}} />
                    <div 
                        className="blog-content-wrapper custom-page-content theme-colors is-article max-w-none"
                        dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(articleHtml(blog.content), { ADD_TAGS: ['iframe'], ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'scrolling'] }) }} 
                    />

                    {/* Tags */}
                    {blog.keywords && blog.keywords.length > 0 && (
                        <div className="mt-16 pt-8 border-t border-slate-200 flex flex-wrap gap-2">
                            <span className="font-bold text-sm text-slate-500 hidden md:block mt-1">Tags:</span>
                            {blog.keywords.map((kw, i) => (
                                <span key={i} className="px-4 py-1.5 bg-slate-100 text-slate-700 rounded-full text-sm font-bold tracking-wide">
                                    #{kw}
                                </span>
                            ))}
                        </div>
                    )}

                    {/* Share Bottom */}
                    <div className="md:sticky md:bottom-6 z-10 mt-10 p-4 bg-white/90 backdrop-blur-md border border-slate-200 rounded-2xl shadow-xl flex items-center gap-4 flex-wrap w-fit">
                        <span className="font-bold text-slate-900">Share this article:</span>
                        <a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(blog.title)}&url=${encodeURIComponent(window.location.href)}`} target="_blank" rel="noreferrer" className="w-10 h-10 rounded-full bg-blue-50 text-blue-500 flex items-center justify-center hover:scale-110 transition-transform">
                            <Twitter className="w-4 h-4 fill-current" />
                        </a>
                        <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(window.location.href)}`} target="_blank" rel="noreferrer" className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center hover:scale-110 transition-transform">
                            <Facebook className="w-4 h-4 fill-current" />
                        </a>
                        <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(window.location.href)}`} target="_blank" rel="noreferrer" className="w-10 h-10 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center hover:scale-110 transition-transform">
                            <Linkedin className="w-4 h-4 fill-current" />
                        </a>
                        <button onClick={handleShare} className="w-10 h-10 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center hover:scale-110 transition-transform">
                            <LinkIcon className="w-4 h-4" />
                        </button>
                    </div>
                </motion.div>
            </article>

            {/* Read Next Section Placeholder */}
            <div className="bg-[#F5F5F7] py-24 border-t border-slate-200">
                <div className="max-w-5xl mx-auto px-4 md:px-6 text-center">
                    <h2 className="text-3xl font-extrabold mb-8">Want to read more?</h2>
                    <Link to="/blog" className="px-4 md:px-8 py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full font-bold text-lg shadow-xl shadow-indigo-500/30 transition-all">View All Articles</Link>
                </div>
            </div>
            </div>
        </PublicLayout>
    );
};

export default BlogPost;
