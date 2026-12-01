// Superadmin → Landing page → Feature Pages. Public marketing pages stored in LandingPage.featurePages
// and served at /features/<slug> (the "whatsapp-business-api" page sits at the top level).

const PILLAR_SLUG = 'whatsapp-business-api';
const ACCENTS = ['indigo', 'emerald', 'violet', 'rose', 'amber', 'sky'];
const MAX_PAGES = 60;

const pathFor = (slug) => (slug === PILLAR_SLUG ? `/${PILLAR_SLUG}` : `/features/${slug}`);

const toSlug = (value) => String(value || '')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

const text = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const image = (v) => {
    const url = text(v, 600);
    return /^(https?:\/\/|\/)/i.test(url) ? url : '';
};
// Keeps only items that have something in the first (main) field
const items = (list, shape, max = 24) => (Array.isArray(list) ? list : [])
    .map(raw => Object.fromEntries(Object.entries(shape).map(([key, fn]) => [key, fn(raw?.[key])])))
    .filter(item => item[Object.keys(shape)[0]])
    .slice(0, max);

const short = (v) => text(v, 150);
const long = (v) => text(v, 2000);

function cleanPage(raw, index) {
    return {
        id: text(raw?.id, 60) || `${Date.now()}-${index}`,
        slug: toSlug(raw?.slug),
        status: raw?.status === 'published' ? 'published' : 'draft',
        menuLabel: text(raw?.menuLabel, 60),
        accent: ACCENTS.includes(raw?.accent) ? raw.accent : 'indigo',
        icon: text(raw?.icon, 40) || 'Zap',
        eyebrow: text(raw?.eyebrow, 80),
        title: text(raw?.title, 150),
        subtitle: text(raw?.subtitle, 600),
        heroImage: image(raw?.heroImage),
        ctaText: text(raw?.ctaText, 40),
        highlights: items(raw?.highlights, { title: short, desc: long, icon: v => text(v, 40) }),
        sections: items(raw?.sections, { title: short, body: long, bullets: long, image }, 12),
        steps: items(raw?.steps, { title: short, desc: long }, 10),
        useCases: items(raw?.useCases, { title: short, desc: long }, 12),
        faqs: items(raw?.faqs, { question: v => text(v, 250), answer: long }, 20),
        ctaTitle: text(raw?.ctaTitle, 150),
        ctaSubtitle: text(raw?.ctaSubtitle, 300),
        seoTitle: text(raw?.seoTitle, 120),
        seoDescription: text(raw?.seoDescription, 300),
        updatedAt: text(raw?.updatedAt, 40),
    };
}

// Validates what the editor sends. Returns { pages } or { error }.
function cleanPages(input, previous = []) {
    if (!Array.isArray(input)) return { error: 'pages must be a list.' };
    if (input.length > MAX_PAGES) return { error: `You can have up to ${MAX_PAGES} feature pages.` };
    const seen = new Set();
    const before = new Map(previous.map(p => [p.id, p]));
    const now = new Date().toISOString();
    const pages = [];
    for (const [index, raw] of input.entries()) {
        const page = cleanPage(raw, index);
        if (!page.title) return { error: 'Every feature page needs a headline.' };
        if (!page.slug) return { error: `"${page.title}" needs a URL.` };
        if (seen.has(page.slug)) return { error: `Two pages use the URL ${pathFor(page.slug)}.` };
        seen.add(page.slug);
        // updatedAt only moves when the page really changed (it is the sitemap's lastmod)
        const old = before.get(page.id);
        const same = old && JSON.stringify(cleanPage({ ...old, updatedAt: '' }, index)) === JSON.stringify({ ...page, updatedAt: '' });
        page.updatedAt = same && old.updatedAt ? old.updatedAt : now;
        pages.push(page);
    }
    return { pages };
}

const allPages = (settings) => (Array.isArray(settings?.featurePages) ? settings.featurePages : []);
const publishedPages = (settings) => allPages(settings).filter(p => p && p.slug && p.status === 'published');
// What other pages need to link to a feature page
const summary = (p) => ({ slug: p.slug, path: pathFor(p.slug), label: p.menuLabel || p.title, subtitle: p.subtitle, icon: p.icon, accent: p.accent });

module.exports = { PILLAR_SLUG, pathFor, toSlug, cleanPages, allPages, publishedPages, summary };
