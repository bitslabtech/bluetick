// Readable HTML for the public website, for search engines and AI crawlers.
//
// The website is a React app: without JavaScript every page is an empty <div id="root">. nginx
// (client/nginx.conf) fills that div while serving the page, using server-side includes that call:
//   GET /api/seo-render/body?path=/faq        → the page's main content as plain HTML
//   GET /api/seo-render/head?path=/blog/x     → title, canonical, Open Graph and JSON-LD for pages
//                                               whose tags depend on the database (blog posts, /p/ pages)
// An empty reply (204) tells nginx to use the copy written at build time instead
// (client/vite.config.js), e.g. the built-in About text when Superadmin has not replaced it.
//
// The text is the same text the React page shows, from the same settings, so visitors and
// crawlers get the same page. React replaces it as soon as the app starts.

const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const LandingPage = require('../models/LandingPage');
const Blog = require('../models/Blog');
const Plan = require('../models/Plan');
const SystemConfig = require('../models/SystemConfig');
const User = require('../models/User');
const cacheManager = require('../utils/cacheManager');
const { PILLAR_SLUG, pathFor, publishedPages, summary } = require('../utils/featurePages');

const SITE_URL = (process.env.FRONTEND_URL && !process.env.FRONTEND_URL.includes('localhost')
    ? process.env.FRONTEND_URL
    : 'https://onedash.cloud').replace(/\/+$/, '');

const _settingsCache = cacheManager.createSimpleCache('seo_render_landing', 60_000);
const _plansCache = cacheManager.createSimpleCache('seo_render_plans', 300_000);

