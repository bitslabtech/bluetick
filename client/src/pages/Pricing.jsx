import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { Check, X } from 'lucide-react';
import PublicLayout from '../components/landing/PublicLayout';

// Everything on this page comes from Superadmin (plans and Meta rates), so it never goes stale.
// The crawler copy of the same text is built in server/routes/seoRender.js (pricingBody).

const PERIODS = [
    { id: 'monthly', label: 'Monthly', field: 'monthlyPrice', months: 1, code: 'month', per: 'month' },
    { id: 'halfYearly', label: '6 Months', field: 'halfYearlyPrice', months: 6, code: 'half-year', per: '6 months' },
    { id: 'yearly', label: 'Yearly', field: 'yearlyPrice', months: 12, code: 'year', per: 'year' },
];

const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
const money = (plan, amount) => `${SYMBOLS[plan.currency] || `${plan.currency || 'INR'} `}${Number(amount).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const count = (n) => (n === -1 ? 'Unlimited' : Number(n || 0).toLocaleString('en-IN'));

const LIMITS = [
    ['Messages per month', p => count(p.messageLimit)],
    ['Contacts', p => count(p.contactLimit)],
    ['Message templates', p => count(p.templateLimit)],
    ['Team members', p => count(p.teamMemberLimit)],
    ['Chatbot flows', p => (p.flowBotEnabled ? count(p.flowLimit) : false)],
    ['AI tokens', p => count(p.aiTokensAllowance)],
    ['Online stores', p => (p.allowWaStore ? count(p.waStoreLimit) : false)],
    ['Digital business cards', p => (p.allowVcard ? count(p.vcardLimit) : false)],
    ['Meta Ads manager', p => !!p.allowMetaAds],
    ['Click-to-WhatsApp analytics', p => !!p.allowCtwaAnalytics],
    ['API access', p => !!p.allowApiAccess],
];

function Cell({ value }) {
    if (value === true) return <Check aria-label="Included" className="w-5 h-5 text-emerald-600 mx-auto" />;
    if (!value || value === '0') return <X aria-label="Not included" className="w-4 h-4 text-slate-300 mx-auto" />;
    return <span className="font-semibold text-slate-800">{value}</span>;
}

export default function Pricing() {
    const [plans, setPlans] = useState(null);
    const [rates, setRates] = useState(null);
    const [period, setPeriod] = useState('yearly');

    useEffect(() => {
        const api = import.meta.env.VITE_API_URL;
        axios.get(`${api}/api/plans/public`).then(r => setPlans(Array.isArray(r.data) ? r.data : [])).catch(() => setPlans([]));
        axios.get(`${api}/api/plans/meta-rates`).then(r => setRates(r.data?.rates ? r.data : null)).catch(() => {});
    }, []);

    const list = plans || [];
    const periods = PERIODS.filter(p => list.some(plan => Number(plan[p.field]) > 0));
    const active = periods.find(p => p.id === period) || periods[0] || PERIODS[0];
    // Feature rows defined in Superadmin: any feature that at least one plan includes
    const featureNames = [...new Set(list.flatMap(p => (p.coreFeatures || []).map(f => (f.name || '').trim())).filter(Boolean))];
    const featureValue = (plan, name) => {
        const f = (plan.coreFeatures || []).find(x => (x.name || '').trim() === name);
        if (!f || f.qty === '✗') return false;
        return !f.qty || f.qty === '✓' ? true : f.qty;
    };
    const rows = [
        ...LIMITS.map(([label, get]) => ({ label, get })),
        ...featureNames.map(name => ({ label: name, get: p => featureValue(p, name) })),
    ].filter(row => list.some(p => { const v = row.get(p); return v && v !== '0'; }));
    const trialDays = Math.max(0, ...list.map(p => p.trialDays || 0));

    return (
        <PublicLayout title="WhatsApp Business API Pricing & Plans" fullWidth>
            <div className="pt-28 pb-20 px-4 sm:px-6 max-w-6xl mx-auto text-slate-700">
                <header className="text-center mb-10">
                    <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-slate-900 mb-4">WhatsApp Business API pricing</h1>
                    <p className="text-lg max-w-2xl mx-auto">
                        Pick a OneDash plan for the software. Meta charges separately for the template messages you send.
                        {trialDays > 0 && ` Plans start with a ${trialDays}-day free trial.`}
                    </p>
                </header>

                {plans === null && <p className="text-center py-20">Loading plans…</p>}
                {plans && !plans.length && (
                    <p className="text-center py-20">Plans could not be loaded. <Link to="/contact" className="font-semibold text-indigo-600">Contact us</Link> for pricing.</p>
                )}

                {list.length > 0 && (
                    <>
                        <div className="flex justify-center mb-8">
                            <div className="inline-flex bg-slate-200/60 p-1 rounded-2xl gap-1" role="group" aria-label="Billing period">
                                {periods.map(p => (
                                    <button key={p.id} onClick={() => setPeriod(p.id)} aria-pressed={active.id === p.id}
                                        className={`min-h-[44px] px-5 rounded-xl text-sm font-bold ${active.id === p.id ? 'bg-white text-slate-900 shadow' : 'text-slate-600'}`}>
                                        {p.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <section aria-label="Plans" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4 mb-16">
                            {list.map(plan => {
                                const total = Number(plan[active.field]);
                                const hasPeriod = total > 0;
                                const amount = hasPeriod ? total : Number(plan.monthlyPrice || plan.price || 0);
                                const full = Number(plan.monthlyPrice) * active.months;
                                const saving = hasPeriod && active.months > 1 && full > total ? Math.round((1 - total / full) * 100) : 0;
                                return (
                                    <article key={plan.id} className={`flex flex-col rounded-3xl bg-white border p-6 ${plan.isPopular ? 'border-indigo-500 shadow-lg' : 'border-slate-200'}`}>
                                        <h2 className="text-xl font-bold text-slate-900">{plan.name}{plan.isPopular && <span className="ml-2 text-xs font-bold text-indigo-600">Popular</span>}</h2>
                                        <p className="text-sm mt-1 min-h-[40px]">{plan.description}</p>
                                        <p className="mt-4"><span className="text-3xl font-extrabold text-slate-900">{amount ? money(plan, amount) : 'Free'}</span>
                                            {amount > 0 && <span className="text-sm font-semibold"> / {hasPeriod ? active.per : 'month'}</span>}</p>
                                        <p className="text-xs mt-1 min-h-[32px]">
                                            {hasPeriod && active.months > 1 && `About ${money(plan, total / active.months)} a month${saving ? `, ${saving}% less than monthly` : ''}. `}
                                            {plan.taxEnabled && plan.taxText}
                                        </p>
                                        <ul className="mt-4 mb-6 space-y-2 text-sm flex-1">
                                            {LIMITS.slice(0, 4).map(([label, get]) => (
                                                <li key={label} className="flex justify-between gap-3"><span>{label}</span><strong className="text-slate-900">{get(plan) || '—'}</strong></li>
                                            ))}
                                        </ul>
                                        <Link to={`/register?plan=${plan.id}&interval=${hasPeriod ? active.code : 'month'}`}
                                            className="min-h-[44px] inline-flex items-center justify-center rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700">
                                            Start with {plan.name}
                                        </Link>
                                    </article>
                                );
                            })}
                        </section>

                        <section className="mb-16">
                            <h2 className="text-2xl font-bold text-slate-900 mb-4">Compare plans</h2>
                            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                                <table className="w-full text-sm min-w-[600px]">
                                    <thead><tr className="border-b border-slate-200">
                                        <th scope="col" className="text-left p-3">Feature</th>
                                        {list.map(p => <th key={p.id} scope="col" className="p-3 text-slate-900">{p.name}</th>)}
                                    </tr></thead>
                                    <tbody>
                                        {rows.map(row => (
                                            <tr key={row.label} className="border-b border-slate-100 last:border-0">
                                                <th scope="row" className="text-left font-medium p-3">{row.label}</th>
                                                {list.map(p => <td key={p.id} className="p-3 text-center"><Cell value={row.get(p)} /></td>)}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </>
                )}

                {rates && (
                    <section className="mb-16">
                        <h2 className="text-2xl font-bold text-slate-900 mb-2">Meta message charges ({rates.country})</h2>
                        <p className="mb-4">These are Meta's per-message charges. Meta bills them to you directly; they are not part of the OneDash plan price.
                            They vary by the recipient's country{rates.updatedAt && ` and were last updated here on ${new Date(rates.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`}.</p>
                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                            {[['Marketing', rates.rates.marketing], ['Utility', rates.rates.utility], ['Authentication', rates.rates.authentication], ['Service', rates.rates.service]].map(([label, value]) => (
                                <div key={label} className="rounded-2xl bg-white border border-slate-200 p-4">
                                    <dt className="text-sm">{label}</dt>
                                    <dd className="text-xl font-bold text-slate-900">{Number.isNaN(Number(value)) ? value : `${rates.symbol}${value}`}</dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                )}

                <section className="text-center">
                    <h2 className="text-2xl font-bold text-slate-900 mb-2">Need something different?</h2>
                    <p className="mb-4">Talk to us about higher limits or a custom setup.</p>
                    <Link to="/contact" className="min-h-[44px] inline-flex items-center justify-center px-6 rounded-xl border border-slate-300 font-bold text-slate-900">Contact us</Link>
                </section>
            </div>
        </PublicLayout>
    );
}
