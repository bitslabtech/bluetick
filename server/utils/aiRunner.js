/**
 * aiRunner.js — Shared Gemini AI call utility
 *
 * Handles:
 *  - Reading primary model + fallback model + retry count from SystemConfig
 *  - Retrying the primary model N times (with exponential backoff on 429/503)
 *  - Falling back to the fallback model if all retries fail
 *  - Thinking level per call (Gemini 3+ take thinkingLevel, 2.5 models take thinkingBudget)
 *  - JSON output with a schema, and chat history for multi-turn replies
 *  - Dropping a setting the model rejects (400) and trying again without it
 *  - Logging which model was used, why the answer stopped and the token counts
 *
 * Usage:
 *   const { runAi } = require('../utils/aiRunner');
 *   const { text } = await runAi(sysConfig, systemInstruction, userPrompt,
 *       { temperature: 0.4, maxOutputTokens: 1024 },
 *       { thinking: 'minimal', jsonSchema: {...}, history: [{ role: 'user'|'model', text }], label: 'store_seo' });
 *
 * The output cap counts the model's thinking too (Google docs), so caps below 1,024 are raised.
 */

const axios = require('axios');

// Since the frontend dynamically fetches models from the Google API,
// we no longer hardcode SUPPORTED_MODELS here. We trust the sysConfig value.

// gemini-2.5-flash was shut down on 2026-12-01 (Google routes it to gemini-3.5-flash-lite).
const DEFAULT_PRIMARY  = 'gemini-3.5-flash-lite';
const DEFAULT_FALLBACK = 'gemini-2.5-flash-lite';
const DEFAULT_RETRIES  = 3;
// Imagen is shut down in the Gemini API; image models now answer through generateContent.
const DEFAULT_IMAGE_MODEL    = 'gemini-nano-banana-3';
const DEFAULT_IMAGE_FALLBACK = 'gemini-3.1-flash-lite-image';

const MIN_OUTPUT_TOKENS = 1024;
const MAX_OUTPUT_TOKENS = 8192;
const REQUEST_TIMEOUT_MS = 60000;
const THINKING_LEVELS = ['minimal', 'low', 'medium', 'high'];

