import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { ArrowRight, Check, ChevronDown, Loader2 } from 'lucide-react';
import PublicLayout from '../components/landing/PublicLayout';
import NotFound404 from './NotFound404';
import { FEATURE_ICONS, ACCENTS, PILLAR_SLUG, featurePath } from '../components/features/featureTheme';
import { SITE_URL } from '../seo/publicPages';

// Content comes from Superadmin → Landing page → Feature Pages.
// The crawler copy of the same text is built in server/routes/seoRender.js (featureBody).

const Icon = ({ name, className }) => {
    const Glyph = FEATURE_ICONS[name] || FEATURE_ICONS.Zap;
    return <Glyph aria-hidden="true" className={className} />;
};

const Heading = ({ children, intro }) => (
    <div className="text-center max-w-2xl mx-auto mb-12">
        <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-slate-900">{children}</h2>
        {intro && <p className="mt-3 text-lg">{intro}</p>}
    </div>
);

const CtaButton = ({ accent, children, className = '' }) => (
    <Link to="/register" className={`min-h-[48px] inline-flex items-center justify-center gap-2 px-7 rounded-full text-white font-bold shadow-lg transition-colors ${accent.button} ${className}`}>
        {children} <ArrowRight aria-hidden="true" className="w-4 h-4" />
    </Link>
);

