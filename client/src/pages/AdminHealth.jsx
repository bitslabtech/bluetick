import { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import axios from 'axios';
import {
    RefreshCw, Database, Server, Activity, Clock, Inbox, Globe, Settings2, ChevronDown, ChevronRight,
} from 'lucide-react';
import AdminHeader from '../components/AdminHeader';
import ThemeToggle from '../components/ThemeToggle';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { formatDateTime, formatRelative } from '../utils/dateFormat';

const API = import.meta.env.VITE_API_URL;

const STATUS_STYLE = {
    ok: { dot: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400', label: 'OK', banner: 'bg-emerald-50 border-emerald-200 dark:bg-emerald-900/10 dark:border-emerald-900/30' },
    degraded: { dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400', label: 'Needs attention', banner: 'bg-amber-50 border-amber-200 dark:bg-amber-900/10 dark:border-amber-900/30' },
    down: { dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400', label: 'Down', banner: 'bg-red-50 border-red-200 dark:bg-red-900/10 dark:border-red-900/30' },
    not_configured: { dot: 'bg-slate-300 dark:bg-slate-600', text: 'text-slate-500 dark:text-slate-400', label: 'Not set up', banner: '' },
    pending: { dot: 'bg-slate-300 dark:bg-slate-600 animate-pulse', text: 'text-slate-500', label: 'Checking…', banner: '' },
};
const styleOf = (s) => STATUS_STYLE[s] || STATUS_STYLE.pending;

const GROUPS = [
    { key: 'core', label: 'Core', icon: Database },
    { key: 'server', label: 'Server', icon: Server },
    { key: 'api', label: 'API traffic', icon: Activity },
    { key: 'jobs', label: 'Background jobs', icon: Clock },
    { key: 'queues', label: 'Queues', icon: Inbox },
    { key: 'external', label: 'External services', icon: Globe },
    { key: 'config', label: 'Configuration', icon: Settings2 },
];

const fmtUptime = (sec) => {
    if (!sec && sec !== 0) return '—';
    const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};
const fmtInterval = (ms) => (ms >= 3600000 ? `${ms / 3600000}h` : ms >= 60000 ? `${ms / 60000}m` : `${ms / 1000}s`);

const Dot = ({ status, className = '' }) => <span className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${styleOf(status).dot} ${className}`} />;

const DetailValue = ({ value }) => {
    if (value === null || value === undefined || value === '') return <span className="text-slate-400">—</span>;
    if (typeof value === 'boolean') return <span>{value ? 'Yes' : 'No'}</span>;
    if (Array.isArray(value)) return <span>{value.length ? value.join(', ') : 'None'}</span>;
    if (typeof value === 'object') return <span>{Object.entries(value).map(([k, v]) => `${k}: ${v}`).join(' · ')}</span>;
    return <span>{String(value)}</span>;
};

const JobsTable = ({ jobs }) => (
    <div className="overflow-x-auto">
        <table className="w-full text-xs">
            <thead>
                <tr className="text-left text-slate-500 dark:text-slate-400">
                    <th className="py-1.5 pr-3 font-semibold">Job</th>
                    <th className="py-1.5 pr-3 font-semibold">Every</th>
                    <th className="py-1.5 pr-3 font-semibold">Last run</th>
                    <th className="py-1.5 pr-3 font-semibold">Took</th>
                    <th className="py-1.5 pr-3 font-semibold">Runs / failed</th>
                    <th className="py-1.5 font-semibold">Last error</th>
                </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {jobs.map((j) => (
                    <tr key={j.name} className="text-slate-700 dark:text-slate-300">
                        <td className="py-1.5 pr-3"><span className="flex items-center gap-2"><Dot status={j.status} />{j.label}</span></td>
                        <td className="py-1.5 pr-3">{fmtInterval(j.intervalMs)}</td>
                        <td className="py-1.5 pr-3">{j.running ? 'Running now' : j.lastRunAt ? formatRelative(j.lastRunAt) : 'Not yet (first run pending)'}</td>
                        <td className="py-1.5 pr-3">{j.lastDurationMs != null ? `${j.lastDurationMs}ms` : '—'}</td>
                        <td className="py-1.5 pr-3">{j.runs} / {j.failures}</td>
                        <td className="py-1.5 text-red-500 break-all">{j.lastError || ''}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
);

const CheckRow = ({ check, onRecheck, busy }) => {
    const [open, setOpen] = useState(false);
    const s = styleOf(check.status);
    const jobs = check.details?.jobs;
    const details = check.details && !jobs ? Object.entries(check.details) : [];
    return (
        <div className="border-b last:border-b-0 border-slate-100 dark:border-white/5">
            <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                {open ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                <Dot status={check.status} />
                <span className="font-semibold text-sm text-slate-900 dark:text-white w-52 shrink-0 truncate">{check.label}</span>
                <span className={`text-xs font-bold w-28 shrink-0 ${s.text}`}>{s.label}</span>
                <span className="text-sm text-slate-600 dark:text-slate-300 truncate flex-1">{check.message}</span>
                {check.latencyMs != null && check.checkedAt && <span className="text-xs text-slate-400 shrink-0 hidden md:inline">{check.latencyMs}ms</span>}
            </button>
            {open && (
                <div className="px-4 pb-4 pl-11 space-y-3">
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span>Checked: {check.checkedAt ? formatDateTime(check.checkedAt) : 'not yet'}</span>
                        {check.since && <span>In this state since: {formatDateTime(check.since)}</span>}
                        <span>Checked every {fmtInterval(check.intervalMs)}</span>
                        {check.critical && <span className="font-semibold text-red-500">Critical: app is down if this is down</span>}
                    </div>
                    {jobs && <JobsTable jobs={jobs} />}
                    {details.length > 0 && (
                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs">
                            {details.map(([k, v]) => (
                                <div key={k} className="flex gap-2">
                                    <dt className="text-slate-500 dark:text-slate-400 min-w-32">{k}</dt>
                                    <dd className="text-slate-800 dark:text-slate-200 break-all"><DetailValue value={v} /></dd>
                                </div>
                            ))}
                        </dl>
                    )}
                    <button type="button" disabled={busy} onClick={() => onRecheck(check.id)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50 flex items-center gap-1.5">
                        <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Check again
                    </button>
                </div>
            )}
        </div>
    );
};

const RouteList = ({ title, rows, render }) => (
    <div>
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">{title}</h4>
        {rows.length === 0 ? <p className="text-xs text-slate-400">None</p> : (
            <ul className="space-y-1">
                {rows.map((r) => (
                    <li key={r.route} className="flex justify-between gap-3 text-xs">
                        <code className="text-slate-700 dark:text-slate-300 truncate">{r.route}</code>
                        <span className="text-slate-500 dark:text-slate-400 shrink-0">{render(r)}</span>
                    </li>
                ))}
            </ul>
        )}
    </div>
);

const ApiPanel = ({ api }) => {
    const [win, setWin] = useState('last15');
    const m = api?.[win];
    if (!m) return null;
    const stat = (label, value) => (
        <div className="bg-slate-50 dark:bg-white/5 rounded-xl px-4 py-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">{value}</div>
        </div>
    );
    return (
        <div className="px-4 py-4 border-t border-slate-100 dark:border-white/5 space-y-4">
            <div className="flex gap-2">
                {[['last5', '5 min'], ['last15', '15 min'], ['last60', '60 min']].map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setWin(k)}
                        className={`px-3 py-1 rounded-full text-xs font-bold border ${win === k ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'}`}>{l}</button>
                ))}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {stat('Requests', m.requests.toLocaleString())}
                {stat('Per minute', m.perMinute)}
                {stat('Server errors (5xx)', `${m.errors5xx} · ${m.errorRate5xx}%`)}
                {stat('Client errors (4xx)', m.errors4xx)}
                {stat('Latency p50 / p95', m.p50Ms != null ? `${m.p50Ms} / ${m.p95Ms}ms` : '—')}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <RouteList title="Slowest routes (avg)" rows={m.slowest} render={(r) => `${r.avgMs}ms avg · ${r.maxMs}ms max · ${r.count} req`} />
                <RouteList title="Routes with server errors" rows={m.failing} render={(r) => `${r.errors5xx} of ${r.count}`} />
            </div>
            <p className="text-[11px] text-slate-400">Latency values are rounded up to the nearest bucket. Counts cover this server instance only and reset on restart.</p>
        </div>
    );
};

