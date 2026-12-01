import React, { useState } from 'react';
import axios from 'axios';
import { ArrowLeft, ChevronDown, ChevronUp, Copy, Download, ExternalLink, FileUp, Plus, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { FEATURE_ICONS, ACCENTS, featurePath } from '../features/featureTheme';
import { useUI } from '../../context/UIContext';

// Superadmin → Landing page → Feature Pages. The list is held (and saved) by AdminLandingPage.

const box = 'w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black/20 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500';
const label = 'text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5 block';
const ghost = 'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20';
const primary = 'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700';
const iconButton = 'p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-30';

const toSlug = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
// While typing, a trailing "-" must survive
const typingSlug = (v) => v.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 80);
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const blankPage = (slug) => ({
    id: newId(), slug, status: 'draft', menuLabel: 'New feature', accent: 'indigo', icon: 'Zap', eyebrow: '',
    title: 'New feature page', subtitle: '', heroImage: '', ctaText: 'Start Free Trial',
    highlights: [], sections: [], steps: [], useCases: [], faqs: [], ctaTitle: '', ctaSubtitle: '', seoTitle: '', seoDescription: '',
});

function Field({ title, value, onChange, rows, max, hint, placeholder }) {
    const Tag = rows ? 'textarea' : 'input';
    return (
        <label className="block">
            <span className={label}>{title}</span>
            <Tag className={box} rows={rows} value={value || ''} placeholder={placeholder} maxLength={max} onChange={e => onChange(e.target.value)} />
            {hint && <span className="block text-xs text-slate-400 mt-1">{hint}</span>}
        </label>
    );
}

function IconPicker({ value, onChange }) {
    return (
        <div>
            <span className={label}>Icon</span>
            <div className="flex flex-wrap gap-1">
                {Object.entries(FEATURE_ICONS).map(([name, Glyph]) => ( // eslint-disable-line no-unused-vars
                    <button type="button" key={name} title={name} aria-label={name} aria-pressed={value === name} onClick={() => onChange(name)}
                        className={`p-2 rounded-lg border ${value === name ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600' : 'border-slate-200 dark:border-white/10 text-slate-500'}`}>
                        <Glyph className="w-4 h-4" />
                    </button>
                ))}
            </div>
        </div>
    );
}

