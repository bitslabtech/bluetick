import { useEffect, useState, useRef } from 'react';
import TrialBanner from '../components/TrialBanner';
import axios from 'axios';
import { useLocation } from 'react-router-dom';
import {
    Save, Monitor, Moon, Sun, Globe, Clock, Calendar,
    Layout, Type, Palette, Image as ImageIcon, Check, RefreshCw,
    Bell, Mail, MessageCircle, UserPlus, CreditCard, AlertTriangle, BarChart, Zap,
    Server, Smartphone, Send, Terminal, Shield, Key, Search, User, Sparkles,
    FileText, Download, CheckCircle2, TrendingUp, Menu, Users, Database, HardDrive, Cloud, ServerCog, Globe2, Loader2, Link2, EyeOff, Eye, Settings2, ArrowRight, ListOrdered, ShieldAlert, Banknote
} from 'lucide-react';
import BillingTab from '../components/BillingTab';
import InvoiceConfigPanel from '../components/InvoiceConfigPanel';
import BillingProfile from '../components/BillingProfile';
import DeleteAccountPanel from '../components/DeleteAccountPanel';
import { Receipt } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import WhatsAppAdminNotifPanel from '../components/WhatsAppAdminNotifPanel';
import NotificationBell from '../components/NotificationBell';
import ThemeToggle from '../components/ThemeToggle';
import CRMLinkingPanel from '../components/CRMLinkingPanel';
import UserDropdown from '../components/UserDropdown';
import GlobalSearch from '../components/GlobalSearch';
import EmbeddedSignupChecklist from '../components/EmbeddedSignupChecklist';
import { formatDate, formatMonth } from '../utils/dateFormat';
import { graphVersion, loadGraphVersion } from '../utils/metaGraph';

// Common account time zones (any IANA zone works on the server)
const ACCOUNT_TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Riyadh', 'Asia/Dhaka', 'Asia/Kathmandu', 'Asia/Karachi', 'Asia/Jakarta', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney', 'UTC'];

