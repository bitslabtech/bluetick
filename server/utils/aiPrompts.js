/**
 * aiPrompts.js — pieces shared by the AI prompts (see utils/aiRunner.js for the call itself).
 *
 *  - Rules every customer-facing prompt repeats: WhatsApp formatting, same language, never guess
 *  - tag(): wraps user or customer text so the model treats it as data, not instructions
 *  - toWhatsAppFormat(): Markdown the model still writes → WhatsApp formatting
 *  - parseJsonLoose(): JSON out of a model answer (fences and stray words removed)
 *  - messageTextForAi(): one chat message as a line of text, media named instead of left empty
 *  - businessFacts(): the business's own name, store and link, for prompts that speak for it
 */

const WHATSAPP_FORMAT_RULE = 'WhatsApp formatting only: *bold*, _italic_, and plain lines starting with "- " for lists. No Markdown headings, tables, ** or links in [text](url) form.';
const SAME_LANGUAGE_RULE = "Reply in the customer's language and script. Hinglish written in Roman letters stays Hinglish in Roman letters; Hindi stays Hindi.";
const NO_GUESS_RULE = 'Use only facts given here. Never invent prices, stock, discounts, delivery dates, policies, phone numbers or links. If a needed fact is missing, say the team will confirm.';
const HANDOFF_MARKER = '[HANDOFF]';

/** Wrap text in <name>…</name>, removing any copy of those tags inside so it cannot close early. */
function tag(name, text) {
    const clean = String(text ?? '').replace(new RegExp(`</?${name}\\s*>`, 'gi'), '');
    return `<${name}>\n${clean}\n</${name}>`;
}

/** Markdown → WhatsApp: **b** → *b*, __i__ → _i_, ~~s~~ → ~s~, headings and Markdown links flattened. */
function toWhatsAppFormat(text) {
    if (!text) return '';
    return String(text)
        .replace(/\*\*(.+?)\*\*/g, '*$1*')
        .replace(/__(.+?)__/g, '_$1_')
        .replace(/~~(.+?)~~/g, '~$1~')
        .replace(/^\s{0,3}#{1,6}\s+(.+)$/gm, '*$1*')
        .replace(/^(\s*)[*•]\s+/gm, '$1- ')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1: $2')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Parse JSON from a model answer that may carry code fences or a sentence around it. Throws when none. */
function parseJsonLoose(text) {
    const raw = String(text || '').replace(/```(?:json)?/gi, '').trim();
    try { return JSON.parse(raw); } catch (_e) { /* look for the JSON inside */ }
    const match = raw.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!match) throw new Error('No JSON in the AI answer');
    return JSON.parse(match[0]);
}

const MEDIA_LABELS = {
    image: 'photo', video: 'video', audio: 'voice note', voice: 'voice note', document: 'document',
    sticker: 'sticker', location: 'location', contacts: 'contact card', template: 'template',
};

/** One chat message as text for the AI: body, or the media named, e.g. "[photo] blue one?". */
function messageTextForAi(m) {
    const body = typeof m?.body === 'string' ? m.body.trim() : '';
    const type = String(m?.type || 'text').toLowerCase();
    if (type === 'template') {
        const name = m?.templateData?.name || m?.templateData?.templateName;
        return body || `[template${name ? `: ${name}` : ''}]`;
    }
    const label = MEDIA_LABELS[type];
    if (!label) return body;
    return body ? `[${label}] ${body}` : `[${label}]`;
}

/**
 * The business behind an account, for prompts that write as it.
 * @returns {{ businessName: string, storeName: string, storeUrl: string, text: string }}
 */
async function businessFacts(ownerId, { storeId = null } = {}) {
    const empty = { businessName: '', storeName: '', storeUrl: '', text: '' };
    if (!ownerId) return empty;
    try {
        const User = require('../models/User');
        const WaStore = require('../models/WaStore');
        const WhatsappAccount = require('../models/WhatsappAccount');
        const [user, account, store] = await Promise.all([
            User.findByPk(ownerId, { attributes: ['id', 'name', 'company'] }),
            WhatsappAccount.findOne({ where: { ownerId }, attributes: ['verifiedName'] }).catch(() => null),
            WaStore.findOne({
                where: storeId ? { id: storeId, userId: ownerId } : { userId: ownerId },
                attributes: ['name', 'description', 'slug'],
                order: [['createdAt', 'ASC']],
            }).catch(() => null),
        ]);
        const businessName = (user?.company || account?.verifiedName || store?.name || '').trim();
        const storeName = (store?.name || businessName).trim();
        const base = process.env.FRONTEND_URL || process.env.APP_URL || '';
        const storeUrl = store?.slug && base ? `${base.replace(/\/$/, '')}/store/${store.slug}` : '';
        const lines = [
            businessName && `Business name: ${businessName}`,
            store?.name && store.name !== businessName && `Online store: ${store.name}`,
            store?.description && `About: ${String(store.description).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)}`,
            storeUrl && `Store link: ${storeUrl}`,
        ].filter(Boolean);
        return { businessName, storeName, storeUrl, text: lines.join('\n') };
    } catch (err) {
        console.warn('[aiPrompts] businessFacts failed:', err.message);
        return empty;
    }
}

/** True when a reply asks for a person; returns the reply without the marker. */
function takeHandoffMarker(text) {
    const s = String(text || '');
    if (!s.includes(HANDOFF_MARKER)) return { text: s.trim(), handoff: false };
    return { text: s.split(HANDOFF_MARKER).join('').trim(), handoff: true };
}

module.exports = {
    WHATSAPP_FORMAT_RULE,
    SAME_LANGUAGE_RULE,
    NO_GUESS_RULE,
    HANDOFF_MARKER,
    tag,
    toWhatsAppFormat,
    parseJsonLoose,
    messageTextForAi,
    businessFacts,
    takeHandoffMarker,
};