function buildUrl(model) {
    return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

/**
 * The thinking setting for one model. Gemini 3 and later take thinkingLevel; 2.5 models take
 * thinkingBudget (0 = off; Pro cannot turn it off). Other models get none.
 */
function thinkingConfigFor(model, level) {
    if (!level || !THINKING_LEVELS.includes(level)) return null;
    const m = String(model || '').toLowerCase();
    if (/^gemini-2\.5/.test(m)) {
        const budgets = { minimal: 0, low: 512, medium: 2048, high: 8192 };
        let budget = budgets[level];
        if (m.includes('pro') && budget < 128) budget = 128;
        return { thinkingBudget: budget };
    }
    if (/^gemini-([3-9]|\d{2})/.test(m)) {
        // gemini-3.8-flash has no "minimal" level (Google docs); low is the nearest it takes
        if (level === 'minimal' && /^gemini-3\.8-flash(?!-lite)/.test(m)) return { thinkingLevel: 'low' };
        return { thinkingLevel: level };
    }
    return null;
}

/**
 * Chat history + the new user message → Gemini contents. Empty turns are dropped (an empty
 * text part can make Google reject the whole request), same-role neighbours are merged, and
 * the list starts with a user turn.
 */
function buildContents(history, userPrompt) {
    const turns = [];
    const push = (role, text) => {
        const t = typeof text === 'string' ? text.trim() : '';
        if (!t) return;
        const last = turns[turns.length - 1];
        if (last && last.role === role) last.parts[0].text += `\n${t}`;
        else turns.push({ role, parts: [{ text: t }] });
    };
    for (const h of Array.isArray(history) ? history : []) {
        push(h && h.role === 'model' ? 'model' : 'user', h && h.text);
    }
    push('user', userPrompt);
    while (turns.length && turns[0].role === 'model') turns.shift();
    if (!turns.length) turns.push({ role: 'user', parts: [{ text: 'Hello' }] });
    return turns;
}

/** The answer text: every text part that is not a thought summary. */
function extractText(data) {
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.filter(p => typeof p.text === 'string' && !p.thought).map(p => p.text).join('');
}

/**
 * One generateContent call. When Google rejects a setting this model does not support
 * (thinking, JSON schema, image options) the call is made again without it.
 */
async function callGemini(model, apiKey, payload) {
    let body = payload;
    for (let i = 0; i < 4; i++) {
        try {
            const res = await axios.post(buildUrl(model), body, {
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
                timeout: REQUEST_TIMEOUT_MS,
            });
            return res.data;
        } catch (err) {
            if (err.response?.status !== 400) throw err;
            const msg = String(err.response?.data?.error?.message || '').toLowerCase();
            const gc = body.generationConfig || {};
            let dropped = null;
            if (gc.thinkingConfig && msg.includes('think')) dropped = 'thinkingConfig';
            else if (gc.responseJsonSchema && (msg.includes('schema') || msg.includes('response_json'))) dropped = 'responseJsonSchema';
            else if (gc.imageConfig && (msg.includes('image_config') || msg.includes('imageconfig') || msg.includes('aspect'))) dropped = 'imageConfig';
            if (!dropped) throw err;
            console.warn(`[aiRunner] ${model} rejected ${dropped}; trying without it.`);
            const { [dropped]: _gone, ...rest } = gc;
            body = { ...body, generationConfig: rest };
        }
    }
    throw new Error(`[aiRunner] ${model} kept rejecting the request settings.`);
}

/**
 * Attempt a Gemini call with exponential back-off retries.
 * Only retries on 429 (rate limit) and 503 (overloaded).
 * Throws on other errors or when retries are exhausted.
 *
 * @param {string}    model      — Gemini model ID
 * @param {string}    apiKey     — GEMINI_API_KEY
 * @param {function}  payloadFor — (model) => generateContent request body
 * @param {number}    maxRetries — max attempts (not including the first try)
 * @returns {object} Gemini response data
 */
async function callWithRetry(model, apiKey, payloadFor, maxRetries) {
    let lastErr;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            const data = await callGemini(model, apiKey, payloadFor(model));
            if (attempt > 0) {
                console.log(`[aiRunner] Model ${model} succeeded on attempt ${attempt + 1}`);
            }
            return data;
        } catch (err) {
            lastErr = err;
            const status = err.response?.status;
            const isRetryable = status === 429 || status === 503;

            if (!isRetryable || attempt >= maxRetries) {
                throw err; // Non-retryable or retries exhausted
            }

            const waitMs = Math.pow(2, attempt) * 1200 + Math.random() * 800;
            console.warn(`[aiRunner] ${model} attempt ${attempt + 1} failed (${status}). Retrying in ${Math.round(waitMs)}ms...`);
            await new Promise(r => setTimeout(r, waitMs));
        }
    }
    throw lastErr;
}

/** Primary model with retries, then one try on the fallback model. */
async function callWithFallback(primary, fallback, maxRetries, apiKey, payloadFor) {
    try {
        console.log(`[aiRunner] Calling primary model: ${primary} (max retries: ${maxRetries})`);
        const data = await callWithRetry(primary, apiKey, payloadFor, maxRetries - 1);
        return { data, modelUsed: primary, usedFallback: false };
    } catch (primaryErr) {
        if (!fallback || fallback === primary) throw primaryErr;
        console.warn(`[aiRunner] Primary model ${primary} failed. Falling back to ${fallback}. Error: ${primaryErr.message}`);
        try {
            const data = await callWithRetry(fallback, apiKey, payloadFor, 0); // fallback gets 1 attempt only
            console.log(`[aiRunner] Fallback model ${fallback} succeeded.`);
            return { data, modelUsed: fallback, usedFallback: true };
        } catch (fallbackErr) {
            console.error(`[aiRunner] Fallback model ${fallback} also failed:`, fallbackErr.message);
            throw new Error(`AI unavailable. Primary (${primary}) and fallback (${fallback}) both failed.`);
        }
    }
}

function modelSettings(sysConfig) {
    const settings = sysConfig?.settings || {};
    return {
        settings,
        primary: settings.aiModel || DEFAULT_PRIMARY,
        fallback: settings.aiFallbackModel || DEFAULT_FALLBACK,
        maxRetries: Math.min(Math.max(parseInt(settings.aiRetryAttempts) || DEFAULT_RETRIES, 1), 5),
    };
}

/**
 * Run an AI call with primary model → retry → fallback model logic.
 *
 * @param {object} sysConfig  — result of SystemConfig.getCachedConfig() or getConfig()
 * @param {string} systemInstruction — system prompt
 * @param {string} userPrompt         — user message (the newest turn when history is given)
 * @param {object} [generationConfig] — optional { temperature, maxOutputTokens, responseMimeType, ... }
 * @param {object} [options]          — optional { thinking, jsonSchema, history, label }
 * @returns {{ text: string, modelUsed: string, usedFallback: boolean, finishReason: string|null, usage: object|null }}
 */