const Timeline = ({ points }) => {
    if (!points.length) return <p className="text-xs text-slate-400">History builds up one point per minute after the server starts.</p>;
    // Squeeze up to 24h of minutes into at most 144 bars (worst status in each slot).
    const slots = Math.min(144, points.length);
    const per = Math.ceil(points.length / slots);
    const rank = { ok: 0, degraded: 1, down: 2 };
    const bars = [];
    for (let i = 0; i < points.length; i += per) {
        const chunk = points.slice(i, i + per);
        const worst = chunk.reduce((w, p) => ((rank[p.overall] || 0) > (rank[w] || 0) ? p.overall : w), 'ok');
        bars.push({ status: worst, from: chunk[0].t, to: chunk[chunk.length - 1].t });
    }
    return (
        <div>
            <div className="flex gap-px h-6 items-stretch">
                {bars.map((b, i) => (
                    <div key={i} title={`${formatDateTime(b.from)} – ${formatDateTime(b.to)}: ${styleOf(b.status).label}`}
                        className={`flex-1 rounded-sm ${styleOf(b.status).dot}`} />
                ))}
            </div>
            <div className="flex justify-between text-[11px] text-slate-400 mt-1">
                <span>{formatDateTime(points[0].t)}</span><span>now</span>
            </div>
        </div>
    );
};

