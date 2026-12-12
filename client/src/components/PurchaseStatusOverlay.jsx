import { useEffect, useState } from 'react';
import { CheckCircle2, LayoutDashboard, FileText, MessageCircle } from 'lucide-react';
import { getDateConfig } from '../utils/dateFormat';

const API = import.meta.env.VITE_API_URL || '';

// "10 Jan 2027" in the account's timezone; null when there is no (valid) expiry.
const formatExpiry = (value) => {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    try {
        return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: getDateConfig().timeZone }).format(d);
    } catch {
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }
};

// Rotating lines on the loader, so a slow confirmation never looks frozen.
const SETUP_STEPS = [
    'Confirming your payment…',
    'Activating your plan…',
    'Preparing your invoice…',
    'Setting things up for you…',
];

// Mounted only while verifying, so the steps start from the first line every time.
const VerifyingLoader = () => {
    const [step, setStep] = useState(0);

    useEffect(() => {
        const t = setInterval(() => setStep(s => Math.min(s + 1, SETUP_STEPS.length - 1)), 1800);
        return () => clearInterval(t);
    }, []);

    return (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" role="status" aria-live="polite">
            <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl shadow-xl flex flex-col items-center max-w-sm w-full">
                <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mb-5" />
                <h3 className="text-lg font-bold text-slate-900 dark:text-white text-center">Payment received</h3>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-2 text-center min-h-[1.25rem]">
                    {SETUP_STEPS[step]}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-4 text-center">
                    Please don't close or refresh this page.
                </p>
            </div>
        </div>
    );
};

/**
 * Full-screen state shown after the payment gateway closes.
 *  - stage 'verifying': loader while the server confirms the payment, activates the plan
 *    and sends the invoice (this can take several seconds).
 *  - stage 'success': the plan is active; buttons for Dashboard and View Invoice.
 */
const PurchaseStatusOverlay = ({ stage, planName, planExpiry, invoice, onDashboard }) => {
    if (!stage) return null;
    if (stage === 'verifying') return <VerifyingLoader />;

    const invoiceSentOnWhatsApp = invoice?.whatsappStatus === 'sent';
    const expiryLabel = formatExpiry(planExpiry);

    return (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="purchase-success-title">
            <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl shadow-xl flex flex-col items-center max-w-md w-full">
                <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-900/40 flex items-center justify-center mb-4">
                    <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400" />
                </div>
                <h3 id="purchase-success-title" className="text-xl font-bold text-slate-900 dark:text-white text-center">
                    You're all set! 🎉
                </h3>
                <p className="text-slate-600 dark:text-slate-300 text-sm mt-2 text-center">
                    Your <strong className="font-semibold text-slate-900 dark:text-white">{planName || 'new'}</strong> plan{' '}
                    {expiryLabel
                        ? <>is active until <strong className="font-semibold text-slate-900 dark:text-white">{expiryLabel}</strong>.</>
                        : <>is now active.</>}
                </p>

                <div className="mt-5 w-full rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 p-4 flex gap-3 items-start">
                    <MessageCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        {invoiceSentOnWhatsApp
                            ? <>Your invoice{invoice.invoiceNumber ? ` ${invoice.invoiceNumber}` : ''} has been sent to your registered WhatsApp number.</>
                            : invoice?.id
                                ? <>Your invoice{invoice.invoiceNumber ? ` ${invoice.invoiceNumber}` : ''} is ready. You can view or download it any time from Billing.</>
                                : <>Your invoice will appear in Billing shortly.</>}
                    </p>
                </div>

                <div className="mt-6 w-full flex flex-col sm:flex-row gap-3">
                    <button
                        type="button"
                        onClick={onDashboard}
                        autoFocus
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 px-4 whitespace-nowrap transition-colors"
                    >
                        <LayoutDashboard className="w-4 h-4 shrink-0" /> Dashboard
                    </button>
                    {invoice?.id && (
                        <a
                            href={`${API}/api/invoices/my/${invoice.id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 font-semibold py-3 px-4 whitespace-nowrap transition-colors"
                        >
                            <FileText className="w-4 h-4" /> View Invoice
                        </a>
                    )}
                </div>
            </div>
        </div>
    );
};

export default PurchaseStatusOverlay;
