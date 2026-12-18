import React, { Suspense, useEffect, useState } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import ErrorBoundary from './ErrorBoundary';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import { LogOut, Info, AlertTriangle, AlertOctagon, Menu, X, Zap } from 'lucide-react';
import axios from 'axios';

import NotificationBell from './NotificationBell';
import { SplashGate } from './SplashScreen';
import UserDropdown from './UserDropdown';

// One loading boundary per page. React Router v7 runs every navigation as a transition, and React keeps
// already-visible content on screen during a transition — so without a fresh boundary the old page stayed
// frozen until the new page's code arrived. Keying the boundary by page makes it new on every page change,
// which lets React show the skeleton straight away while the sidebar and header stay in place.
// ID-like segments are collapsed so /campaign-details/1 -> /campaign-details/2 does not remount the page.
const pageKey = (pathname) => pathname
    .split('/')
    .map(seg => (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(seg) || /^\d+$/.test(seg)) ? ':id' : seg)
    .join('/');

function PageLoading() {
    // Hidden for the first 150 ms so fast page switches don't flash a skeleton
    return (
        <div style={{ animation: 'page-loading-in 0.2s ease 0.15s both' }} aria-busy="true" aria-label="Loading page">
            <style>{`@keyframes page-loading-in { from { opacity: 0 } to { opacity: 1 } }`}</style>
            <div className="animate-pulse">
            <div className="h-8 w-56 rounded-lg bg-slate-200 dark:bg-white/10 mb-6" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                {[0, 1, 2, 3].map(i => <div key={i} className="h-24 rounded-2xl bg-slate-200 dark:bg-white/10" />)}
            </div>
            <div className="h-64 rounded-2xl bg-slate-200 dark:bg-white/10" />
            </div>
        </div>
    );
}

