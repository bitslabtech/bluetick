import { useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { LayoutDashboard, Eye, EyeOff } from 'lucide-react';
import { useUI } from '../context/UIContext';
import { Turnstile } from '@marsidev/react-turnstile';

const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [turnstileToken, setTurnstileToken] = useState('');
    const [turnstileExpired, setTurnstileExpired] = useState(false);
    const turnstileRef = useRef(null);
    const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
    const { login } = useAuth();
    const { publicSettings, publicSettingsLoading } = useUI();
    const navigate = useNavigate();
    const location = useLocation();

    // Read reason & returnTo from URL params (e.g. set by global 401 interceptor)
    const searchParams = new URLSearchParams(location.search);
    const sessionReason = searchParams.get('reason');
    const returnToParam = searchParams.get('returnTo');

    // The page the user was trying to reach before being redirected to login
    const fromState = location.state?.from;
    const fromStatePath = typeof fromState === 'string'
        ? fromState
        : (fromState?.pathname ? fromState.pathname + (fromState.search || '') : null);
    // Prefer the URL param (set by interceptor) over router state
    const from = returnToParam ? decodeURIComponent(returnToParam) : fromStatePath;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        
        if (TURNSTILE_SITE_KEY && !turnstileToken) {
            setError(turnstileExpired
                ? 'Your security check expired. Please click the checkbox to verify again.'
                : 'Please complete the security check.');
            return;
        }

        setIsSubmitting(true);
        const res = await login(email, password, turnstileToken);
        setIsSubmitting(false);
        // Turnstile tokens are single-use: the server already redeemed this one, so a
        // retry with the same token fails ("timeout-or-duplicate"). Get a fresh one.
        if (TURNSTILE_SITE_KEY) {
            setTurnstileToken('');
            turnstileRef.current?.reset();
        }
        if (res.success) {
            const isAdmin = res.user?.isAdmin || (res.token && JSON.parse(atob(res.token.split('.')[1])).user.isAdmin);
            const defaultDest = isAdmin ? '/superadmin' : '/dashboard';
            // Return to the originally requested deep link, otherwise go to default
            navigate(from && from !== '/login' ? from : defaultDest);
        } else {
            setError(res.error);
        }
    };

    return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
            <div className="w-full max-w-md p-6 sm:p-4 md:p-8 space-y-6 bg-white rounded-xl shadow-lg border border-slate-100 mx-4 sm:mx-0">
                <div className="text-center space-y-2">
                    <div className="flex justify-center mb-4">
                        {publicSettings?.logoUrl ? (
                            <img src={publicSettings.logoUrl} alt="Logo" className="h-16 w-auto object-contain rounded-xl" />
                        ) : (
                            <div className="p-3 bg-primary rounded-xl">
                                <LayoutDashboard className="h-8 w-8 text-white" />
                            </div>
                        )}
                    </div>

                    <p className="text-slate-500">Sign in to your account</p>
                </div>

                {/* Session expiry / idle notices */}
                {sessionReason === 'session_expired' && (
                    <div className="p-3 text-sm text-amber-700 bg-amber-50 rounded-lg border border-amber-200 flex items-start gap-2">
                        <span className="text-base leading-none mt-0.5">⏱️</span>
                        <span>Your session has expired. Please sign in again to continue.</span>
                    </div>
                )}
                {sessionReason === 'idle' && (
                    <div className="p-3 text-sm text-amber-700 bg-amber-50 rounded-lg border border-amber-200 flex items-start gap-2">
                        <span className="text-base leading-none mt-0.5">💤</span>
                        <span>You were signed out due to inactivity. Please sign in again.</span>
                    </div>
                )}

                {error && (
                    <div className="p-3 text-sm text-red-600 bg-red-50 rounded-lg border border-red-100">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-1">
                        <label className="text-sm font-medium text-slate-700">Email</label>
                        <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full px-4 py-2 border border-slate-200 rounded-lg text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
                            placeholder="you@example.com"
                        />
                    </div>
                    <div className="space-y-1">
                        <label className="text-sm font-medium text-slate-700">Password</label>
                        <div className="relative">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="w-full px-4 py-2 pr-10 border border-slate-200 rounded-lg text-slate-900 focus:ring-2 focus:ring-primary focus:border-transparent outline-none transition-all"
                                placeholder="••••••••"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(v => !v)}
                                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 transition-colors"
                                tabIndex={-1}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                            >
                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                        </div>
                        <div className="flex justify-end mt-1">
                            <Link to="/forgot-password" className="text-xs text-primary hover:underline font-medium">
                                Forgot Password?
                            </Link>
                        </div>
                    </div>

                    {TURNSTILE_SITE_KEY && (
                        <div className="flex flex-col items-center gap-2 mt-4">
                            <Turnstile 
                                ref={turnstileRef}
                                siteKey={TURNSTILE_SITE_KEY} 
                                onSuccess={(token) => { setTurnstileToken(token); setTurnstileExpired(false); }}
                                onError={() => setError('Security check failed. Please refresh the page.')}
                                onExpire={() => { setTurnstileToken(''); setTurnstileExpired(true); }}
                            />
                            {turnstileExpired && (
                                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-md px-3 py-1.5 text-center">
                                    ⚠️ Security check expired. Please tick the checkbox above to verify again.
                                </p>
                            )}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-2.5 bg-primary text-white rounded-lg hover:opacity-90 font-medium transition-colors shadow-sm shadow-blue-500/20 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                    >
                        {isSubmitting && <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                        {isSubmitting ? 'Signing In...' : 'Sign In'}
                    </button>
                </form>

                <div className="text-center text-sm text-slate-500">
                    Don't have an account?{' '}
                    <Link to="/register" className="text-primary hover:opacity-80 font-medium">
                        Sign up
                    </Link>
                </div>
            </div>
        </div>
    );
};

export default Login;