function FeatureView({ page, related }) {
    const accent = ACCENTS[page.accent] || ACCENTS.indigo;
    const cta = page.ctaText || 'Start Free Trial';

    return (
        <div className="text-slate-600">
            {page.status !== 'published' && (
                <p className="fixed bottom-4 left-4 z-40 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 px-4 py-2 text-sm font-bold shadow">
                    Draft preview: only you can see this page
                </p>
            )}

            {/* Hero */}
            <section className={`relative overflow-hidden bg-gradient-to-b ${accent.glow} pt-32 pb-16 px-4 sm:px-6`}>
                <div className={`max-w-6xl mx-auto ${page.heroImage ? 'grid lg:grid-cols-2 gap-12 items-center' : 'text-center'}`}>
                    <div className={page.heroImage ? 'text-center lg:text-left' : 'max-w-3xl mx-auto'}>
                        <p className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold ${accent.soft}`}>
                            <Icon name={page.icon} className="w-4 h-4" /> {page.eyebrow || page.menuLabel}
                        </p>
                        <h1 className="mt-5 text-4xl md:text-6xl font-extrabold tracking-tight leading-[1.08] text-slate-900">{page.title}</h1>
                        {page.subtitle && <p className="mt-5 text-lg md:text-xl leading-relaxed">{page.subtitle}</p>}
                        <div className={`mt-8 flex flex-wrap gap-3 justify-center ${page.heroImage ? 'lg:justify-start' : ''}`}>
                            <CtaButton accent={accent}>{cta}</CtaButton>
                            <Link to="/pricing" className="min-h-[48px] inline-flex items-center justify-center px-7 rounded-full border border-slate-300 bg-white font-bold text-slate-900 hover:border-slate-400">
                                See pricing
                            </Link>
                        </div>
                    </div>
                    {page.heroImage && (
                        <img src={page.heroImage} alt={page.title} className="w-full max-h-[480px] object-contain rounded-3xl" />
                    )}
                </div>
            </section>

            {page.highlights?.length > 0 && (
                <section aria-label="What you get" className="px-4 sm:px-6 py-12">
                    <div className="max-w-6xl mx-auto flex flex-wrap justify-center gap-5">
                        {page.highlights.map((h, i) => (
                            <div key={i} className="w-full sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.834rem)] rounded-3xl bg-white border border-slate-200 p-6 hover:shadow-xl hover:-translate-y-0.5 transition-all">
                                <span className={`inline-flex w-12 h-12 items-center justify-center rounded-2xl ${accent.soft}`}>
                                    <Icon name={h.icon || page.icon} className="w-6 h-6" />
                                </span>
                                <h3 className="mt-4 text-lg font-bold text-slate-900">{h.title}</h3>
                                {h.desc && <p className="mt-2 leading-relaxed">{h.desc}</p>}
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* Alternating detail rows */}
            {page.sections?.map((sec, i) => {
                const bullets = String(sec.bullets || '').split('\n').map(x => x.trim()).filter(Boolean);
                const visual = sec.image || bullets.length > 0;
                return (
                    <section key={i} className={`px-4 sm:px-6 py-14 ${i % 2 === 0 ? 'bg-white' : ''}`}>
                        <div className={`max-w-6xl mx-auto ${visual ? 'grid lg:grid-cols-2 gap-10 lg:gap-16 items-center' : 'max-w-3xl text-center'}`}>
                            <div className={i % 2 === 1 && visual ? 'lg:order-2' : ''}>
                                <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900">{sec.title}</h2>
                                {sec.body && <p className="mt-4 text-lg leading-relaxed whitespace-pre-line">{sec.body}</p>}
                                {sec.image && bullets.length > 0 && (
                                    <ul className="mt-6 space-y-3">
                                        {bullets.map((b, n) => <li key={n} className="flex gap-3"><Check aria-hidden="true" className={`w-5 h-5 mt-0.5 shrink-0 ${accent.text}`} /><span>{b}</span></li>)}
                                    </ul>
                                )}
                            </div>
                            {sec.image ? (
                                <img src={sec.image} alt={sec.title} loading="lazy" className="w-full rounded-3xl border border-slate-200 shadow-lg" />
                            ) : bullets.length > 0 && (
                                <ul className="space-y-3">
                                    {bullets.map((b, n) => (
                                        <li key={n} className="flex gap-3 rounded-2xl bg-[#F5F5F7] border border-slate-200 p-4">
                                            <Check aria-hidden="true" className={`w-5 h-5 mt-0.5 shrink-0 ${accent.text}`} />
                                            <span className="font-medium text-slate-800">{b}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </section>
                );
            })}

            {page.steps?.length > 0 && (
                <section className="px-4 sm:px-6 py-16">
                    <Heading>How it works</Heading>
                    <ol className="max-w-3xl mx-auto">
                        {page.steps.map((s, i) => (
                            <li key={i} className="relative flex gap-5 pb-8 last:pb-0">
                                {i < page.steps.length - 1 && <span aria-hidden="true" className="absolute left-5 top-10 bottom-0 w-px bg-slate-300" />}
                                <span className={`relative shrink-0 w-10 h-10 rounded-full text-white font-extrabold flex items-center justify-center ${accent.swatch}`}>{i + 1}</span>
                                <div>
                                    <h3 className="text-lg font-bold text-slate-900 pt-1.5">{s.title}</h3>
                                    {s.desc && <p className="mt-1 leading-relaxed">{s.desc}</p>}
                                </div>
                            </li>
                        ))}
                    </ol>
                </section>
            )}

            {page.useCases?.length > 0 && (
                <section className="px-4 sm:px-6 py-16 bg-white">
                    <Heading>Who it is for</Heading>
                    <div className="max-w-6xl mx-auto flex flex-wrap justify-center gap-5">
                        {page.useCases.map((u, i) => (
                            <div key={i} className="w-full sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.834rem)] rounded-2xl bg-[#F5F5F7] p-6">
                                <h3 className={`font-bold text-lg ${accent.text}`}>{u.title}</h3>
                                {u.desc && <p className="mt-2">{u.desc}</p>}
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {page.faqs?.length > 0 && (
                <section className="px-4 sm:px-6 py-16">
                    <Heading>Frequently asked questions</Heading>
                    <div className="max-w-3xl mx-auto space-y-3">
                        {page.faqs.map((f, i) => (
                            <details key={i} className="group rounded-2xl bg-white border border-slate-200 px-5">
                                <summary className="flex justify-between items-center gap-4 py-4 min-h-[44px] cursor-pointer list-none font-bold text-slate-900 [&::-webkit-details-marker]:hidden">
                                    {f.question}
                                    <ChevronDown aria-hidden="true" className="w-5 h-5 shrink-0 transition-transform group-open:rotate-180" />
                                </summary>
                                <p className="pb-5 leading-relaxed whitespace-pre-line">{f.answer}</p>
                            </details>
                        ))}
                    </div>
                </section>
            )}

            {related.length > 0 && (
                <section className="px-4 sm:px-6 py-16 bg-white">
                    <Heading>Explore more</Heading>
                    <div className="max-w-6xl mx-auto flex flex-wrap justify-center gap-4">
                        {related.map(r => {
                            const other = ACCENTS[r.accent] || ACCENTS.indigo;
                            return (
                                <Link key={r.slug} to={r.path} className="w-full sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.667rem)] flex gap-4 rounded-2xl border border-slate-200 p-5 hover:shadow-lg transition-shadow">
                                    <span className={`shrink-0 w-11 h-11 rounded-xl inline-flex items-center justify-center ${other.soft}`}><Icon name={r.icon} className="w-5 h-5" /></span>
                                    <span className="min-w-0">
                                        <span className="block font-bold text-slate-900">{r.label}</span>
                                        <span className="text-sm line-clamp-2">{r.subtitle}</span>
                                    </span>
                                </Link>
                            );
                        })}
                    </div>
                </section>
            )}

            <section className="px-4 sm:px-6 py-16">
                <div className={`max-w-5xl mx-auto rounded-[2rem] bg-gradient-to-br ${accent.band} text-white text-center px-6 py-14`}>
                    <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight">{page.ctaTitle || 'Ready to try it?'}</h2>
                    {page.ctaSubtitle && <p className="mt-3 text-lg text-white/90">{page.ctaSubtitle}</p>}
                    <Link to="/register" className="mt-8 min-h-[48px] inline-flex items-center justify-center gap-2 px-8 rounded-full bg-white text-slate-900 font-bold">
                        {cta} <ArrowRight aria-hidden="true" className="w-4 h-4" />
                    </Link>
                </div>
            </section>
        </div>
    );
}

export default function FeaturePage({ pillar = false }) {
    const params = useParams();
    const slug = pillar ? PILLAR_SLUG : params.slug;
    // The result remembers its slug, so following an "Explore more" link shows the spinner again
    const [result, setResult] = useState({ slug: null, data: null });

    useEffect(() => {
        let cancelled = false;
        axios.get(`${import.meta.env.VITE_API_URL}/api/landing/feature-page/${encodeURIComponent(slug)}`)
            .then(res => { if (!cancelled) setResult({ slug, data: res.data }); })
            .catch(() => { if (!cancelled) setResult({ slug, data: null }); });
        return () => { cancelled = true; };
    }, [slug]);

    const page = result.slug === slug ? result.data?.page : null;

    useEffect(() => {
        if (!page) return;
        const setTag = (selector, tag, attrs) => {
            let el = document.head.querySelector(selector);
            if (!el) { el = document.createElement(tag); document.head.appendChild(el); }
            Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
        };
        setTag('meta[name="description"]', 'meta', { name: 'description', content: page.seoDescription || page.subtitle });
        setTag('meta[name="robots"]', 'meta', { name: 'robots', content: page.status === 'published' ? 'index, follow' : 'noindex' });
        setTag('link[rel="canonical"]', 'link', { rel: 'canonical', href: `${SITE_URL}${featurePath(page.slug)}` });
    }, [page]);

    if (result.slug !== slug) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            </div>
        );
    }
    // The pillar lives only at the top level
    if (!page || (!pillar && slug === PILLAR_SLUG)) return <NotFound404 />;

    return (
        <PublicLayout key={slug} title={page.seoTitle || page.title} fullWidth>
            <FeatureView page={page} related={result.data.related || []} />
        </PublicLayout>
    );
}
