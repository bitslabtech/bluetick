import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

const COLORS = {
    ok: { dot: 'bg-emerald-500', label: 'All systems OK' },
    degraded: { dot: 'bg-amber-500', label: 'Something needs attention' },
    down: { dot: 'bg-red-500 animate-pulse', label: 'Something is down' },
};

// Small green / amber / red dot in the admin header. Superadmin only; links to the health page.
const HealthDot = () => {
    const { user } = useAuth();
    const [status, setStatus] = useState(null);

    useEffect(() => {
        if (!user?.isAdmin) return undefined;
        let alive = true;
        const load = () => axios.get(`${import.meta.env.VITE_API_URL}/api/admin/health?summary=1`)
            .then((r) => { if (alive) setStatus(r.data.status); })
            .catch(() => {});
        load();
        const t = setInterval(load, 60000);
        return () => { alive = false; clearInterval(t); };
    }, [user?.isAdmin]);

    if (!user?.isAdmin || !status) return null;
    const c = COLORS[status] || COLORS.ok;
    return (
        <Link to="/superadmin/health" title={`App health: ${c.label}`}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 transition-colors">
            <span className={`w-2.5 h-2.5 rounded-full ${c.dot}`} />
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 hidden lg:inline">Health</span>
        </Link>
    );
};

export default HealthDot;