function ImageField({ title, value, onChange }) {
    const { showToast } = useUI();
    const [busy, setBusy] = useState(false);
    const upload = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const fd = new FormData();
        fd.append('image', file);
        setBusy(true);
        try {
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/landing/upload-feature`, fd);
            onChange(res.data.imageUrl);
        } catch (err) {
            showToast({ type: 'error', title: 'Upload failed', message: err.response?.data?.error || 'Could not upload the image' });
        } finally {
            setBusy(false);
        }
    };
    return (
        <div>
            <span className={label}>{title}</span>
            <div className="flex flex-wrap items-center gap-3">
                {value && <img src={value} alt="" className="h-16 w-24 object-cover rounded-lg border border-slate-200 dark:border-white/10" />}
                <label className={`${ghost} cursor-pointer`}>
                    <Upload className="w-4 h-4" /> {busy ? 'Uploading…' : value ? 'Replace' : 'Upload image'}
                    <input type="file" accept="image/*" className="hidden" onChange={upload} disabled={busy} />
                </label>
                {value && <button type="button" className={ghost} onClick={() => onChange('')}><X className="w-4 h-4" /> Remove</button>}
            </div>
        </div>
    );
}

// A reorderable list of small cards (highlights, sections, steps, FAQs …)
function Repeater({ items = [], onChange, noun, blank, children }) {
    const set = (i, patch) => onChange(items.map((item, n) => (n === i ? { ...item, ...patch } : item)));
    const move = (i, by) => {
        const next = [...items];
        [next[i], next[i + by]] = [next[i + by], next[i]];
        onChange(next);
    };
    return (
        <div className="space-y-4">
            {items.map((item, i) => (
                <div key={i} className="rounded-2xl border border-slate-200 dark:border-white/10 p-4 space-y-3 bg-slate-50/60 dark:bg-white/5">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-400">{noun} {i + 1}</span>
                        <div className="flex">
                            <button type="button" className={iconButton} aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp className="w-4 h-4" /></button>
                            <button type="button" className={iconButton} aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}><ChevronDown className="w-4 h-4" /></button>
                            <button type="button" className={`${iconButton} hover:!text-red-500`} aria-label={`Remove ${noun}`} onClick={() => onChange(items.filter((_, n) => n !== i))}><Trash2 className="w-4 h-4" /></button>
                        </div>
                    </div>
                    {children(item, patch => set(i, patch))}
                </div>
            ))}
            <button type="button" className={ghost} onClick={() => onChange([...items, { ...blank }])}><Plus className="w-4 h-4" /> Add {noun.toLowerCase()}</button>
        </div>
    );
}

// ── Import / export ─────────────────────────────────────────────────────────
// A .json file holding one page, a list of pages, or { "pages": [...] } (what Export writes).
// The server checks and trims every field again when you save.
const TEXT_FIELDS = ['slug', 'menuLabel', 'accent', 'icon', 'eyebrow', 'title', 'subtitle', 'heroImage', 'ctaText', 'ctaTitle', 'ctaSubtitle', 'seoTitle', 'seoDescription'];
const LIST_FIELDS = {
    highlights: ['title', 'desc', 'icon'],
    sections: ['title', 'body', 'bullets', 'image'],
    steps: ['title', 'desc'],
    useCases: ['title', 'desc'],
    faqs: ['question', 'answer'],
};
const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));

function readImportedPage(raw, n) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Item ${n} is not a page object.`);
    const page = {};
    for (const key of TEXT_FIELDS) page[key] = str(raw[key]).trim();
    for (const [key, fields] of Object.entries(LIST_FIELDS)) {
        const list = raw[key] == null ? [] : raw[key];
        if (!Array.isArray(list)) throw new Error(`"${key}" in item ${n} must be a list.`);
        page[key] = list.map(item => Object.fromEntries(fields.map(f => [f,
            // Bullets may be written as a list for convenience
            f === 'bullets' && Array.isArray(item?.[f]) ? item[f].map(str).join('\n') : str(item?.[f])])));
    }
    if (!page.title) throw new Error(`Item ${n} has no "title".`);
    page.slug = toSlug(page.slug || page.title);
    if (!page.menuLabel) page.menuLabel = page.title.slice(0, 60);
    if (!ACCENTS[page.accent]) page.accent = 'indigo';
    if (!FEATURE_ICONS[page.icon]) page.icon = 'Zap';
    if (!page.ctaText) page.ctaText = 'Start Free Trial';
    return page;
}

function parseImport(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('The file is not valid JSON.'); }
    const list = Array.isArray(data) ? data : Array.isArray(data?.pages) ? data.pages : [data];
    if (!list.length) throw new Error('The file has no pages.');
    const pages = list.map((raw, i) => readImportedPage(raw, i + 1));
    const slugs = pages.map(p => p.slug);
    const dup = slugs.find((slug, i) => slugs.indexOf(slug) !== i);
    if (dup) throw new Error(`The file has two pages with the address "${dup}".`);
    return pages;
}

function downloadJson(name, data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
}

const exportable = (page) => Object.fromEntries(Object.entries(page).filter(([k]) => !['id', 'status', 'updatedAt'].includes(k)));

const TABS = [
    ['basics', 'Top of page'],
    ['highlights', 'Highlights'],
    ['sections', 'Detail sections'],
    ['how', 'Steps & audience'],
    ['faqs', 'FAQs'],
    ['seo', 'Address & SEO'],
];

