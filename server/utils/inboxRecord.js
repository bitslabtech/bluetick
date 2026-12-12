// What the Live Inbox stores for a message the app sends, so the bubble shows what the customer got:
// template header media (image, video, document with its file name), body with variables filled in,
// footer and buttons; and the file of a plain media message.
//
// The inbox renderer reads templateData.components as { type: 'HEADER', format, localUrl, filename, text },
// { type: 'BODY', text }, { type: 'FOOTER', text }, { type: 'BUTTONS', buttons }, { type: 'CAROUSEL', cards }.

const MEDIA_TYPES = ['image', 'video', 'document', 'audio', 'sticker'];

const lower = (v) => String(v || '').toLowerCase();

// Fill {{1}}, {{2}}, ... from a sent component's text parameters
function fillVars(text, params) {
    if (!text || !Array.isArray(params) || params.length === 0) return text;
    return text.replace(/\{\{(\d+)\}\}/g, (whole, n) => {
        const p = params[parseInt(n, 10) - 1];
        return p && p.text != null ? String(p.text) : whole;
    });
}

// The header as it was sent: { format, url, filename } for media, { format: 'TEXT', params } for text.
// A file sent by Meta media id (no link) has no URL the inbox can open, so url stays null.
function sentHeader(components) {
    const h = (components || []).find(c => lower(c.type) === 'header');
    const p = h?.parameters?.[0];
    if (!p) return null;
    const kind = lower(p.type);
    if (kind === 'text') return { format: 'TEXT', params: h.parameters };
    if (!['image', 'video', 'document'].includes(kind)) return null;
    const media = p[kind] || {};
    return { format: kind.toUpperCase(), url: media.link || null, filename: media.filename || null };
}

const sentBodyParams = (components) =>
    (components || []).find(c => lower(c.type) === 'body')?.parameters || [];

function headerComponent(format, sent, localUrl, textContent) {
    const fmt = String(format || sent?.format || '').toUpperCase();
    if (!fmt || fmt === 'NONE') return null;
    if (fmt === 'TEXT') {
        const text = fillVars(textContent || '', sent?.format === 'TEXT' ? sent.params : null);
        return text ? { type: 'HEADER', format: 'TEXT', text } : null;
    }
    const comp = { type: 'HEADER', format: fmt, localUrl: localUrl || sent?.url || null };
    if (sent?.filename) comp.filename = sent.filename;
    return comp;
}

/**
 * Builds the inbox templateData for a sent template.
 * @param {object} o
 * @param {string} o.ownerId        account whose Template rows to look up
 * @param {string} o.templateName
 * @param {string} [o.languageCode]
 * @param {Array}  [o.components]   the components sent to Meta
 * @param {object} [o.localUrls]    files picked in the inbox/campaign UI (std_headerLocalUrl, card_N_headerLocalUrl)
 * @param {object} [o.template]     Template row, when the caller already has it
 * @returns {Promise<{ templateData: object, bodyText: string }>} bodyText: filled-in body ('' if unknown)
 */
async function buildTemplateData({ ownerId, templateName, languageCode, components, localUrls, template }) {
    const sent = components || [];
    const urls = localUrls || {};
    let tpl = template || null;
    if (!tpl && ownerId && templateName) {
        try {
            const Template = require('../models/Template');
            tpl = await Template.findOne({ where: { name: templateName, userId: ownerId } });
        } catch (_) { /* fall back to what was sent */ }
    }

    const out = [];
    let bodyText = '';

    if (tpl) {
        if (tpl.archetype === 'carousel' && Array.isArray(tpl.cards) && tpl.cards.length > 0) {
            if (tpl.content) {
                bodyText = fillVars(tpl.content, sentBodyParams(sent));
                out.push({ type: 'BODY', text: bodyText });
            }
            const carouselSent = sent.find(c => lower(c.type) === 'carousel');
            out.push({
                type: 'CAROUSEL',
                cards: tpl.cards.map((card, i) => {
                    const cardSent = carouselSent?.cards?.find(cc => cc.card_index === i)?.components || [];
                    const comps = [];
                    const h = card.headerType && card.headerType !== 'NONE'
                        ? headerComponent(card.headerType, sentHeader(cardSent), urls[`card_${i}_headerLocalUrl`])
                        : null;
                    if (h) comps.push(h);
                    if (card.content) comps.push({ type: 'BODY', text: fillVars(card.content, sentBodyParams(cardSent)) });
                    if (card.buttons && card.buttons.length > 0) comps.push({ type: 'BUTTONS', buttons: card.buttons });
                    return { components: comps };
                })
            });
        } else {
            const h = tpl.headerType && tpl.headerType !== 'NONE'
                ? headerComponent(tpl.headerType, sentHeader(sent), urls.std_headerLocalUrl, tpl.headerContent)
                : headerComponent(null, sentHeader(sent), urls.std_headerLocalUrl);
            if (h) out.push(h);
            if (tpl.content) {
                bodyText = fillVars(tpl.content, sentBodyParams(sent));
                out.push({ type: 'BODY', text: bodyText });
            }
            if (tpl.footer) out.push({ type: 'FOOTER', text: tpl.footer });
            if (tpl.buttons && tpl.buttons.length > 0) out.push({ type: 'BUTTONS', buttons: tpl.buttons });
        }
    } else {
        // Template not in this account's list: show what was sent
        const h = headerComponent(null, sentHeader(sent), urls.std_headerLocalUrl);
        if (h && h.format !== 'TEXT') out.push(h);
        bodyText = sentBodyParams(sent).map(p => p.text || '').filter(Boolean).join(' | ');
        if (bodyText) out.push({ type: 'BODY', text: bodyText });
    }

    return {
        templateData: { name: templateName, language: languageCode || 'en', components: out },
        bodyText
    };
}

/**
 * The file of a plain media message payload ({ type: 'document', document: { link, filename } }).
 * Returns { mediaUrl, fileName, caption }; mediaUrl is null when the file was sent by media id only.
 */
function mediaFromPayload(payload) {
    const type = lower(payload?.type);
    if (!MEDIA_TYPES.includes(type)) return { mediaUrl: null, fileName: null, caption: null };
    const m = payload[type] || {};
    return { mediaUrl: m.link || null, fileName: m.filename || null, caption: m.caption || null };
}

module.exports = { buildTemplateData, mediaFromPayload, sentHeader, fillVars };