export default function Layout() {
    const { isImpersonating, exitImpersonation, user } = useAuth();
    const { publicSettings, publicSettingsLoading } = useUI();
    const [systemStatus, setSystemStatus] = useState(null);
    const [isMaintenance, setIsMaintenance] = useState(false);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();

    // A desktop pop-up for a new WhatsApp message was clicked (fired by SocketContext,
    // which sits outside the router) → open the inbox at that conversation.
    useEffect(() => {
        const openChat = (e) => {
            const conversationId = e.detail?.conversationId;
            if (conversationId) navigate('/whatsapp', { state: { openChatId: conversationId } });
        };
        window.addEventListener('whatsapp_open_chat', openChat);
        return () => window.removeEventListener('whatsapp_open_chat', openChat);
    }, [navigate]);

    useEffect(() => {
        const fetchSystemConfig = async () => {
            try {
                // Use the new public status endpoint
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/system/status`);

                setSystemStatus(res.data);

                // Set Maintenance (if needed locally, though middleware handles it mostly)
                if (res.data.maintenanceMode) {
                    setIsMaintenance(true);
                }
            } catch (err) { console.error(err); }
        };
        fetchSystemConfig();
    }, []);



    return (
        <div className="flex h-screen bg-background-light dark:bg-background-dark transition-colors duration-300 relative">
            <SplashGate place="dashboard" />
            {/* Mobile Sidebar Overlay */}
            {isSidebarOpen && (
                <div
                    className="fixed inset-0 bg-black/50 z-[55] md:hidden backdrop-blur-sm transition-opacity cursor-pointer"
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}
            <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
            <div className="flex-1 flex flex-col overflow-hidden relative">

                {/* Mobile Header */}
                <div className="md:hidden flex items-center justify-between px-4 py-3 bg-white dark:bg-background-dark border-b border-slate-200 dark:border-surface-dark shrink-0 z-30 shadow-sm relative h-[60px]">
                    {/* Hamburger Menu - Left */}
                    <button
                        onClick={() => setIsSidebarOpen(true)}
                        className="p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg transition-colors z-10 relative"
                    >
                        <Menu className="w-6 h-6" />
                    </button>

                    {/* Logo - Centered */}
                    <div data-splash-logo className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none">
                        {publicSettings?.logoUrl ? (
                            <img 
                                src={publicSettings.logoUrl} 
                                alt="Logo" 
                                className="h-7 max-w-[120px] w-auto object-contain" 
                                onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex'; }}
                            />
                        ) : null}
                        <div className="flex items-center justify-center rounded-lg bg-primary size-7 text-white shadow-lg shadow-blue-500/20" style={{ display: publicSettings?.logoUrl ? 'none' : 'flex' }}>
                            <span className="font-bold text-xs">Wa</span>
                        </div>
                    </div>

                    {/* Notification & Profile - Right */}
                    <div className="flex items-center gap-3 z-10 relative">
                        <UserDropdown />
                    </div>
                </div>

                {/* Global Announcement Banner — CSS-animated, no framer-motion */}
                {systemStatus?.globalAnnouncement?.active && (
                    <div
                        style={{ animation: 'layout-banner-in 0.3s ease forwards', overflow: 'hidden' }}
                        className={`w-full flex items-center justify-center gap-3 px-4 py-2 font-bold text-sm text-white shadow-md relative z-50 ${systemStatus.globalAnnouncement.type === 'error' ? 'bg-red-500' :
                            systemStatus.globalAnnouncement.type === 'warning' ? 'bg-amber-500' :
                                'bg-gradient-to-r from-indigo-600 to-violet-600'
                            }`}
                    >
                        {systemStatus.globalAnnouncement.type === 'error' ? (
                            <AlertOctagon className="w-4 h-4 shrink-0" />
                        ) : systemStatus.globalAnnouncement.type === 'warning' ? (
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                        ) : (
                            <Info className="w-4 h-4 shrink-0" />
                        )}
                        <span>{systemStatus.globalAnnouncement.message}</span>
                        {systemStatus.globalAnnouncement.buttonUrl && (
                            <a
                                href={systemStatus.globalAnnouncement.buttonUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="shrink-0 ml-2 px-3 py-0.5 bg-white/25 hover:bg-white/40 border border-white/40 rounded-full text-white text-xs font-bold transition-colors"
                                onClick={(e) => e.stopPropagation()}
                            >
                                {systemStatus.globalAnnouncement.buttonText || 'Learn More'}
                            </a>
                        )}
                    </div>
                )}
                <style>{`@keyframes layout-banner-in { from { height: 0; opacity: 0 } to { height: auto; opacity: 1 } }`}</style>


                {/* Impersonation Warning Banner */}
                {isImpersonating && user && (
                    <div className="bg-amber-500 text-white px-4 md:px-6 py-2 flex items-center justify-between shadow-md">
                        <div className="font-semibold text-sm flex items-center gap-2">
                            <span>Warning: You are currently viewing as <strong>{user.name}</strong> ({user.email})</span>
                        </div>
                        <button
                            onClick={async () => {
                                await exitImpersonation();
                                // exitImpersonation already handles navigation to /superadmin/users
                            }}
                            className="flex items-center gap-2 bg-white/20 hover:bg-white/30 px-3 py-1 rounded text-xs font-bold transition-colors"
                        >
                            <LogOut className="w-3 h-3" /> Exit to Admin
                        </button>
                    </div>
                )}



                {/* Main Content */}
                <main className={`flex-1 overflow-auto bg-background-light dark:bg-background-dark relative transition-colors duration-300 p-4 md:p-6 pb-7 sm:pb-20`}>
                    

                    <Suspense key={pageKey(location.pathname)} fallback={<PageLoading />}>
                        {/* #63: per-page crash isolation — a crash in one page shows a
                            fallback inside this layout (sidebar/nav stay usable) instead of
                            blanking the whole app, and navigating elsewhere auto-recovers. */}
                        <ErrorBoundary inline resetKey={location.pathname}>
                            <Outlet />
                        </ErrorBoundary>
                    </Suspense>
                </main>

                {/* MAINTENANCE MODAL */}
                {isMaintenance && !user?.isAdmin && (
                    <div className="absolute inset-0 z-[100] bg-white/50 dark:bg-black/50 backdrop-blur-md flex items-center justify-center p-4">
                        <div className="bg-white dark:bg-slate-900 p-4 md:p-8 rounded-2xl shadow-2xl max-w-md w-full text-center border border-slate-200 dark:border-slate-800">
                            <div className="w-16 h-16 bg-amber-100 dark:bg-amber-900/30 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-6">
                                <AlertTriangle className="w-8 h-8" />
                            </div>
                            <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">System Under Maintenance</h2>
                            <p className="text-slate-500 dark:text-slate-400 mb-6">
                                We're currently performing scheduled maintenance to improve your experience.
                                Please check back shortly.
                            </p>
                            <div className="text-xs font-mono text-slate-400">
                                Error Code: 503_MAINTENANCE
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