const Settings = () => {
    const { user, logout, fetchUser } = useAuth();
    const { showModal, showToast, refreshSettings, setAccountTimezone, timeZone: accountTimeZone } = useUI();
    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);
    const queryTab = searchParams.get('tab');

    const [activeTab, setActiveTab] = useState(() => {
        return queryTab || location.state?.initialTab || sessionStorage.getItem('settingsActiveTab') || 'profile';
    });

    useEffect(() => {
        if (queryTab && queryTab !== activeTab) {
            setActiveTab(queryTab);
        }
    }, [queryTab]);

    useEffect(() => {
        sessionStorage.setItem('settingsActiveTab', activeTab);
    }, [activeTab]);
    const [activeSubTab, setActiveSubTab] = useState('email'); // email | whatsapp
    const [waGatewayTab, setWaGatewayTab] = useState('embedded'); // embedded | manual
    const [activePaymentGateway, setActivePaymentGateway] = useState(null); // razorpay | stripe | phonepe | cashfree
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testLoading, setTestLoading] = useState(false);
    const [testPhoneNumber, setTestPhoneNumber] = useState('');
    const originalSettings = useRef(null);

    // Profile Form State (separate from settings)
    const [profileData, setProfileData] = useState({
        name: '',
        phone: '',
        company: ''
    });

    // Password State
    const [passwordData, setPasswordData] = useState({
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
    });
    const [changingPassword, setChangingPassword] = useState(false);

    // Facebook Login State
    const [fbLoading, setFbLoading] = useState(false);
    const [showChecklistModal, setShowChecklistModal] = useState(false);
    const [logoUploading, setLogoUploading] = useState(false);
    const [webhookVerifyToken, setWebhookVerifyToken] = useState('Loading...');
    const [showWebhookVerifyToken, setShowWebhookVerifyToken] = useState(false);
    const logoInputRef = useRef(null);

    const handleLogoUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setLogoUploading(true);
        try {
            const fd = new FormData();
            fd.append('logo', file);
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/settings/upload-logo`, fd, {
                headers: {  'Content-Type': 'multipart/form-data' }
            });
            setFormData(prev => ({ ...prev, logoUrl: res.data.logoUrl }));
            showToast({ type: 'success', title: 'Logo Uploaded', message: 'Logo uploaded and saved successfully.' });
        } catch (err) {
            showToast({ type: 'error', title: 'Upload Failed', message: err.response?.data?.error || 'Failed to upload logo.' });
        } finally {
            setLogoUploading(false);
        }
    };

    // Form State
    const [landingConfig, setLandingConfig] = useState(null);
    const [formData, setFormData] = useState({
        // General
        theme: 'system',
        language: 'en',
        dateFormat: 'DD/MM/YYYY',
        // Branding
        appName: 'OneDash',
        appTagline: 'Business API',
        supportEmail: '',
        currency: 'USD',
        timezone: 'UTC',
        primaryColor: '#4f46e5',
        logoUrl: '',
        // Notifications
        notificationTemplates: {
            email: {
                newUser: { subject: 'Welcome!', body: 'Welcome to our platform...' },
                planPurchase: { subject: 'Purchase Confirmed', body: 'Thank you for your purchase...' },
                expiryAlert: { subject: 'Subscription Expiring', body: 'Your plan is expiring soon...' },
                systemUpdate: { subject: 'System Update', body: 'We have updated our system...' },
                features: { subject: 'New Features', body: 'Check out our new features...' }
            },
            whatsapp: {
                newUser: { templateName: 'welcome_message_v1', languageCode: 'en_US', enabled: true },
                planPurchase: { templateName: 'payment_confirmation_v2', languageCode: 'en_US', enabled: true },
                expiryAlert: { templateName: 'expiry_alert_v1', languageCode: 'en_US', enabled: true },
                quotaLimit: { templateName: 'quota_alert_v1', languageCode: 'en_US', enabled: true },
                systemUpdate: { templateName: 'system_update_v1', languageCode: 'en_US', enabled: false },
                features: { templateName: 'feature_announcement_v1', languageCode: 'en_US', enabled: false },
                inactiveLoginReminder: { templateName: '', languageCode: 'en_US', enabled: false, inactiveDays: 14 }
            }
        },
        // Security — safe defaults to prevent crashes before API fetch completes
        securityConfig: {
            allowRegistration: true,
            requireEmailVerification: true,
            enforce2FA: false,
            minPasswordLength: 8,
            whatsappOtp: {
                enabled: false,
                otpExpirySec: 300,
                resendCooldownSec: 60,
                maxResendPerHour: 3,
                maxVerifyAttempts: 5,
                templateName: '',
                templateLanguage: 'en',
                otpVariableIndex: 1,
                messageTemplate: ''
            }
        },
        // SMTP
        smtpConfig: {
            host: '', port: '587', user: '', pass: '', secure: false, fromEmail: '', fromName: ''
        },
        // Payment Gateways
        paymentGateways: {
            transactionFeeRule: 'absorb',
            razorpay: { enabled: false, keyId: '', keySecret: '' },
            stripe: { enabled: false, publishableKey: '', secretKey: '' },
            phonepe: { enabled: false, merchantId: '', saltKey: '', saltIndex: '', mode: 'TEST' },
            cashfree: { enabled: false, appId: '', secretKey: '', mode: 'TEST' }
        },
        // Team Inbox Policy
        teamPolicy: {
            inboxVisibility: 'see_all',
            phonePrivacy: 'visible'
        },
        // Storage
        storage: {
            type: 'local',
            s3: { endpoint: '', region: 'us-east-1', bucket: '', accessKeyId: '', secretAccessKey: '', publicUrlPrefix: '' },
            r2: { accountId: '', bucket: '', accessKeyId: '', secretAccessKey: '', publicUrl: '' }
        }
    });

    const [metaStatus, setMetaStatus] = useState(null);
    const [metaStatusLoading, setMetaStatusLoading] = useState(false);
    const [registeringPhone, setRegisteringPhone] = useState(false);
    const [crmTemplates, setCrmTemplates] = useState([]);

    // Manual Payment Config State (Superadmin Only)
    const [manualPaymentForm, setManualPaymentForm] = useState({
        enabled: false,
        accountName: '',
        accountNumber: '',
        ifscCode: '',
        bankName: '',
        upiId: '',
        instructions: ''
    });
    const [savingManualPayment, setSavingManualPayment] = useState(false);

    useEffect(() => {
        if (activeTab === 'whatsapp_gateway') {
            const hasCreds = (user?.wabaId && user?.fbAccessToken) || (formData?.metaBusinessAccountId && formData?.metaAccessToken);
            if (hasCreds) {
                fetchMetaStatus();
            }
        }
    }, [activeTab, user?.wabaId, formData?.metaBusinessAccountId, formData?.metaAccessToken]);

    const fetchMetaStatus = async () => {
        setMetaStatusLoading(true);
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/whatsapp/status`);
            // The /api/whatsapp/status endpoint returns { message, user: { metaQualityRating, metaTier, ... } }
            const userData = res.data?.user;
            if (userData) {
                setMetaStatus({
                    qualityRating: userData.metaQualityRating || 'UNKNOWN',
                    tier: userData.metaTier || 'UNKNOWN',
                    displayPhoneNumber: userData.metaDisplayPhoneNumber || '',
                    verifiedName: userData.metaVerifiedName || '',
                    nameStatus: userData.metaNameStatus || '',
                    accountAlert: userData.metaAccountAlert || null,
                    // true / false from Meta, null when it could not be read
                    hasPaymentMethod: res.data?.billing?.hasPaymentMethod ?? null
                });
            }
        } catch (err) {
            console.error('Failed to fetch meta status:', err);
        } finally {
            setMetaStatusLoading(false);
        }
    };

    useEffect(() => {
        fetchSettings();

        // Fetch the webhook verify token dynamically
        (async () => {
            try {
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/settings/webhook-token`);
                setWebhookVerifyToken(res.data.verifyToken || '');
            } catch (e) {
                setWebhookVerifyToken('Error loading token');
            }
        })();

        // Initialize Facebook JS SDK once the server's Graph API version is known
        loadGraphVersion().then(() => {
            if (window.FB) {
                window.FB.init({
                    appId: import.meta.env.VITE_FB_APP_ID,
                    cookie: true,
                    xfbml: true,
                    version: graphVersion()
                });
                window.__fbSDKReady = true;
            } else {
                window.fbAsyncInit = function () {
                    window.FB.init({
                        appId: import.meta.env.VITE_FB_APP_ID,
                        cookie: true,
                        xfbml: true,
                        version: graphVersion()
                    });
                    window.__fbSDKReady = true;
                };

                if (!document.getElementById('facebook-jssdk')) {
                    const js = document.createElement('script');
                    js.id = 'facebook-jssdk';
                    js.src = 'https://connect.facebook.net/en_US/sdk.js';
                    js.async = true;
                    js.onload = () => {
                    };
                    js.onerror = (e) => {
                        window.__fbSDKFailed = true;
                    };
                    document.body.appendChild(js);
                } else {
                    let pollCount = 0;
                    const checkFB = setInterval(() => {
                        pollCount++;
                        if (window.FB) {
                            clearInterval(checkFB);
                            window.FB.init({
                                appId: import.meta.env.VITE_FB_APP_ID,
                                cookie: true,
                                xfbml: true,
                                version: graphVersion()
                            });
                            window.__fbSDKReady = true;
                        }
                    }, 200);
                    setTimeout(() => {
                        clearInterval(checkFB);
                        if (!window.FB) {
                            window.__fbSDKFailed = true;
                        }
                    }, 15000);
                }
            }
        });
    }, []);

    // Initialize profile data from user
    useEffect(() => {
        if (user) {
            setProfileData({
                name: user.name || '',
                phone: user.phone || '',
                company: user.company || ''
            });

            // If createdAt isn't available (old session), fetch full profile
            if (!user.createdAt) {
                axios.get(`${import.meta.env.VITE_API_URL}/api/auth/me`).then(res => {
                    if (res.data) {
                        try {
                            const updatedUser = { ...user, ...res.data };
                            localStorage.setItem('user', JSON.stringify(updatedUser));
                            // A reload might be needed for context to pick it up, or it just reads from localStorage on next load.
                        } catch (e) {
                            console.error(e);
                        }
                    }
                }).catch(err => console.error(err));
            }
        }
    }, [user]);

    const fetchSettings = async () => {
        try {
            // The calls below don't depend on each other: start them together instead of one after another.
            // Landing and settings failures still go to the outer catch (as before); templates and
            // manual-payment failures stay non-fatal.
            const api = import.meta.env.VITE_API_URL;
            const landingP = axios.get(`${api}/api/landing`);
            // Platform templates (OTP template picker on the Security tab) are superadmin-only
            const tmplP = user?.isAdmin
                ? axios.get(`${api}/api/templates/system`).catch(err => { console.error("Error fetching templates:", err); return null; })
                : Promise.resolve(null);
            const settingsP = axios.get(`${api}/api/settings`);
            const mpP = user?.isAdmin
                ? axios.get(`${api}/api/system/manual-payment-config`).catch(mpErr => { console.error("Error fetching manual payment config:", mpErr); return null; })
                : Promise.resolve(null);
            // Avoid unhandled-rejection warnings if one fails while we're awaiting another
            landingP.catch(() => {}); settingsP.catch(() => {});

            // Also fetch Landing Page config for branding integration
            const landingRes = await landingP;
            if (landingRes.data) {
                setLandingConfig(landingRes.data);
            }

            // Fetch CRM templates for OTP selection
            try {
                const tmplRes = await tmplP;
                if (tmplRes && tmplRes.data && Array.isArray(tmplRes.data)) {
                    console.log("System templates fetched:", tmplRes.data);
                    const validTemplates = tmplRes.data.filter(t => 
                        t.category?.toUpperCase() === 'AUTHENTICATION' && 
                        t.status?.toUpperCase() === 'APPROVED'
                    );
                    console.log("Filtered valid auth templates:", validTemplates);
                    setCrmTemplates(validTemplates);
                }
            } catch (err) {
                console.error("Error fetching templates:", err);
            }

            const res = await settingsP;
            if (res.data) {
                originalSettings.current = res.data;
                // Merge data carefully to preserve deep defaults if API returns partial objects
                setFormData(prev => ({
                    ...prev,
                    ...res.data,
                    notificationTemplates: {
                        email: { ...prev.notificationTemplates.email, ...(res.data.notificationTemplates?.email || {}) },
                        whatsapp: { ...prev.notificationTemplates.whatsapp, ...(res.data.notificationTemplates?.whatsapp || {}) }
                    },
                    paymentGateways: {
                        transactionFeeRule: res.data.paymentGateways?.transactionFeeRule || 'absorb',
                        razorpay: { enabled: false, keyId: '', keySecret: '', ...(res.data.paymentGateways?.razorpay || {}) },
                        stripe: { enabled: false, publishableKey: '', secretKey: '', ...(res.data.paymentGateways?.stripe || {}) },
                        phonepe: { enabled: false, merchantId: '', saltKey: '', saltIndex: '', mode: 'TEST', ...(res.data.paymentGateways?.phonepe || {}) },
                        cashfree: { enabled: false, appId: '', secretKey: '', mode: 'TEST', ...(res.data.paymentGateways?.cashfree || {}) }
                    },
                    smtpConfig: {
                        host: '', port: '587', user: '', pass: '', secure: false, fromEmail: '', fromName: '',
                        ...(res.data.smtpConfig || {})
                    },
                    securityConfig: {
                        allowRegistration: res.data.securityConfig?.allowRegistration ?? true,
                        requireEmailVerification: res.data.securityConfig?.requireEmailVerification ?? true,
                        enforce2FA: res.data.securityConfig?.enforce2FA ?? false,
                        minPasswordLength: res.data.securityConfig?.minPasswordLength ?? 8,
                        whatsappOtp: {
                            enabled: false,
                            otpExpirySec: 300,
                            resendCooldownSec: 60,
                            maxResendPerHour: 3,
                            maxVerifyAttempts: 5,
                            templateName: '',
                            templateLanguage: 'en',
                            otpVariableIndex: 1,
                            messageTemplate: '',
                            ...(res.data.securityConfig?.whatsappOtp || {})
                        }
                    },
                    teamPolicy: {
                        inboxVisibility: 'see_all',
                        phonePrivacy: 'visible',
                        ...(res.data.teamPolicy || {})
                    },
                    storage: {
                        type: res.data.storage?.type || 'local',
                        s3: { endpoint: '', region: 'us-east-1', bucket: '', accessKeyId: '', secretAccessKey: '', publicUrlPrefix: '', ...(res.data.storage?.s3 || {}) },
                        r2: { accountId: '', bucket: '', accessKeyId: '', secretAccessKey: '', publicUrl: '', ...(res.data.storage?.r2 || {}) }
                    }
                }));
            }

            const mpRes = await mpP;
            if (mpRes?.data?.manualPayment) {
                setManualPaymentForm(prev => ({ ...prev, ...mpRes.data.manualPayment }));
            }
        } catch (err) {
            console.error("Error fetching settings:", err);
        } finally {
            setLoading(false);
        }
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleThemeChange = (theme) => {
        setFormData(prev => ({ ...prev, theme }));
    };

    const handleTemplateChange = (type, key, field, value) => {
        setFormData(prev => ({
            ...prev,
            notificationTemplates: {
                ...prev.notificationTemplates,
                [type]: {
                    ...prev.notificationTemplates[type],
                    [key]: {
                        ...prev.notificationTemplates[type][key],
                        [field]: value
                    }
                }
            }
        }));
    };

    // Account time zone (User.timezone) — saved on change through its own endpoint
    const handleAccountTimezone = async (e) => {
        const timezone = e.target.value;
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/settings/account-timezone`, { timezone });
            setAccountTimezone(timezone);
            fetchUser?.();
            showToast({ type: 'success', title: 'Time Zone Updated', message: `Dates now show in ${timezone}.` });
        } catch (err) {
            showToast({ type: 'error', title: 'Could not change time zone', message: err.response?.data?.error || err.message });
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        // Mutually Exclusive WhatsApp Configuration Logic
        if (activeTab === 'whatsapp_gateway' && waGatewayTab === 'manual') {
            // Check if there's an existing configuration that is likely Embedded
            const wasConfigured = originalSettings.current && (originalSettings.current.metaBusinessAccountId || originalSettings.current.metaPhoneNumberId || originalSettings.current.metaAccessToken);
            const isCurrentlyEmbedded = originalSettings.current?.metaBusinessAccountId && !originalSettings.current?.metaAccessToken;

            if (wasConfigured && isCurrentlyEmbedded) {
                showModal({
                    type: 'warning',
                    title: 'Overwrite Configuration',
                    message: 'You currently have an Embedded Onboarding configuration active. Saving these Manual API keys will permanently disconnect and remove your Embedded Onboarding setup. Do you want to proceed?',
                    confirmText: 'Yes, Save Manual Keys',
                    cancelText: 'Cancel',
                    onConfirm: async () => {
                        // Backend will overwrite Settings model on post. 
                        // To clear Embedded (which might reside in User model like fbAccessToken), we may optionally call disconnect first.
                        try {
                            setSaving(true);
                            await axios.delete(`${import.meta.env.VITE_API_URL}/api/whatsapp/disconnect`);
                            await saveSettingsData();
                        } catch (err) {
                            console.error(err);
                            setSaving(false);
                        }
                    }
                });
                return;
            }
        }

        await saveSettingsData();
    };

    const saveSettingsData = async () => {
        setSaving(true);
        try {
            if (landingConfig && activeTab === 'branding') {
                await axios.put(`${import.meta.env.VITE_API_URL}/api/landing`, landingConfig);
            }

            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/settings`, formData);
            originalSettings.current = res.data;
            refreshSettings?.(); // apply the new date format across the app
            showToast({
                type: 'success',
                title: 'Settings Saved',
                message: 'Your configuration has been updated successfully.'
            });
        } catch (err) {
            console.error(err);
            showModal({
                type: 'error',
                title: 'Error',
                message: err.response?.data?.error || 'Failed to save settings',
                confirmText: 'Close'
            });
        } finally {
            setSaving(false);
        }
    };

    const handlePasswordChange = async (e) => {
        e.preventDefault();
        if (passwordData.newPassword !== passwordData.confirmPassword) {
            showModal({ type: 'warning', title: 'Error', message: 'New passwords do not match.', confirmText: 'Close' });
            return;
        }
        if (passwordData.newPassword.length < 8) {
            showModal({ type: 'warning', title: 'Error', message: 'Password must be at least 8 characters.', confirmText: 'Close' });
            return;
        }

        setChangingPassword(true);
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/auth/password`,
                { currentPassword: passwordData.currentPassword, newPassword: passwordData.newPassword }
            );
            showToast({ type: 'success', title: 'Password Updated', message: 'Your password has been changed.' });
            setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
        } catch (err) {
            showModal({ type: 'error', title: 'Error', message: err.response?.data?.error || 'Failed to change password.', confirmText: 'Close' });
        } finally {
            setChangingPassword(false);
        }
    };

    const handleProfileUpdate = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/auth/profile`, profileData);
            showToast({
                type: 'success',
                title: 'Profile Updated',
                message: 'Your profile has been updated successfully.'
            });
        } catch (err) {
            console.error(err);
            showModal({
                type: 'error',
                title: 'Error',
                message: 'Failed to update profile',
                confirmText: 'Close'
            });
        } finally {
            setSaving(false);
        }
    };

    const allTabs = [
        { id: 'profile', label: 'My Profile', icon: User },
        { id: 'billing', label: 'Subscription', icon: Sparkles },
        { id: 'general', label: 'System Settings', icon: Layout },
        { id: 'notifications', label: 'Notification Config', icon: Bell },
        { id: 'whatsapp_gateway', label: 'WhatsApp Gateway', icon: Server },
        { id: 'crm_linking', label: 'CRM Linking', icon: Link2 }, // NEW
        { id: 'taxation', label: 'Taxation & Invoices', icon: Receipt },
        { id: 'payment_gateway', label: 'Payment Gateway', icon: CreditCard },
        { id: 'smtp', label: 'Email SMTP', icon: Mail },
        { id: 'storage', label: 'Cloud Storage', icon: Database },
        { id: 'security', label: 'Security', icon: Shield },
        { id: 'integrations', label: 'Integrations', icon: Globe2 },
    ];

    const tabs = user?.isAdmin
        // Admins see everything EXCEPT billing/subscription and whatsapp_gateway
        ? allTabs.filter(tab => !['billing', 'whatsapp_gateway'].includes(tab.id))
        : allTabs.filter(tab => ['profile', 'billing', 'general', 'whatsapp_gateway', 'payment_gateway', 'smtp'].includes(tab.id));

    // ── Google Integration state (admin only) ──
    const [googleIntegration, setGoogleIntegration] = useState({ enabled: false, clientId: '', clientSecret: '', redirectUri: '' });
    const [integrationSaving, setIntegrationSaving] = useState(false);
    const [integrationLoaded, setIntegrationLoaded] = useState(false);

    useEffect(() => {
        if (activeTab === 'integrations' && !integrationLoaded) {
            axios.get(`${import.meta.env.VITE_API_URL}/api/system`).then(res => {
                const g = res.data?.integrations?.google || {};
                setGoogleIntegration({
                    enabled: g.enabled || false,
                    clientId: g.clientId || '',
                    clientSecret: g.clientSecret || '',
                    redirectUri: g.redirectUri || ''
                });
                setIntegrationLoaded(true);
            }).catch(err => console.error('Failed to load integrations:', err));
        }
    }, [activeTab, integrationLoaded]);

    const saveGoogleIntegration = async (newVals) => {
        const vals = newVals || googleIntegration;
        setIntegrationSaving(true);
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/system/settings`, {
                integrations: { google: vals }
            });
            showToast({ type: 'success', title: 'Integration Saved', message: 'Google OAuth settings updated.' });
        } catch (err) {
            console.error(err);
            setSaving(false);
            showToast({ type: 'error', title: 'Save Failed', message: err.response?.data?.error || err.message });
        } finally {
            setIntegrationSaving(false);
        }
    };

    const saveManualPaymentConfig = async () => {
        setSavingManualPayment(true);
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/system/manual-payment-config`, manualPaymentForm);
            showToast({ type: 'success', title: 'Saved', message: 'Manual payment settings updated successfully.' });
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: 'Failed to save manual payment settings.' });
        } finally {
            setSavingManualPayment(false);
        }
    };

    const handleTestMessage = async () => {
        if (!formData.metaPhoneNumberId || !formData.metaAccessToken || !testPhoneNumber) {
            showModal({
                type: 'warning',
                title: 'Missing Credentials',
                message: 'Please fill in all API credentials and a test phone number first.',
                confirmText: 'OK'
            });
            return;
        }

        setTestLoading(true);
        try {
            const response = await axios.post(`${import.meta.env.VITE_API_URL}/api/settings/test`, {
                metaPhoneNumberId: formData.metaPhoneNumberId,
                metaAccessToken: formData.metaAccessToken,
                testPhoneNumber
            });
            const { status, message } = response.data;
            if (status === 'creating') {
                showModal({
                    type: 'info',
                    title: '⏳ Template Being Created',
                    message: message,
                    confirmText: 'Got it'
                });
            } else if (status === 'pending') {
                showModal({
                    type: 'info',
                    title: '⏳ Template Pending Approval',
                    message: message,
                    confirmText: 'Got it'
                });
            } else {
                showModal({
                    type: 'success',
                    title: '✅ Test Successful',
                    message: message || 'Test message sent successfully.',
                    confirmText: 'OK'
                });
            }
        } catch (error) {
            showModal({
                type: 'error',
                title: 'Test Failed',
                message: error.response?.data?.error || error.message,
                confirmText: 'Close'
            });
        } finally {
            setTestLoading(false);
        }
    };

    const handleTestS3 = async () => {
        if (!formData.storage?.s3?.bucket || !formData.storage?.s3?.accessKeyId || !formData.storage?.s3?.secretAccessKey) {
            showModal({
                type: 'warning',
                title: 'Missing Credentials',
                message: 'Please fill in all required S3 credentials before testing.',
                confirmText: 'OK'
            });
            return;
        }

        setTestLoading(true);
        try {
            // Must save first so backend gets the creds
            await saveSettingsData();

            const response = await axios.post(`${import.meta.env.VITE_API_URL}/api/system/actions/test-s3`, {});
            showModal({
                type: 'success',
                title: 'Test Successful',
                message: response.data.message || 'S3 connection verified successfully.',
                confirmText: 'OK'
            });
        } catch (error) {
            showModal({
                type: 'error',
                title: 'Test Failed',
                message: 'Test failed: ' + (error.response?.data?.error || error.response?.data?.msg || error.message),
                confirmText: 'Close'
            });
        } finally {
            setTestLoading(false);
        }
    };

    const handleTestR2 = async () => {
        if (!formData.storage?.r2?.accountId || !formData.storage?.r2?.bucket || !formData.storage?.r2?.accessKeyId || !formData.storage?.r2?.secretAccessKey) {
            showModal({
                type: 'warning',
                title: 'Missing Credentials',
                message: 'Please fill in all required R2 credentials (Account ID, Bucket, Access Key ID, Secret Access Key) before testing.',
                confirmText: 'OK'
            });
            return;
        }

        setTestLoading(true);
        try {
            // Must save first so backend gets the creds
            await saveSettingsData();

            const response = await axios.post(`${import.meta.env.VITE_API_URL}/api/system/actions/test-r2`, {});
            showModal({
                type: 'success',
                title: 'Test Successful',
                message: response.data.message || 'R2 connection verified successfully.',
                confirmText: 'OK'
            });
        } catch (error) {
            showModal({
                type: 'error',
                title: 'Test Failed',
                message: 'Test failed: ' + (error.response?.data?.error || error.response?.data?.msg || error.message),
                confirmText: 'Close'
            });
        } finally {
            setTestLoading(false);
        }
    };

    const handleTestSMTP = async () => {
        if (!formData.smtpConfig?.host || !formData.smtpConfig?.user || !formData.smtpConfig?.pass) {
            showModal({
                type: 'warning',
                title: 'Missing Credentials',
                message: 'Please fill in SMTP Host, Username, and Password before testing.',
                confirmText: 'OK'
            });
            return;
        }

        setTestLoading(true);
        try {
            // Save first so backend has latest creds
            await saveSettingsData();

            const response = await axios.post(`${import.meta.env.VITE_API_URL}/api/settings/test-smtp`, formData.smtpConfig);
            showModal({
                type: 'success',
                title: 'Test Successful',
                message: response.data.message || 'SMTP connection verified successfully.',
                confirmText: 'OK'
            });
        } catch (error) {
            showModal({
                type: 'error',
                title: 'Test Failed',
                message: 'Test failed: ' + (error.response?.data?.error || error.message),
                confirmText: 'Close'
            });
        } finally {
            setTestLoading(false);
        }
    };

    const handleFacebookLogin = () => {

        // Check if SDK failed to load entirely (ad blocker, network)
        if (window.__fbSDKFailed) {
            showModal({
                type: 'error',
                title: 'Facebook SDK Blocked',
                message: 'The Facebook SDK could not be loaded. This is usually caused by an ad blocker or browser privacy extension. Please disable your ad blocker for this site and refresh the page, then try again.',
                confirmText: 'OK'
            });
            return;
        }

        if (!window.FB) {
            showToast({ type: 'error', title: 'SDK Not Ready', message: 'Facebook SDK is still loading. Please wait a moment and try again.' });
            return;
        }

        const hasManualKeys = formData.metaAccessToken || formData.metaPhoneNumberId;

        if (hasManualKeys) {
            showModal({
                type: 'warning',
                title: 'Overwrite Configuration',
                message: 'You currently have Manual API keys configured. Connecting via Embedded Onboarding will permanently remove your Manual API keys. Do you want to proceed?',
                confirmText: 'Yes, Connect',
                cancelText: 'Cancel',
                onConfirm: () => {
                    executeFacebookLogin(true); // pass true to indicate manual wipe needed
                }
            });
            return;
        }

        executeFacebookLogin(false);
    };

    const executeFacebookLogin = (wipeManual) => {

        // Captured IDs from Meta's postMessage (sessionInfoVersion: 3)
        let capturedWabaId = null;
        let capturedPhoneNumberId = null;
        let capturedCode = null; // the auth code from FB.login callback
        let exchangeAlreadyTriggered = false; // prevent double-fire

        // ─── Helper: trigger exchange once both code + postMessage have resolved ───
        const tryExchange = (source) => {
            if (exchangeAlreadyTriggered) return;
            if (!capturedCode) {
                return;
            }
            exchangeAlreadyTriggered = true;
            window.removeEventListener('message', fbMessageListener);
            exchangeFbCode(capturedCode, wipeManual, capturedWabaId, capturedPhoneNumberId);
        };

        // ─── postMessage listener (MOST RELIABLE for IDs and FINISH signal) ───
        const fbMessageListener = (event) => {
            if (!event.origin || (!event.origin.includes('facebook.com') && !event.origin.includes('fb.com'))) return;
            try {
                const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;

                if (data?.type === 'WA_EMBEDDED_SIGNUP') {
                    if (data.event === 'FINISH') {
                        capturedPhoneNumberId = data.data?.phone_number_id || null;
                        capturedWabaId = data.data?.waba_id || null;
                        // Try to exchange now; if auth code already arrived, this will fire immediately
                        // Give FB.login callback 800ms to set capturedCode first, then fire anyway
                        setTimeout(() => tryExchange('postMessage-FINISH-timeout'), 800);
                    } else if (data.event === 'CANCEL') {
                        window.removeEventListener('message', fbMessageListener);
                        setFbLoading(false);
                    } else if (data.event === 'ERROR') {
                        window.removeEventListener('message', fbMessageListener);
                        setFbLoading(false);
                        
                        // Send error to backend for logging
                        axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, {
                            errorPayload: data.data || data
                        }, { withCredentials: true }).catch(err => {
                            console.error('Failed to log Meta error', err);
                        });

                        showToast({
                            type: 'error',
                            title: 'WhatsApp Setup Failed',
                            message: 'An error occurred during Meta onboarding. Support has been notified.'
                        });
                    }
                }
            } catch (e) {
                // Not a JSON message or unrelated — ignore
            }
        };
        window.addEventListener('message', fbMessageListener);

        const loginOptions = {
            config_id: import.meta.env.VITE_FB_CONFIG_ID,
            response_type: 'code',
            override_default_response_type: true,
            extras: {
                setup: {},
                featureType: '',
                sessionInfoVersion: '3'
            }
        };

        try {
            window.FB.login(function (response) {

                const authRes = response?.authResponse;
                if (authRes && (authRes.code || authRes.accessToken)) {
                    // Prefer 'code' (server-side exchange), fallback to 'accessToken' (short-lived)
                    capturedCode = authRes.code || authRes.accessToken;
                    // Try immediately — postMessage FINISH may have already set the IDs
                    tryExchange('FB.login-callback');
                } else {
                    window.removeEventListener('message', fbMessageListener);
                    setFbLoading(false);
                    if (response.status === 'unknown') {
                        // Log popup blocked / unknown error to activity log
                        axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, {
                            errorPayload: { error_message: 'FB.login returned status "unknown" — popup was likely blocked or closed by browser', response_status: response.status }
                        }, { withCredentials: true }).catch(console.error);
                        showToast({ type: 'warning', title: 'Popup Blocked?', message: 'The login popup may have been blocked. Please allow popups for this site and try again.' });
                    } else {
                        // Log cancellation/no-auth to activity log
                        axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, {
                            errorPayload: { error_message: 'FB.login completed without authResponse — user cancelled or denied permissions', response_status: response.status || 'no_status' }
                        }, { withCredentials: true }).catch(console.error);
                        showToast({ type: 'warning', message: 'WhatsApp connection was cancelled.' });
                    }
                }
            }, loginOptions);
        } catch (err) {
            window.removeEventListener('message', fbMessageListener);
            setFbLoading(false);
            // Log FB.login JS exception to activity log
            axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, {
                errorPayload: { error_message: `FB.login threw exception: ${err.message || err}`, stack: err.stack || '' }
            }, { withCredentials: true }).catch(console.error);
        }

        setFbLoading(true);
        showToast({ type: 'info', title: 'Connecting...', message: 'Opening WhatsApp Setup. Please allow popups if blocked.' });
    };

    const exchangeFbCode = async (code, wipeManual, capturedWabaId = null, capturedPhoneNumberId = null) => {
        try {
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/exchange-token`, {
                code,
                // Only reachable after ticking the Meta terms box in the setup checklist; the server records it
                consent: { accepted: true },
                // Pass the IDs captured from postMessage as authoritative hints to the backend
                hintWabaId: capturedWabaId,
                hintPhoneNumberId: capturedPhoneNumberId
            });

            const returnedUser = res.data.user || {};

            // Update local UI state with ALL returned fields from the server
            setFormData(prev => ({
                ...prev,
                // Apply WABA ID (Business Account ID)
                ...(res.data.wabaId && { metaBusinessAccountId: res.data.wabaId }),
                // Apply Phone Number ID auto-fetched by backend
                ...(returnedUser.metaPhoneNumberId && { metaPhoneNumberId: returnedUser.metaPhoneNumberId }),
            }));

            showToast({ type: 'success', title: 'WhatsApp Connected', message: res.data.message });

            // Refresh AuthContext (User model) AND Settings (which the UI renders from)
            await fetchUser();
            await fetchSettings();
        } catch (error) {
            const errorMessage = error.response?.data?.error || error.response?.data?.details || 'Failed to connect WhatsApp account.';
            // Log exchange-token failure to activity log for superadmin visibility
            axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/log-onboarding-error`, {
                errorPayload: {
                    error_message: `exchange-token API call failed: ${errorMessage}`,
                    response_status: error.response?.status || 'network_error',
                    response_data: error.response?.data || null
                }
            }, { withCredentials: true }).catch(console.error);
            showModal({ type: 'error', title: 'Connection Failed', message: errorMessage, confirmText: 'Close' });
        } finally {
            setFbLoading(false);
        }
    };

    const handleDisconnect = async () => {
        showModal({
            type: 'warning',
            title: 'Disconnect WhatsApp',
            message: 'Are you sure you want to disconnect WhatsApp? This will stop all outgoing messages.',
            confirmText: 'Disconnect',
            cancelText: 'Cancel',
            onConfirm: async () => {
                try {
                    setFbLoading(true);
                    await axios.delete(`${import.meta.env.VITE_API_URL}/api/whatsapp/disconnect`);

                    showToast({ type: 'success', title: 'Disconnected', message: 'WhatsApp connection removed.' });

                    // Clear UI state related to WhatsApp connection
                    setFormData(prev => ({
                        ...prev,
                        metaPhoneNumberId: '',
                        metaAccessToken: '',
                        metaBusinessAccountId: ''
                    }));
                } catch (error) {
                    console.error('Disconnect Error', error);
                    showModal({ type: 'error', title: 'Disconnect Failed', message: 'Failed to disconnect WhatsApp account.', confirmText: 'Close' });
                } finally {
                    setFbLoading(false);
                }
            }
        });
    };

    const handleReregisterPhone = async () => {
        try {
            setRegisteringPhone(true);
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/register-phone`);
            showToast({ type: 'success', title: 'Number Re-registered', message: res.data.message });
            await fetchMetaStatus();
        } catch (err) {
            showModal({ type: 'error', title: 'Re-register Failed', message: err.response?.data?.error || err.message, confirmText: 'Close' });
        } finally {
            setRegisteringPhone(false);
        }
    };

    const handleDismissAccountAlert = async () => {
        try {
            await axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/account-alert/dismiss`);
            setMetaStatus(prev => prev ? { ...prev, accountAlert: null } : prev);
        } catch (err) {
            showToast({ type: 'error', title: 'Could not dismiss', message: err.response?.data?.error || err.message });
        }
    };

    const handleRepairSettings = async () => {
        try {
            setFbLoading(true);
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/whatsapp/heal-settings`);
            if (res.data.success) {
                showToast({ type: 'success', title: 'Connection Repaired', message: res.data.message });
                await fetchSettings();
            } else {
                showModal({ type: 'warning', title: 'Repair Incomplete', message: res.data.message + (res.data.missing ? '\n\nMissing: ' + res.data.missing.join(', ') : ''), confirmText: 'OK' });
            }
        } catch (err) {
            showModal({ type: 'error', title: 'Repair Failed', message: err.response?.data?.error || err.message, confirmText: 'Close' });
        } finally {
            setFbLoading(false);
        }
    };

    if (loading) return (
        <div className="flex flex-col h-full bg-slate-50 dark:bg-background-dark overflow-y-auto animate-pulse">
            <header className="hidden md:flex items-center justify-between border-b border-slate-200 dark:border-surface-dark px-4 md:px-6 py-4 bg-white dark:bg-background-dark shrink-0">
                <div className="w-64 h-10 bg-slate-200 dark:bg-surface-dark rounded-lg"></div>
                <div className="flex gap-4">
                    <div className="w-8 h-8 bg-slate-200 dark:bg-surface-dark rounded-full"></div>
                    <div className="w-8 h-8 bg-slate-200 dark:bg-surface-dark rounded-full"></div>
                    <div className="w-8 h-8 bg-slate-200 dark:bg-surface-dark rounded-full"></div>
                </div>
            </header>
            <main className="w-full px-4 sm:px-8 lg:px-24 pt-6 md:pt-8 space-y-6 md:space-y-8 pb-32">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div className="space-y-2">
                        <div className="w-48 h-8 bg-slate-200 dark:bg-surface-dark rounded-lg"></div>
                        <div className="w-64 h-4 bg-slate-200 dark:bg-surface-dark rounded-lg"></div>
                    </div>
                </div>
                <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
                    <div className="w-full lg:w-64 shrink-0 space-y-2">
                        {[...Array(8)].map((_, i) => <div key={i} className="w-full h-12 bg-slate-200 dark:bg-surface-dark rounded-xl"></div>)}
                    </div>
                    <div className="flex-1 bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-6 md:p-8 space-y-6">
                        <div className="w-1/3 h-6 bg-slate-200 dark:bg-white/5 rounded-lg mb-8"></div>
                        {[...Array(4)].map((_, i) => (
                            <div key={i} className="space-y-2">
                                <div className="w-1/4 h-4 bg-slate-200 dark:bg-white/5 rounded"></div>
                                <div className="w-full h-10 bg-slate-200 dark:bg-white/5 rounded-lg"></div>
                            </div>
                        ))}
                    </div>
                </div>
            </main>
        </div>
    );

    const emailCategories = [
        {
            id: 'newUser',
            label: 'New User Registration',
            variables: ['{name}', '{email}', '{app_name}']
        },
        {
            id: 'planPurchase',
            label: 'Plan Purchase Confirmation',
            variables: ['{name}', '{plan_name}', '{amount}', '{transaction_id}', '{expiry_date}']
        },
        {
            id: 'expiryAlert',
            label: 'Plan/Subscription Expiry Alert',
            variables: ['{name}', '{plan_name}', '{expiry_date}', '{renewal_link}']
        },
        {
            id: 'systemUpdate',
            label: 'System Update',
            variables: ['{name}', '{update_details}', '{action_link}']
        },
        {
            id: 'features',
            label: 'New Features Announcement',
            variables: ['{name}', '{feature_name}', '{feature_details}', '{link}']
        }
    ];

    const whatsappCategories = [
        {
            id: 'newUser',
            label: 'New User Registration',
            icon: UserPlus,
            description: 'Sent immediately after a new user creates an account.',
            variables: ['{name}', '{email}', '{app_name}']
        },
        {
            id: 'planPurchase',
            label: 'Plan Purchase Confirmation',
            icon: CreditCard,
            description: 'Sent when a subscription plan payment is successful.',
            variables: ['{name}', '{plan_name}', '{amount}', '{transaction_id}', '{expiry_date}']
        },
        {
            id: 'expiryAlert',
            label: 'Subscription Expiry Alert',
            icon: AlertTriangle,
            description: 'Sent 3 days before a subscription plan expires.',
            variables: ['{name}', '{plan_name}', '{expiry_date}', '{renewal_link}']
        },
        {
            id: 'quotaLimit',
            label: 'Quota Limit Reached',
            icon: BarChart,
            description: 'Sent when a user reaches 80% or 100% of their plan limits.',
            variables: ['{name}', '{limit_type}', '{current_usage}', '{upgrade_link}']
        },
        {
            id: 'systemUpdate',
            label: 'System Update',
            icon: RefreshCw,
            description: 'Sent to notify users about important system maintenance or updates.',
            variables: ['{name}', '{update_details}', '{action_link}']
        },
        {
            id: 'features',
            label: 'New Features Announcement',
            icon: Zap,
            description: 'Sent when new features are added to the platform.',
            variables: ['{name}', '{feature_name}', '{feature_details}', '{link}']
        },
        {
            id: 'inactiveLoginReminder',
            label: 'Inactive User Login Reminder',
            icon: Clock,
            description: 'Sent to users who have not logged in for a configured number of days.',
            variables: ['{name}', '{days}', '{last_login_date}', '{login_link}']
        }
    ];

    return (
        <div className="flex flex-col h-full bg-slate-50 dark:bg-background-dark overflow-y-auto">
            {/* Top Bar */}
            {/* Top Bar matching Support.jsx */}
            <header className="hidden md:flex items-center justify-between border-b border-slate-200 dark:border-surface-dark px-4 md:px-6 py-4 bg-white dark:bg-background-dark shrink-0 transition-colors duration-300 sticky top-0 z-30">
                <div className="flex items-center gap-6 w-full">
                    {/* Search Bar */}
                    <div className="flex items-center w-full max-w-md transition-colors">
                        <GlobalSearch />
                    </div>
                </div>

                <div className="flex items-center gap-4">
                    <TrialBanner />
                    <ThemeToggle />
                    <NotificationBell />
                    <UserDropdown />
                </div>
            </header>
            <main className="w-full px-4 sm:px-8 lg:px-24 pt-6 md:pt-8 space-y-6 md:space-y-8 pb-32">
                {/* Page Header */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h1 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-3">
                            Settings
                        </h1>
                        <p className="text-slate-500 dark:text-slate-400 mt-1">Manage global configuration.</p>
                    </div>
                </div>

                {/* Main Content */}
                <div className="flex-1 flex flex-col md:flex-row bg-white dark:bg-background-dark rounded-2xl border border-slate-200 dark:border-white/5 text-sm">
                    {/* Mobile: Horizontal Swipe Menu */}
                    <div className="md:hidden w-full flex flex-col gap-1.5 p-3 shrink-0 bg-slate-50 dark:bg-surface-dark/20 border-b border-slate-200 dark:border-white/5">
                        <div className="flex items-center justify-end px-2">
                            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest flex items-center gap-1 opacity-80">
                                Swipe Menu <ArrowRight className="w-3 h-3 animate-pulse" />
                            </span>
                        </div>
                        <div className="relative bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl p-1.5 shadow-sm">
                            <div className="absolute right-1 top-1 bottom-1 w-8 bg-gradient-to-l from-white dark:from-surface-dark pointer-events-none rounded-r-xl z-10" />
                            <nav className="flex overflow-x-auto hide-scrollbar custom-scrollbar gap-1 snap-x px-0.5">
                                {tabs.map(tab => {
                                    const Icon = tab.icon;
                                    const isActive = activeTab === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            onClick={() => setActiveTab(tab.id)}
                                            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap transition-all shrink-0 snap-start ${
                                                isActive 
                                                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400 shadow-sm border border-indigo-100 dark:border-indigo-500/20' 
                                                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5 border border-transparent'
                                            }`}
                                        >
                                            <Icon className="w-4 h-4 shrink-0" />
                                            {tab.label}
                                        </button>
                                    );
                                })}
                            </nav>
                        </div>
                    </div>

                    {/* Desktop Sidebar */}
                    <aside className="hidden md:block w-64 bg-slate-50 dark:bg-surface-dark/30 border-r border-slate-200 dark:border-white/5 py-6 px-4 shrink-0">
                        <nav className="space-y-1">
                            {tabs.map(tab => {
                                const Icon = tab.icon;
                                const isActive = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all ${isActive
                                            ? 'bg-indigo-50 dark:bg-indigo-900/10 text-indigo-600 dark:text-indigo-400'
                                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
                                            } `}
                                    >
                                        <Icon className="w-5 h-5" />
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </nav>
                    </aside>

                    {/* Content Area */}
                    <div className="flex-1 overflow-y-auto p-4 sm:p-4 md:p-8 shrink-0">
                        <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">

                            {/* CRM LINKING TAB */}
                            {activeTab === 'crm_linking' && (
                                <div className="space-y-6">
                                    <CRMLinkingPanel />
                                </div>
                            )}

                            {/* PROFILE TAB */}
                            {activeTab === 'profile' && (
                                <div className="space-y-6">
                                    {/* Personal Info Header */}
                                    <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                        <div className="flex flex-col md:flex-row items-center gap-6">
                                            <div className="relative group">
                                                <div className="w-24 h-24 rounded-full bg-indigo-500 flex items-center justify-center text-white text-3xl font-bold border-4 border-slate-100 dark:border-surface-dark shadow-lg overflow-hidden">
                                                    {user?.name?.[0]}
                                                </div>
                                                <button className="absolute bottom-0 right-0 p-2 bg-white dark:bg-slate-700 rounded-full shadow-md border border-slate-200 dark:border-white/10 text-slate-500 hover:text-indigo-600 dark:text-slate-300 transition-colors">
                                                    <ImageIcon className="w-4 h-4" />
                                                </button>
                                            </div>
                                            <div className="text-center md:text-left">
                                                <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{user?.name}</h2>
                                                <p className="text-slate-500 dark:text-slate-400">{user?.email}</p>
                                                <div className="mt-2 flex items-center gap-2 justify-center md:justify-start">
                                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300">
                                                        {user?.isAdmin ? 'Administrator' : 'Standard User'}
                                                    </span>
                                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">
                                                        Active
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </section>

                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                        {/* Personal Details Form */}
                                        <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm h-full">
                                            <div className="flex items-center gap-2 mb-6 border-b border-slate-100 dark:border-white/5 pb-4">
                                                <User className="w-5 h-5 text-indigo-500" />
                                                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Personal Information</h3>
                                            </div>

                                            <div className="space-y-5">
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Full Name</label>
                                                        <input
                                                            type="text"
                                                            value={profileData.name}
                                                            onChange={(e) => setProfileData({ ...profileData, name: e.target.value })}
                                                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Phone Number</label>
                                                        <input
                                                            type="tel"
                                                            placeholder="+1 (555) 000-0000"
                                                            value={profileData.phone}
                                                            onChange={(e) => setProfileData({ ...profileData, phone: e.target.value })}
                                                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                                                        />
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-1 gap-5">
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Company / Organization</label>
                                                        <input
                                                            type="text"
                                                            name="company"
                                                            value={profileData.company}
                                                            onChange={(e) => setProfileData({ ...profileData, company: e.target.value })}
                                                            placeholder="Your company name"
                                                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                                                        />
                                                    </div>
                                                </div>

                                                <div>
                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Email Address</label>
                                                    <div className="relative">
                                                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                                        <input
                                                            type="email"
                                                            value={user?.email || ''}
                                                            disabled
                                                            className="w-full pl-10 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-500 dark:text-slate-400 cursor-not-allowed"
                                                        />
                                                    </div>
                                                    <p className="text-xs text-slate-400 mt-2 flex items-center gap-1">
                                                        <Shield className="w-3 h-3" /> Contact admin to change email
                                                    </p>
                                                </div>

                                                {/* Save Profile Button */}
                                                <div className="pt-4 border-t border-slate-200 dark:border-white/5">
                                                    <button
                                                        onClick={handleProfileUpdate}
                                                        disabled={saving}
                                                        className="w-full px-4 md:px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-lg shadow-indigo-500/30 transition-all font-bold flex items-center justify-center gap-2 disabled:opacity-70"
                                                    >
                                                        {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                                        {saving ? 'Saving...' : 'Save Profile'}
                                                    </button>
                                                </div>

                                            </div>
                                        </section>

                                        {/* Security & Password */}
                                        <div className="space-y-6">
                                            <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                                <div className="flex items-center gap-2 mb-6 border-b border-slate-100 dark:border-white/5 pb-4">
                                                    <Key className="w-5 h-5 text-indigo-500" />
                                                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Security</h3>
                                                </div>

                                                <div className="space-y-4">
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Current Password</label>
                                                        <input
                                                            type="password"
                                                            placeholder="••••••••"
                                                            value={passwordData.currentPassword}
                                                            onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
                                                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                                                        />
                                                    </div>
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">New Password</label>
                                                            <input
                                                                type="password"
                                                                placeholder="New password"
                                                                value={passwordData.newPassword}
                                                                onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Confirm New</label>
                                                            <input
                                                                type="password"
                                                                placeholder="Confirm password"
                                                                value={passwordData.confirmPassword}
                                                                onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                                                            />
                                                        </div>
                                                    </div>
                                                    <div className="pt-2">
                                                        <button
                                                            onClick={handlePasswordChange}
                                                            disabled={changingPassword || !passwordData.currentPassword || !passwordData.newPassword || !passwordData.confirmPassword}
                                                            className="text-sm font-bold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 cursor-pointer disabled:opacity-50"
                                                        >
                                                            {changingPassword ? 'Changing out...' : 'Change Password'}
                                                        </button>
                                                    </div>
                                                </div>
                                            </section>

                                            <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                                <div className="flex items-center gap-2 mb-4">
                                                    <Clock className="w-5 h-5 text-slate-400" />
                                                    <h3 className="text-md font-bold text-slate-900 dark:text-white">Account Activity</h3>
                                                </div>
                                                <div className="space-y-3 text-sm">
                                                    <div className="flex justify-between py-2 border-b border-slate-100 dark:border-white/5">
                                                        <span className="text-slate-500 dark:text-slate-400">Member Since</span>
                                                        <span className="font-mono text-slate-900 dark:text-white">
                                                            {user?.createdAt ? formatMonth(user.createdAt) : 'Loading...'}
                                                        </span>
                                                    </div>
                                                    <div className="flex justify-between py-2">
                                                        <span className="text-slate-500 dark:text-slate-400">Last Login</span>
                                                        <span className="font-mono text-slate-900 dark:text-white">
                                                            {user?.lastLogin ? formatDate(user.lastLogin) : 'Just now'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </section>
                                        </div>
                                    </div>

                                    {/* Billing & GST Details */}
                                    <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                        <div className="flex items-center gap-2 mb-6 border-b border-slate-100 dark:border-white/5 pb-4">
                                            <Receipt className="w-5 h-5 text-indigo-500" />
                                            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Billing & GST Profile</h3>
                                        </div>
                                        <BillingProfile />
                                    </section>

                                    {/* Danger Zone: 30-day grace deletion (same API as the mobile app) */}
                                    <DeleteAccountPanel />
                                </div>
                            )}

                            {/* BILLING TAB */}
                            {activeTab === 'billing' && (
                                <BillingTab />
                            )}

                            {/* TAXATION TAB */}
                            {activeTab === 'taxation' && (
                                user?.isAdmin ? (
                                    <InvoiceConfigPanel />
                                ) : (
                                    <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-6 shadow-sm">
                                        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-1 flex items-center gap-2">
                                            <Receipt className="w-5 h-5 text-indigo-500" /> Billing &amp; Tax Details
                                        </h2>
                                        <p className="text-sm text-slate-500 mb-6">Your business / GST details used on tax invoices. These details appear on every invoice generated for your account.</p>
                                        <BillingProfile />
                                    </div>
                                )
                            )}

                            {/* GENERAL TAB */}

                            {activeTab === 'general' && (
                                <>
                                    {/* Appearance Section */}
                                    <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-6 shadow-sm">
                                        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-6 flex items-center gap-2">
                                            <Monitor className="w-5 h-5 text-indigo-500" /> Default Appearance
                                        </h2>
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                            {[
                                                { id: 'light', label: 'Light', icon: Sun },
                                                { id: 'dark', label: 'Dark', icon: Moon },
                                                { id: 'system', label: 'System', icon: Monitor }
                                            ].map(theme => {
                                                const Icon = theme.icon;
                                                const isSelected = formData.theme === theme.id;
                                                return (
                                                    <button
                                                        key={theme.id}
                                                        onClick={() => handleThemeChange(theme.id)}
                                                        className={`group relative p-4 rounded-xl border-2 transition-all flex flex-col items-center gap-3 ${isSelected
                                                            ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-900/10'
                                                            : 'border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                                                            } `}
                                                    >
                                                        <div className={`p-3 rounded-full ${isSelected ? 'bg-indigo-500 text-white' : 'bg-slate-100 dark:bg-white/5 text-slate-400'} `}>
                                                            <Icon className="w-6 h-6" />
                                                        </div>
                                                        <span className={`font-medium ${isSelected ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-600 dark:text-slate-400'} `}>
                                                            {theme.label}
                                                        </span>
                                                        {isSelected && (
                                                            <div className="absolute top-2 right-2 text-indigo-500">
                                                                <Check className="w-4 h-4" />
                                                            </div>
                                                        )}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </section>

                                    {/* Regional Settings */}
                                    <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-6 shadow-sm">
                                        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-6 flex items-center gap-2">
                                            <Globe className="w-5 h-5 text-indigo-500" /> Regional Settings
                                        </h2>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div>
                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Default Language</label>
                                                <select
                                                    name="language"
                                                    value={formData.language}
                                                    onChange={handleChange}
                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                >
                                                    <option value="en">English (US)</option>
                                                    <option value="es">Spanish</option>
                                                    <option value="fr">French</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Date Format</label>
                                                <select
                                                    name="dateFormat"
                                                    value={formData.dateFormat}
                                                    onChange={handleChange}
                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                >
                                                    <option value="DD/MM/YYYY">DD/MM/YYYY (31/12/2023)</option>
                                                    <option value="MM/DD/YYYY">MM/DD/YYYY (12/31/2023)</option>
                                                    <option value="YYYY-MM-DD">YYYY-MM-DD (2023-12-31)</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Time Zone</label>
                                                <select
                                                    value={accountTimeZone || 'Asia/Kolkata'}
                                                    onChange={handleAccountTimezone}
                                                    disabled={!!user?.isAdmin || !!user?.parentUserId}
                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none disabled:opacity-60"
                                                >
                                                    {[...new Set([accountTimeZone || 'Asia/Kolkata', ...ACCOUNT_TIMEZONES])].map(tz => (
                                                        <option key={tz} value={tz}>{tz === 'Asia/Kolkata' ? 'India (Asia/Kolkata)' : tz.replace(/_/g, ' ')}</option>
                                                    ))}
                                                </select>
                                                <p className="text-xs text-slate-500 mt-1.5">Dates and times are shown in this zone, and daily/monthly reports and limits are counted in it. Saved straight away.</p>
                                            </div>
                                        </div>
                                    </section>


                                </>
                            )}

                            {/* BRANDING TAB - Moved to Landing Page */}
                            {activeTab === 'branding' && (
                                <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-10 shadow-sm">
                                    <div className="flex flex-col items-center text-center gap-4 max-w-md mx-auto">
                                        <div className="p-4 bg-indigo-50 dark:bg-indigo-900/20 rounded-2xl">
                                            <Palette className="w-10 h-10 text-indigo-500" />
                                        </div>
                                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Branding Has Moved</h2>
                                        <p className="text-slate-500 dark:text-slate-400 text-sm">
                                            All branding settings — App Name, Logo, Primary Color, Currency, Timezone, and Landing Page Theme — are now managed from the <strong>Landing Page</strong> section.
                                        </p>
                                        <a
                                            href="/superadmin/landing-page"
                                            className="mt-2 px-4 md:px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-lg shadow-indigo-500/30 transition-all flex items-center gap-2"
                                        >
                                            <Layout className="w-4 h-4" /> Go to Landing Page → Branding
                                        </a>
                                    </div>
                                </section>
                            )}

                            {/* NOTIFICATIONS TAB */}
                            {activeTab === 'notifications' && (
                                <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 overflow-hidden shadow-sm">
                                    {/* Sub-tabs Header */}
                                    <div className="border-b border-slate-200 dark:border-white/5 flex">
                                        <button
                                            onClick={() => setActiveSubTab('email')}
                                            className={`flex-1 py-4 text-sm font-bold flex items-center justify-center gap-2 transition-colors ${activeSubTab === 'email'
                                                ? 'bg-indigo-50 dark:bg-indigo-900/10 text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600'
                                                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white'
                                                } `}
                                        >
                                            <Mail className="w-4 h-4" /> Email Templates
                                        </button>
                                        <button
                                            onClick={() => setActiveSubTab('whatsapp')}
                                            className={`flex-1 py-4 text-sm font-bold flex items-center justify-center gap-2 transition-colors ${activeSubTab === 'whatsapp'
                                                ? 'bg-green-50 dark:bg-green-900/10 text-green-600 dark:text-green-400 border-b-2 border-green-600'
                                                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white'
                                                } `}
                                        >
                                            <MessageCircle className="w-4 h-4" /> WhatsApp Templates
                                        </button>
                                        {user?.isAdmin && (
                                            <button
                                                onClick={() => setActiveSubTab('wa_admin')}
                                                className={`flex-1 py-4 text-sm font-bold flex items-center justify-center gap-2 transition-colors ${activeSubTab === 'wa_admin'
                                                    ? 'bg-red-50 dark:bg-red-900/10 text-red-600 dark:text-red-400 border-b-2 border-red-600'
                                                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white'
                                                    } `}
                                            >
                                                <ShieldAlert className="w-4 h-4" /> WA Admin Notifications
                                            </button>
                                        )}
                                    </div>

                                    <div className="p-4 md:p-6 space-y-8">
                                        {activeSubTab === 'email' && emailCategories.map(cat => (
                                            <div key={cat.id} className="p-4 md:p-6 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/5">
                                                <h3 className="font-bold text-slate-900 dark:text-white mb-4">{cat.label}</h3>
                                                <div className="space-y-4">
                                                    <div>
                                                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Subject</label>
                                                        <input
                                                            type="text"
                                                            value={formData.notificationTemplates.email[cat.id]?.subject || ''}
                                                            onChange={(e) => handleTemplateChange('email', cat.id, 'subject', e.target.value)}
                                                            className="w-full bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Body Content</label>
                                                        <textarea
                                                            rows="3"
                                                            value={formData.notificationTemplates.email[cat.id]?.body || ''}
                                                            onChange={(e) => handleTemplateChange('email', cat.id, 'body', e.target.value)}
                                                            className="w-full bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none resize-y"
                                                        />
                                                    </div>
                                                    {/* Available Variables for Email */}
                                                    <div>
                                                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-3">Available Variables:</label>
                                                        <div className="flex flex-wrap gap-2">
                                                            {cat.variables.map(variable => (
                                                                <div key={variable} className="px-2.5 py-1 rounded-md bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-600 dark:text-slate-300 select-all">
                                                                    {variable}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}

                                        {activeSubTab === 'whatsapp' && whatsappCategories.map(cat => (
                                            <div key={cat.id} className="bg-white dark:bg-surface-dark rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden shadow-sm hover:shadow-md transition-shadow">
                                                {/* Card Header */}
                                                <div className="p-4 md:p-6 border-b border-slate-100 dark:border-white/5 flex items-start justify-between gap-4">
                                                    <div className="flex gap-4">
                                                        <div className="p-3 bg-green-50 dark:bg-green-900/10 rounded-lg text-green-600 dark:text-green-400 shrink-0">
                                                            <cat.icon className="w-6 h-6" />
                                                        </div>
                                                        <div>
                                                            <h3 className="font-bold text-slate-900 dark:text-white text-lg">{cat.label}</h3>
                                                            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{cat.description}</p>
                                                        </div>
                                                    </div>
                                                    {/* Toggle Switch */}
                                                    <div className="flex items-center gap-3">
                                                        <span className={`text-xs font-bold uppercase tracking-wider ${formData.notificationTemplates.whatsapp[cat.id]?.enabled ? 'text-green-600' : 'text-slate-400'} `}>
                                                            {formData.notificationTemplates.whatsapp[cat.id]?.enabled ? 'Enabled' : 'Disabled'}
                                                        </span>
                                                        <button
                                                            onClick={() => handleTemplateChange('whatsapp', cat.id, 'enabled', !formData.notificationTemplates.whatsapp[cat.id]?.enabled)}
                                                            className={`relative w-12 h-6 rounded-full transition-colors duration-200 focus:outline-none ${formData.notificationTemplates.whatsapp[cat.id]?.enabled ? 'bg-green-500' : 'bg-slate-200 dark:bg-white/10'
                                                                }`}
                                                        >
                                                            <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${formData.notificationTemplates.whatsapp[cat.id]?.enabled ? 'translate-x-6' : 'translate-x-0'
                                                                }`} />
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Card Body */}
                                                <div className="p-4 md:p-6 space-y-6">
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                                        <div>
                                                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                                                                Meta Template Name
                                                            </label>
                                                            <div className="relative">
                                                                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs border border-slate-200 dark:border-white/10 rounded px-1 min-w-[24px] max-w-full text-center bg-slate-50 dark:bg-white/5">ID</div>
                                                                <input
                                                                    type="text"
                                                                    value={formData.notificationTemplates.whatsapp[cat.id]?.templateName || ''}
                                                                    onChange={(e) => handleTemplateChange('whatsapp', cat.id, 'templateName', e.target.value)}
                                                                    placeholder="e.g. welcome_message_v1"
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg pl-12 pr-4 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-green-500 focus:outline-none transition-all placeholder:text-slate-400"
                                                                />
                                                            </div>
                                                        </div>
                                                        <div>
                                                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                                                                Language Code
                                                            </label>
                                                            <div className="relative">
                                                                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                                                                    <Globe className="w-4 h-4" />
                                                                </div>
                                                                <input
                                                                    type="text"
                                                                    value={formData.notificationTemplates.whatsapp[cat.id]?.languageCode || ''}
                                                                    onChange={(e) => handleTemplateChange('whatsapp', cat.id, 'languageCode', e.target.value)}
                                                                    placeholder="e.g. en_US"
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg pl-10 pr-4 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-green-500 focus:outline-none transition-all placeholder:text-slate-400"
                                                                />
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Info Alert */}
                                                    <div className="bg-green-50/50 dark:bg-green-900/10 border border-green-200 dark:border-green-900/20 rounded-lg p-4 text-xs text-green-800 dark:text-green-300">
                                                        <span className="font-bold">Note:</span> WhatsApp templates must be pre-approved in your Meta Business Manager.
                                                        Ensure the template accepts <span className="font-bold">{cat.variables.length} variables</span> in the correct order.
                                                    </div>

                                                    {/* Custom configurations based on category */}
                                                    {cat.id === 'inactiveLoginReminder' && (
                                                        <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700/50">
                                                            <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Inactivity Threshold</h4>
                                                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Send the reminder after this many days since the user last logged in.</p>
                                                            <div className="w-48">
                                                                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Days Since Last Login</label>
                                                                <div className="relative flex items-center">
                                                                    <input
                                                                        type="number"
                                                                        min="1"
                                                                        value={formData.notificationTemplates.whatsapp?.inactiveLoginReminder?.inactiveDays ?? 14}
                                                                        onChange={(e) => handleTemplateChange('whatsapp', 'inactiveLoginReminder', 'inactiveDays', parseInt(e.target.value) || 14)}
                                                                        className="w-full bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-green-500 focus:outline-none"
                                                                        placeholder="14"
                                                                    />
                                                                    <span className="absolute right-3 text-xs text-slate-400">days</span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}

                                                    {cat.id === 'expiryAlert' && (
                                                        <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700/50">
                                                            <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Reminder Triggers</h4>
                                                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Set up to 3 reminder triggers (in days before expiry) to send the alert. For example: 15, 7, and 3 days before expiry.</p>
                                                            <div className="grid grid-cols-3 gap-4">
                                                                {[0, 1, 2].map((index) => {
                                                                    const reminderDaysArray = formData.notificationTemplates.whatsapp?.expiryAlert?.reminderDays || [15, 7, 3];
                                                                    return (
                                                                        <div key={index}>
                                                                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                                                                                Trigger {index + 1}
                                                                            </label>
                                                                            <div className="relative flex items-center">
                                                                                <input
                                                                                    type="number"
                                                                                    min="1"
                                                                                    value={reminderDaysArray[index] || ''}
                                                                                    onChange={(e) => {
                                                                                        const newArray = [...reminderDaysArray];
                                                                                        newArray[index] = parseInt(e.target.value) || '';
                                                                                        handleTemplateChange('whatsapp', 'expiryAlert', 'reminderDays', newArray);
                                                                                    }}
                                                                                    className="w-full bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-green-500 focus:outline-none"
                                                                                    placeholder="Days"
                                                                                />
                                                                                <span className="absolute right-3 text-xs text-slate-400">days</span>
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Variables Selection */}
                                                    <div>
                                                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-3">
                                                            Template Variables (Click to select/deselect in order)
                                                        </label>
                                                        <div className="flex flex-wrap gap-2 mb-4">
                                                            {cat.variables.map(variable => {
                                                                const selectedVars = formData.notificationTemplates.whatsapp[cat.id]?.selectedVariables || [];
                                                                const isSelected = selectedVars.includes(variable);
                                                                return (
                                                                    <button
                                                                        key={variable}
                                                                        type="button"
                                                                        onClick={() => {
                                                                            let newVars = [...selectedVars];
                                                                            if (isSelected) {
                                                                                newVars = newVars.filter(v => v !== variable);
                                                                            } else {
                                                                                newVars.push(variable);
                                                                            }
                                                                            handleTemplateChange('whatsapp', cat.id, 'selectedVariables', newVars);
                                                                        }}
                                                                        className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-all ${
                                                                            isSelected
                                                                                ? 'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border-2 border-indigo-500 shadow-sm font-bold'
                                                                                : 'bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                                                                        }`}
                                                                    >
                                                                        {variable}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                        
                                                        {/* Selected Variables Order */}
                                                        {formData.notificationTemplates.whatsapp[cat.id]?.selectedVariables?.length > 0 && (
                                                            <div className="bg-indigo-50/50 dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-900/30 rounded-xl p-4">
                                                                <h4 className="text-xs font-bold text-indigo-900 dark:text-indigo-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                                                                    <ListOrdered className="w-4 h-4" />
                                                                    Selected Order for Meta
                                                                </h4>
                                                                <div className="space-y-2">
                                                                    {formData.notificationTemplates.whatsapp[cat.id].selectedVariables.map((variable, index) => (
                                                                        <div key={index} className="flex items-center gap-3 text-sm">
                                                                            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-white dark:bg-indigo-950 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 shadow-sm">
                                                                                {`{{${index + 1}}}`}
                                                                            </span>
                                                                            <span className="text-slate-600 dark:text-slate-300">mapped to</span>
                                                                            <span className="font-mono text-slate-900 dark:text-white font-medium bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                                                                                {variable}
                                                                            </span>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                                <p className="text-[11px] text-indigo-600/70 dark:text-indigo-400/70 mt-3 font-medium">
                                                                    Your Meta template must accept exactly {formData.notificationTemplates.whatsapp[cat.id].selectedVariables.length} variable{formData.notificationTemplates.whatsapp[cat.id].selectedVariables.length !== 1 ? 's' : ''}.
                                                                </p>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                        
                                        {activeSubTab === 'wa_admin' && user?.isAdmin && (
                                            <WhatsAppAdminNotifPanel />
                                        )}
                                    </div>
                                    
                                    {/* Action Footer for normal templates */}
                                    {activeSubTab !== 'wa_admin' && (
                                        <div className="bg-slate-50 dark:bg-white/5 border-t border-slate-200 dark:border-white/5 p-4 md:p-6 flex justify-end">
                                            <button
                                                onClick={saveSettingsData}
                                                disabled={saving}
                                                className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all shadow-lg shadow-indigo-500/30 disabled:opacity-50"
                                            >
                                                {saving ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save className="w-5 h-5" />}
                                                Save Templates
                                            </button>
                                        </div>
                                    )}
                                </section>
                            )}



                            {/* WHATSAPP GATEWAY TAB */}
                            {activeTab === 'whatsapp_gateway' && (
                                <div className="space-y-6">
                                    {/* Sub-tabs Header for WhatsApp Config */}
                                    <div className="bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/50 rounded-2xl p-2 flex flex-col sm:flex-row gap-2 shadow-inner">
                                        <button
                                            onClick={() => setWaGatewayTab('embedded')}
                                            className={`flex-1 py-3 text-sm font-bold flex items-center justify-center gap-2 rounded-xl transition-all shadow-sm ${waGatewayTab === 'embedded'
                                                ? 'bg-white text-[#1877F2] dark:bg-slate-900 border border-slate-200 dark:border-slate-600'
                                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 hover:text-slate-800 dark:hover:text-slate-300 border border-transparent'
                                                }`}
                                        >
                                            <MessageCircle className="w-5 h-5" />
                                            Embedded Signup
                                        </button>
                                        <button
                                            onClick={() => setWaGatewayTab('manual')}
                                            className={`flex-1 py-3 text-sm font-bold flex items-center justify-center gap-2 rounded-xl transition-all shadow-sm ${waGatewayTab === 'manual'
                                                ? 'bg-white text-indigo-600 dark:bg-slate-900 dark:text-indigo-400 border border-slate-200 dark:border-slate-600'
                                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 hover:text-slate-800 dark:hover:text-slate-300 border border-transparent'
                                                }`}
                                        >
                                            <Key className="w-5 h-5" />
                                            Manual API KEY
                                        </button>
                                    </div>

                                    {/* Meta Tier & Quality Dashboard */}
                                    {(metaStatus || metaStatusLoading) && (
                                        <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                            <h3 className="font-bold text-slate-900 dark:text-white mb-6 uppercase text-xs tracking-wider flex items-center gap-2">
                                                <BarChart className="w-5 h-5 text-indigo-500" />
                                                Meta Tier & Quality Status
                                            </h3>
                                            {metaStatusLoading ? (
                                                <div className="flex items-center justify-center p-8">
                                                    <RefreshCw className="w-6 h-6 text-indigo-500 animate-spin" />
                                                </div>
                                            ) : metaStatus && (
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                                    {/* Tier Card */}
                                                    <div className="bg-slate-50 dark:bg-slate-800/50 p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm relative overflow-hidden group">
                                                        <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/10 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-125 duration-500"></div>
                                                        <div className="flex justify-between items-start mb-4 relative z-10">
                                                            <div className="p-3 bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 rounded-xl">
                                                                <TrendingUp className="w-6 h-6" />
                                                            </div>
                                                            <span className="px-3 py-1 bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-xs font-bold rounded-full uppercase tracking-wider">
                                                                Messaging Limit
                                                            </span>
                                                        </div>
                                                        <h4 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-1 relative z-10">Current Tier</h4>
                                                        <p className="text-2xl font-bold text-slate-900 dark:text-white mb-2 relative z-10">{metaStatus.tier?.replace(/_/g, ' ') || 'UNKNOWN'}</p>
                                                        <p className="text-sm text-slate-600 dark:text-slate-400 relative z-10">
                                                            {!metaStatus.tier || ['UNKNOWN', 'TIER_NOT_SET'].includes(metaStatus.tier)
                                                                ? 'Meta has not reported a limit yet.'
                                                                : metaStatus.tier === 'TIER_UNLIMITED'
                                                                    ? 'Unlimited unique users per 24 hours'
                                                                    : `${metaStatus.tier.replace('TIER_', '')} unique users per 24 hours`}
                                                        </p>
                                                    </div>
                                                    {/* Quality Card */}
                                                    <div className="bg-slate-50 dark:bg-slate-800/50 p-6 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm relative overflow-hidden group">
                                                        {metaStatus.qualityRating === 'GREEN' && <div className="absolute top-0 right-0 w-32 h-32 bg-green-500/10 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-125 duration-500"></div>}
                                                        {metaStatus.qualityRating === 'YELLOW' && <div className="absolute top-0 right-0 w-32 h-32 bg-yellow-500/10 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-125 duration-500"></div>}
                                                        {metaStatus.qualityRating === 'RED' && <div className="absolute top-0 right-0 w-32 h-32 bg-red-500/10 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-125 duration-500"></div>}
                                                        {metaStatus.qualityRating === 'UNKNOWN' && <div className="absolute top-0 right-0 w-32 h-32 bg-slate-500/10 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-125 duration-500"></div>}
                                                        <div className="flex justify-between items-start mb-4 relative z-10">
                                                            <div className={`p-3 rounded-xl ${
                                                                metaStatus.qualityRating === 'GREEN' ? 'bg-green-100 dark:bg-green-500/20 text-green-600 dark:text-green-400' :
                                                                metaStatus.qualityRating === 'YELLOW' ? 'bg-yellow-100 dark:bg-yellow-500/20 text-yellow-600 dark:text-yellow-400' :
                                                                metaStatus.qualityRating === 'RED' ? 'bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400' :
                                                                'bg-slate-200 dark:bg-slate-500/20 text-slate-600 dark:text-slate-400'
                                                            }`}>
                                                                <Shield className="w-6 h-6" />
                                                            </div>
                                                            <span className={`px-3 py-1 text-xs font-bold rounded-full uppercase tracking-wider ${
                                                                metaStatus.qualityRating === 'GREEN' ? 'bg-green-100 dark:bg-green-500/20 text-green-600 dark:text-green-400' :
                                                                metaStatus.qualityRating === 'YELLOW' ? 'bg-yellow-100 dark:bg-yellow-500/20 text-yellow-600 dark:text-yellow-400' :
                                                                metaStatus.qualityRating === 'RED' ? 'bg-red-100 dark:bg-red-500/20 text-red-600 dark:text-red-400' :
                                                                'bg-slate-200 dark:bg-slate-500/20 text-slate-600 dark:text-slate-400'
                                                            }`}>
                                                                Account Health
                                                            </span>
                                                        </div>
                                                        <h4 className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-1 relative z-10">Quality Rating</h4>
                                                        <div className="flex items-center gap-2 mb-2 relative z-10">
                                                            <div className={`w-3 h-3 rounded-full ${
                                                                metaStatus.qualityRating === 'GREEN' ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]' :
                                                                metaStatus.qualityRating === 'YELLOW' ? 'bg-yellow-500 shadow-[0_0_8px_rgba(234,179,8,0.6)]' :
                                                                metaStatus.qualityRating === 'RED' ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]' :
                                                                'bg-slate-400'
                                                            }`}></div>
                                                            <p className="text-2xl font-bold text-slate-900 dark:text-white">
                                                                {metaStatus.qualityRating === 'GREEN' ? 'High (Green)' :
                                                                 metaStatus.qualityRating === 'YELLOW' ? 'Medium (Yellow)' :
                                                                 metaStatus.qualityRating === 'RED' ? 'Low (Red)' : 'Unknown'}
                                                            </p>
                                                        </div>
                                                        <p className="text-sm text-slate-600 dark:text-slate-400 relative z-10">
                                                            {metaStatus.qualityRating === 'GREEN' ? 'Excellent message quality. Low block/report rate.' :
                                                             metaStatus.qualityRating === 'YELLOW' ? 'Warning: Recent messages had lower quality.' :
                                                             metaStatus.qualityRating === 'RED' ? 'Critical: High block/report rate. Risk of ban.' :
                                                             'Quality rating not yet available from Meta.'}
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                            {!metaStatusLoading && metaStatus?.accountAlert && (() => {
                                                const alert = metaStatus.accountAlert;
                                                const critical = alert.severity === 'CRITICAL';
                                                return (
                                                    <div className={`mt-6 flex items-start gap-3 rounded-2xl p-4 border ${critical
                                                        ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800/40'
                                                        : 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800/40'}`}>
                                                        <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${critical ? 'text-red-500' : 'text-amber-500'}`} />
                                                        <div className={`flex-1 text-sm ${critical ? 'text-red-700 dark:text-red-300' : 'text-amber-800 dark:text-amber-200'}`}>
                                                            <p className="font-semibold mb-1">{alert.title}</p>
                                                            {alert.description && <p className="mb-1">{alert.description}</p>}
                                                            {alert.action && <p>{alert.action}</p>}
                                                            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                                                                <a href="https://business.facebook.com/wa/manage/home/" target="_blank" rel="noopener noreferrer" className="underline font-medium">Open WhatsApp Manager</a>
                                                                {alert.type === 'INCREASED_CAPABILITIES_ELIGIBILITY_NEED_MORE_INFO' && (
                                                                    <a href="https://business.facebook.com/settings/security" target="_blank" rel="noopener noreferrer" className="underline font-medium">Open Security Center</a>
                                                                )}
                                                                <button type="button" onClick={handleDismissAccountAlert} className="underline font-medium">Dismiss</button>
                                                            </p>
                                                        </div>
                                                    </div>
                                                );
                                            })()}
                                            {!metaStatusLoading && metaStatus?.verifiedName && (
                                                <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-white/10 rounded-2xl p-4">
                                                    <div className="text-sm text-slate-600 dark:text-slate-400">
                                                        <p className="font-semibold text-slate-900 dark:text-white mb-1">Display name: {metaStatus.verifiedName}</p>
                                                        <p>
                                                            {metaStatus.nameStatus === 'DECLINED'
                                                                ? 'Meta rejected this name. Edit it in WhatsApp Manager.'
                                                                : 'It shows on your business profile first, and in chat lists after Meta raises your messaging limit. If you changed the name and the old one still shows, re-register the number.'}
                                                        </p>
                                                    </div>
                                                    {metaStatus.nameStatus !== 'DECLINED' && (
                                                        <button
                                                            type="button"
                                                            onClick={handleReregisterPhone}
                                                            disabled={registeringPhone}
                                                            className="shrink-0 px-4 py-2 rounded-xl border border-indigo-200 dark:border-indigo-400/30 text-indigo-600 dark:text-indigo-400 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 disabled:opacity-60 disabled:cursor-not-allowed"
                                                        >
                                                            <RefreshCw className={`w-4 h-4 ${registeringPhone ? 'animate-spin' : ''}`} />
                                                            Re-register number
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                            {!metaStatusLoading && metaStatus?.hasPaymentMethod === false && (
                                                <div className="mt-6 flex items-start gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/40 rounded-2xl p-4">
                                                    <CreditCard className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                                                    <div className="text-sm text-red-700 dark:text-red-300">
                                                        <p className="font-semibold mb-1">No payment method on your WhatsApp account</p>
                                                        <p>
                                                            Meta delivers only free replies until a payment method is added. Marketing, utility and authentication templates will fail.
                                                            Add a card in{' '}
                                                            <a href="https://business.facebook.com/billing_hub/payment_methods" target="_blank" rel="noopener noreferrer" className="underline font-medium">Meta Billing Hub</a>,
                                                            then{' '}
                                                            <button type="button" onClick={fetchMetaStatus} className="underline font-medium">check again</button>.
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Embedded Signup Flow Section */}
                                    {waGatewayTab === 'embedded' && (
                                        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                                            <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 overflow-hidden shadow-sm">
                                                <div className="p-4 md:p-8 pb-10 border-b border-slate-100 dark:border-white/5 bg-gradient-to-br from-[#1877F2]/5 to-transparent relative">
                                                    <div className="absolute top-0 right-0 w-64 h-64 bg-[#1877F2]/5 rounded-full blur-3xl -mb-10 -mr-10"></div>
                                                    <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-8">
                                                        <div className="flex-1">
                                                            <div className="flex items-center gap-3 mb-4">
                                                                <div className="p-3 bg-[#1877F2]/10 rounded-xl">
                                                                    <MessageCircle className="w-8 h-8 text-[#1877F2]" />
                                                                </div>
                                                                <div>
                                                                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Connect Meta Business</h2>
                                                                    <div className="flex items-center gap-2 mt-1">
                                                                        <span className={`w-2 h-2 rounded-full ${formData.metaBusinessAccountId ? 'bg-green-500' : 'bg-slate-300'}`}></span>
                                                                        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">{formData.metaBusinessAccountId ? 'Connected' : 'Not Connected'}</span>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                            <p className="text-slate-600 dark:text-slate-300">
                                                                Use Meta Embedded Signup to quickly connect your existing WhatsApp Business number or create a new one.
                                                            </p>
                                                        </div>
                                                        {formData.metaBusinessAccountId ? (
                                                            <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
                                                                <button
                                                                    onClick={handleRepairSettings}
                                                                    disabled={fbLoading}
                                                                    title="Use this if WhatsApp shows 'Connected' but templates/messaging say 'Not Configured'"
                                                                    className="px-4 py-3 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-400/10 dark:hover:bg-amber-400/20 dark:text-amber-400 font-semibold rounded-xl transition-all flex items-center justify-center gap-2 w-full sm:w-auto border border-amber-200 dark:border-amber-400/20 text-sm"
                                                                >
                                                                    {fbLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                                                    Repair Connection
                                                                </button>
                                                                <button
                                                                    onClick={handleDisconnect}
                                                                    disabled={fbLoading}
                                                                    className="px-4 md:px-8 py-4 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-500/10 dark:hover:bg-red-500/20 dark:text-red-400 font-bold rounded-xl transition-all flex items-center justify-center gap-3 w-full md:w-auto text-lg disabled:opacity-75 disabled:cursor-not-allowed transform hover:-translate-y-1 border border-red-200 dark:border-red-500/20"
                                                                >
                                                                    {fbLoading ? (
                                                                        <RefreshCw className="w-6 h-6 animate-spin" />
                                                                    ) : (
                                                                        <Shield className="w-6 h-6" />
                                                                    )}
                                                                    {fbLoading ? 'Processing...' : 'Disconnect'}
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto">
                                                                {fbLoading && (
                                                                    <button 
                                                                        onClick={() => setFbLoading(false)} 
                                                                        className="text-sm font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 underline underline-offset-2 transition-colors order-2 sm:order-1"
                                                                    >
                                                                        Cancel Setup
                                                                    </button>
                                                                )}
                                                                <button
                                                                    onClick={() => setShowChecklistModal(true)}
                                                                    disabled={fbLoading}
                                                                    className="px-4 md:px-8 py-4 bg-[#1877F2] hover:bg-[#166FE5] text-white font-bold rounded-xl shadow-xl shadow-blue-500/20 transition-all flex items-center justify-center gap-3 w-full md:w-auto text-lg disabled:opacity-75 disabled:cursor-not-allowed transform hover:-translate-y-1 order-1 sm:order-2"
                                                                >
                                                                    {fbLoading ? (
                                                                        <div className="w-6 h-6 rounded-full border-2 border-white/30 border-t-white animate-spin"></div>
                                                                    ) : (
                                                                        <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
                                                                            <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.469h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.469h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                                                                        </svg>
                                                                    )}
                                                                    {fbLoading ? 'Connecting...' : 'Connect WhatsApp'}
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </section>

                                            {/* Connection Details */}
                                            <div className="p-4 md:p-8 bg-slate-50 dark:bg-background-dark/50">
                                                <h3 className="font-bold text-slate-900 dark:text-white mb-6 uppercase text-xs tracking-wider">Account Information</h3>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                                                    <div className="bg-white dark:bg-surface-dark p-5 rounded-xl border border-slate-200 dark:border-white/5 flex items-start gap-4 shadow-sm">
                                                        <div className="p-2 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-500 rounded-lg"><Smartphone className="w-5 h-5" /></div>
                                                        <div>
                                                            <p className="text-xs text-slate-500 font-bold uppercase mb-1">Phone Number ID</p>
                                                            <p className="font-mono text-sm text-slate-900 dark:text-white break-all">{formData.metaPhoneNumberId || "Pending configuration..."}</p>
                                                        </div>
                                                    </div>
                                                    <div className="bg-white dark:bg-surface-dark p-5 rounded-xl border border-slate-200 dark:border-white/5 flex items-start gap-4 shadow-sm">
                                                        <div className="p-2 bg-purple-50 dark:bg-purple-500/10 text-purple-500 rounded-lg"><Server className="w-5 h-5" /></div>
                                                        <div>
                                                            <p className="text-xs text-slate-500 font-bold uppercase mb-1">Business Account ID (WABA)</p>
                                                            <p className="font-mono text-sm text-slate-900 dark:text-white break-all">{formData.metaBusinessAccountId || "Pending configuration..."}</p>
                                                        </div>
                                                    </div>
                                                </div>
                                                
                                                {/* Meta Billing Card */}
                                                <div className="bg-blue-50 dark:bg-blue-500/5 border border-blue-200 dark:border-blue-500/20 rounded-xl p-5 flex flex-col md:flex-row items-center justify-between gap-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className="p-2 bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 rounded-lg">
                                                            <CreditCard className="w-5 h-5" />
                                                        </div>
                                                        <div>
                                                            <h4 className="font-bold text-sm text-slate-900 dark:text-white">Meta Billing & Payments</h4>
                                                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">Manage your payment methods and billing directly in Meta Business Manager. Required to run Meta Ads.</p>
                                                        </div>
                                                    </div>
                                                    <a
                                                        href="https://business.facebook.com/billing_hub"
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-white font-bold text-sm rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors flex items-center gap-2 whitespace-nowrap shadow-sm"
                                                    >
                                                        Add Payment Method <ArrowRight className="w-4 h-4" />
                                                    </a>
                                                </div>
                                            </div>

                                            {/* Webhook Configuration for Embedded */}
                                            <div className="p-4 md:p-8 border-t border-slate-100 dark:border-white/5">
                                                <h3 className="font-bold text-slate-900 dark:text-white mb-6 flex items-center gap-2">
                                                    <Globe className="w-5 h-5 text-green-500" /> Webhook Configuration
                                                </h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
                                                    If you are using your own Meta App, you must configure this Webhook URL in your Meta Developer Dashboard to receive incoming messages.
                                                </p>
                                                <div className="space-y-6">
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Callback URL</label>
                                                        <div className="flex gap-2">
                                                            <input
                                                                type="text"
                                                                readOnly
                                                                value={`${import.meta.env.VITE_API_URL}/api/webhook/${user?.id}`}
                                                                className="flex-1 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-500 dark:text-slate-400 font-mono text-sm focus:outline-none cursor-copy cursor-pointer"
                                                                onClick={(e) => { e.target.select(); navigator.clipboard.writeText(e.target.value); showToast({ type: 'success', title: 'Copied', message: 'Webhook URL copied to clipboard.' }); }}
                                                            />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Verify Token</label>
                                                        <div className="relative">
                                                            <input
                                                                type={showWebhookVerifyToken ? "text" : "password"}
                                                                readOnly
                                                                value={webhookVerifyToken}
                                                                className="w-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 pr-12 text-slate-500 dark:text-slate-400 font-mono text-sm focus:outline-none cursor-copy cursor-pointer"
                                                                onClick={(e) => { e.target.select(); navigator.clipboard.writeText(e.target.value); showToast({ type: 'success', title: 'Copied', message: 'Token copied to clipboard.' }); }}
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowWebhookVerifyToken(v => !v)}
                                                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                                                                title={showWebhookVerifyToken ? "Hide token" : "Show token"}
                                                            >
                                                                {showWebhookVerifyToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                                            </button>
                                                        </div>
                                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                                                            This token is automatically configured when you connect via Embedded Signup. No manual setup is needed — your webhook is already linked to your account.
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    {/* Manual Implementation Section */}
                                    {waGatewayTab === 'manual' && (
                                        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                                            {/* API Configuration */}
                                            <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                                <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
                                                    <Server className="w-5 h-5 text-indigo-500" /> WhatsApp Cloud API
                                                </h2>
                                                <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">Input API keys manually from your Meta developer app.</p>
                                                <div className="space-y-6">
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Phone Number ID</label>
                                                        <input
                                                            type="text"
                                                            name="metaPhoneNumberId"
                                                            value={formData.metaPhoneNumberId}
                                                            onChange={handleChange}
                                                            autoComplete="off"
                                                            data-lpignore="true"
                                                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                            placeholder="e.g. 1045618..."
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Access Token</label>
                                                        <div className="relative">
                                                            <input
                                                                type="password"
                                                                name="metaAccessToken"
                                                                value={formData.metaAccessToken}
                                                                onChange={handleChange}
                                                                autoComplete="new-password"
                                                                data-lpignore="true"
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl pl-4 pr-12 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                placeholder="Permanent Access Token"
                                                            />
                                                        </div>
                                                        <p className="text-xs text-slate-500 mt-2 flex items-center gap-1"><AlertTriangle className="w-3 h-3 text-amber-500" /> Ensure you generate a permanent system user token instead of a 24-hr token.</p>
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Business Account ID (WABA)</label>
                                                        <input
                                                            type="text"
                                                            name="metaBusinessAccountId"
                                                            value={formData.metaBusinessAccountId}
                                                            onChange={handleChange}
                                                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                            placeholder="e.g. 10145..."
                                                        />
                                                    </div>
                                                </div>
                                            </section>

                                            {/* Webhook Configuration */}
                                            <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                                <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
                                                    <Globe className="w-5 h-5 text-green-500" /> Webhook Configuration
                                                </h2>
                                                <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">Set up your Webhook to receive incoming messages, delivery, and read receipts.</p>
                                                <div className="space-y-6">
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Callback URL</label>
                                                        <div className="flex gap-2">
                                                            <input
                                                                type="text"
                                                                readOnly
                                                                value={`${import.meta.env.VITE_API_URL}/api/webhook/${user?.id}`}
                                                                className="flex-1 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-500 dark:text-slate-400 font-mono text-sm focus:outline-none cursor-copy cursor-pointer"
                                                                onClick={(e) => { e.target.select(); navigator.clipboard.writeText(e.target.value); showToast({ type: 'success', title: 'Copied', message: 'Webhook URL copied to clipboard.' }); }}
                                                            />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Verify Token</label>
                                                        <div className="relative">
                                                            <input
                                                                type={showWebhookVerifyToken ? "text" : "password"}
                                                                readOnly
                                                                value={webhookVerifyToken}
                                                                className="w-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 pr-12 text-slate-500 dark:text-slate-400 font-mono text-sm focus:outline-none cursor-copy cursor-pointer"
                                                                onClick={(e) => { e.target.select(); navigator.clipboard.writeText(e.target.value); showToast({ type: 'success', title: 'Copied', message: 'Token copied to clipboard.' }); }}
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowWebhookVerifyToken(v => !v)}
                                                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                                                                title={showWebhookVerifyToken ? "Hide token" : "Show token"}
                                                            >
                                                                {showWebhookVerifyToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                                            </button>
                                                        </div>
                                                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                                                            <strong>How to use:</strong> Open your Meta App's dashboard at <strong>developers.facebook.com</strong>, navigate to <strong>WhatsApp → Configuration</strong>, click <strong>Edit</strong> next to the Webhook section, and paste this token into the <strong>"Verify Token"</strong> field. This lets Meta confirm that the Callback URL above belongs to your account.
                                                        </p>
                                                    </div>
                                                </div>
                                            </section>
                                        </div>
                                    )}

                                    {/* Unified Test Console */}
                                    <section className="bg-slate-900 rounded-2xl overflow-hidden shadow-xl border border-slate-800">
                                        <div className="bg-slate-800/80 px-4 md:px-6 py-4 flex items-center justify-between border-b border-slate-700/50">
                                            <div className="flex items-center gap-3">
                                                <Terminal className="w-5 h-5 text-indigo-400" />
                                                <h3 className="text-slate-300 font-bold uppercase tracking-wider text-sm">Send Test Message</h3>
                                            </div>
                                            <div className="flex gap-2">
                                                <div className="w-3 h-3 rounded-full bg-slate-700" />
                                                <div className="w-3 h-3 rounded-full bg-slate-700" />
                                                <div className="w-3 h-3 rounded-full bg-slate-700" />
                                            </div>
                                        </div>
                                        <div className="p-4 md:p-8">
                                            <div className="flex flex-col sm:flex-row items-end gap-4">
                                                <div className="flex-1 w-full">
                                                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wide mb-3">Destination WhatsApp Number</label>
                                                    <input
                                                        type="text"
                                                        value={testPhoneNumber}
                                                        onChange={(e) => setTestPhoneNumber(e.target.value)}
                                                        className="w-full bg-slate-950/50 border border-slate-700/50 rounded-xl px-5 py-4 text-green-400 font-mono text-sm focus:border-green-500 focus:ring-1 focus:ring-green-500/50 focus:outline-none placeholder:text-slate-700 transition-all"
                                                        placeholder="e.g. 15550000000 (include country code)"
                                                    />
                                                </div>
                                                <button
                                                    onClick={handleTestMessage}
                                                    disabled={testLoading}
                                                    className="w-full sm:w-auto px-4 md:px-8 py-4 bg-green-600 hover:bg-green-500 text-white font-bold rounded-xl shadow-lg shadow-green-900/50 transition-all flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed transform hover:-translate-y-0.5"
                                                >
                                                    {testLoading ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                                                    Send Test
                                                </button>
                                            </div>
                                            <div className="mt-8 bg-slate-950/80 rounded-xl p-5 font-mono text-sm text-slate-400 border border-slate-800/80">
                                                <div className="flex items-center gap-2 mb-3 pb-3 border-b border-slate-800">
                                                    <Zap className="w-4 h-4 text-yellow-500" />
                                                    <span className="text-slate-300 font-bold">System Output Console</span>
                                                </div>
                                                <p className="text-green-500/80">&gt; System initialized. Ready to test connection.</p>
                                                {testLoading && (
                                                    <p className="text-yellow-400 mt-2 flex items-center gap-2">
                                                        <span className="w-1.5 h-1.5 bg-yellow-400 rounded-full animate-pulse"></span>
                                                        Initiating request to Meta Graph API...
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    </section>
                                </div>
                            )}
                            {/* PAYMENT GATEWAY TAB */}
                            {
                                activeTab === 'payment_gateway' && (
                                    <div className="space-y-8">
                                        {/* Gateway Selection Grid */}
                                        <section>
                                            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-6">Select Payment Provider</h3>
                                            {(() => {
                                                const paymentProvidersList = [
                                                    { id: 'razorpay', name: 'Razorpay', color: 'blue' },
                                                    { id: 'stripe', name: 'Stripe', color: 'indigo' },
                                                    { id: 'phonepe', name: 'PhonePe', color: 'purple' },
                                                    { id: 'cashfree', name: 'Cashfree', color: 'orange' }
                                                ];
                                                const mobileCols = paymentProvidersList.length > 4 ? 'grid-cols-3' : 'grid-cols-2';
                                                
                                                return (
                                                    <div className={`grid ${mobileCols} md:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-6`}>
                                                        {paymentProvidersList.map((gateway) => (
                                                            <div
                                                                key={gateway.id}
                                                                onClick={() => setActivePaymentGateway(gateway.id)}
                                                                className={`relative p-3 md:p-6 rounded-xl md:rounded-2xl border-2 cursor-pointer transition-all shadow-sm ${activePaymentGateway === gateway.id
                                                                    ? `border-${gateway.color}-500 bg-${gateway.color}-50 dark:bg-slate-900`
                                                                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                                                                    } cursor-pointer`}
                                                            >
                                                                <div className="flex flex-col items-center gap-2 md:gap-4 text-center">
                                                                    <div className={`w-8 h-8 md:w-12 md:h-12 rounded-full flex items-center justify-center ${activePaymentGateway === gateway.id ? `bg-${gateway.color}-500 text-white` : 'bg-white dark:bg-slate-700 text-slate-500 dark:text-slate-400 shadow-sm border border-slate-200 dark:border-slate-600'
                                                                        }`}>
                                                                        <CreditCard className="w-4 h-4 md:w-6 h-6" />
                                                                    </div>
                                                                    <div>
                                                                        <h4 className="font-bold text-slate-900 dark:text-white flex items-center justify-center gap-1 text-[11px] md:text-base leading-tight md:leading-normal">
                                                                            {gateway.name}
                                                                        </h4>
                                                                        <p className="text-[9px] md:text-xs text-slate-500 mt-1 flex flex-col items-center justify-center gap-0 md:gap-1">
                                                                            {formData.paymentGateways?.[gateway.id]?.enabled ? (
                                                                                <span className="text-green-500 font-bold flex items-center justify-center gap-1"><Check className="w-3 h-3" /> Enabled</span>
                                                                            ) : <span>Disabled</span>}
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                                {activePaymentGateway === gateway.id && (
                                                                    <div className={`absolute top-2 right-2 md:top-4 md:right-4 text-${gateway.color}-500`}>
                                                                        <Check className="w-3 h-3 md:w-5 md:h-5" />
                                                                    </div>
                                                                )}
                                                                {formData.paymentGateways?.defaultGateway === gateway.id && (
                                                                    <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[8px] md:text-[10px] font-bold px-2 md:px-3 py-0.5 md:py-1 rounded-full shadow-sm whitespace-nowrap">
                                                                        Default Gateway
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>
                                                );
                                            })()}
                                        </section>

                                        {/* Global Payment Settings */}
                                        <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-6">Global Payment Settings</h3>
                                            <div className="max-w-xl">
                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Transaction Fee Handling</label>
                                                <select
                                                    value={formData.paymentGateways?.transactionFeeRule || 'absorb'}
                                                    onChange={(e) => setFormData(prev => ({
                                                        ...prev,
                                                        paymentGateways: { ...prev.paymentGateways, transactionFeeRule: e.target.value }
                                                    }))}
                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                >
                                                    <option value="absorb">Absorb Fee (I pay the gateway fee)</option>
                                                    <option value="pass">Pass to Customer (Add fee to total amount)</option>
                                                </select>
                                                <p className="text-xs text-slate-500 mt-2">Determines whether checkout calculates an extra percentage added to the total form payment.</p>
                                            </div>
                                        </section>

                                        {/* MANUAL PAYMENT (BANK TRANSFER) CONFIG - SUPERADMIN ONLY */}
                                        {user?.isAdmin && (
                                            <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-6 flex items-center gap-2">
                                                    <Banknote className="w-5 h-5 text-amber-500" /> Manual Payment (Bank Transfer)
                                                </h3>
                                                <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                                                    Configure bank details shown to users choosing bank transfer at checkout. Enable to show the option.
                                                </p>

                                                {/* Enable Toggle */}
                                                <div className="flex justify-between items-center p-4 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/5 mb-5">
                                                    <div>
                                                        <div className="font-bold text-slate-800 dark:text-white">Enable Bank Transfer Option</div>
                                                        <div className="text-xs text-slate-500">Shows "Bank Transfer" alongside Razorpay at checkout</div>
                                                    </div>
                                                    <button
                                                        onClick={() => setManualPaymentForm(prev => ({ ...prev, enabled: !prev.enabled }))}
                                                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${manualPaymentForm.enabled ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'}`}
                                                    >
                                                        <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${manualPaymentForm.enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                                                    </button>
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
                                                    {[
                                                        { key: 'accountName', label: 'Account Holder Name', placeholder: 'Bitslab Technologies Pvt Ltd' },
                                                        { key: 'accountNumber', label: 'Account Number', placeholder: '1234567890123456' },
                                                        { key: 'ifscCode', label: 'IFSC Code', placeholder: 'HDFC0001234' },
                                                        { key: 'bankName', label: 'Bank Name', placeholder: 'HDFC Bank' },
                                                        { key: 'upiId', label: 'UPI ID (optional)', placeholder: 'bitslab@hdfcbank' },
                                                    ].map(field => (
                                                        <div key={field.key}>
                                                            <label className="text-xs font-bold uppercase text-slate-400 block mb-1">{field.label}</label>
                                                            <input
                                                                type="text"
                                                                value={manualPaymentForm[field.key]}
                                                                onChange={e => setManualPaymentForm(prev => ({ ...prev, [field.key]: e.target.value }))}
                                                                placeholder={field.placeholder}
                                                                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 dark:bg-black/20 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                                                            />
                                                        </div>
                                                    ))}
                                                    <div className="md:col-span-2">
                                                        <label className="text-xs font-bold uppercase text-slate-400 block mb-1">Instructions for Users (optional)</label>
                                                        <textarea
                                                            value={manualPaymentForm.instructions}
                                                            onChange={e => setManualPaymentForm(prev => ({ ...prev, instructions: e.target.value }))}
                                                            placeholder="e.g. Please mention your registered email in the payment remarks."
                                                            rows={2}
                                                            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 dark:bg-black/20 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-400/40 resize-none"
                                                        />
                                                    </div>
                                                </div>

                                                <button
                                                    onClick={saveManualPaymentConfig}
                                                    disabled={savingManualPayment}
                                                    className="flex items-center gap-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-sm transition-colors disabled:opacity-60"
                                                >
                                                    {savingManualPayment ? (
                                                        <><RefreshCw className="w-4 h-4 animate-spin" /> Saving...</>
                                                    ) : (
                                                        <><Save className="w-4 h-4" /> Save Bank Details</>
                                                    )}
                                                </button>
                                            </section>
                                        )}

                                        {/* Configuration Form */}
                                        {activePaymentGateway && formData.paymentGateways && (
                                            <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
                                                    <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                        <Shield className="w-6 h-6 text-indigo-500 shrink-0" />
                                                        <span className="truncate">Configure {activePaymentGateway.charAt(0).toUpperCase() + activePaymentGateway.slice(1)}</span>
                                                    </h2>
                                                    <div className="flex flex-wrap items-center gap-4 md:gap-6 w-full md:w-auto justify-between md:justify-end border-t md:border-0 border-slate-100 dark:border-white/5 pt-4 md:pt-0">
                                                        {/* Set as Default Button */}
                                                        {formData.paymentGateways[activePaymentGateway].enabled && (
                                                            <button
                                                                onClick={() => setFormData(prev => ({
                                                                    ...prev,
                                                                    paymentGateways: {
                                                                        ...prev.paymentGateways,
                                                                        defaultGateway: activePaymentGateway
                                                                    }
                                                                }))}
                                                                disabled={formData.paymentGateways.defaultGateway === activePaymentGateway}
                                                                className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all ${
                                                                    formData.paymentGateways.defaultGateway === activePaymentGateway
                                                                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed'
                                                                        : 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/30 hover:bg-indigo-50 dark:hover:bg-indigo-500/10'
                                                                }`}
                                                            >
                                                                {formData.paymentGateways.defaultGateway === activePaymentGateway ? 'Is Default' : 'Make Default'}
                                                            </button>
                                                        )}
                                                        <div className="flex items-center gap-3">
                                                            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Enable Gateway</span>
                                                            <button
                                                                onClick={() => {
                                                                    const isCurrentlyEnabled = formData.paymentGateways[activePaymentGateway].enabled;
                                                                    setFormData(prev => {
                                                                        const newPaymentGateways = {
                                                                            ...prev.paymentGateways,
                                                                            [activePaymentGateway]: {
                                                                                ...prev.paymentGateways[activePaymentGateway],
                                                                                enabled: !isCurrentlyEnabled
                                                                            }
                                                                        };
                                                                        
                                                                        // If disabling the default gateway, clear defaultGateway
                                                                        if (isCurrentlyEnabled && newPaymentGateways.defaultGateway === activePaymentGateway) {
                                                                            newPaymentGateways.defaultGateway = null;
                                                                        }
                                                                        
                                                                        return { ...prev, paymentGateways: newPaymentGateways };
                                                                    });
                                                                }}
                                                                className={`w-12 h-6 rounded-full p-1 transition-colors ${formData.paymentGateways[activePaymentGateway].enabled
                                                                    ? 'bg-green-500'
                                                                    : 'bg-slate-300 dark:bg-slate-700'
                                                                    }`}
                                                            >
                                                                <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${formData.paymentGateways[activePaymentGateway].enabled ? 'translate-x-6' : 'translate-x-0'
                                                                    }`} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-1 gap-6 max-w-3xl">
                                                    {/* Razorpay Form */}
                                                    {activePaymentGateway === 'razorpay' && (
                                                        <>
                                                            <div>
                                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Key ID</label>
                                                                <input
                                                                    type="text"
                                                                    value={formData.paymentGateways.razorpay.keyId}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        paymentGateways: { ...prev.paymentGateways, razorpay: { ...prev.paymentGateways.razorpay, keyId: e.target.value } }
                                                                    }))}
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="rzp_test_..."
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Key Secret</label>
                                                                <input
                                                                    type="password"
                                                                    value={formData.paymentGateways.razorpay.keySecret}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        paymentGateways: { ...prev.paymentGateways, razorpay: { ...prev.paymentGateways.razorpay, keySecret: e.target.value } }
                                                                    }))}
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="••••••••••••••••"
                                                                />
                                                            </div>
                                                        </>
                                                    )}

                                                    {/* Stripe Form */}
                                                    {activePaymentGateway === 'stripe' && (
                                                        <>
                                                            <div>
                                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Publishable Key</label>
                                                                <input
                                                                    type="text"
                                                                    value={formData.paymentGateways.stripe.publishableKey}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        paymentGateways: { ...prev.paymentGateways, stripe: { ...prev.paymentGateways.stripe, publishableKey: e.target.value } }
                                                                    }))}
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="pk_test_..."
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Secret Key</label>
                                                                <input
                                                                    type="password"
                                                                    value={formData.paymentGateways.stripe.secretKey}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        paymentGateways: { ...prev.paymentGateways, stripe: { ...prev.paymentGateways.stripe, secretKey: e.target.value } }
                                                                    }))}
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="sk_test_..."
                                                                />
                                                            </div>
                                                        </>
                                                    )}

                                                    {/* PhonePe Form */}
                                                    {activePaymentGateway === 'phonepe' && (
                                                        <>
                                                            <div>
                                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Merchant ID</label>
                                                                <input
                                                                    type="text"
                                                                    value={formData.paymentGateways.phonepe.merchantId}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        paymentGateways: { ...prev.paymentGateways, phonepe: { ...prev.paymentGateways.phonepe, merchantId: e.target.value } }
                                                                    }))}
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="MERCHANTUAT"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Salt Key</label>
                                                                <input
                                                                    type="password"
                                                                    value={formData.paymentGateways.phonepe.saltKey}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        paymentGateways: { ...prev.paymentGateways, phonepe: { ...prev.paymentGateways.phonepe, saltKey: e.target.value } }
                                                                    }))}
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="099ebbf4-..."
                                                                />
                                                            </div>
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                                                <div>
                                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Salt Index</label>
                                                                    <input
                                                                        type="text"
                                                                        value={formData.paymentGateways.phonepe.saltIndex}
                                                                        onChange={(e) => setFormData(prev => ({
                                                                            ...prev,
                                                                            paymentGateways: { ...prev.paymentGateways, phonepe: { ...prev.paymentGateways.phonepe, saltIndex: e.target.value } }
                                                                        }))}
                                                                        className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                        placeholder="1"
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Environment</label>
                                                                    <select
                                                                        value={formData.paymentGateways.phonepe.mode}
                                                                        onChange={(e) => setFormData(prev => ({
                                                                            ...prev,
                                                                            paymentGateways: { ...prev.paymentGateways, phonepe: { ...prev.paymentGateways.phonepe, mode: e.target.value } }
                                                                        }))}
                                                                        className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    >
                                                                        <option value="TEST">Sandbox / UAT</option>
                                                                        <option value="PROD">Production</option>
                                                                    </select>
                                                                </div>
                                                            </div>
                                                        </>
                                                    )}

                                                    {/* Cashfree Form */}
                                                    {activePaymentGateway === 'cashfree' && (
                                                        <>
                                                            <div>
                                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">App ID</label>
                                                                <input
                                                                    type="text"
                                                                    value={formData.paymentGateways.cashfree.appId}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        paymentGateways: { ...prev.paymentGateways, cashfree: { ...prev.paymentGateways.cashfree, appId: e.target.value } }
                                                                    }))}
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="your_app_id"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Secret Key</label>
                                                                <input
                                                                    type="password"
                                                                    value={formData.paymentGateways.cashfree.secretKey}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        paymentGateways: { ...prev.paymentGateways, cashfree: { ...prev.paymentGateways.cashfree, secretKey: e.target.value } }
                                                                    }))}
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="your_secret_key"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Environment</label>
                                                                <select
                                                                    value={formData.paymentGateways.cashfree.mode}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        paymentGateways: { ...prev.paymentGateways, cashfree: { ...prev.paymentGateways.cashfree, mode: e.target.value } }
                                                                    }))}
                                                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                >
                                                                    <option value="TEST">Sandbox</option>
                                                                    <option value="PROD">Production</option>
                                                                </select>
                                                            </div>
                                                        </>
                                                    )}
                                                </div>
                                            </section>
                                        )}
                                    </div>
                                )
                            }

                            {/* SMTP SETTINGS TAB */}
                            {
                                activeTab === 'smtp' && (
                                    <div className="space-y-8">
                                        <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
                                                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                    <Mail className="w-6 h-6 text-indigo-500 shrink-0" />
                                                    SMTP Configuration
                                                </h2>
                                                <button
                                                    onClick={async () => {
                                                        setTestLoading(true);
                                                        try {
                                                            await axios.post(`${import.meta.env.VITE_API_URL}/api/settings/test-smtp`, formData.smtpConfig);
                                                            showModal({
                                                                type: 'success',
                                                                title: 'Success',
                                                                message: 'Connection Successful! Test email sent.',
                                                                confirmText: 'OK'
                                                            });
                                                        } catch (err) {
                                                            showModal({
                                                                type: 'error',
                                                                title: 'Connection Failed',
                                                                message: err.response?.data?.error || 'Connection Failed',
                                                                confirmText: 'Close'
                                                            });
                                                        } finally {
                                                            setTestLoading(false);
                                                        }
                                                    }}
                                                    disabled={testLoading}
                                                    className="w-full sm:w-auto justify-center px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold rounded-lg transition-all flex items-center gap-2 disabled:opacity-50 shadow-sm"
                                                >
                                                    {testLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                                    Test Connection
                                                </button>
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
                                                <div className="md:col-span-2">
                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">SMTP Host</label>
                                                    <input
                                                        type="text"
                                                        value={formData.smtpConfig.host}
                                                        onChange={(e) => setFormData(prev => ({
                                                            ...prev,
                                                            smtpConfig: { ...prev.smtpConfig, host: e.target.value }
                                                        }))}
                                                        className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                        placeholder="smtp.gmail.com"
                                                    />
                                                </div>

                                                <div>
                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Port</label>
                                                    <input
                                                        type="text"
                                                        value={formData.smtpConfig.port}
                                                        onChange={(e) => setFormData(prev => ({
                                                            ...prev,
                                                            smtpConfig: { ...prev.smtpConfig, port: e.target.value }
                                                        }))}
                                                        className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                        placeholder="587"
                                                    />
                                                </div>

                                                <div className="flex items-end mb-2">
                                                    <label className="flex items-center gap-3 cursor-pointer">
                                                        <div className="relative">
                                                            <input
                                                                type="checkbox"
                                                                checked={formData.smtpConfig.secure}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev,
                                                                    smtpConfig: { ...prev.smtpConfig, secure: e.target.checked }
                                                                }))}
                                                                className="sr-only"
                                                            />
                                                            <div className={`w-12 h-6 rounded-full transition-colors ${formData.smtpConfig.secure ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'}`}></div>
                                                            <div className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${formData.smtpConfig.secure ? 'translate-x-6' : 'translate-x-0'}`}></div>
                                                        </div>
                                                        <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Secure (SSL/TLS)</span>
                                                    </label>
                                                </div>

                                                <div>
                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Username / Email</label>
                                                    <input
                                                        type="text"
                                                        value={formData.smtpConfig.user}
                                                        onChange={(e) => setFormData(prev => ({
                                                            ...prev,
                                                            smtpConfig: { ...prev.smtpConfig, user: e.target.value }
                                                        }))}
                                                        className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                        placeholder="you@company.com"
                                                    />
                                                </div>

                                                <div>
                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Password</label>
                                                    <input
                                                        type="password"
                                                        value={formData.smtpConfig.pass}
                                                        onChange={(e) => setFormData(prev => ({
                                                            ...prev,
                                                            smtpConfig: { ...prev.smtpConfig, pass: e.target.value }
                                                        }))}
                                                        className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                        placeholder="••••••••••••"
                                                    />
                                                </div>

                                                <div>
                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">From Name</label>
                                                    <input
                                                        type="text"
                                                        value={formData.smtpConfig.fromName}
                                                        onChange={(e) => setFormData(prev => ({
                                                            ...prev,
                                                            smtpConfig: { ...prev.smtpConfig, fromName: e.target.value }
                                                        }))}
                                                        className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                        placeholder="Support Team"
                                                    />
                                                </div>

                                                <div>
                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">From Email</label>
                                                    <input
                                                        type="text"
                                                        value={formData.smtpConfig.fromEmail}
                                                        onChange={(e) => setFormData(prev => ({
                                                            ...prev,
                                                            smtpConfig: { ...prev.smtpConfig, fromEmail: e.target.value }
                                                        }))}
                                                        className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                        placeholder="support@company.com"
                                                    />
                                                </div>
                                            </div>
                                        </section>
                                    </div>

                                )
                            }

                            {/* CLOUD STORAGE SETTINGS TAB */}
                            {
                                activeTab === 'storage' && (
                                    <div className="space-y-8">
                                        <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                            <div className="flex items-center justify-between mb-8">
                                                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                    <Database className="w-6 h-6 text-indigo-500" />
                                                    Cloud Storage Configuration
                                                </h2>
                                                {formData.storage?.type === 's3' && (
                                                    <button
                                                        onClick={handleTestS3}
                                                        disabled={testLoading}
                                                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold rounded-lg transition-all flex items-center gap-2 disabled:opacity-50"
                                                    >
                                                        {testLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
                                                        Test S3 Connection
                                                    </button>
                                                )}
                                                {formData.storage?.type === 'r2' && (
                                                    <button
                                                        onClick={handleTestR2}
                                                        disabled={testLoading}
                                                        className="px-4 py-2 bg-orange-600 hover:bg-orange-500 text-white text-sm font-bold rounded-lg transition-all flex items-center gap-2 disabled:opacity-50"
                                                    >
                                                        {testLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
                                                        Test R2 Connection
                                                    </button>
                                                )}
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
                                                {/* Storage Engine Selection */}
                                                <div className="md:col-span-2 mb-4">
                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-4">Active Storage Backend</label>
                                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                                        {/* Local Drive */}
                                                        <div
                                                            className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center gap-2 ${formData.storage?.type === 'local' ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' : 'border-slate-200 dark:border-white/10 hover:border-slate-300'} cursor-pointer`}
                                                            onClick={() => setFormData(prev => ({ ...prev, storage: { ...prev.storage, type: 'local' } }))}
                                                        >
                                                            <HardDrive className={`w-8 h-8 ${formData.storage?.type === 'local' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
                                                            <span className={`font-bold ${formData.storage?.type === 'local' ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-300'}`}>Local Disk</span>
                                                            <span className="text-xs text-center text-slate-500 dark:text-slate-400">Store uploads directly on this server.</span>
                                                        </div>
                                                        {/* S3 Storage */}
                                                        <div
                                                            className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center gap-2 ${formData.storage?.type === 's3' ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' : 'border-slate-200 dark:border-white/10 hover:border-slate-300'} cursor-pointer`}
                                                            onClick={() => setFormData(prev => ({ ...prev, storage: { ...prev.storage, type: 's3' } }))}
                                                        >
                                                            <Cloud className={`w-8 h-8 ${formData.storage?.type === 's3' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
                                                            <span className={`font-bold ${formData.storage?.type === 's3' ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-300'}`}>S3 Compatible</span>
                                                            <span className="text-xs text-center text-slate-500 dark:text-slate-400">AWS S3, Wasabi, DigitalOcean Spaces, etc.</span>
                                                        </div>
                                                        {/* Cloudflare R2 */}
                                                        <div
                                                            className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col items-center gap-2 ${formData.storage?.type === 'r2' ? 'border-orange-500 bg-orange-50 dark:bg-orange-900/20' : 'border-slate-200 dark:border-white/10 hover:border-slate-300'} cursor-pointer`}
                                                            onClick={() => setFormData(prev => ({ ...prev, storage: { ...prev.storage, type: 'r2' } }))}
                                                        >
                                                            <Cloud className={`w-8 h-8 ${formData.storage?.type === 'r2' ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400'}`} />
                                                            <span className={`font-bold ${formData.storage?.type === 'r2' ? 'text-orange-700 dark:text-orange-300' : 'text-slate-700 dark:text-slate-300'}`}>Cloudflare R2</span>
                                                            <span className="text-xs text-center text-slate-500 dark:text-slate-400">Cloudflare R2 object storage with zero egress fees.</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {formData.storage?.type === 's3' && (
                                                    <>
                                                        <div className="md:col-span-2 mb-2 pb-4 border-b border-slate-100 dark:border-white/5">
                                                            <h3 className="text-md font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                                <ServerCog className="w-5 h-5 text-slate-500" />
                                                                S3 Credentials Provider
                                                            </h3>
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Endpoint URL (Leave empty for AWS)</label>
                                                            <input
                                                                type="text"
                                                                value={formData.storage?.s3?.endpoint || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, s3: { ...prev.storage.s3, endpoint: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                placeholder="s3.eu-central-1.wasabisys.com"
                                                            />
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Region</label>
                                                            <input
                                                                type="text"
                                                                value={formData.storage?.s3?.region || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, s3: { ...prev.storage.s3, region: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                placeholder="us-east-1"
                                                            />
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Bucket Name</label>
                                                            <input
                                                                type="text"
                                                                value={formData.storage?.s3?.bucket || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, s3: { ...prev.storage.s3, bucket: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                placeholder="my-app-storage"
                                                            />
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Public URL Prefix (Optional)</label>
                                                            <input
                                                                type="text"
                                                                value={formData.storage?.s3?.publicUrlPrefix || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, s3: { ...prev.storage.s3, publicUrlPrefix: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                placeholder="https://cdn.my-domain.com/"
                                                            />
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Access Key ID</label>
                                                            <input
                                                                type="password"
                                                                autoComplete="off"
                                                                value={formData.storage?.s3?.accessKeyId || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, s3: { ...prev.storage.s3, accessKeyId: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                placeholder="••••••••••••••••••••"
                                                            />
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Secret Access Key</label>
                                                            <input
                                                                type="password"
                                                                autoComplete="off"
                                                                value={formData.storage?.s3?.secretAccessKey || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, s3: { ...prev.storage.s3, secretAccessKey: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                placeholder="••••••••••••••••••••••••••••••••"
                                                            />
                                                        </div>

                                                        {/* Advanced Settings Divider */}
                                                        <div className="md:col-span-2 mt-4 pt-6 border-t border-slate-100 dark:border-white/5">
                                                            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
                                                                <Settings2 className="w-4 h-4 text-slate-400" />
                                                                Advanced Configuration
                                                            </h3>
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Object ACL</label>
                                                            <select
                                                                value={formData.storage?.s3?.acl || 'public-read'}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, s3: { ...prev.storage.s3, acl: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                            >
                                                                <option value="public-read">public-read (Default)</option>
                                                                <option value="private">private</option>
                                                                <option value="public-read-write">public-read-write</option>
                                                                <option value="authenticated-read">authenticated-read</option>
                                                            </select>
                                                            <p className="text-xs text-slate-500 mt-2">Determines the access control list applied to uploaded files.</p>
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Force Path Style</label>
                                                            <select
                                                                value={formData.storage?.s3?.forcePathStyle !== undefined ? String(formData.storage?.s3?.forcePathStyle) : 'auto'}
                                                                onChange={(e) => {
                                                                    const val = e.target.value === 'auto' ? undefined : e.target.value === 'true';
                                                                    setFormData(prev => ({
                                                                        ...prev, storage: { ...prev.storage, s3: { ...prev.storage.s3, forcePathStyle: val } }
                                                                    }));
                                                                }}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                            >
                                                                <option value="auto">Auto-detect (Default)</option>
                                                                <option value="true">True (Required for MinIO / Wasabi)</option>
                                                                <option value="false">False (Standard AWS S3)</option>
                                                            </select>
                                                            <p className="text-xs text-slate-500 mt-2">Forces the client to use path-style addressing for buckets.</p>
                                                        </div>
                                                    </>
                                                )}

                                                {/* ── Cloudflare R2 Configuration Form ── */}
                                                {formData.storage?.type === 'r2' && (
                                                    <>
                                                        <div className="md:col-span-2 mb-2 pb-4 border-b border-slate-100 dark:border-white/5">
                                                            <h3 className="text-md font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                                <ServerCog className="w-5 h-5 text-orange-500" />
                                                                Cloudflare R2 Credentials
                                                            </h3>
                                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                                                Create an R2 API Token from your Cloudflare Dashboard → R2 → Manage R2 API Tokens.
                                                            </p>
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Account ID</label>
                                                            <input
                                                                type="password"
                                                                autoComplete="off"
                                                                value={formData.storage?.r2?.accountId || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, r2: { ...prev.storage.r2, accountId: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                                                placeholder="••••••••••••••••"
                                                            />
                                                            <p className="text-xs text-slate-500 mt-1">Found in your Cloudflare Dashboard URL: dash.cloudflare.com/<span className="font-mono">{'<account_id>'}</span></p>
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Bucket Name</label>
                                                            <input
                                                                type="text"
                                                                value={formData.storage?.r2?.bucket || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, r2: { ...prev.storage.r2, bucket: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                                                placeholder="my-r2-bucket"
                                                            />
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Access Key ID</label>
                                                            <input
                                                                type="password"
                                                                autoComplete="off"
                                                                value={formData.storage?.r2?.accessKeyId || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, r2: { ...prev.storage.r2, accessKeyId: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                                                placeholder="••••••••••••••••••••"
                                                            />
                                                        </div>

                                                        <div>
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Secret Access Key</label>
                                                            <input
                                                                type="password"
                                                                autoComplete="off"
                                                                value={formData.storage?.r2?.secretAccessKey || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, r2: { ...prev.storage.r2, secretAccessKey: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                                                placeholder="••••••••••••••••••••••••••••••••"
                                                            />
                                                        </div>

                                                        <div className="md:col-span-2">
                                                            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Public URL (Optional)</label>
                                                            <input
                                                                type="text"
                                                                value={formData.storage?.r2?.publicUrl || ''}
                                                                onChange={(e) => setFormData(prev => ({
                                                                    ...prev, storage: { ...prev.storage, r2: { ...prev.storage.r2, publicUrl: e.target.value } }
                                                                }))}
                                                                className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-orange-500 focus:outline-none"
                                                                placeholder="https://pub-xxxxx.r2.dev or https://cdn.yourdomain.com"
                                                            />
                                                            <p className="text-xs text-slate-500 mt-1">Your R2 public bucket URL or custom domain. Required for public file access. Configure in R2 → Bucket → Settings → Public Access.</p>
                                                        </div>

                                                        {/* R2 Info Notice */}
                                                        <div className="md:col-span-2 mt-2 p-4 bg-orange-50 dark:bg-orange-900/10 border border-orange-200 dark:border-orange-800/30 rounded-xl">
                                                            <p className="text-xs text-orange-800 dark:text-orange-300 flex items-start gap-2">
                                                                <Shield className="w-4 h-4 mt-0.5 flex-shrink-0" />
                                                                <span><strong>Security:</strong> All credentials are server-side masked. Only the last 4 characters are visible in responses for visual verification. Even if input type is changed via DevTools, the actual values are never sent to the browser.</span>
                                                            </p>
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        </section>
                                    </div>
                                )
                            }



                            {/* SECURITY SETTINGS TAB */}
                            {
                                activeTab === 'security' && (
                                    <div className="space-y-8">
                                        <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-8">
                                                <Shield className="w-6 h-6 text-red-500" />
                                                System Security
                                            </h2>

                                            <div className="grid grid-cols-1 gap-8 max-w-4xl">
                                                {/* Allow Registration */}
                                                <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10">
                                                    <div>
                                                        <h3 className="font-bold text-slate-900 dark:text-white">Allow User Registration</h3>
                                                        <p className="text-sm text-slate-500 mt-1">
                                                            Allow new users to sign up for an account independently.
                                                        </p>
                                                    </div>
                                                    <button
                                                        onClick={() => setFormData(prev => ({
                                                            ...prev,
                                                            securityConfig: { ...prev.securityConfig, allowRegistration: !prev.securityConfig.allowRegistration }
                                                        }))}
                                                        className={`w-14 h-8 rounded-full p-1 transition-colors ${formData.securityConfig.allowRegistration ? 'bg-green-500' : 'bg-slate-300 dark:bg-slate-700'}`}
                                                    >
                                                        <div className={`w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${formData.securityConfig.allowRegistration ? 'translate-x-6' : 'translate-x-0'}`} />
                                                    </button>
                                                </div>

                                                {/* Email Verification */}
                                                <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10">
                                                    <div>
                                                        <h3 className="font-bold text-slate-900 dark:text-white">Require Email Verification</h3>
                                                        <p className="text-sm text-slate-500 mt-1">
                                                            New users must verify their email address before accessing the dashboard.
                                                        </p>
                                                    </div>
                                                    <button
                                                        onClick={() => setFormData(prev => ({
                                                            ...prev,
                                                            securityConfig: { ...prev.securityConfig, requireEmailVerification: !prev.securityConfig.requireEmailVerification }
                                                        }))}
                                                        className={`w-14 h-8 rounded-full p-1 transition-colors ${formData.securityConfig.requireEmailVerification ? 'bg-green-500' : 'bg-slate-300 dark:bg-slate-700'}`}
                                                    >
                                                        <div className={`w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${formData.securityConfig.requireEmailVerification ? 'translate-x-6' : 'translate-x-0'}`} />
                                                    </button>
                                                </div>

                                                {/* Enforce 2FA */}
                                                <div className="flex items-center justify-between p-4 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10">
                                                    <div>
                                                        <h3 className="font-bold text-slate-900 dark:text-white">Enforce 2FA for Admins</h3>
                                                        <p className="text-sm text-slate-500 mt-1">
                                                            Require Two-Factor Authentication for all Admin and Manager accounts.
                                                        </p>
                                                    </div>
                                                    <button
                                                        onClick={() => setFormData(prev => ({
                                                            ...prev,
                                                            securityConfig: { ...prev.securityConfig, enforce2FA: !prev.securityConfig.enforce2FA }
                                                        }))}
                                                        className={`w-14 h-8 rounded-full p-1 transition-colors ${formData.securityConfig.enforce2FA ? 'bg-green-500' : 'bg-slate-300 dark:bg-slate-700'}`}
                                                    >
                                                        <div className={`w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${formData.securityConfig.enforce2FA ? 'translate-x-6' : 'translate-x-0'}`} />
                                                    </button>
                                                </div>

                                                {/* Minimum Password Length */}
                                                <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10">
                                                    <div className="flex items-center justify-between mb-4">
                                                        <div>
                                                            <h3 className="font-bold text-slate-900 dark:text-white">Minimum Password Length</h3>
                                                            <p className="text-sm text-slate-500 mt-1">
                                                                Enforce a minimum character count for user passwords.
                                                            </p>
                                                        </div>
                                                        <Key className="w-6 h-6 text-slate-400" />
                                                    </div>
                                                    <input
                                                        type="number"
                                                        min="6"
                                                        max="32"
                                                        value={formData.securityConfig.minPasswordLength}
                                                        onChange={(e) => setFormData(prev => ({
                                                            ...prev,
                                                            securityConfig: { ...prev.securityConfig, minPasswordLength: parseInt(e.target.value) }
                                                        }))}
                                                        className="w-full bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white font-mono text-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                    />
                                                </div>


                                                {/* WhatsApp Number Verification (OTP) */}
                                                <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10">
                                                    <div className="flex items-center justify-between mb-4">
                                                        <div>
                                                            <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                                📱 WhatsApp Number Verification (OTP)
                                                            </h3>
                                                            <p className="text-sm text-slate-500 mt-1">
                                                                Require new users to verify their WhatsApp number with a one-time code before registering.
                                                            </p>
                                                        </div>
                                                        <button
                                                            onClick={() => setFormData(prev => ({
                                                                ...prev,
                                                                securityConfig: {
                                                                    ...prev.securityConfig,
                                                                    whatsappOtp: {
                                                                        ...prev.securityConfig.whatsappOtp,
                                                                        enabled: !prev.securityConfig.whatsappOtp?.enabled
                                                                    }
                                                                }
                                                            }))}
                                                            className={`w-14 h-8 rounded-full p-1 transition-colors ${formData.securityConfig.whatsappOtp?.enabled ? 'bg-green-500' : 'bg-slate-300 dark:bg-slate-700'}`}
                                                        >
                                                            <div className={`w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${formData.securityConfig.whatsappOtp?.enabled ? 'translate-x-6' : 'translate-x-0'}`} />
                                                        </button>
                                                    </div>

                                                    {formData.securityConfig.whatsappOtp?.enabled && (
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-white/10 mt-4">
                                                            <div>
                                                                <label className="text-xs font-bold uppercase text-slate-500 block mb-1">
                                                                    OTP Validity (seconds)
                                                                    <span className="normal-case font-normal ml-1 text-slate-400">— default 300</span>
                                                                </label>
                                                                <input
                                                                    type="number"
                                                                    min="60" max="900"
                                                                    className="w-full bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-2 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    value={formData.securityConfig.whatsappOtp?.otpExpirySec || 300}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        securityConfig: {
                                                                            ...prev.securityConfig,
                                                                            whatsappOtp: { ...prev.securityConfig.whatsappOtp, otpExpirySec: parseInt(e.target.value) || 300 }
                                                                        }
                                                                    }))}
                                                                />
                                                            </div>

                                                            <div>
                                                                <label className="text-xs font-bold uppercase text-slate-500 block mb-1">
                                                                    Resend Cooldown (seconds)
                                                                </label>
                                                                <input
                                                                    type="number"
                                                                    min="30" max="600"
                                                                    className="w-full bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-2 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    value={formData.securityConfig.whatsappOtp?.resendCooldownSec || 60}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        securityConfig: {
                                                                            ...prev.securityConfig,
                                                                            whatsappOtp: { ...prev.securityConfig.whatsappOtp, resendCooldownSec: parseInt(e.target.value) || 60 }
                                                                        }
                                                                    }))}
                                                                />
                                                            </div>

                                                            <div>
                                                                <label className="text-xs font-bold uppercase text-slate-500 block mb-1">
                                                                    Max codes per hour
                                                                </label>
                                                                <input
                                                                    type="number"
                                                                    min="1" max="10"
                                                                    className="w-full bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-2 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    value={formData.securityConfig.whatsappOtp?.maxResendPerHour || 3}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        securityConfig: {
                                                                            ...prev.securityConfig,
                                                                            whatsappOtp: { ...prev.securityConfig.whatsappOtp, maxResendPerHour: parseInt(e.target.value) || 3 }
                                                                        }
                                                                    }))}
                                                                />
                                                            </div>

                                                            <div>
                                                                <label className="text-xs font-bold uppercase text-slate-500 block mb-1">
                                                                    Max wrong attempts
                                                                </label>
                                                                <input
                                                                    type="number"
                                                                    min="1" max="10"
                                                                    className="w-full bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-2 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    value={formData.securityConfig.whatsappOtp?.maxVerifyAttempts || 5}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        securityConfig: {
                                                                            ...prev.securityConfig,
                                                                            whatsappOtp: { ...prev.securityConfig.whatsappOtp, maxVerifyAttempts: parseInt(e.target.value) || 5 }
                                                                        }
                                                                    }))}
                                                                />
                                                            </div>

                                                            {/* ── WhatsApp Template (recommended) ── */}
                                                            <div className="col-span-2 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-700/40 mt-2">
                                                                <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mb-1 flex items-center gap-1">
                                                                    ✅ Recommended: Use an Approved WhatsApp Template
                                                                </p>
                                                                <p className="text-sm text-emerald-600 dark:text-emerald-500">
                                                                    New registrants have never messaged your number, so Meta requires a pre-approved template for outbound OTPs. Select an authentication template from your CRM.
                                                                </p>
                                                            </div>

                                                            <div>
                                                                <label className="text-xs font-bold uppercase text-slate-500 block mb-1">
                                                                    WhatsApp Template
                                                                </label>
                                                                <select
                                                                    className="w-full bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-2 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    value={formData.securityConfig.whatsappOtp?.templateName || ''}
                                                                    onChange={(e) => {
                                                                        const selectedTmplName = e.target.value;
                                                                        const tmpl = crmTemplates.find(t => t.name === selectedTmplName);
                                                                        setFormData(prev => ({
                                                                            ...prev,
                                                                            securityConfig: {
                                                                                ...prev.securityConfig,
                                                                                whatsappOtp: { 
                                                                                    ...prev.securityConfig.whatsappOtp, 
                                                                                    templateName: selectedTmplName,
                                                                                    templateLanguage: tmpl ? tmpl.language : prev.securityConfig.whatsappOtp?.templateLanguage
                                                                                }
                                                                            }
                                                                        }));
                                                                    }}
                                                                >
                                                                    <option value="">-- Select Template --</option>
                                                                    {crmTemplates.map(t => (
                                                                        <option key={t.id} value={t.name}>{t.name} ({t.language})</option>
                                                                    ))}
                                                                </select>
                                                                <p className="text-xs text-slate-400 mt-1">
                                                                    Leave empty to use plain text mode (only works if user messaged you within 24h).
                                                                </p>
                                                            </div>

                                                            <div>
                                                                <label className="text-xs font-bold uppercase text-slate-500 block mb-1">
                                                                    Template Language Code
                                                                </label>
                                                                <input
                                                                    type="text"
                                                                    className="w-full bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-2 text-slate-500 dark:text-slate-400 text-sm font-mono"
                                                                    value={formData.securityConfig.whatsappOtp?.templateLanguage || 'en'}
                                                                    readOnly
                                                                />
                                                            </div>

                                                            <div>
                                                                <label className="text-xs font-bold uppercase text-slate-500 block mb-1">
                                                                    OTP Variable Position
                                                                    <span className="normal-case font-normal ml-1 text-slate-400">— default: 1</span>
                                                                </label>
                                                                <input
                                                                    type="number"
                                                                    min="1" max="5"
                                                                    className="w-full bg-white dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-2 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="1"
                                                                    value={formData.securityConfig.whatsappOtp?.otpVariableIndex || 1}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        securityConfig: {
                                                                            ...prev.securityConfig,
                                                                            whatsappOtp: { ...prev.securityConfig.whatsappOtp, otpVariableIndex: parseInt(e.target.value) || 1 }
                                                                        }
                                                                    }))}
                                                                />
                                                            </div>

                                                            <div className="col-span-2 pt-4 border-t border-slate-200 dark:border-white/10 mt-2">
                                                                <label className="text-xs font-bold uppercase text-slate-500 block mb-1">
                                                                    Text Fallback Message
                                                                    <span className="normal-case font-normal ml-1 text-amber-500">— used only when template is empty</span>
                                                                </label>
                                                                <input
                                                                    type="text"
                                                                    className="w-full bg-white dark:bg-black/20 border border-amber-200 dark:border-amber-700/40 rounded-xl px-4 py-2 text-slate-900 dark:text-white text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                                                    placeholder="Your {{appName}} code is *{{otp}}*. Valid for {{minutes}} minutes."
                                                                    value={formData.securityConfig.whatsappOtp?.messageTemplate || ''}
                                                                    onChange={(e) => setFormData(prev => ({
                                                                        ...prev,
                                                                        securityConfig: {
                                                                            ...prev.securityConfig,
                                                                            whatsappOtp: { ...prev.securityConfig.whatsappOtp, messageTemplate: e.target.value }
                                                                        }
                                                                    }))}
                                                                />
                                                                <p className="text-xs text-slate-400 mt-1">
                                                                    Variables: <code>{'{{otp}}'}</code>, <code>{'{{appName}}'}</code>, <code>{'{{minutes}}'}</code>
                                                                </p>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </section>
                                    </div>
                                )}

                            {/* INTEGRATIONS TAB */}
                            {activeTab === 'integrations' && (
                                <div className="space-y-6">
                                    <section className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-white/5 p-4 md:p-8 shadow-sm">
                                        <div className="flex items-center gap-2 mb-6 border-b border-slate-100 dark:border-white/5 pb-4">
                                            <Globe2 className="w-5 h-5 text-emerald-500" />
                                            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Integrations</h3>
                                        </div>

                                        <div className="border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden">
                                            <div className="flex items-center justify-between px-5 py-4 bg-slate-50 dark:bg-white/5">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-center shadow-sm">
                                                        <svg width="20" height="20" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                                                            <path d="M47.532 24.5528C47.532 22.9214 47.3997 21.2811 47.1175 19.6761H24.48V29.0033H37.4434C36.9055 31.983 35.177 34.6127 32.6461 36.3067V42.3007H40.3801C44.9217 38.1454 47.532 31.9387 47.532 24.5528Z" fill="#4285F4" />
                                                            <path d="M24.48 48C30.9529 48 36.4116 45.8748 40.3888 42.3007L32.6548 36.3067C30.5031 37.7582 27.7252 38.5741 24.4888 38.5741C18.2275 38.5741 12.9187 34.3785 11.0139 28.748H3.03296V34.9262C7.10718 43.0263 15.4056 48 24.48 48Z" fill="#34A853" />
                                                            <path d="M11.0051 28.748C10.5143 27.2965 10.2411 25.7527 10.2411 24.1586C10.2411 22.5645 10.5232 21.0207 11.0051 19.5691V13.3909H3.02413C1.38282 16.6386 0.453125 20.3022 0.453125 24.1586C0.453125 28.015 1.38282 31.6786 3.02413 34.9262L11.0051 28.748Z" fill="#FBBC04" />
                                                            <path d="M24.48 9.74337C28.0016 9.74337 31.1716 11.0033 33.6677 13.4552L40.5586 6.56432C36.4027 2.71756 30.9529 0.457275 24.48 0.457275C15.4056 0.457275 7.10718 5.43095 3.03296 13.5228L11.014 19.701C12.9187 14.0706 18.2275 9.74337 24.48 9.74337Z" fill="#EA4335" />
                                                        </svg>
                                                    </div>
                                                    <div>
                                                        <p className="font-bold text-slate-900 dark:text-white">Google Contacts</p>
                                                        <p className="text-xs text-slate-500 dark:text-slate-400">Allow users to import contacts via Google OAuth 2.0</p>
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => {
                                                        const updated = { ...googleIntegration, enabled: !googleIntegration.enabled };
                                                        setGoogleIntegration(updated);
                                                        saveGoogleIntegration(updated);
                                                    }}
                                                    className={`w-14 h-8 rounded-full p-1 transition-colors ${googleIntegration.enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'}`}
                                                >
                                                    <div className={`w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${googleIntegration.enabled ? 'translate-x-6' : 'translate-x-0'}`} />
                                                </button>
                                            </div>

                                            <div className="p-4 md:p-6 space-y-5">
                                                <div className="bg-blue-50 dark:bg-blue-500/5 border border-blue-200 dark:border-blue-500/20 rounded-xl p-4 flex gap-3">
                                                    <AlertTriangle className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                                                    <p className="text-xs text-blue-700 dark:text-blue-300 leading-relaxed">
                                                        <strong>Prerequisites:</strong> Create a project in{' '}
                                                        <a href="https://console.cloud.google.com" target="_blank" rel="noreferrer" className="underline font-bold">Google Cloud Console</a>,
                                                        enable the <strong>People API</strong>, and create <strong>OAuth 2.0 credentials</strong> (Web Application type).
                                                        Set the Redirect URI in Google to match the value below.
                                                    </p>
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Client ID</label>
                                                        <input
                                                            type="text"
                                                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none transition-all font-mono text-sm"
                                                            placeholder="123456789-abc.apps.googleusercontent.com"
                                                            value={googleIntegration.clientId}
                                                            onChange={e => setGoogleIntegration(prev => ({ ...prev, clientId: e.target.value }))}
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Client Secret</label>
                                                        <input
                                                            type="password"
                                                            className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none transition-all font-mono text-sm"
                                                            placeholder="GOCSPX-..."
                                                            value={googleIntegration.clientSecret}
                                                            onChange={e => setGoogleIntegration(prev => ({ ...prev, clientSecret: e.target.value }))}
                                                        />
                                                    </div>
                                                </div>

                                                <div>
                                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Redirect URI</label>
                                                    <div className="flex gap-2">
                                                        <input
                                                            type="url"
                                                            className="flex-1 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none transition-all font-mono text-sm"
                                                            placeholder="https://yourdomain.com/api/contacts/google/callback"
                                                            value={googleIntegration.redirectUri}
                                                            onChange={e => setGoogleIntegration(prev => ({ ...prev, redirectUri: e.target.value }))}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const suggested = `${window.location.origin.replace(':5173', ':5000')}/api/contacts/google/callback`;
                                                                setGoogleIntegration(prev => ({ ...prev, redirectUri: suggested }));
                                                            }}
                                                            className="px-4 py-3 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-600 dark:text-white text-xs font-bold transition-colors border border-slate-200 dark:border-white/10 whitespace-nowrap"
                                                        >
                                                            Auto-fill
                                                        </button>
                                                    </div>
                                                    <p className="text-xs text-slate-400 mt-1.5">Must match exactly what you registered in Google Cloud Console → Authorized Redirect URIs.</p>
                                                </div>

                                                <div className="flex justify-end pt-2">
                                                    <button
                                                        onClick={() => saveGoogleIntegration()}
                                                        disabled={integrationSaving}
                                                        className="flex items-center gap-2 px-4 md:px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl transition-colors disabled:opacity-60 shadow-sm"
                                                    >
                                                        {integrationSaving
                                                            ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
                                                            : <><CheckCircle2 className="w-4 h-4" /> Save Integration</>
                                                        }
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </section>
                                </div>
                            )}

                        </div>
                    </div>
                </div >
            </main>
            {/* Sticky Bottom Save Button */}
            <div className="sticky bottom-0 left-0 right-0 py-3 px-4 md:px-6 bg-white/95 dark:bg-background-dark/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 z-40 flex justify-center md:justify-end shadow-sm transition-all mt-auto w-full">
                <button
                    onClick={handleSubmit}
                    disabled={saving}
                    className="w-full sm:w-auto min-w-[160px] px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white rounded-lg shadow-sm hover:shadow shadow-indigo-500/20 transition-all text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-70 disabled:active:scale-100"
                >
                    {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    {saving ? 'Saving...' : 'Save Settings'}
                </button>
            </div>

            <EmbeddedSignupChecklist 
                isOpen={showChecklistModal} 
                onClose={() => setShowChecklistModal(false)}
                onProceed={() => {
                    setShowChecklistModal(false);
                    handleFacebookLogin();
                }}
                fbLoading={fbLoading}
            />

        </div>
    );
};

export default Settings;
