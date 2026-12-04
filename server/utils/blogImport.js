// Validates blog posts from a Superadmin JSON import.
// Title, slug and content are required; slugs must be unique within the file.
const { toSlug } = require('./featurePages');

const MAX_POSTS = 50;
const MAX_CONTENT = 400_000; // characters of HTML per post

const text = (v, max) => String(v ?? '').trim().slice(0, max);
const image = (v) => {
    const url = text(v, 600);
    return /^(https?:\/\/|\/)/i.test(url) ? url : '';
};
const keywordList = (v) => (Array.isArray(v) ? v : String(v ?? '').split(','))
    .map(k => text(k, 80))
    .filter(Boolean)
    .slice(0, 20);

function cleanImportedBlogs(input) {
    const list = Array.isArray(input) ? input : [];
    if (!list.length) return { error: 'The file has no posts.' };
    if (list.length > MAX_POSTS) return { error: `Import at most ${MAX_POSTS} posts at a time.` };

    const posts = [];
    const seen = new Set();
    for (const [index, raw] of list.entries()) {
        const label = `Post ${index + 1}`;
        const title = text(raw?.title, 250);
        const slug = toSlug(raw?.slug || title);
        const content = String(raw?.content ?? '').trim();
        if (!title) return { error: `${label} has no title.` };
        if (!slug) return { error: `${label} has no slug.` };
        if (!content) return { error: `"${title}" has no content.` };
        if (content.length > MAX_CONTENT) return { error: `"${title}" is too long.` };
        if (seen.has(slug)) return { error: `The slug "${slug}" appears twice in the file.` };
        seen.add(slug);

        posts.push({
            title,
            slug,
            content,
            excerpt: text(raw?.excerpt, 1000),
            coverImage: image(raw?.coverImage),
            metaTitle: text(raw?.metaTitle, 250),
            metaDescription: text(raw?.metaDescription, 250),
            keywords: keywordList(raw?.keywords)
        });
    }
    return { posts };
}

module.exports = { cleanImportedBlogs, MAX_POSTS };