function Editor({ page, update, onBack, savedPath }) {
    const [tab, setTab] = useState('basics');
    const published = page.status === 'published';
    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <button type="button" className={ghost} onClick={onBack}><ArrowLeft className="w-4 h-4" /> All pages</button>
                <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 accent-indigo-600" checked={published} onChange={e => update({ status: e.target.checked ? 'published' : 'draft' })} />
                        Published
                    </label>
                    {savedPath && <a className={ghost} href={savedPath} target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4" /> Preview saved page</a>}
                </div>
            </div>

            <div>
                <h3 className="font-bold text-lg text-slate-900 dark:text-white">{page.menuLabel || page.title}</h3>
                <p className="text-sm text-slate-500">{featurePath(toSlug(page.slug))} · click “Save Changes” at the top to save</p>
            </div>

            <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-white/10">
                {TABS.map(([id, name]) => (
                    <button type="button" key={id} onClick={() => setTab(id)}
                        className={`px-3 py-2.5 text-sm font-bold whitespace-nowrap border-b-2 ${tab === id ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500'}`}>
                        {name}
                    </button>
                ))}
            </div>

            {tab === 'basics' && (
                <div className="space-y-5">
                    <div className="grid md:grid-cols-2 gap-4">
                        <Field title="Short name" value={page.menuLabel} max={60} onChange={v => update({ menuLabel: v })} hint="Used in links to this page" />
                        <Field title="Small label above headline" value={page.eyebrow} max={80} onChange={v => update({ eyebrow: v })} />
                    </div>
                    <Field title="Headline" value={page.title} max={150} onChange={v => update({ title: v })} />
                    <Field title="Intro" rows={3} value={page.subtitle} max={600} onChange={v => update({ subtitle: v })} hint="Say in one or two plain sentences what this does. Search engines and AI answers quote it." />
                    <div>
                        <span className={label}>Colour</span>
                        <div className="flex gap-2">
                            {Object.entries(ACCENTS).map(([name, a]) => (
                                <button type="button" key={name} aria-label={name} aria-pressed={page.accent === name} onClick={() => update({ accent: name })}
                                    className={`w-9 h-9 rounded-full ${a.swatch} ${page.accent === name ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900' : ''}`} />
                            ))}
                        </div>
                    </div>
                    <IconPicker value={page.icon} onChange={v => update({ icon: v })} />
                    <ImageField title="Main image (optional)" value={page.heroImage} onChange={v => update({ heroImage: v })} />
                    <div className="grid md:grid-cols-2 gap-4">
                        <Field title="Button text" value={page.ctaText} max={40} onChange={v => update({ ctaText: v })} />
                        <Field title="Bottom banner headline" value={page.ctaTitle} max={150} onChange={v => update({ ctaTitle: v })} />
                    </div>
                    <Field title="Bottom banner text" value={page.ctaSubtitle} max={300} onChange={v => update({ ctaSubtitle: v })} />
                </div>
            )}

            {tab === 'highlights' && (
                <Repeater noun="Highlight" blank={{ title: '', desc: '', icon: '' }} items={page.highlights} onChange={v => update({ highlights: v })}>
                    {(item, set) => (<>
                        <Field title="Title" value={item.title} max={150} onChange={v => set({ title: v })} />
                        <Field title="Description" rows={2} value={item.desc} onChange={v => set({ desc: v })} />
                        <IconPicker value={item.icon} onChange={v => set({ icon: v })} />
                    </>)}
                </Repeater>
            )}

            {tab === 'sections' && (
                <Repeater noun="Section" blank={{ title: '', body: '', bullets: '', image: '' }} items={page.sections} onChange={v => update({ sections: v })}>
                    {(item, set) => (<>
                        <Field title="Heading" value={item.title} max={150} onChange={v => set({ title: v })} />
                        <Field title="Text" rows={3} value={item.body} onChange={v => set({ body: v })} />
                        <Field title="Bullet points (one per line)" rows={4} value={item.bullets} onChange={v => set({ bullets: v })} />
                        <ImageField title="Image (optional)" value={item.image} onChange={v => set({ image: v })} />
                    </>)}
                </Repeater>
            )}

            {tab === 'how' && (
                <div className="space-y-8">
                    <div>
                        <h4 className="font-bold text-slate-900 dark:text-white mb-3">How it works</h4>
                        <Repeater noun="Step" blank={{ title: '', desc: '' }} items={page.steps} onChange={v => update({ steps: v })}>
                            {(item, set) => (<>
                                <Field title="Title" value={item.title} max={150} onChange={v => set({ title: v })} />
                                <Field title="Description" rows={2} value={item.desc} onChange={v => set({ desc: v })} />
                            </>)}
                        </Repeater>
                    </div>
                    <div>
                        <h4 className="font-bold text-slate-900 dark:text-white mb-3">Who it is for</h4>
                        <Repeater noun="Audience" blank={{ title: '', desc: '' }} items={page.useCases} onChange={v => update({ useCases: v })}>
                            {(item, set) => (<>
                                <Field title="Title" value={item.title} max={150} onChange={v => set({ title: v })} />
                                <Field title="Description" rows={2} value={item.desc} onChange={v => set({ desc: v })} />
                            </>)}
                        </Repeater>
                    </div>
                </div>
            )}

            {tab === 'faqs' && (
                <Repeater noun="Question" blank={{ question: '', answer: '' }} items={page.faqs} onChange={v => update({ faqs: v })}>
                    {(item, set) => (<>
                        <Field title="Question" value={item.question} max={250} onChange={v => set({ question: v })} />
                        <Field title="Answer" rows={3} value={item.answer} onChange={v => set({ answer: v })} />
                    </>)}
                </Repeater>
            )}

            {tab === 'seo' && (
                <div className="space-y-4">
                    <Field title="Page address" value={page.slug} max={80} onChange={v => update({ slug: typingSlug(v) })}
                        hint={`Opens at ${featurePath(toSlug(page.slug))}. Changing it breaks links to the old address.`} />
                    <Field title="Search title" value={page.seoTitle} max={120} onChange={v => update({ seoTitle: v })} placeholder={page.title}
                        hint={`${(page.seoTitle || page.title).length} characters. “ - OneDash” is added for you; aim for under 50.`} />
                    <Field title="Search description" rows={3} value={page.seoDescription} max={300} onChange={v => update({ seoDescription: v })} placeholder={page.subtitle}
                        hint={`${(page.seoDescription || page.subtitle || '').length} characters. Aim for 120 to 160.`} />
                </div>
            )}
        </div>
    );
}

