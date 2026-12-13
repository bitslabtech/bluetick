/**
 * Reading every template page from Meta (plan bug 5.4): the sync used to read only the first 100 and
 * delete the rest locally.
 */
const { fetchAllMetaTemplates, MAX_PAGES } = require('../utils/metaTemplateList');

const page = (names, next) => ({ ok: true, status: 200, json: async () => ({ data: names.map((name) => ({ name })), paging: next ? { next } : {} }) });

test('follows paging.next until the last page', async () => {
    const urls = [];
    const pages = [page(['a', 'b'], 'https://graph/p2'), page(['c'], 'https://graph/p3'), page(['d'])];
    const fetchImpl = jest.fn(async (url, opts) => { urls.push([url, opts.headers.Authorization]); return pages.shift(); });
    const all = await fetchAllMetaTemplates({ wabaId: 'w1', token: 't', fields: 'id,name', fetchImpl });
    expect(all.map((t) => t.name)).toEqual(['a', 'b', 'c', 'd']);
    expect(urls[0][0]).toMatch(/\/w1\/message_templates\?limit=100&fields=id%2Cname$/);
    expect(urls.slice(1).map((u) => u[0])).toEqual(['https://graph/p2', 'https://graph/p3']);
    expect(urls.every((u) => u[1] === 'Bearer t')).toBe(true);
});

test('a failing page throws, so the sync deletes nothing on a partial list', async () => {
    const pages = [page(['a'], 'https://graph/p2'), { ok: false, status: 500, json: async () => ({ error: { message: 'Service temporarily unavailable' } }) }];
    await expect(fetchAllMetaTemplates({ wabaId: 'w1', token: 't', fetchImpl: async () => pages.shift() }))
        .rejects.toThrow('Service temporarily unavailable');
});

test('stops a paging loop that never ends', async () => {
    await expect(fetchAllMetaTemplates({ wabaId: 'w1', token: 't', fetchImpl: async () => page(['x'], 'https://graph/again') }))
        .rejects.toThrow(`did not end after ${MAX_PAGES} pages`);
});
