/** Quotation totals: GST split, inclusive prices, round off, words, and the client copy. */
const fs = require('fs');
const path = require('path');
const { calculateQuotation, amountInWords } = require('../utils/quotationTotals');

const sample = { items: [{ name: 'MAGIC HANDLE PROFILE ROSEGOLD 2400MM', qty: 1, rate: 2750, discountPct: 50, gstRate: 18 }] };

test("store owners' sample: ₹2,750 − 50% + 18% GST = ₹1,623.00", () => {
    const t = calculateQuotation({ ...sample, supplyType: 'intra', roundOff: true });
    expect(t.subtotal).toBe(1375);
    expect(t.items[0].amount).toBe(1375); // Amount column is before tax, so it adds up to Sub Total
    expect(t.taxBreakup).toEqual([
        { type: 'CGST', rate: 9, gstRate: 18, taxable: 1375, amount: 123.75 },
        { type: 'SGST', rate: 9, gstRate: 18, taxable: 1375, amount: 123.75 },
    ]);
    expect(t.roundOff).toBe(0.5);
    expect(t.grandTotal).toBe(1623);
});

test('another state uses IGST at the full rate', () => {
    const t = calculateQuotation({ ...sample, supplyType: 'inter' });
    expect(t.taxBreakup).toEqual([{ type: 'IGST', rate: 18, gstRate: 18, taxable: 1375, amount: 247.5 }]);
    expect(t.grandTotal).toBe(1623);
});

test('mixed GST rates are taxed per rate group', () => {
    const t = calculateQuotation({
        items: [
            { name: 'A', qty: 2, rate: 100, gstRate: 5 },
            { name: 'B', qty: 1, rate: 1000, gstRate: 18 },
            { name: 'C', qty: 3, rate: 50, gstRate: 0 },
        ],
        roundOff: false,
    });
    expect(t.subtotal).toBe(1350);
    expect(t.taxBreakup.map((r) => [r.type, r.rate, r.amount])).toEqual([
        ['CGST', 2.5, 5], ['SGST', 2.5, 5], ['CGST', 9, 90], ['SGST', 9, 90],
    ]);
    expect(t.taxTotal).toBe(190);
    expect(t.grandTotal).toBe(1540);
});

test('rates that include GST are shown and summed before tax', () => {
    const t = calculateQuotation({ items: [{ name: 'X', qty: 1, rate: 118, gstRate: 18 }], pricesIncludeTax: true });
    expect(t.items[0].taxableRate).toBe(100);
    expect(t.subtotal).toBe(100);
    expect(t.taxTotal).toBe(18);
    expect(t.grandTotal).toBe(118);
});

test('round off goes down as well as up, and can be switched off', () => {
    const down = calculateQuotation({ items: [{ name: 'X', qty: 1, rate: 100.3 }] });
    expect(down.roundOff).toBe(-0.3);
    expect(down.grandTotal).toBe(100);
    const off = calculateQuotation({ items: [{ name: 'X', qty: 1, rate: 100.3 }], roundOff: false });
    expect(off.roundOff).toBe(0);
    expect(off.grandTotal).toBe(100.3);
});

test('decimal quantities and discounts stay exact to the paisa', () => {
    const t = calculateQuotation({ items: [{ name: 'Cable', qty: 2.5, rate: 33.33, discountPct: 10, gstRate: 18 }], roundOff: false });
    // 2.5 × 33.33 = 83.325 → 83.33 (8333 paise); 10% = 833 paise → 75.00
    expect(t.items[0].discountAmount).toBe(8.33);
    expect(t.subtotal).toBe(75);
    expect(t.grandTotal).toBe(88.5);
});

test('amount in words uses the Indian system', () => {
    expect(amountInWords(1623)).toBe('Rupees One Thousand Six Hundred Twenty-Three Only');
    expect(amountInWords(1622.5)).toBe('Rupees One Thousand Six Hundred Twenty-Two and Fifty Paise Only');
    expect(amountInWords(12500000)).toBe('Rupees One Crore Twenty-Five Lakh Only');
    expect(amountInWords(0)).toBe('Rupees Zero Only');
    expect(amountInWords(1000000, 'USD')).toBe('USD One Million Only');
});

test('the web client copy is the same code as the server copy', () => {
    const serverFile = path.join(__dirname, '..', 'utils', 'quotationTotals.js');
    const clientFile = path.join(__dirname, '..', '..', 'client', 'src', 'utils', 'quotationTotals.js');
    if (!fs.existsSync(clientFile)) return; // server-only checkout
    const body = (file) => fs.readFileSync(file, 'utf8')
        .replace(/^\/\*\*[\s\S]*?\*\/\n/, '') // header comment differs
        .replace(/^(module\.exports = |export )\{[^}]*\};?\s*$/m, '');
    expect(body(clientFile)).toBe(body(serverFile));
});