export default function FeaturePagesManager({ pages, savedPages, starters, onChange }) {
    const { showModal, showToast } = useUI();
    const [editing, setEditing] = useState(null);
    const current = pages.find(p => p.id === editing);

    const freeSlug = (base) => {
        const taken = new Set(pages.map(p => p.slug));
        let slug = base;
        for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
        return slug;
    };
    const add = (page) => { onChange([...pages, page]); setEditing(page.id); };
    const missingStarters = starters.filter(s => !pages.some(p => p.slug === s.slug));
    const addStarters = () => onChange([...pages, ...missingStarters.map(s => ({ ...s, id: newId(), status: 'draft' }))]);

    // Pages whose address already exists replace that page's content (it goes back to draft);
    // the rest are added as drafts. Nothing is saved until Save Changes.
    const importFile = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        let incoming;
        try {
            incoming = parseImport(await file.text());
        } catch (err) {
            showToast({ type: 'error', title: 'Import failed', message: err.message });
            return;
        }
        const bySlug = new Map(pages.map(p => [p.slug, p]));
        const replacing = incoming.filter(p => bySlug.has(p.slug));
        const apply = () => {
            const updates = new Map(replacing.map(p => [p.slug, p]));
            const next = pages.map(p => (updates.has(p.slug) ? { ...p, ...updates.get(p.slug), id: p.id, status: 'draft' } : p));
            const added = incoming.filter(p => !bySlug.has(p.slug)).map(p => ({ ...p, id: newId(), status: 'draft' }));
            onChange([...next, ...added]);
            showToast({
                type: 'success',
                title: 'Imported',
                message: `${added.length} added, ${replacing.length} updated, all as drafts. Review them, then click Save Changes.`,
            });
        };
        if (!replacing.length) return apply();
        showModal({
            type: 'warning',
            title: 'Replace existing pages?',
            message: `The file updates ${replacing.length} page${replacing.length > 1 ? 's' : ''} you already have: ${replacing.map(p => featurePath(p.slug)).join(', ')}. Their content is replaced and they go back to draft.`,
            confirmText: 'Import',
            cancelText: 'Cancel',
            onConfirm: apply,
        });
    };

    const remove = (page) => showModal({
        type: 'warning',
        title: 'Delete page',
        message: `Delete "${page.menuLabel || page.title}"? ${featurePath(page.slug)} stops working after you click Save Changes.`,
        confirmText: 'Delete',
        cancelText: 'Cancel',
        onConfirm: () => onChange(pages.filter(p => p.id !== page.id)),
    });

    if (current) {
        const saved = savedPages.find(p => p.id === current.id);
        return (
            <Editor key={current.id} page={current} savedPath={saved ? featurePath(saved.slug) : null} onBack={() => setEditing(null)}
                update={patch => onChange(pages.map(p => (p.id === current.id ? { ...p, ...patch } : p)))} />
        );
    }

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">Feature Pages</h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Public pages at /features/… Drafts are visible only to you.</p>
                    <p className="text-xs text-slate-400 mt-1">Import takes a .json file in the same format Export writes. Imported pages arrive as drafts.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <label className={`${ghost} cursor-pointer`}>
                        <FileUp className="w-4 h-4" /> Import
                        <input type="file" accept=".json,application/json" className="hidden" onChange={importFile} />
                    </label>
                    {pages.length > 0 && (
                        <button type="button" className={ghost} onClick={() => downloadJson('feature-pages.json', { pages: pages.map(exportable) })}>
                            <Download className="w-4 h-4" /> Export
                        </button>
                    )}
                    {missingStarters.length > 0 && <button type="button" className={ghost} onClick={addStarters}><Sparkles className="w-4 h-4" /> Add {missingStarters.length} ready-made drafts</button>}
                    <button type="button" className={primary} onClick={() => add(blankPage(freeSlug('new-feature')))}><Plus className="w-4 h-4" /> New page</button>
                </div>
            </div>

            {!pages.length && (
                <p className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 p-8 text-center text-sm text-slate-500">
                    No feature pages yet. Add the ready-made drafts and edit them, or start a new page.
                </p>
            )}

            <ul className="space-y-3">
                {pages.map(page => {
                    const Glyph = FEATURE_ICONS[page.icon] || FEATURE_ICONS.Zap;
                    const accent = ACCENTS[page.accent] || ACCENTS.indigo;
                    const saved = savedPages.find(p => p.id === page.id);
                    return (
                        <li key={page.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 dark:border-white/10 p-3">
                            <span className={`w-10 h-10 shrink-0 rounded-xl inline-flex items-center justify-center ${accent.soft}`}><Glyph className="w-5 h-5" /></span>
                            <button type="button" className="flex-1 min-w-[160px] text-left" onClick={() => setEditing(page.id)}>
                                <span className="block font-bold text-sm text-slate-900 dark:text-white">{page.menuLabel || page.title}</span>
                                <span className="block text-xs text-slate-500">{featurePath(page.slug)}</span>
                            </button>
                            <span className={`text-xs font-bold rounded-full px-2.5 py-1 ${page.status === 'published' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 dark:bg-white/10 text-slate-500'}`}>
                                {page.status === 'published' ? 'Published' : 'Draft'}
                            </span>
                            <button type="button" className={ghost} onClick={() => setEditing(page.id)}>Edit</button>
                            {saved && <a className={iconButton} href={featurePath(saved.slug)} target="_blank" rel="noreferrer" aria-label="Preview"><ExternalLink className="w-4 h-4" /></a>}
                            <button type="button" className={iconButton} aria-label="Duplicate" onClick={() => add({ ...page, id: newId(), slug: freeSlug(page.slug), status: 'draft', menuLabel: `${page.menuLabel || page.title} copy`.slice(0, 60) })}><Copy className="w-4 h-4" /></button>
                            <button type="button" className={`${iconButton} hover:!text-red-500`} aria-label="Delete" onClick={() => remove(page)}><Trash2 className="w-4 h-4" /></button>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
