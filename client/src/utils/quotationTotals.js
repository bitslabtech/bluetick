/**
 * Quotation totals — the one calculation both the server (saved figures) and the web
 * editor (live preview) use. This is the client copy; the server one lives at server/utils/quotationTotals.js
 * and they must stay identical apart from the module syntax: server/tests/quotationTotals.test.js
 * checks that both give the same results.
 *
 * Work is done in whole paise so rounding never drifts:
 *   1. Line amount = qty × rate − discount (before tax). When rates include GST the rate is
 *      first converted to its pre-tax value, so the Amount column always adds up to Sub Total.
 *   2. Sub Total = sum of line amounts.
 *   3. GST per rate group: CGST + SGST (half each) within the state, IGST for another state.
 *   4. Round off to the nearest rupee (optional).
 *   5. Grand Total = Sub Total + GST + round off.
 */

const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28, 40];

const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
};
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const rupees = (paise) => Number((paise / 100).toFixed(2));

function calculateQuotation({ items = [], supplyType = 'intra', pricesIncludeTax = false, roundOff = true } = {}) {
    const inter = supplyType === 'inter';
    const groups = new Map(); // gstRate -> taxable paise

    let subtotal = 0;
    let discountTotal = 0;

    const lines = items.map((item) => {
        // Quantity in thousandths and rate in whole paise, so qty × rate is exact integer maths
        // (33.33 × 100 is 3332.999… in floating point).
        const qtyMilli = Math.round(Math.max(0, num(item.qty)) * 1000);
        const qty = qtyMilli / 1000;
        const gstRate = clamp(num(item.gstRate), 0, 100);
        const discountPct = clamp(num(item.discountPct), 0, 100);
        const enteredPaise = Math.round(Math.max(0, num(item.rate)) * 100);
        const enteredRate = enteredPaise / 100;
        // Pre-tax rate in paise; with GST-inclusive prices it is not a whole number, so keep it unrounded.
        const ratePaise = pricesIncludeTax ? (enteredPaise * 100) / (100 + gstRate) : enteredPaise;

        const gross = Math.round((qtyMilli * ratePaise) / 1000);
        const discount = Math.round((gross * discountPct) / 100);
        const amount = gross - discount;

        subtotal += amount;
        discountTotal += discount;
        groups.set(gstRate, (groups.get(gstRate) || 0) + amount);

        return {
            ...item,
            qty,
            rate: enteredRate,
            discountPct,
            gstRate,
            taxableRate: rupees(Math.round(ratePaise)),
            discountAmount: rupees(discount),
            amount: rupees(amount),
        };
    });

    const taxBreakup = [];
    let taxTotal = 0;
    [...groups.keys()].sort((a, b) => a - b).forEach((rate) => {
        const taxable = groups.get(rate);
        if (rate <= 0 || taxable <= 0) return;
        if (inter) {
            const igst = Math.round((taxable * rate) / 100);
            taxTotal += igst;
            taxBreakup.push({ type: 'IGST', rate, gstRate: rate, taxable: rupees(taxable), amount: rupees(igst) });
        } else {
            const half = Math.round((taxable * rate) / 200);
            taxTotal += half * 2;
            taxBreakup.push({ type: 'CGST', rate: rate / 2, gstRate: rate, taxable: rupees(taxable), amount: rupees(half) });
            taxBreakup.push({ type: 'SGST', rate: rate / 2, gstRate: rate, taxable: rupees(taxable), amount: rupees(half) });
        }
    });

    const beforeRound = subtotal + taxTotal;
    const grand = roundOff ? Math.round(beforeRound / 100) * 100 : beforeRound;

    return {
        items: lines,
        subtotal: rupees(subtotal),
        discountTotal: rupees(discountTotal),
        taxBreakup,
        taxTotal: rupees(taxTotal),
        roundOff: rupees(grand - beforeRound),
        grandTotal: rupees(grand),
    };
}

// ── Amount in words ────────────────────────────────────────────────────────────
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowThousand(n) {
    const parts = [];
    if (n >= 100) { parts.push(`${ONES[Math.floor(n / 100)]} Hundred`); n %= 100; }
    if (n >= 20) parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''));
    else if (n > 0) parts.push(ONES[n]);
    return parts.join(' ');
}

function wholeInWords(n, indian) {
    if (n === 0) return 'Zero';
    const scales = indian
        ? [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand']]
        : [[1000000000, 'Billion'], [1000000, 'Million'], [1000, 'Thousand']];
    const parts = [];
    for (const [size, name] of scales) {
        if (n >= size) {
            const count = Math.floor(n / size);
            // Above 99 crore the crore count itself can exceed 999.
            parts.push(`${count >= 1000 ? wholeInWords(count, indian) : belowThousand(count)} ${name}`);
            n %= size;
        }
    }
    if (n > 0) parts.push(belowThousand(n));
    return parts.join(' ');
}

function amountInWords(amount, currency = 'INR') {
    const paise = Math.round(Math.abs(num(amount)) * 100);
    const whole = Math.floor(paise / 100);
    const fraction = paise % 100;
    const inr = (currency || 'INR').toUpperCase() === 'INR';
    const unit = inr ? 'Rupees' : (currency || '').toUpperCase();
    let words = `${unit} ${wholeInWords(whole, inr)}`;
    if (fraction) words += ` and ${belowThousand(fraction)} ${inr ? 'Paise' : 'Cents'}`;
    return `${words} Only`;
}

export { GST_RATES, calculateQuotation, amountInWords };
