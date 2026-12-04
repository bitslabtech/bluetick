/**
 * Builds the quotation PDF (A4) with pdfmake. Layout follows the store owners' sample:
 * centred logo and document title, date/number and party, a black-header items table,
 * totals with the GST split, amount in words, then numbered terms.
 *
 * Rules (see the Quotations plan):
 *  - Disc % column only when at least one line has a discount.
 *  - HSN column only when the store switches it on.
 *  - Amount = qty × rate − discount, before tax, so the column adds up to Sub Total.
 *  - Tax rows show their rate ("CGST @ 9%"); round off shows its sign.
 */
const pdfmake = require('pdfmake');
const { amountInWords } = require('./quotationTotals');

// Same font setup as utils/invoiceGenerator.js (pdfmake is a shared instance): Roboto,
// registered as "Helvetica", has the ₹ sign. Only data-URL images and the font files load.
const roboto = require('pdfmake/fonts/Roboto').Roboto;
pdfmake.setFonts({ Helvetica: roboto });
const FONT_FILES = new Set(Object.values(roboto));
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((p) => FONT_FILES.has(p));

const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED', SGD: 'S$', AUD: 'A$', CAD: 'C$' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const GREY = '#6b7280';
const RULE = '#d1d5db';

function money(value, currency) {
    const code = (currency || 'INR').toUpperCase();
    const n = Number(value) || 0;
    const formatted = new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
        minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(Math.abs(n));
    return `${n < 0 ? '−' : ''}${SYMBOLS[code] || code} ${formatted}`;
}

function formatDate(value) {
    if (!value) return '';
    const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return String(value);
    return `${String(d).padStart(2, '0')}-${MONTHS[m - 1]}-${y}`;
}

const trimNum = (n) => String(Number(n)); // 9.00 -> "9", 1.5 -> "1.5"

function termLines(terms) {
    const lines = String(terms || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return lines.map((line, i) => (/^\(?\d+[).]/.test(line) ? line : `(${i + 1}) ${line}`));
}

const dashedRule = (top = 6, bottom = 6) => ({
    canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.6, dash: { length: 3 }, lineColor: RULE }],
    margin: [0, top, 0, bottom],
});

/**
 * @param {object} q       Quotation (plain object, totals already calculated by the server)
 * @param {object} config  Resolved quotation settings (title, business details, toggles)
 * @param {string|null} logoDataUrl PNG data URL or null
 * @returns {Promise<Buffer>}
 */
