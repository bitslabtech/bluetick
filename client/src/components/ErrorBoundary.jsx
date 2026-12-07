import React from 'react';
import axios from 'axios';

/**
 * ErrorBoundary  (audit #63)
 *
 * Moved out of App.jsx so it can be reused at more than one level:
 *  - once at the app root (catastrophic failures), and
 *  - once around the dashboard content <Outlet/> so a crash in ONE page shows a fallback
 *    inside the layout (sidebar/nav still usable) instead of blanking the whole app.
 *
 * Props:
 *  - resetKey: when this value changes, a tripped boundary clears itself. Pass the current
 *    route (location.pathname) so navigating to another page auto-recovers without a reload.
 *  - inline: render a compact in-content fallback (no full-screen takeover) with a
 *    "Try again" button that resets the boundary in place. Used for the per-page boundary.
 *  - children: the subtree to protect.
 *
 * Keeps the original behaviour: ChunkLoadError self-heals via a one-shot reload, and real
 * crashes are reported to the backend once.
 */
class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null, isChunkLoadError: false };
    }

    static getDerivedStateFromError(error) {
        const isChunkLoadError = error?.name === 'ChunkLoadError' ||
            (error?.message && (
                error.message.includes('Failed to fetch dynamically imported module') ||
                error.message.includes('Importing a module script failed')
            ));
        return { hasError: true, error, isChunkLoadError };
    }

    componentDidUpdate(prevProps) {
        // Route (or other resetKey) changed after a crash → clear the error so the new page
        // renders normally. This is what makes the per-page boundary self-recover on navigation.
        if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
            this.setState({ hasError: false, error: null, errorInfo: null, isChunkLoadError: false });
        }
    }

    componentDidCatch(error, errorInfo) {
        if (this.state.isChunkLoadError) {
            const lastReload = parseInt(sessionStorage.getItem('last_chunk_error_reload') || '0', 10);
            const now = Date.now();
            if (now - lastReload > 10000) {
                sessionStorage.setItem('last_chunk_error_reload', now.toString());
                window.location.reload(true);
                return; // ← skip crash report — this is a self-healing deploy update, not a real crash
            }
            // If we already reloaded recently and still failing, fall through and report it
        }

        console.error("Uncaught error:", error, errorInfo);
        this.setState({ errorInfo });

        // Report crash to backend silently (skip for chunk load errors — they self-heal via reload)
        if (!this.state.isChunkLoadError) {
            try {
                axios.post(`${import.meta.env.VITE_API_URL}/api/admin-notifications/public/crash-report`, {
                    message: error.toString(),
                    stack: errorInfo.componentStack,
                    url: window.location.href,
                    userId: localStorage.getItem('user_id') || 'unknown'
                }).catch(e => console.error("Failed to report crash:", e));
            } catch {
                // Ignore reporting errors to avoid infinite loops
            }
        }
    }

    handleReset = () => {
        this.setState({ hasError: false, error: null, errorInfo: null, isChunkLoadError: false });
    };

    render() {
        if (this.state.hasError) {
            if (this.state.isChunkLoadError) {
                return (
                    <div className="flex items-center justify-center min-h-screen">
                        <div className="text-center">
                            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto mb-4"></div>
                            <p className="text-gray-600">Updating application to the latest version...</p>
                        </div>
                    </div>
                );
            }

            // Per-page (inline) fallback: stays within the content area so the surrounding
            // layout (sidebar/nav) keeps working, and "Try again" re-renders the page in place.
            if (this.props.inline) {
                return (
                    <div className="flex items-center justify-center p-6 min-h-[50vh]">
                        <div className="bg-white dark:bg-surface-dark p-8 rounded-2xl shadow-sm max-w-md w-full text-center border border-slate-200 dark:border-white/5">
                            <div className="w-14 h-14 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-5">
                                <svg className="w-7 h-7 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
                                </svg>
                            </div>
                            <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">This page hit a snag</h2>
                            <p className="text-slate-500 dark:text-slate-400 mb-6 leading-relaxed text-sm">
                                Something went wrong while loading this section. The rest of the app is fine — you can retry or jump to another page.
                            </p>
                            <div className="flex flex-col sm:flex-row gap-3 justify-center">
                                <button
                                    onClick={this.handleReset}
                                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-medium transition-colors"
                                >
                                    Try again
                                </button>
                                <button
                                    onClick={() => window.location.href = '/dashboard'}
                                    className="px-5 py-2.5 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-white border border-slate-200 dark:border-white/10 rounded-xl font-medium transition-colors"
                                >
                                    Go to Dashboard
                                </button>
                            </div>
                        </div>
                    </div>
                );
            }

            return (
                <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-background-dark p-4">
                    <div className="bg-white dark:bg-surface-dark p-8 rounded-2xl shadow-xl max-w-md w-full text-center border border-slate-200 dark:border-white/5">
                        <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
                            <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
                            </svg>
                        </div>
                        <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-3">Oops! Something went wrong.</h1>
                        <p className="text-slate-500 dark:text-slate-400 mb-8 leading-relaxed">
                            We've been notified about this issue and our team is looking into it. Please try reloading the page or return to your dashboard.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-3 justify-center">
                            <button
                                onClick={() => window.location.reload()}
                                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-medium transition-colors"
                            >
                                Reload Page
                            </button>
                            <button
                                onClick={() => window.location.href = '/dashboard'}
                                className="px-5 py-2.5 bg-white dark:bg-surface-dark hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-white border border-slate-200 dark:border-white/10 rounded-xl font-medium transition-colors"
                            >
                                Go to Dashboard
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;
