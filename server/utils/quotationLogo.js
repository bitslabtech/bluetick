/**
 * Loads a store logo for the quotation PDF and returns it as a PNG data URL (pdfmake only
 * reads PNG/JPEG data URLs; store logos are saved as WebP). Returns null on any problem,
 * so a missing or broken logo never blocks the PDF.
 *
 * The logo URL is owner-supplied text, so remote fetches are limited to https on public
 * addresses (checked at connect time, which also covers DNS rebinding), 3 MB, 5 s and no
 * redirects. Local uploads are read from disk instead of over HTTP.
 */
const path = require('path');
const fs = require('fs/promises');
const dns = require('dns');
const net = require('net');
const axios = require('axios');
const sharp = require('sharp');

const UPLOADS_DIR = path.join(__dirname, '..', 'public', 'uploads');
const MAX_BYTES = 3 * 1024 * 1024;

function isPrivateAddress(ip) {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) ||
            (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
    }
    if (net.isIPv6(ip)) {
        const v = ip.toLowerCase();
        if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
        return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') ||
            v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb');
    }
    return true;
}

// dns.lookup replacement that refuses private addresses at connect time.
function publicOnlyLookup(hostname, options, callback) {
    dns.lookup(hostname, { ...options, all: false }, (err, address, family) => {
        if (err) return callback(err);
        if (isPrivateAddress(address)) return callback(new Error('Logo host resolves to a private address'));
        callback(null, address, family);
    });
}

async function readLocalUpload(pathname) {
    const rel = decodeURIComponent(pathname.slice('/uploads/'.length));
    const full = path.resolve(UPLOADS_DIR, rel);
    if (!full.startsWith(UPLOADS_DIR + path.sep)) return null; // path traversal
    const stat = await fs.stat(full);
    if (!stat.isFile() || stat.size > MAX_BYTES) return null;
    return fs.readFile(full);
}

async function fetchRemote(url) {
    const res = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 5000,
        maxRedirects: 0,
        maxContentLength: MAX_BYTES,
        lookup: publicOnlyLookup,
        validateStatus: (s) => s === 200,
    });
    if (!String(res.headers['content-type'] || '').startsWith('image/')) return null;
    return Buffer.from(res.data);
}

async function loadLogoDataUrl(logoUrl) {
    if (!logoUrl || typeof logoUrl !== 'string') return null;
    try {
        let raw = null;
        if (logoUrl.startsWith('/uploads/')) {
            raw = await readLocalUpload(logoUrl);
        } else {
            const u = new URL(logoUrl);
            if (u.pathname.startsWith('/uploads/')) {
                // Local storage saves absolute URLs to this server; prefer the file on disk.
                raw = await readLocalUpload(u.pathname).catch(() => null);
            }
            if (!raw && u.protocol === 'https:') raw = await fetchRemote(u.toString());
        }
        if (!raw) return null;
        const png = await sharp(raw)
            .resize({ width: 600, height: 300, fit: 'inside', withoutEnlargement: true })
            .png()
            .toBuffer();
        return `data:image/png;base64,${png.toString('base64')}`;
    } catch (e) {
        console.warn('[Quotation PDF] Logo skipped:', e.message);
        return null;
    }
}

module.exports = { loadLogoDataUrl, isPrivateAddress };