async function buildQuotationPdf(q, config, logoDataUrl) {
    const currency = q.currency || 'INR';
    const items = Array.isArray(q.items) ? q.items : [];
    const showDisc = items.some((it) => Number(it.discountPct) > 0);
    const showHsn = !!config.showHsn;

    // ── Header ──────────────────────────────────────────────────────────────
    const header = [];
    if (logoDataUrl) header.push({ image: logoDataUrl, fit: [170, 70], alignment: 'center', margin: [0, 0, 0, 8] });
    header.push({
        text: String(config.title || 'Quotation').toUpperCase(),
        alignment: 'center', fontSize: 20, bold: true, characterSpacing: 5, margin: [0, 0, 0, 4],
    });
    const business = [
        config.businessName ? { text: config.businessName, bold: true, fontSize: 10 } : null,
        config.address ? { text: [config.address, config.state].filter(Boolean).join(', ') } : null,
        (config.phone || config.email) ? { text: [config.phone, config.email].filter(Boolean).join('  ·  ') } : null,
        config.gstin ? { text: `GSTIN: ${config.gstin}` } : null,
    ].filter(Boolean);
    if (business.length) header.push({ stack: business, alignment: 'center', fontSize: 8.5, color: '#374151', margin: [0, 2, 0, 0] });
    header.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 2 }], margin: [0, 10, 0, 10] });

    // ── Quote meta + party ──────────────────────────────────────────────────
    const c = q.customer || {};
    const meta = {
        columns: [
            {
                width: '*',
                stack: [
                    { text: [{ text: 'No: ', color: GREY }, { text: q.number || '', bold: true }] },
                    { text: [{ text: 'Date: ', color: GREY }, formatDate(q.issueDate)] },
                    q.validUntil ? { text: [{ text: 'Valid until: ', color: GREY }, formatDate(q.validUntil)] } : null,
                ].filter(Boolean),
            },
            {
                width: '*',
                alignment: 'right',
                stack: [
                    { text: [{ text: 'Party: ', color: GREY }, { text: c.name || '—', bold: true }] },
                    c.phone ? { text: c.phone } : null,
                    c.email ? { text: c.email } : null,
                    (c.address || c.state) ? { text: [c.address, c.state].filter(Boolean).join(', ') } : null,
                    c.gstin ? { text: `GSTIN: ${c.gstin}` } : null,
                ].filter(Boolean),
            },
        ],
        fontSize: 9.5,
        columnGap: 20,
    };

    // ── Items table ─────────────────────────────────────────────────────────
    const cols = [
        { key: 'sn', label: 'S.N.', width: 26, align: 'center' },
        { key: 'desc', label: 'Description of Goods', width: '*', align: 'left' },
        showHsn ? { key: 'hsn', label: 'HSN', width: 'auto', align: 'center' } : null,
        { key: 'qty', label: 'Qty', width: 'auto', align: 'right' },
        { key: 'unit', label: 'Unit', width: 'auto', align: 'center' },
        { key: 'rate', label: 'Rate', width: 'auto', align: 'right' },
        showDisc ? { key: 'disc', label: 'Disc %', width: 'auto', align: 'right' } : null,
        { key: 'amount', label: `Amount(${SYMBOLS[currency.toUpperCase()] || currency})`, width: 'auto', align: 'right' },
    ].filter(Boolean);

    const headRow = cols.map((col) => ({
        text: col.label, bold: true, color: '#ffffff', fillColor: '#111111', alignment: col.align, margin: [2, 5, 2, 5],
    }));
    const bodyRows = items.map((it, i) => cols.map((col) => {
        const base = { alignment: col.align, margin: [2, 4, 2, 4] };
        switch (col.key) {
            case 'sn': return { ...base, text: String(i + 1) };
            case 'desc': return {
                ...base,
                stack: [
                    { text: it.name || '' },
                    it.sku ? { text: it.sku, fontSize: 7, color: GREY } : null,
                    it.description ? { text: it.description, fontSize: 7.5, color: GREY } : null,
                ].filter(Boolean),
            };
            case 'hsn': return { ...base, text: it.hsn || '' };
            case 'qty': return { ...base, text: trimNum(it.qty) };
            case 'unit': return { ...base, text: it.unit || '' };
            case 'rate': return { ...base, text: money(it.taxableRate ?? it.rate, currency) };
            case 'disc': return { ...base, text: Number(it.discountPct) > 0 ? `${trimNum(it.discountPct)}%` : '–' };
            case 'amount': return { ...base, text: money(it.amount, currency), bold: true };
            default: return { ...base, text: '' };
        }
    }));

    const table = {
        table: { headerRows: 1, dontBreakRows: true, widths: cols.map((col) => col.width), body: [headRow, ...bodyRows] },
        layout: {
            hLineWidth: (i, node) => (i === 0 || i === 1 || i === node.table.body.length ? 0.8 : 0.4),
            vLineWidth: () => 0.4,
            hLineColor: () => RULE,
            vLineColor: () => RULE,
        },
        fontSize: 9,
        margin: [0, 10, 0, 0],
    };

    // ── Totals ──────────────────────────────────────────────────────────────
    const totalRows = [[{ text: 'Sub Total' }, { text: money(q.subtotal, currency), alignment: 'right' }]];
    (q.taxBreakup || []).forEach((t) => {
        totalRows.push([{ text: `${t.type} @ ${trimNum(t.rate)}%` }, { text: `+ ${money(t.amount, currency)}`, alignment: 'right' }]);
    });
    if (Number(q.roundOff) !== 0) {
        const ro = Number(q.roundOff);
        totalRows.push([{ text: 'Round Off' }, { text: `${ro > 0 ? '+ ' : ''}${money(ro, currency)}`, alignment: 'right' }]);
    }
    const totals = {
        unbreakable: true,
        margin: [0, 12, 0, 0],
        columns: [
            { width: '*', text: '' },
            {
                width: 230,
                stack: [
                    { table: { widths: ['*', 'auto'], body: totalRows }, layout: 'noBorders', fontSize: 9.5 },
                    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 230, y2: 0, lineWidth: 1.5 }], margin: [0, 4, 0, 4] },
                    {
                        columns: [
                            { text: 'Grand Total', bold: true, fontSize: 13 },
                            { text: money(q.grandTotal, currency), bold: true, fontSize: 13, alignment: 'right' },
                        ],
                    },
                ],
            },
        ],
    };

    // ── Footer blocks ───────────────────────────────────────────────────────
    const tail = [];
    if (config.showAmountInWords !== false) {
        tail.push({ text: [{ text: 'Amount in words: ', color: GREY }, amountInWords(q.grandTotal, currency)], fontSize: 9, italics: true, margin: [0, 10, 0, 0] });
    }
    tail.push(dashedRule(10, 6));
    if (q.notes) {
        tail.push({ text: 'Notes:', bold: true, fontSize: 8.5 });
        tail.push({ text: q.notes, fontSize: 8, color: '#374151', margin: [0, 1, 0, 8] });
    }
    const terms = termLines(q.terms);
    if (terms.length) {
        tail.push({ text: 'Terms & Conditions:', bold: true, fontSize: 8.5 });
        tail.push({ stack: terms, fontSize: 8, color: '#374151', margin: [0, 1, 0, 0] });
    }

    const docDefinition = {
        pageSize: 'A4',
        pageMargins: [40, 36, 40, 44],
        info: { title: `${config.title || 'Quotation'} ${q.number || ''}`.trim(), creator: 'Bluetick' },
        defaultStyle: { font: 'Helvetica', fontSize: 9.5, color: '#111111' },
        content: [...header, meta, dashedRule(), table, totals, ...tail],
        footer: (current, count) => (count > 1
            ? { text: `${q.number || ''} · Page ${current} of ${count}`, alignment: 'center', fontSize: 7.5, color: GREY, margin: [0, 16, 0, 0] }
            : null),
    };

    return pdfmake.createPdf(docDefinition).getBuffer();
}

module.exports = { buildQuotationPdf, formatDate, termLines };