const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const textOf = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const hasText = (html) => typeof html === 'string' && textOf(html).length > 0;
const clip = (s, n) => { const t = String(s || '').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
// JSON inside <script>: stop "</script>" in user text from ending the tag
const jsonLd = (obj) => `<script type="application/ld+json" data-blog-ld="true">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

// Editor HTML written by Superadmin. Trusted authors, but it ends up in our own page, so remove
// anything that can run code, and the things that break SEO (a second <h1>, layout-breaking spaces).
function cleanHtml(html) {
    return String(html || '')
        .replace(/<(script|style|noscript|template|object|embed|form)\b[\s\S]*?<\/\1\s*>/gi, '')
        .replace(/<(script|style|link|meta|base|input|button|textarea|select)\b[^>]*>/gi, '')
        .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/(href|src)\s*=\s*("|')\s*(javascript|vbscript|data):[^"']*\2/gi, '$1="#"')
        .replace(/<h1(\s[^>]*)?>/gi, '<h2$1>').replace(/<\/h1\s*>/gi, '</h2>')
        .replace(/&nbsp;/g, ' ');
}

async function getSettings() {
    const cached = _settingsCache.get();
    if (cached) return cached;
    const row = await LandingPage.getSettings();
    const settings = row && typeof row.toJSON === 'function' ? row.toJSON() : row;
    _settingsCache.set(settings);
    return settings;
}

async function getPlans() {
    const cached = _plansCache.get();
    if (cached) return cached;
    const plans = await Plan.findAll({
        where: {
            isPublic: true,
            isActive: true,
            name: { [Op.notIn]: require('../utils/planRules').INTERNAL_PLAN_NAMES },
        },
        attributes: ['name', 'description', 'price', 'monthlyPrice', 'halfYearlyPrice', 'yearlyPrice', 'currency', 'interval', 'trialDays',
            'taxEnabled', 'taxText', 'messageLimit', 'contactLimit', 'templateLimit', 'teamMemberLimit'],
        order: [['price', 'ASC']],
    });
    const list = plans.map(p => p.toJSON());
    _plansCache.set(list);
    return list;
}

const section = (heading, inner) => inner ? `<section class="mx-auto max-w-5xl px-4 py-8"><h2 class="mb-4 text-2xl font-bold text-slate-900">${esc(heading)}</h2>${inner}</section>` : '';
const list = (items) => items.length ? `<ul class="space-y-3">${items.join('')}</ul>` : '';
const item = (title, desc) => `<li><strong class="text-slate-900">${esc(String(title || '').replace(/\s*\n\s*/g, ' '))}</strong>${desc ? `<p class="text-slate-600">${esc(desc)}</p>` : ''}</li>`;
const pageWrap = (title, inner) => `<article class="mx-auto max-w-4xl px-4 pt-28 pb-12"><h1 class="mb-6 text-4xl font-extrabold text-slate-900">${esc(title)}</h1><div class="custom-page-content">${inner}</div></article>`;

function moneyText(plan) {
    const amount = Number(plan.monthlyPrice || plan.price || 0);
    if (!amount) return 'Free';
    const symbol = { INR: '₹', USD: '$', EUR: '€', GBP: '£' }[String(plan.currency || 'INR').toUpperCase()] || `${plan.currency} `;
    const per = plan.monthlyPrice ? 'month' : ({ month: 'month', year: 'year', 'half-year': '6 months', lifetime: 'one-time' }[plan.interval] || 'month');
    return per === 'one-time' ? `${symbol}${amount.toLocaleString('en-IN')} one-time` : `${symbol}${amount.toLocaleString('en-IN')} per ${per}`;
}

// Same facts as client/src/pages/Pricing.jsx
function pricingBody(plans, rates) {
    const money = (p, n) => `${{ INR: '₹', USD: '$', EUR: '€', GBP: '£' }[p.currency] || `${p.currency || 'INR'} `}${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
    const count = (n) => (n === -1 ? 'Unlimited' : Number(n || 0).toLocaleString('en-IN'));
    const cards = plans.map(p => {
        const prices = [[p.monthlyPrice, 'month'], [p.halfYearlyPrice, '6 months'], [p.yearlyPrice, 'year']]
            .filter(([n]) => Number(n) > 0).map(([n, per]) => `${money(p, n)} per ${per}`);
        return `<section class="py-4"><h2 class="text-2xl font-bold text-slate-900">${esc(p.name)}</h2>
${p.description ? `<p class="text-slate-600">${esc(p.description)}</p>` : ''}
<p class="font-semibold">${esc(prices.join(', ') || moneyText(p))}${p.taxEnabled && p.taxText ? ` (${esc(p.taxText)})` : ''}</p>
<ul class="list-disc pl-5"><li>Messages per month: ${count(p.messageLimit)}</li><li>Contacts: ${count(p.contactLimit)}</li><li>Message templates: ${count(p.templateLimit)}</li><li>Team members: ${count(p.teamMemberLimit)}</li></ul>
${p.trialDays > 0 ? `<p>${p.trialDays}-day free trial.</p>` : ''}</section>`;
    });
    const r = rates?.rates;
    const price = (v) => (Number.isNaN(Number(v)) ? String(v) : `${rates.symbol || '₹'}${v}`);
    const meta = r ? `<section class="py-4"><h2 class="text-2xl font-bold text-slate-900">Meta message charges (${esc(rates.country)})</h2>
<p>Meta bills these per-message charges to you directly; they are not part of the OneDash plan price. They vary by the recipient's country.</p>
<ul class="list-disc pl-5">${[['Marketing', r.marketing], ['Utility', r.utility], ['Authentication', r.authentication], ['Service', r.service]]
        .map(([label, v]) => `<li>${label}: ${esc(price(v))}</li>`).join('')}</ul></section>` : '';
    return `<section class="mx-auto max-w-5xl px-4 pt-28 pb-12"><h1 class="mb-4 text-4xl font-extrabold text-slate-900">WhatsApp Business API pricing</h1>
<p class="mb-6 text-lg text-slate-600">Pick a OneDash plan for the software. Meta charges separately for the template messages you send.</p>
${cards.join('\n')}${meta}
<p class="mt-6"><a class="font-bold text-indigo-600" href="/register">Start your free trial</a> or <a class="font-bold text-indigo-600" href="/contact">contact us</a>.</p></section>`;
}

async function getMetaRates() {
    const config = await SystemConfig.getCachedConfig();
    return config?.settings?.metaRatesCache || null;
}

async function homeBody(s) {
    const hero = s.hero || {};
    const brand = s.brand?.name || 'OneDash';
    const title = hero.title || 'Bring Your Entire Business Online. Intelligently Automated.';
    const parts = [];
    parts.push(`<section class="mx-auto max-w-5xl px-4 pt-28 pb-8 text-center">
<p class="text-sm font-semibold text-slate-700">All-in-One WhatsApp Commerce &amp; Growth Engine</p>
<h1 class="mt-4 text-4xl font-extrabold text-slate-900">${esc(title.replace(/\s*\n\s*/g, ' '))}</h1>
${hero.subtitle ? `<p class="mt-4 text-lg text-slate-600">${esc(hero.subtitle)}</p>` : ''}
<p class="mt-6"><a class="font-bold text-indigo-600" href="${esc(hero.ctaLink && hero.ctaLink.startsWith('/') ? hero.ctaLink : '/register')}">${esc(hero.ctaText || 'Start Free Trial')}</a></p>
</section>`);

    const caps = s.capabilities || {};
    const capCards = (caps.cards || []).filter(c => c && c.title);
    if (capCards.length) {
        parts.push(section(caps.title || 'Capabilities',
            (caps.subtitle ? `<p class="mb-4 text-slate-600">${esc(caps.subtitle)}</p>` : '') +
            list(capCards.map(c => item(c.tag ? `${c.tag}: ${c.title}` : c.title, c.desc)))));
    }

    const adv = s.advancedFeatures || {};
    const advList = (adv.features || []).filter(f => f && f.title);
    if (advList.length) {
        parts.push(section(adv.title || 'Features',
            (adv.subtitle ? `<p class="mb-4 text-slate-600">${esc(adv.subtitle)}</p>` : '') +
            list(advList.map(f => item(f.title, f.desc)))));
    }

    const steps = (s.steps || []).filter(x => x && x.title);
    if (steps.length) parts.push(section('How it works', `<ol class="space-y-3">${steps.map(x => item(x.title, x.description)).join('')}</ol>`));

    const ind = s.industries || {};
    const indItems = (ind.items || []).filter(x => x && x.title);
    if (indItems.length) {
        parts.push(section(ind.title || 'Built for every industry',
            (ind.subtitle ? `<p class="mb-4 text-slate-600">${esc(ind.subtitle)}</p>` : '') +
            list(indItems.map(x => item(x.title, x.desc)))));
    }

    try {
        const plans = await getPlans();
        if (plans.length) {
            parts.push(section('Simple, transparent pricing', list(plans.map(p => item(
                `${p.name}: ${moneyText(p)}`,
                [p.description, p.trialDays > 0 ? `${p.trialDays}-day free trial.` : ''].filter(Boolean).join(' ')
            )))));
        }
    } catch (e) { /* pricing is optional for this summary */ }

    const faqs = (s.faqs || []).filter(f => f && f.question && f.answer);
    if (faqs.length) parts.push(section('Frequently asked questions', faqHtml(faqs)));

    if (s.cta?.title) {
        parts.push(`<section class="mx-auto max-w-5xl px-4 py-8 text-center"><h2 class="text-2xl font-bold text-slate-900">${esc(s.cta.title)}</h2>${s.cta.subtitle ? `<p class="text-slate-600">${esc(s.cta.subtitle)}</p>` : ''}<p class="mt-4"><a class="font-bold text-indigo-600" href="/register">${esc(s.cta.buttonText || `Try ${brand} free`)}</a></p></section>`);
    }
    return parts.join('\n');
}

function faqHtml(faqs) {
    return `<div class="space-y-4">${faqs.map(f =>
        `<div><h3 class="font-bold text-slate-900">${esc(f.question)}</h3><p class="whitespace-pre-line text-slate-600">${esc(f.answer)}</p></div>`
    ).join('')}</div>`;
}

function contactBody(s) {
    const info = s.contactInfo || {};
    const rows = [];
    const emails = [info.email, info.supportEmail].filter(Boolean);
    if (emails.length) rows.push(`<h3 class="font-bold">Email Us</h3><p>${emails.map(e => `<a href="mailto:${esc(e)}">${esc(e)}</a>`).join('<br>')}</p>`);
    if (info.phone) rows.push(`<h3 class="font-bold">Call Us</h3><p><a href="tel:${esc(String(info.phone).replace(/[^\d+]/g, ''))}">${esc(info.phone)}</a></p>`);
    const address = [info.addressLine1, info.addressLine2].filter(Boolean);
    if (address.length) rows.push(`<h3 class="font-bold">Visit Us</h3><p>${address.map(esc).join('<br>')}</p>`);
    return pageWrap('Contact Us',
        `<p class="mb-8 text-lg text-slate-600">Have a question, feedback, or need support? Our team is always here to help you get the most out of our platform.</p>
<h2 class="mb-4 text-xl font-bold">Get in Touch</h2>${rows.join('\n')}`);
}

async function blogListBody() {
    const posts = await Blog.findAll({
        where: { isPublished: true },
        attributes: ['title', 'slug', 'excerpt', 'createdAt'],
        order: [['createdAt', 'DESC']],
        limit: 100,
    });
    const items = posts.map(p => `<li class="py-3"><h2 class="text-xl font-bold"><a href="/blog/${esc(encodeURIComponent(p.slug))}">${esc(p.title)}</a></h2>
<p class="text-sm text-slate-500"><time datetime="${esc(new Date(p.createdAt).toISOString())}">${esc(new Date(p.createdAt).toDateString())}</time></p>
${p.excerpt ? `<p class="text-slate-600">${esc(p.excerpt)}</p>` : ''}</li>`);
    return `<section class="mx-auto max-w-5xl px-4 pt-28 pb-12"><h1 class="mb-6 text-4xl font-extrabold text-slate-900">Blog</h1>
${items.length ? `<ul class="divide-y divide-slate-200">${items.join('\n')}</ul>` : '<p>No articles yet.</p>'}</section>`;
}

async function findPost(slug) {
    const post = await Blog.findOne({
        where: { slug, isPublished: true },
        include: [{ model: User, as: 'author', attributes: ['name'], required: false }],
    }).catch(() => Blog.findOne({ where: { slug, isPublished: true } }));
    return post;
}

function blogPostBody(post) {
    const date = new Date(post.createdAt);
    const author = post.author?.name || 'Admin';
    return `<article class="mx-auto w-full lg:w-[70%] px-4 pt-28 pb-12">
<p><a href="/blog">Back to Blog</a></p>
<p class="text-xs font-bold uppercase text-indigo-600"><time datetime="${esc(date.toISOString())}">${esc(date.toDateString())}</time> · ${esc(author)}</p>
<h1 class="mb-4 text-4xl font-extrabold text-slate-900">${esc(post.title)}</h1>
${post.excerpt ? `<p class="mb-8 text-lg text-slate-500">${esc(post.excerpt)}</p>` : ''}
${post.coverImage ? `<img src="${esc(post.coverImage)}" alt="${esc(post.title)}" class="mb-8 w-full rounded-2xl">` : ''}
<div class="blog-content-wrapper custom-page-content is-article">${cleanHtml(post.content)}</div>
</article>`;
}

// Same text as client/src/pages/FeaturePage.jsx
function featureBody(page, related) {
    const para = (t) => (t ? `<p class="whitespace-pre-line text-slate-600">${esc(t)}</p>` : '');
    const bullets = (t) => {
        const lines = String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
        return lines.length ? `<ul class="list-disc pl-5">${lines.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    };
    const parts = [`<section class="mx-auto max-w-5xl px-4 pt-28 pb-8 text-center">
${page.eyebrow ? `<p class="text-sm font-semibold text-slate-700">${esc(page.eyebrow)}</p>` : ''}
<h1 class="mt-4 text-4xl font-extrabold text-slate-900">${esc(page.title)}</h1>
${page.subtitle ? `<p class="mt-4 text-lg text-slate-600">${esc(page.subtitle)}</p>` : ''}
<p class="mt-6"><a class="font-bold text-indigo-600" href="/register">${esc(page.ctaText || 'Start Free Trial')}</a> · <a href="/pricing">See pricing</a></p>
</section>`];
    if (page.highlights?.length) parts.push(section('What you get', list(page.highlights.map(h => item(h.title, h.desc)))));
    for (const sec of page.sections || []) parts.push(section(sec.title, para(sec.body) + bullets(sec.bullets)));
    if (page.steps?.length) parts.push(section('How it works', `<ol class="space-y-3">${page.steps.map(x => item(x.title, x.desc)).join('')}</ol>`));
    if (page.useCases?.length) parts.push(section('Who it is for', list(page.useCases.map(x => item(x.title, x.desc)))));
    if (page.faqs?.length) parts.push(section('Frequently asked questions', faqHtml(page.faqs)));
    if (related.length) parts.push(section('Explore more', list(related.map(r => `<li><a class="font-bold text-indigo-600" href="${esc(r.path)}">${esc(r.label)}</a></li>`))));
    if (page.ctaTitle) parts.push(`<section class="mx-auto max-w-5xl px-4 py-8 text-center"><h2 class="text-2xl font-bold text-slate-900">${esc(page.ctaTitle)}</h2>${para(page.ctaSubtitle)}<p><a class="font-bold text-indigo-600" href="/register">${esc(page.ctaText || 'Start Free Trial')}</a></p></section>`);
    return parts.join('\n');
}

function featureHead(page) {
    const url = `${SITE_URL}${pathFor(page.slug)}`;
    const title = `${page.seoTitle || page.title} - OneDash`;
    const description = page.seoDescription || page.subtitle;
    const graph = [{
        '@type': 'BreadcrumbList',
        itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: page.menuLabel || page.title, item: url },
        ],
    }];
    if (page.faqs?.length) {
        graph.push({
            '@type': 'FAQPage',
            mainEntity: page.faqs.map(f => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })),
        });
    }
    return headTags({
        title,
        description,
        canonical: url,
        robots: 'index, follow, max-image-preview:large',
        image: /^https?:\/\//i.test(page.heroImage || '') ? page.heroImage : '',
        extra: [jsonLd({ '@context': 'https://schema.org', '@graph': graph })],
    });
}

// The published feature page a path points to: { page } or { missing: true }; null for other paths
function featureAt(settings, path) {
    const m = path.match(/^\/features\/([^/]+)$/);
    const slug = m ? m[1] : (path === `/${PILLAR_SLUG}` ? PILLAR_SLUG : null);
    if (!slug) return null;
    const page = publishedPages(settings).find(p => p.slug === slug && pathFor(p.slug) === path);
    return page ? { page } : { missing: true };
}

function headTags({ title, description, canonical, robots, image, ogType, extra = [] }) {
    return [
        `<title>${esc(title)}</title>`,
        description ? `<meta name="description" content="${esc(clip(description, 160))}">` : '',
        `<meta name="robots" content="${esc(robots)}">`,
        canonical ? `<link rel="canonical" href="${esc(canonical)}">` : '',
        `<meta property="og:type" content="${esc(ogType || 'website')}">`,
        `<meta property="og:site_name" content="OneDash">`,
        `<meta property="og:title" content="${esc(title)}">`,
        description ? `<meta property="og:description" content="${esc(clip(description, 200))}">` : '',
        canonical ? `<meta property="og:url" content="${esc(canonical)}">` : '',
        image ? `<meta property="og:image" content="${esc(image)}">` : '',
        `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
        `<meta name="twitter:title" content="${esc(title)}">`,
        description ? `<meta name="twitter:description" content="${esc(clip(description, 200))}">` : '',
        image ? `<meta name="twitter:image" content="${esc(image)}">` : '',
        ...extra,
    ].filter(Boolean).join('\n  ');
}

const notFoundHead = (title) => headTags({ title, robots: 'noindex, follow' });

function cleanPath(raw) {
    let p = String(raw || '/');
    try { p = decodeURIComponent(p); } catch { /* keep as is */ }
    p = p.split('?')[0].replace(/\/+$/, '') || '/';
    return p.startsWith('/') ? p : `/${p}`;
}

function send(res, html) {
    res.set('Cache-Control', 'public, max-age=300');
    res.set('X-Robots-Tag', 'noindex'); // the fragment itself is not a page
    if (!html) return res.status(204).end();
    res.type('text/html; charset=utf-8').send(html);
}

const PAGE_KEYS = { '/about': 'about', '/partner': 'partner', '/privacy': 'privacy', '/terms': 'terms', '/refund-policy': 'refund-policy' };
const PAGE_TITLES = { about: 'About Us', partner: 'Partner with Us', privacy: 'Privacy Policy', terms: 'Terms of Service', 'refund-policy': 'Cancellation & Refund Policy' };

// The page's main text for crawlers ('' when the page has none, or uses the copy built into the app).
// Also used by the sitemap to notice when a page's text changes.
async function renderBody(path, s) {
    if (path === '/') return await homeBody(s);

    const feature = featureAt(s, path);
    if (feature) {
        const related = feature.page ? publishedPages(s).filter(p => p.slug !== feature.page.slug).map(summary) : [];
        return feature.page ? featureBody(feature.page, related) : '';
    }
    if (path === '/blog') return await blogListBody();
    if (path === '/contact') return contactBody(s);
    if (path === '/pricing') {
        const plans = await getPlans();
        const rates = await getMetaRates().catch(() => null);
        return plans.length ? pricingBody(plans, rates) : '';
    }

    if (path === '/faq') {
        const faqs = (s.faqs || []).filter(f => f && f.question && f.answer);
        // No FAQs saved → the page shows its built-in list, which the build already wrote
        return faqs.length ? pageWrap('Frequently Asked Questions', faqHtml(faqs)) : '';
    }

    const key = PAGE_KEYS[path];
    if (key) {
        // Superadmin → Landing page → Pages replaces the built-in text; otherwise use the build copy
        const override = s.publicPages?.[key];
        return hasText(override) ? pageWrap(PAGE_TITLES[key], cleanHtml(override)) : '';
    }

    let m = path.match(/^\/blog\/([^/]+)$/);
    if (m) {
        const post = await findPost(m[1]);
        return post
            ? blogPostBody(post)
            : '<section class="mx-auto max-w-3xl px-4 pt-28 pb-12 text-center"><h1 class="text-4xl font-bold">Post Not Found</h1><p><a href="/blog">Return to Blog</a></p></section>';
    }

    m = path.match(/^\/p\/([^/]+)$/);
    if (m) {
        const page = (Array.isArray(s.customPages) ? s.customPages : []).find(p => p && p.slug === m[1]);
        return page ? pageWrap(page.title, cleanHtml(page.content)) : '';
    }

    return '';
}

// @route GET /api/seo-render/body?path=/about
router.get('/body', async (req, res) => {
    try {
        send(res, await renderBody(cleanPath(req.query.path), await getSettings()));
    } catch (err) {
        console.error('[seo-render] body', err.message);
        res.status(500).end(); // nginx falls back to the build copy
    }
});

// @route GET /api/seo-render/head?path=/blog/some-post
router.get('/head', async (req, res) => {
    try {
        const path = cleanPath(req.query.path);

        if (/^\/(features\/[^/]+|whatsapp-business-api)$/.test(path)) {
            const feature = featureAt(await getSettings(), path);
            return send(res, feature.page ? featureHead(feature.page) : notFoundHead('Page not found - OneDash'));
        }

        let m = path.match(/^\/blog\/([^/]+)$/);
        if (m) {
            const post = await findPost(m[1]);
            if (!post) return send(res, notFoundHead('Post not found - OneDash'));
            const url = `${SITE_URL}/blog/${encodeURIComponent(post.slug)}`;
            const description = post.metaDescription || post.excerpt || textOf(post.content).slice(0, 160);
            const image = /^https?:\/\//i.test(post.coverImage || '') ? post.coverImage : '';
            const published = new Date(post.createdAt).toISOString();
            const modified = new Date(post.updatedAt || post.createdAt).toISOString();
            const keywords = Array.isArray(post.keywords) ? post.keywords.filter(Boolean) : [];
            return send(res, headTags({
                title: post.metaTitle || `${post.title} - OneDash Blog`,
                description,
                canonical: url,
                robots: 'index, follow, max-image-preview:large',
                image,
                ogType: 'article',
                extra: [
                    `<meta property="article:published_time" content="${esc(published)}">`,
                    `<meta property="article:modified_time" content="${esc(modified)}">`,
                    jsonLd({
                        '@context': 'https://schema.org',
                        '@graph': [
                            {
                                '@type': 'BlogPosting',
                                '@id': `${url}#article`,
                                headline: clip(post.title, 110),
                                description: clip(description, 300),
                                ...(image ? { image: [image] } : {}),
                                url,
                                mainEntityOfPage: url,
                                datePublished: published,
                                dateModified: modified,
                                author: { '@type': post.author?.name ? 'Person' : 'Organization', name: post.author?.name || 'OneDash' },
                                publisher: { '@id': `${SITE_URL}/#organization` },
                                ...(keywords.length ? { keywords: keywords.join(', ') } : {}),
                                inLanguage: 'en',
                            },
                            {
                                '@type': 'BreadcrumbList',
                                itemListElement: [
                                    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
                                    { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}/blog` },
                                    { '@type': 'ListItem', position: 3, name: post.title, item: url },
                                ],
                            },
                        ],
                    }),
                ],
            }));
        }

        m = path.match(/^\/p\/([^/]+)$/);
        if (m) {
            const s = await getSettings();
            const page = (Array.isArray(s.customPages) ? s.customPages : []).find(p => p && p.slug === m[1]);
            if (!page) return send(res, notFoundHead('Page not found - OneDash'));
            return send(res, headTags({
                title: `${page.title} - OneDash`,
                description: textOf(page.content).slice(0, 160),
                canonical: `${SITE_URL}/p/${encodeURIComponent(page.slug)}`,
                robots: 'index, follow',
            }));
        }

        return send(res, '');
    } catch (err) {
        console.error('[seo-render] head', err.message);
        res.status(500).end();
    }
});

// @route GET /api/seo-render/exists?path=/blog/some-post
// nginx asks this before serving a blog post, /p/ page or feature page. A page that exists gets
// X-Accel-Redirect to the page template; a missing one gets 404, so nginx answers with a real
// HTTP 404 instead of a "not found" screen with status 200 (which Google reports as a soft 404).
router.get('/exists', async (req, res) => {
    try {
        const path = cleanPath(req.query.path);
        let found = false;
        const blog = path.match(/^\/blog\/([^/]+)$/);
        const custom = path.match(/^\/p\/([^/]+)$/);
        if (blog) {
            found = !!(await Blog.findOne({ where: { slug: blog[1], isPublished: true }, attributes: ['id'] }));
        } else if (custom) {
            const s = await getSettings();
            found = (Array.isArray(s.customPages) ? s.customPages : []).some(p => p && p.slug === custom[1]);
        } else {
            const feature = featureAt(await getSettings(), path);
            found = !!feature?.page;
        }
        if (!found) {
            res.set('Cache-Control', 'no-store');
            res.set('X-Robots-Tag', 'noindex');
            return res.status(404).type('text/plain').send('Not found');
        }
        // nginx passes some of these headers on to the page itself, so send none that would
        // change how the page is cached or indexed (the API-host noindex is removed too)
        res.removeHeader('X-Robots-Tag');
        res.set('X-Accel-Redirect', '@dynamic_page');
        res.type('text/plain').send('OK');
    } catch (err) {
        console.error('[seo-render] exists', err.message);
        res.status(500).end(); // nginx serves the page as before
    }
});

module.exports = router;
module.exports.renderBody = renderBody;
module.exports.getSettings = getSettings;
module.exports._test = { pricingBody, cleanHtml, cleanPath, homeBody, faqHtml, contactBody, blogPostBody, headTags, featureBody, featureHead, featureAt };