const AdminHealth = () => {
    const { user } = useAuth();
    const { showToast } = useUI();
    const [report, setReport] = useState(null);
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        try {
            const [r, h] = await Promise.all([
                axios.get(`${API}/api/admin/health`),
                axios.get(`${API}/api/admin/health/history?hours=24`),
            ]);
            setReport(r.data);
            setHistory(h.data.points || []);
            setError('');
        } catch (err) {
            setError(err.response?.data?.error || 'Could not load the health report.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!user?.isAdmin) return undefined;
        load();
        const t = setInterval(load, 30000);
        return () => clearInterval(t);
    }, [load, user?.isAdmin]);

    const recheck = async (id) => {
        setBusy(true);
        try {
            await axios.post(`${API}/api/admin/health/recheck${id ? `?check=${encodeURIComponent(id)}` : ''}`);
            await load();
            showToast(id ? 'Checked again' : 'All checks run again', 'success');
        } catch (err) {
            showToast(err.response?.data?.error || 'Recheck failed', 'error');
        } finally {
            setBusy(false);
        }
    };

    if (!user?.isAdmin) return <Navigate to="/" />;

    const inst = report?.instance;
    const overall = styleOf(report?.status);

    return (
        <div className="flex flex-col h-full bg-slate-50 dark:bg-background-dark font-display overflow-hidden">
            <div className="hidden md:block">
                <AdminHeader showSearch={false}>
                    <ThemeToggle />
                </AdminHeader>
            </div>

            <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full pb-20 space-y-6">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                    <div>
                        <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">App Health</h1>
                        <p className="text-slate-500 dark:text-slate-400 mt-1">Live status of the app, its API and the services it depends on. Refreshes every 30 seconds.</p>
                    </div>
                    <button type="button" onClick={() => recheck()} disabled={busy}
                        className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-semibold text-sm flex items-center gap-2 disabled:opacity-60 self-start">
                        <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} /> Check everything now
                    </button>
                </div>

                {loading ? (
                    <div className="flex justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500" /></div>
                ) : error && !report ? (
                    <div className="rounded-2xl border border-red-200 bg-red-50 dark:bg-red-900/10 dark:border-red-900/30 p-6 text-red-600">{error}</div>
                ) : report && (
                    <>
                        <section className={`rounded-2xl border p-5 space-y-4 ${overall.banner}`}>
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                                <div className="flex items-center gap-3">
                                    <Dot status={report.status} className="w-4 h-4" />
                                    <span className={`text-2xl font-extrabold ${overall.text}`}>{overall.label.toUpperCase()}</span>
                                </div>
                                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
                                    <span>Environment: <b>{inst.env}</b></span>
                                    {inst.commit && <span>Version: <b>{inst.commit}</b></span>}
                                    <span>Up: <b>{fmtUptime(inst.uptimeSec)}</b></span>
                                    <span>Server: <b>{inst.hostname}</b> (pid {inst.pid})</span>
                                    <span>Node {inst.node}</span>
                                </div>
                            </div>
                            <Timeline points={history} />
                        </section>

                        {GROUPS.map(({ key, label, icon: Icon }) => {
                            const items = report.checks.filter((c) => c.group === key);
                            if (!items.length) return null;
                            return (
                                <section key={key} className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 shadow-sm overflow-hidden">
                                    <h2 className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-white/5 text-sm font-bold text-slate-900 dark:text-white">
                                        <Icon className="w-4 h-4 text-indigo-500" /> {label}
                                    </h2>
                                    {items.map((c) => <CheckRow key={c.id} check={c} onRecheck={recheck} busy={busy} />)}
                                    {key === 'api' && <ApiPanel api={report.api} />}
                                </section>
                            );
                        })}

                        <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 shadow-sm overflow-hidden">
                            <h2 className="px-4 py-3 border-b border-slate-100 dark:border-white/5 text-sm font-bold text-slate-900 dark:text-white">Recent incidents (since this server started)</h2>
                            {report.incidents.length === 0 ? (
                                <p className="px-4 py-6 text-sm text-slate-500">No incidents. Older incidents are under System Alerts.</p>
                            ) : (
                                <ul className="divide-y divide-slate-100 dark:divide-white/5">
                                    {report.incidents.map((i, n) => (
                                        <li key={n} className="px-4 py-3 flex items-center gap-3 text-sm">
                                            <Dot status={i.type === 'recovered' ? 'ok' : i.status} />
                                            <span className="font-semibold text-slate-900 dark:text-white">{i.label}</span>
                                            <span className={styleOf(i.type === 'recovered' ? 'ok' : i.status).text}>{i.type === 'recovered' ? 'Recovered' : styleOf(i.status).label}</span>
                                            <span className="text-slate-500 dark:text-slate-400 truncate flex-1">{i.type === 'recovered' ? '' : i.message}</span>
                                            <span className="text-xs text-slate-400 shrink-0">{formatDateTime(i.at)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </>
                )}
            </main>
        </div>
    );
};

export default AdminHealth;