async function runAi(sysConfig, systemInstruction, userPrompt, generationConfig = {}, options = {}) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('GEMINI_API_KEY is not configured on the server.');

    const { primary, fallback, maxRetries } = modelSettings(sysConfig);
    const label = options.label || 'ai';
    const wantsJson = !!options.jsonSchema || generationConfig.responseMimeType === 'application/json';

    const baseConfig = {
        temperature: 0.7,
        ...generationConfig,
        maxOutputTokens: Math.min(Math.max(parseInt(generationConfig.maxOutputTokens) || 4096, MIN_OUTPUT_TOKENS), MAX_OUTPUT_TOKENS),
        ...(wantsJson ? { responseMimeType: 'application/json' } : {}),
        ...(options.jsonSchema ? { responseJsonSchema: options.jsonSchema } : {}),
    };
    const contents = buildContents(options.history, userPrompt);

    const payloadFor = (cap) => (model) => {
        const thinkingConfig = thinkingConfigFor(model, options.thinking);
        return {
            ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
            contents,
            generationConfig: {
                ...baseConfig,
                maxOutputTokens: cap,
                ...(thinkingConfig ? { thinkingConfig } : {}),
            },
        };
    };

    let { data, modelUsed, usedFallback } = await callWithFallback(primary, fallback, maxRetries, apiKey, payloadFor(baseConfig.maxOutputTokens));
    let text = extractText(data);
    let finishReason = data?.candidates?.[0]?.finishReason || null;

    // Cut off by the output cap (thinking counts toward it): one more try with twice the room
    if (finishReason === 'MAX_TOKENS' && (!text.trim() || wantsJson) && baseConfig.maxOutputTokens < MAX_OUTPUT_TOKENS) {
        const bigger = Math.min(baseConfig.maxOutputTokens * 2, MAX_OUTPUT_TOKENS);
        console.warn(`[aiRunner] ${label}: ${modelUsed} hit the output cap; retrying with ${bigger} tokens.`);
        ({ data, modelUsed, usedFallback } = await callWithFallback(modelUsed, fallback, 1, apiKey, payloadFor(bigger)));
        text = extractText(data);
        finishReason = data?.candidates?.[0]?.finishReason || null;
    }

    const usage = data?.usageMetadata || null;
    const counts = usage ? ` in=${usage.promptTokenCount ?? '?'} out=${usage.candidatesTokenCount ?? '?'} thinking=${usage.thoughtsTokenCount ?? 0} cached=${usage.cachedContentTokenCount ?? 0}` : '';
    const log = (finishReason && finishReason !== 'STOP') || !text.trim() ? console.warn : console.log;
    log(`[aiRunner] ${label}: model=${modelUsed} finish=${finishReason || 'none'}${counts}${text.trim() ? '' : ' (empty answer)'}`);

    return { text, modelUsed, usedFallback, finishReason, usage };
}

/**
 * Generate one image with a Gemini image model (generateContent, image output).
 * @returns {{ base64: string, mimeType: string, modelUsed: string }}
 */
async function runImageAi(sysConfig, prompt, { aspectRatio = '1:1', label = 'image' } = {}) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('GEMINI_API_KEY is not configured on the server.');
    const { settings, maxRetries } = modelSettings(sysConfig);
    const primary = settings.aiImageModel || DEFAULT_IMAGE_MODEL;
    const fallback = settings.aiImageFallbackModel || DEFAULT_IMAGE_FALLBACK;

    const payloadFor = () => ({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio } },
    });
    const { data, modelUsed } = await callWithFallback(primary, fallback, maxRetries, apiKey, payloadFor);
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const img = parts.map(p => p.inlineData || p.inline_data).find(d => d && d.data);
    console.log(`[aiRunner] ${label}: model=${modelUsed} finish=${data?.candidates?.[0]?.finishReason || 'none'} image=${img ? 'yes' : 'no'}`);
    if (!img) return { base64: null, mimeType: null, modelUsed };
    return { base64: img.data, mimeType: img.mimeType || img.mime_type || 'image/png', modelUsed };
}

module.exports = {
    runAi,
    runImageAi,
    thinkingConfigFor,
    buildContents,
    extractText,
    DEFAULT_PRIMARY,
    DEFAULT_FALLBACK,
    DEFAULT_RETRIES,
    DEFAULT_IMAGE_MODEL,
};
