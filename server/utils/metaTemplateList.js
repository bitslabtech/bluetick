/**
 * Every message template of a WhatsApp Business Account, following Meta's paging (plan bug 5.4).
 *
 * Meta returns templates a page at a time, with `paging.next` while more remain. The template sync read
 * only the first page (100) and then deleted every local template that was not on it, so accounts with
 * more templates lost them on one sync and got them back on the next. This reads every page, and throws
 * if any page fails, so a sync never deletes anything based on a partial list.
 */
const { GRAPH_URL } = require('../config/metaGraph');

const PAGE_SIZE = 100;
const MAX_PAGES = 100; // 10,000 templates: far above Meta's per-account limit; stops a paging loop

/**
 * @param {object} o
 * @param {string} o.wabaId    WhatsApp Business Account id
 * @param {string} o.token     access token
 * @param {string} [o.fields]  Graph fields, e.g. 'id,name,status,language' (default: Meta's default fields)
 * @param {Function} [o.fetchImpl]  for tests
 * @returns {Promise<object[]>} all templates
 */
async function fetchAllMetaTemplates({ wabaId, token, fields, fetchImpl = fetch }) {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (fields) params.set('fields', fields);
    let url = `${GRAPH_URL}/${wabaId}/message_templates?${params}`;
    const all = [];
    for (let page = 0; url; page++) {
        if (page >= MAX_PAGES) throw new Error(`Meta template list did not end after ${MAX_PAGES} pages`);
        const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
        const data = await res.json();
        if (!res.ok) {
            const err = new Error(data?.error?.message || `Failed to fetch templates from Meta (HTTP ${res.status})`);
            err.metaError = data?.error;
            throw err;
        }
        all.push(...(Array.isArray(data?.data) ? data.data : []));
        url = data?.paging?.next || null;
    }
    return all;
}

module.exports = { fetchAllMetaTemplates, PAGE_SIZE, MAX_PAGES };
