import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import { History, RefreshCw, Download, Search } from 'lucide-react';

const API = import.meta.env.VITE_API_URL;

const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

const fileLabel = (f) => {
    if (f.kind === 'live') return 'Latest (server.log)';
    if (f.kind === 'crash') return 'Crash log';
    return new Date(`${f.day}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
};

const lineColor = (line) => {
    if (/\] \[ERROR\]/.test(line)) return 'text-red-400';
    if (/\] \[WARN\]/.test(line)) return 'text-amber-300';
    return '';
};

// Superadmin: browse saved server log files (one per day, kept 7 days).
const LogHistory = () => {
    const [files, setFiles] = useState([]);
    const [name, setName] = useState('');
    const [level, setLevel] = useState('all');
    const [query, setQuery] = useState('');
    const [search, setSearch] = useState('');
    const [lines, setLines] = useState(500);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const loadFiles = useCallback(async () => {
        try {
            const res = await axios.get(`${API}/api/system/logs/files`);
            const list = res.data.files || [];
            setFiles(list);
            setName((cur) => (cur && list.some((f) => f.name === cur) ? cur : (list.find((f) => f.kind === 'daily') || list[0])?.name || ''));
        } catch (e) {
            setError('Could not load the list of log files.');
        }
    }, []);

    const loadFile = useCallback(async () => {
        if (!name) { setData(null); return; }
        setLoading(true);
        setError('');
        try {
            const res = await axios.get(`${API}/api/system/logs/file`, { params: { name, level, q: search, lines } });
            setData(res.data);
        } catch (e) {
            setData(null);
            setError(e.response?.data?.error || 'Could not read this log file.');
        } finally {
            setLoading(false);
        }
    }, [name, level, search, lines]);

    useEffect(() => { loadFiles(); }, [loadFiles]);
    useEffect(() => { loadFile(); }, [loadFile]);

    const download = async () => {
        try {
            const res = await axios.get(`${API}/api/system/logs/download`, { params: { name }, responseType: 'blob' });
            const url = URL.createObjectURL(res.data);
            const a = document.createElement('a');
            a.href = url;
            a.download = name;
            a.click();
            URL.revokeObjectURL(url);
        } catch (e) {
            setError('Download failed.');
        }
    };

    const selected = files.find((f) => f.name === name);
    const ctl = 'bg-slate-800 text-xs border border-slate-700 rounded px-2 py-1.5 outline-none focus:border-slate-500';

    return (
        <div className="bg-slate-900 rounded-2xl p-4 md:p-6 shadow-2xl text-slate-300 font-mono text-sm flex flex-col h-[600px]">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-3 border-b border-white/10 pb-3 shrink-0">
                <h3 className="font-bold text-white flex items-center gap-2">
                    <History className="w-4 h-4" /> Log History
                </h3>
                <div className="flex gap-2">
                    <button onClick={() => { loadFiles(); loadFile(); }} title="Refresh" className="p-1.5 rounded hover:bg-white/10"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
                    <button onClick={download} disabled={!name} title="Download this file" className="p-1.5 rounded hover:bg-white/10 disabled:opacity-40"><Download className="w-4 h-4" /></button>
                </div>
            </div>

            <div className="flex flex-wrap gap-2 mb-3 shrink-0">
                <select className={ctl} value={name} onChange={(e) => setName(e.target.value)}>
                    {files.length === 0 && <option value="">No log files</option>}
                    {files.map((f) => <option key={f.name} value={f.name}>{fileLabel(f)} · {fmtSize(f.size)}</option>)}
                </select>
                <select className={ctl} value={level} onChange={(e) => setLevel(e.target.value)}>
                    <option value="all">All levels</option>
                    <option value="warn">Warnings + errors</option>
                    <option value="error">Errors only</option>
                </select>
                <select className={ctl} value={lines} onChange={(e) => setLines(Number(e.target.value))}>
                    <option value={200}>Last 200</option>
                    <option value={500}>Last 500</option>
                    <option value={1000}>Last 1000</option>
                    <option value={2000}>Last 2000</option>
                </select>
                <form className="flex flex-1 min-w-[160px]" onSubmit={(e) => { e.preventDefault(); setSearch(query.trim()); }}>
                    <input className={`${ctl} flex-1 rounded-r-none`} placeholder="Search (phone, error text…)" value={query} onChange={(e) => setQuery(e.target.value)} />
                    <button type="submit" className="bg-slate-700 hover:bg-slate-600 px-2 rounded-r"><Search className="w-3.5 h-3.5" /></button>
                </form>
            </div>

            {data && (
                <div className="text-[11px] text-slate-500 mb-2 shrink-0">
                    {data.matchedLines.toLocaleString()} of {data.totalLines.toLocaleString()} lines match
                    {data.truncated && ` · showing the last ${data.lines.length.toLocaleString()}`}
                    {selected && ` · updated ${new Date(selected.modifiedAt).toLocaleString()}`}
                </div>
            )}
            {error && <div className="text-xs text-red-400 mb-2 shrink-0">{error}</div>}

            <div className="flex-1 overflow-auto whitespace-pre-wrap break-all text-xs leading-relaxed scrollbar-thin scrollbar-thumb-white/20">
                {data && data.lines.length === 0 && <span className="text-slate-500">No matching lines.</span>}
                {data && data.lines.map((l, i) => <div key={i} className={lineColor(l)}>{l}</div>)}
                {!data && !error && files.length === 0 && <span className="text-slate-500">No saved log files yet.</span>}
            </div>
        </div>
    );
};

export default LogHistory;
