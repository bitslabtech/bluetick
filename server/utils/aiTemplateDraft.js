/**
 * aiTemplateDraft.js — checks on an AI template draft (POST /api/templates/draft-ai) before the
 * user sees it, so Meta's approval rules are met where code can meet them.
 *
 *  tidyTemplateDraft()     fixes what code can fix: name, lengths, invented links and numbers,
 *                          the fixed authentication text
 *  templateDraftProblems() lists what only the AI can fix (variable placement and samples)
 */

const CATEGORIES = ['MARKETING', 'UTILITY', 'AUTHENTICATION'];
const PLACEHOLDER = /\{\{\s*(\d+)\s*\}\}/g;
const FAKE_URL = /example\.(com|org|net)|yourwebsite|your-website|yourdomain/i;
const FAKE_PHONE = /^\+?(1234567890|0000000000|9999999999|919876543210|9876543210)$/;

const str = (v) => (v === undefined || v === null ? '' : String(v)).trim();
/** Shorten to max characters, at a word boundary when one is near. */
const fitWords = (v, max) => {
    const s = str(v);
    if (s.length <= max) return s;
    const cut = s.slice(0, max);
    return (cut.lastIndexOf(' ') > max * 0.5 ? cut.slice(0, cut.lastIndexOf(' ')) : cut).trim();
};

function tidyButton(b) {
    if (!b || typeof b !== 'object') return null;
    const type = str(b.type).toUpperCase();
    const text = fitWords(b.text, 25);
    if (!text) return null;
    if (type === 'URL') {
        const url = str(b.url);
        return { ...b, type, text, url: /^https?:\/\//i.test(url) && !FAKE_URL.test(url) ? url : '' };
    }
    if (type === 'PHONE_NUMBER') {
        const phone = str(b.phoneNumber).replace(/[^\d+]/g, '');
        return { ...b, type, text, phoneNumber: phone && !FAKE_PHONE.test(phone) ? phone : '' };
    }
    if (type === 'COPY_CODE') return { ...b, type, text, couponCode: str(b.couponCode).replace(/\s+/g, '').slice(0, 15) };
    if (type === 'QUICK_REPLY') return { ...b, type, text };
    return null;
}

function tidyTemplateDraft(draft) {
    const d = { ...(draft && typeof draft === 'object' ? draft : {}) };
    d.name = str(d.name).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 50)
        || `ai_template_${Date.now().toString(36)}`;
    d.category = CATEGORIES.includes(str(d.category).toUpperCase()) ? str(d.category).toUpperCase() : 'MARKETING';
    d.language = /^[a-z]{2}(_[A-Z]{2})?$/.test(str(d.language)) ? str(d.language) : 'en_US';
    d.content = str(d.content).slice(0, 1024);
    if (d.headerContent !== undefined) d.headerContent = fitWords(d.headerContent, 60);
    if (d.footer !== undefined) d.footer = str(d.footer).replace(PLACEHOLDER, '').replace(/\s{2,}/g, ' ').trim().slice(0, 60);
    d.bodyVariables = d.bodyVariables && typeof d.bodyVariables === 'object' && !Array.isArray(d.bodyVariables) ? d.bodyVariables : {};
    d.buttons = (Array.isArray(d.buttons) ? d.buttons : []).map(tidyButton).filter(Boolean).slice(0, 10);
    if (Array.isArray(d.cards)) {
        d.cards = d.cards.map(c => ({ ...c, buttons: (Array.isArray(c?.buttons) ? c.buttons : []).map(tidyButton).filter(Boolean) }));
    }
    if (d.category === 'AUTHENTICATION') {
        d.archetype = 'authentication';
        d.headerType = 'NONE';
        d.content = '{{1}} is your verification code.';
        d.bodyVariables = { 1: '123456' };
        d.buttons = [];
    }
    return d;
}

/** Rules only the AI can fix. Empty list = the body meets Meta's variable rules. */
function templateDraftProblems(d) {
    if (!d || d.category === 'AUTHENTICATION') return [];
    const body = str(d.content);
    if (!body) return ['The body is empty.'];
    const problems = [];
    if (/^\{\{\s*\d+\s*\}\}/.test(body)) problems.push('The body starts with a variable.');
    if (/\{\{\s*\d+\s*\}\}$/.test(body)) problems.push('The body ends with a variable.');
    if (/\}\}\s*\{\{/.test(body)) problems.push('Two variables sit side by side.');
    const nums = [...new Set([...body.matchAll(PLACEHOLDER)].map(m => parseInt(m[1])))].sort((a, b) => a - b);
    if (nums.some((n, i) => n !== i + 1)) problems.push(`Variables must be numbered {{1}}, {{2}} ... in order without gaps (found ${nums.map(n => `{{${n}}}`).join(', ')}).`);
    const missing = nums.filter(n => !str(d.bodyVariables?.[n]) || /sample|value|example/i.test(str(d.bodyVariables?.[n])));
    if (missing.length) problems.push(`These variables need a realistic sample in bodyVariables: ${missing.map(n => `{{${n}}}`).join(', ')}.`);
    return problems;
}

module.exports = { tidyTemplateDraft, templateDraftProblems };
