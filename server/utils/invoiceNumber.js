const { sequelize } = require('../config/database');

/**
 * Pure function to format an invoice number based on config and sequence.
 * Supports {PREFIX}, {YYYY}, {YY}, {MM}, {DD}, {FY}, {SEQ}
 *
 * @param {object} ic - invoiceConfig block
 * @param {number} sequence - The sequence number to format
 * @param {Date} [date] - Optional date to use for FY/YYYY. Defaults to new Date()
 * @returns {string} Formatted invoice string
 */
function formatInvoiceNumber(ic, sequence, date = new Date()) {
    const prefix = ic.invoicePrefix || 'INV';
    let format = ic.invoiceFormat || '{PREFIX}-{YYYY}-{SEQ}'; // Fallback to old format logic basically
    const padding = parseInt(ic.invoiceSequencePadding) || 4;
    
    const year = date.getFullYear();
    const month = date.getMonth(); // 0-indexed (0 = Jan, 3 = Apr)
    
    // FY calculation (Indian Financial Year: April 1 to March 31)
    let fyStartYear = year;
    if (month < 3) {
        fyStartYear = year - 1;
    }
    const fyEndYear = (fyStartYear + 1).toString().slice(-2);
    const fyString = `${fyStartYear.toString().slice(-2)}-${fyEndYear}`;
    
    const placeholders = {
        '{PREFIX}': prefix,
        '{YYYY}': year,
        '{YY}': year.toString().slice(-2),
        '{MM}': String(month + 1).padStart(2, '0'),
        '{DD}': String(date.getDate()).padStart(2, '0'),
        '{FY}': fyString,
        '{SEQ}': String(sequence).padStart(padding, '0')
    };
    
    return format.replace(/{PREFIX}|{YYYY}|{YY}|{MM}|{DD}|{FY}|{SEQ}/g, match => placeholders[match]);
}

const COUNTER = 'invoice';

/** Keep settings.invoiceConfig.currentInvoiceSequence in step with the counter (until 5g release 2). One statement,
 * so no other settings key is touched. */
async function mirrorToSettings(value, transaction) {
    await sequelize.query(
        `UPDATE "SystemConfigs"
            SET "settings" = jsonb_set("settings"::jsonb, '{invoiceConfig,currentInvoiceSequence}', to_jsonb(:value::int))::json
          WHERE "id" = 1 AND json_typeof("settings"->'invoiceConfig') = 'object'`,
        { replacements: { value }, transaction });
}

/** The {SEQ} the next invoice will get (InvoiceCounters, migration 0018), or null if the row is missing. */
async function readInvoiceCounter(transaction) {
    const [rows] = await sequelize.query(
        `SELECT "nextValue" FROM "InvoiceCounters" WHERE "name" = :name`,
        { replacements: { name: COUNTER }, transaction });
    return rows[0] ? rows[0].nextValue : null;
}

/**
 * Give the next invoice number to `use(invoiceNumber, transaction)` and raise the counter only if `use` succeeds.
 *
 * The counter row is locked for the whole transaction, so concurrent payments queue and never get the same
 * number. `use` should insert the invoice with the given transaction: if it throws, everything rolls back and
 * the number is given to the next invoice instead (no gap in the series). A number that is already on an
 * invoice (for example after the next number was set by hand) is skipped.
 *
 * @param {object} invoiceConfig - settings.invoiceConfig (format, prefix, padding)
 * @param {(invoiceNumber: string, transaction: object) => Promise<any>} use
 * @param {{ date?: Date }} [options] - the date used for {YYYY}/{FY}/... (defaults to now)
 * @returns whatever `use` returns
 */
async function withNextInvoiceNumber(invoiceConfig, use, { date = new Date() } = {}) {
    const ic = invoiceConfig || {};
    return sequelize.transaction(async (transaction) => {
        const [rows] = await sequelize.query(
            `INSERT INTO "InvoiceCounters" ("name", "nextValue", "updatedAt") VALUES (:name, :start, NOW())
             ON CONFLICT ("name") DO UPDATE SET "name" = EXCLUDED."name"
             RETURNING "nextValue"`,
            { replacements: { name: COUNTER, start: startValue(ic) }, transaction });
        let seq = rows[0].nextValue;
        let invoiceNumber = formatInvoiceNumber(ic, seq, date);
        for (let skipped = 0; await numberIsUsed(invoiceNumber, transaction); skipped++) {
            if (skipped >= 1000) throw new Error(`Invoice numbers ${formatInvoiceNumber(ic, rows[0].nextValue, date)} onward are all used`);
            console.warn(`[INVOICE] ${invoiceNumber} is already used; skipping to the next number`);
            seq += 1;
            invoiceNumber = formatInvoiceNumber(ic, seq, date);
        }

        const result = await use(invoiceNumber, transaction);

        await sequelize.query(
            `UPDATE "InvoiceCounters" SET "nextValue" = :next, "updatedAt" = NOW() WHERE "name" = :name`,
            { replacements: { name: COUNTER, next: seq + 1 }, transaction });
        await mirrorToSettings(seq + 1, transaction);
        return result;
    });
}

/**
 * Set the number the next invoice gets (the admin's "next number" box). Refuses a number that is already on an
 * invoice with the current format, so a typo cannot make the next payment fail.
 * @returns {{ ok: true, nextValue: number } | { ok: false, error: string, invoiceNumber?: string }}
 */
async function setNextInvoiceNumber(invoiceConfig, next) {
    const value = Number(next);
    if (!Number.isInteger(value) || value < 1 || value > 999999999) {
        return { ok: false, error: 'The next invoice number must be a whole number from 1 to 999999999.' };
    }
    const ic = invoiceConfig || {};
    return sequelize.transaction(async (transaction) => {
        const invoiceNumber = formatInvoiceNumber(ic, value);
        if (await numberIsUsed(invoiceNumber, transaction)) {
            return { ok: false, error: `Invoice ${invoiceNumber} already exists. Pick a higher number.`, invoiceNumber };
        }
        await sequelize.query(
            `INSERT INTO "InvoiceCounters" ("name", "nextValue", "updatedAt") VALUES (:name, :value, NOW())
             ON CONFLICT ("name") DO UPDATE SET "nextValue" = EXCLUDED."nextValue", "updatedAt" = NOW()`,
            { replacements: { name: COUNTER, value }, transaction });
        await mirrorToSettings(value, transaction);
        return { ok: true, nextValue: value };
    });
}

function startValue(ic) {
    for (const v of [ic.currentInvoiceSequence, ic.invoiceStartNumber]) {
        const n = Number(v);
        if (Number.isInteger(n) && n > 0 && n <= 999999999) return n;
    }
    return 1;
}

async function numberIsUsed(invoiceNumber, transaction) {
    const [rows] = await sequelize.query(
        `SELECT 1 FROM "Invoices" WHERE "invoiceNumber" = :invoiceNumber LIMIT 1`,
        { replacements: { invoiceNumber }, transaction });
    return rows.length > 0;
}

module.exports = { withNextInvoiceNumber, setNextInvoiceNumber, readInvoiceCounter, formatInvoiceNumber };
