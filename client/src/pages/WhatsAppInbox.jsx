import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useLatest } from '../utils/useLatest';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import {
    Search, MoreVertical, Paperclip, Smile, Send, Mic, Check, CheckCheck, Clock,
    MessageSquare, X, ChevronDown, Image as ImageIcon, FileText, Info, Bell, BellOff,
    Tag, Users, UserCheck, Lock, Layout, ChevronRight, Eye, AlertCircle, Zap, Sparkles, Wand2, Hand, Bot, ChevronLeft, Trash2, Eraser
} from 'lucide-react';
import { formatDate, formatDateTime, formatSmart, formatTime as fmtTime, dateKey } from '../utils/dateFormat';
import { useSocket } from '../context/SocketContext';
import EmojiPicker from '../components/EmojiPicker';
import QuickReplySuggestions from '../components/QuickReplySuggestions';
import ContactInfoPanel from '../components/ContactInfoPanel';
import AssignAgentPopover from '../components/AssignAgentPopover';
import TopHeader from '../components/TopHeader';
import MediaPickerModal, { MIME_PRESETS } from '../components/MediaPickerModal';
import MediaGallery from './MediaGallery';
import MediaLightbox from '../components/MediaLightbox';
import { syncLabelNames } from '../utils/labelCatalog';


const API_BASE = import.meta.env.VITE_API_URL || '';

const WhatsAppInbox = () => {
    const { user } = useAuth();
    const { showToast } = useUI();
    const location = useLocation();
    const navigate = useNavigate();
    const { socket, notificationsEnabled, setNotificationsEnabled, setActiveChatId, notificationPermission, soundUnlocked, enableAlerts, testSound } = useSocket();

    // ── Message alerts (bell): sound + desktop pop-ups ─────────────────────────
    const [showAlertsPanel, setShowAlertsPanel] = useState(false);
    const alertsPanelRef = useRef(null);
    const desktopAlertsOk = notificationPermission === 'granted' || notificationPermission === 'unsupported';
    const alertsNeedAttention = notificationsEnabled && (!desktopAlertsOk || !soundUnlocked);
    const ALERTS_BANNER_KEY = 'inbox_alerts_banner_dismissed_at';
    const [alertsBannerDismissed, setAlertsBannerDismissed] = useState(() => {
        try { return Date.now() - Number(localStorage.getItem(ALERTS_BANNER_KEY) || 0) < 7 * 24 * 60 * 60 * 1000; }
        catch { return false; }
    });
    const showAlertsBanner = notificationsEnabled && notificationPermission === 'default' && !alertsBannerDismissed;
    const BLOCKED_STEPS = 'Click the 🔒 next to the website address → Notifications → Allow, then reload this page.';
    const bellTitle = !notificationsEnabled
        ? 'Alerts off — click to turn on'
        : notificationPermission === 'default' ? "Desktop alerts aren't allowed — click to fix"
        : notificationPermission === 'denied' ? 'Desktop alerts are blocked — click to fix'
        : !soundUnlocked ? 'Sound starts after you click anywhere on the page'
        : 'Alerts on — click to turn off';

    // Core state
    const [conversations, setConversations] = useState([]);
    const [selectedChat, setSelectedChat] = useState(null);
    const [messages, setMessages] = useState([]);
    const [hasOlder, setHasOlder] = useState(false);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [inputText, setInputText] = useState('');
    const [loading, setLoading] = useState(true);
    const [sendError, setSendError] = useState('');
    const [sending, setSending] = useState(false);
    const [uploadingMedia, setUploadingMedia] = useState(false);
    const [showMediaPicker, setShowMediaPicker] = useState(false);
    const [stagedMedia, setStagedMedia] = useState(null);
    const [mediaCaption, setMediaCaption] = useState('');
    const [isConfigured, setIsConfigured] = useState(true);
    const [hasActiveBots, setHasActiveBots] = useState(false);

    // Media Lightbox state
    const [lightboxItems, setLightboxItems] = useState([]);
    const [lightboxIndex, setLightboxIndex] = useState(0);
    const [showLightbox, setShowLightbox] = useState(false);

    const isSubMember = !!user?.parentUserId;
    const teamPolicy = user?.teamPolicy || { inboxVisibility: 'see_all', phonePrivacy: 'visible' };
    const canDeleteChats = !isSubMember || !!teamPolicy.canDeleteChats;

    // A saved "Unknown" (older chats) counts as no name, so the phone number is shown instead
    const realName = (name) => (name && name.trim() && name.trim().toLowerCase() !== 'unknown' ? name : null);

    const renderName = (rawName, phone) => {
        const name = realName(rawName);
        const isActuallyPhone = !name || name === phone || /^\d+$/.test(name.replace(/\D/g, ''));
        if (isActuallyPhone && isSubMember) {
            if (teamPolicy.phonePrivacy === 'blurred') return <span className="blur-sm select-none">{phone || name}</span>;
            if (teamPolicy.phonePrivacy === 'masked') return `****${(phone || name)?.slice(-4)}`;
        }
        return name || phone;
    };

    // Assignment
    const [showAssignPopover, setShowAssignPopover] = useState(false);
    const [showAccessDeniedModal, setShowAccessDeniedModal] = useState(false);
    const [mineCount, setMineCount] = useState(0);

    // Search & filter
    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState('all'); // all | unread | mine

    // UI state
    const [showEmojiPicker, setShowEmojiPicker] = useState(false);
    const [showContactPanel, setShowContactPanel] = useState(false);
    const [showScrollFab, setShowScrollFab] = useState(false);
    const [replyTo, setReplyTo] = useState(null); // quoted reply
    const [headerGroups, setHeaderGroups] = useState([]); // For header group display
    const [headerContactId, setHeaderContactId] = useState(null); // Corresponding contact ID
    const [availableGroups, setAvailableGroups] = useState([]); // All groups
    const [showHeaderGroupDropdown, setShowHeaderGroupDropdown] = useState(false);
    // Modal states
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [showClearModal, setShowClearModal] = useState(false);
    const [isClearing, setIsClearing] = useState(false);

    useEffect(() => {
        selectedChatRef.current = selectedChat;
        // Tell global SocketContext which chat is currently open so it suppresses
        // duplicate sound/notifications for the conversation the user is viewing.
        setActiveChatId(selectedChat?.id || null);
    }, [selectedChat, setActiveChatId]);

    // Close header group dropdown on outside click
    useEffect(() => {
        if (!showHeaderGroupDropdown) return;
        // Defer so the current click that opened the dropdown is not captured
        const id = setTimeout(() => {
            const close = () => setShowHeaderGroupDropdown(false);
            document.addEventListener('click', close, { once: true });
        }, 0);
        return () => clearTimeout(id);
    }, [showHeaderGroupDropdown]);

    // Quick replies
    const [quickReplies, setQuickReplies] = useState([]);
    const [showQuickReplies, setShowQuickReplies] = useState(false);
    const [quickReplyQuery, setQuickReplyQuery] = useState('');
    const [showCreateQuickReply, setShowCreateQuickReply] = useState(false);
    const [newQuickReply, setNewQuickReply] = useState({ shortcut: '', message: '' });

    // Template Modal
    const [showTemplateModal, setShowTemplateModal] = useState(false);
    const [templates, setTemplates] = useState([]);
    const [templateLimit, setTemplateLimit] = useState(-1);           // plan limit (-1 = unlimited)
    const [templatesLoading, setTemplatesLoading] = useState(false);
    const [selectedTemplate, setSelectedTemplate] = useState(null);
    const [templateVariables, setTemplateVariables] = useState({});  // card_N_var_N, body_N, plain N
    const [cardParams, setCardParams] = useState({});                 // card_N_headerMediaId, card_N_headerLocalUrl, card_N_previewUrl, card_N_btn_N_url
    const [cardUploading, setCardUploading] = useState({});           // { cardIdx: true/false }
    const [templateSearch, setTemplateSearch] = useState('');
    const [sendingTemplate, setSendingTemplate] = useState(false);
    const [templateStep, setTemplateStep] = useState(1); // 1=select, 2=configure

    // AI Chat Features
    const [isAiDrafting, setIsAiDrafting] = useState(false);
    const [isAiEnhancing, setIsAiEnhancing] = useState(false);
    const [showAiDraftModal, setShowAiDraftModal] = useState(false);

    // Refs
    const messagesEndRef = useRef(null);
    const messagesContainerRef = useRef(null);
    const prependHeightRef = useRef(null);  // scroll height before older messages are added
    const conversationsRequest = useLatest();
    const messagesRequest = useLatest();
    const headerRequest = useLatest();
    const conversationsRef = useRef([]);
    const selectedChatRef = useRef(null);   // always reflects latest selectedChat without stale closure
    const inputRef = useRef(null);
    const prevChatIdRef = useRef(null);
    const isInitialChatLoad = useRef(false);

    // ── DELETE CHAT ─────────────────────────────────────────────────────────
    const handleDeleteChat = async () => {
        if (!selectedChat) return;
        if (typeof selectedChat.id === 'string' && selectedChat.id.startsWith('new-')) {
            // It's a local placeholder, just remove it from state
            setConversations(prev => prev.filter(c => c.id !== selectedChat.id));
            setSelectedChat(null);
            setShowDeleteModal(false);
            return;
        }

        setIsDeleting(true);
        try {
            await axios.delete(`${API_BASE}/api/whatsapp/chat/conversations/${selectedChat.id}`);
            
            // Remove from local state
            setConversations(prev => prev.filter(c => c.id !== selectedChat.id));
            setSelectedChat(null);
            setMessages([]);
            setShowDeleteModal(false);
        } catch (err) {
            console.error('Failed to delete chat:', err);
            setSendError('Failed to delete conversation. Please try again.');
        } finally {
            setIsDeleting(false);
        }
    };

    // ── CLEAR CHAT ──────────────────────────────────────────────────────────
    // Empties the message history but keeps the conversation (contact, labels, assignment).
    const markChatCleared = (conversationId) => {
        const clear = c => c.id === conversationId ? { ...c, lastMessage: '', unreadCount: 0 } : c;
        setConversations(prev => prev.map(clear));
        conversationsRef.current = conversationsRef.current.map(clear);
        if (selectedChatRef.current?.id === conversationId) {
            setMessages([]);
            setReplyTo(null);
        }
    };

    const handleClearChat = async () => {
        if (!selectedChat) return;
        setIsClearing(true);
        try {
            await axios.post(`${API_BASE}/api/whatsapp/chat/conversations/${selectedChat.id}/clear`);
            markChatCleared(selectedChat.id);
            setShowClearModal(false);
            showToast({ type: 'success', title: 'Chat cleared', message: 'New messages will appear here as usual.' });
        } catch (err) {
            showToast({ type: 'error', title: 'Could not clear chat', message: err.response?.data?.error || 'Please try again.' });
        } finally {
            setIsClearing(false);
        }
    };

    // ── Init: Fetch conversations + quick replies on mount ─────────────────
    useEffect(() => {
        fetchConversations();
        fetchQuickReplies();

        // Check if WhatsApp is configured
        if (user?.id) {
            axios.get(`${API_BASE}/api/dashboard/stats`).then(res => {
                setIsConfigured(res.data.isWhatsappConfigured);
                setHasActiveBots(res.data.hasActiveBots || false);
            }).catch(() => {
                setIsConfigured(false);
                setHasActiveBots(false);
            });
        }

        // Fetch groups
        if (user?.id) {
            axios.get(`${API_BASE}/api/groups`).then(res => setAvailableGroups(res.data)).catch(err => console.error('Failed to fetch groups:', err));
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id]);

    // ── Attach real-time socket listeners for inbox-specific UI updates ─────
    // The global socket lives in SocketContext and is shared across all pages.
    // Here we attach handlers that update the inbox UI (conversation list, open
    // chat messages, bot/flow state). Sound, browser notifications, and sidebar
    // badge updates are handled globally by SocketContext and are NOT duplicated.
    useEffect(() => {
        if (!socket) return;

        // ── Conversation assignment toast ─────────────────────────────────────
        const handleAssigned = ({ conversation, assignedBy }) => {
            const toastDiv = document.createElement('div');
            toastDiv.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:9999;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:white;padding:12px 18px;border-radius:16px;font-size:13px;font-weight:600;box-shadow:0 8px 32px rgba(79,70,229,0.4);animation:slideInRight 0.3s ease;max-width:300px;';
            const convName = realName(conversation.contactName);
            const nameIsPhone = !convName || convName === conversation.phoneNumber || /^\d+$/.test(convName.replace(/\D/g, ''));
            const safeName = nameIsPhone
                ? (isSubMember && teamPolicy.phonePrivacy === 'masked' ? `****${conversation.phoneNumber?.slice(-4)}` : conversation.phoneNumber)
                : convName;
            toastDiv.innerHTML = `<div style="display:flex;align-items:center;gap:8px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg><span>${assignedBy} assigned you a chat with <strong class="${isSubMember && teamPolicy.phonePrivacy === 'blurred' && nameIsPhone ? 'blur-sm select-none' : ''}">${safeName}</strong></span></div>`;
            document.body.appendChild(toastDiv);
            setTimeout(() => { toastDiv.remove(); }, 4000);

            setConversations(prev => {
                const exists = prev.find(c => c.id === conversation.id);
                if (exists) return prev.map(c => c.id === conversation.id ? { ...c, ...conversation } : c);
                return [conversation, ...prev];
            });
            setMineCount(n => n + 1);
        };

        // ── New message — inbox UI update only ────────────────────────────────
        // Sound / browser notification / sidebar badge are handled by SocketContext.
        const handleNewMessage = ({ conversation, message }) => {
            // 1. Update conversation list (sort by latest)
            setConversations(prev => {
                const existing = prev.find(c => c.id === conversation.id);
                let updated;
                if (!existing) {
                    fetchConversations();
                    updated = [conversation, ...prev];
                } else {
                    updated = prev.map(c => c.id === conversation.id ? { ...c, ...conversation } : c);
                }
                const sorted = updated.sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt));
                conversationsRef.current = sorted;
                return sorted;
            });

            // 2. Append message to the currently open chat
            const currentChat = selectedChatRef.current;
            if (currentChat?.id === conversation.id) {
                setMessages(prev =>
                    prev.find(m => m.id === message.id) ? prev : [...prev, message]
                );
                setSelectedChat(prev => prev ? { ...prev, ...conversation } : prev);
            }
        };

        // ── Message delivery status update ────────────────────────────────────
        const handleStatusUpdate = ({ messageId, status, conversationId, errorMessage }) => {
            setSelectedChat(prevChat => {
                if (prevChat?.id === conversationId) {
                    setMessages(prev => prev.map(m => m.messageId === messageId
                        ? { ...m, status, ...(errorMessage ? { errorMessage } : {}) }
                        : m));
                }
                return prevChat;
            });
        };

        // ── Flow state change ─────────────────────────────────────────────────
        const handleFlowState = ({ conversationId, inFlow }) => {
            setConversations(prev => prev.map(c => c.id === conversationId ? { ...c, inFlow } : c));
            conversationsRef.current = conversationsRef.current.map(c => c.id === conversationId ? { ...c, inFlow } : c);
            setSelectedChat(prevChat => {
                if (prevChat?.id === conversationId) return { ...prevChat, inFlow };
                return prevChat;
            });
        };

        // ── Bot status change ─────────────────────────────────────────────────
        const handleBotUpdate = ({ conversationId, botStatus }) => {
            setConversations(prev => prev.map(c => c.id === conversationId ? { ...c, botStatus } : c));
            conversationsRef.current = conversationsRef.current.map(c => c.id === conversationId ? { ...c, botStatus } : c);
            setSelectedChat(prevChat => {
                if (prevChat?.id === conversationId) return { ...prevChat, botStatus };
                return prevChat;
            });
        };

        // ── Chat cleared by a teammate (or in another tab) ────────────────────
        // markChatCleared only uses state setters and refs, so this closure never goes stale.
        const handleChatCleared = ({ conversationId }) => markChatCleared(conversationId);

        socket.on('conversation_assigned', handleAssigned);
        socket.on('new_message', handleNewMessage);
        socket.on('message_status_update', handleStatusUpdate);
        socket.on('conversation_flow_state', handleFlowState);
        socket.on('conversation_bot_update', handleBotUpdate);
        socket.on('conversation_cleared', handleChatCleared);

        return () => {
            // Detach only our handlers — never disconnect the shared global socket
            socket.off('conversation_assigned', handleAssigned);
            socket.off('new_message', handleNewMessage);
            socket.off('message_status_update', handleStatusUpdate);
            socket.off('conversation_flow_state', handleFlowState);
            socket.off('conversation_bot_update', handleBotUpdate);
            socket.off('conversation_cleared', handleChatCleared);
        };
    }, [socket, isSubMember, teamPolicy.phonePrivacy]);

    // Fetch messages and contact groups when chat opens
    useEffect(() => {
        if (selectedChat) {
            const isLatestHeader = headerRequest.next();
            if (selectedChat.id !== prevChatIdRef.current) {
                isInitialChatLoad.current = true;
                prevChatIdRef.current = selectedChat.id;
            }
            if (typeof selectedChat.id === 'string' && selectedChat.id.startsWith('new-')) {
                setMessages([]);
                setHeaderGroups([]);
                setHeaderContactId(null);
            } else {
                fetchMessages(selectedChat.id);
                // Fetch groups for header
                axios.get(`${API_BASE}/api/whatsapp/chat/conversations/${selectedChat.id}/contact`).then(res => {
                    if (!isLatestHeader()) return;
                    setHeaderGroups(res.data.tags || []);
                    setHeaderContactId(res.data.id);
                }).catch(() => {
                    if (!isLatestHeader()) return;
                    setHeaderGroups([]);
                    setHeaderContactId(null);
                });
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedChat?.id]);

    // Older messages were added above: keep the reader on the same message
    useLayoutEffect(() => {
        const container = messagesContainerRef.current;
        if (container && prependHeightRef.current !== null) {
            container.scrollTop += container.scrollHeight - prependHeightRef.current;
        }
    }, [messages]);

    // Scroll to bottom on new messages or chat change
    useEffect(() => {
        const container = messagesContainerRef.current;
        if (!container) return;

        if (prependHeightRef.current !== null) {
            prependHeightRef.current = null;
            return;
        }

        if (isInitialChatLoad.current && messages.length > 0) {
            scrollToBottom('auto');
            const timer1 = setTimeout(() => scrollToBottom('auto'), 100);
            const timer2 = setTimeout(() => {
                scrollToBottom('auto');
                isInitialChatLoad.current = false;
            }, 500);
            return () => {
                clearTimeout(timer1);
                clearTimeout(timer2);
            };
        }

        const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 150;
        if (isNearBottom) {
            scrollToBottom('smooth');
        }
    }, [messages]);

    // Handle incoming chat redirect from Contacts Page
    useEffect(() => {
        if (!loading && location.state?.startChatWith) {
            const targetPhone = location.state.startChatWith.phone;
            // Clean phone number: remove anything but digits and +
            const cleanTarget = targetPhone.replace(/[^\d+]/g, '');

            const existingChat = conversations.find(c => {
                const cleanPhone = (c.phoneNumber || '').replace(/[^\d+]/g, '');
                return cleanPhone === cleanTarget || cleanPhone === cleanTarget.replace('+', '');
            });

            if (existingChat) {
                setSelectedChat(existingChat);
            } else {
                const newConv = {
                    id: 'new-' + Date.now(),
                    phoneNumber: targetPhone,
                    contactName: location.state.startChatWith.name,
                    status: 'active',
                    lastMessage: '...',
                    lastMessageAt: new Date().toISOString(),
                    unreadCount: 0,
                    isPlaceholder: true // flag to know it's not saved yet until message sent
                };
                setConversations(prev => [newConv, ...prev]);
                setSelectedChat(newConv);
            }

            // Clear state so it doesn't pop again on refresh
            window.history.replaceState({}, document.title);
        }
    }, [location.state, loading, conversations]);

    // Opened from a desktop pop-up click (Layout navigates here with the conversation id).
    // Handled once per navigation (location.key), so later list updates never re-select it.
    const handledOpenChatKeyRef = useRef(null);
    useEffect(() => {
        const openId = location.state?.openChatId;
        if (loading || !openId || handledOpenChatKeyRef.current === location.key) return;
        const chat = conversations.find(c => c.id === openId);
        if (!chat) return; // not in the list yet — try again when it loads
        handledOpenChatKeyRef.current = location.key;
        setSelectedChat(chat);
        setShowContactPanel(false);
        setReplyTo(null);
    }, [location.state, location.key, loading, conversations]);

    // Scroll FAB visibility
    const handleScroll = () => {
        const container = messagesContainerRef.current;
        if (!container) return;
        setShowScrollFab(container.scrollHeight - container.scrollTop - container.clientHeight > 200);
    };

    const scrollToBottom = (behavior = 'smooth') => {
        messagesEndRef.current?.scrollIntoView({ behavior });
    };

    // ── API calls ──────────────────────────────────────────────────────────
    const fetchConversations = async (searchStr = searchQuery, filterStr = activeFilter) => {
        const isLatest = conversationsRequest.next();
        try {
            const res = await axios.get(`${API_BASE}/api/whatsapp/chat/conversations`, {
                params: {
                    search: searchStr,
                    unreadOnly: filterStr === 'unread',
                    assignedFilter: filterStr === 'mine' ? 'mine' : 'all',
                    limit: 300
                }
            });
            if (!isLatest()) return;
            setConversations(res.data);
            conversationsRef.current = res.data;
            // Update mine count
            const myId = user?.id;
            setMineCount(res.data.filter(c => c.assignedTo === myId).length);
        } catch (err) { if (isLatest()) console.error('Failed to fetch conversations:', err); }
        finally { if (isLatest()) setLoading(false); }
    };

    // Refetch conversations when search or filter change
    useEffect(() => {
        const bounce = setTimeout(() => {
            fetchConversations(searchQuery, activeFilter);
        }, 500);
        return () => clearTimeout(bounce);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchQuery, activeFilter]);

    // Long chats load the recent part first; older pages come on request.
    const loadOlderMessages = async () => {
        const chatId = selectedChat?.id;
        const oldest = messages[0]?.timestamp;
        if (!chatId || !oldest || loadingOlder) return;
        setLoadingOlder(true);
        const sameVisit = messagesRequest.watch();
        try {
            // +1ms and de-duplicate, so messages sharing the oldest timestamp aren't skipped
            const before = new Date(new Date(oldest).getTime() + 1).toISOString();
            const res = await axios.get(`${API_BASE}/api/whatsapp/chat/conversations/${chatId}/messages`, { params: { before, limit: 100 } });
            if (!sameVisit()) return;
            const known = new Set(messages.map(m => m.id));
            const older = res.data.filter(m => !known.has(m.id));
            setHasOlder(older.length > 0 && res.headers['x-has-more'] === 'true');
            if (older.length === 0) return;
            prependHeightRef.current = messagesContainerRef.current?.scrollHeight ?? null;
            setMessages(prev => [...older, ...prev]);
        } catch (err) { console.error('Failed to fetch older messages:', err); }
        finally { if (sameVisit()) setLoadingOlder(false); }
    };

    const fetchMessages = async (chatId) => {
        const isLatest = messagesRequest.next();
        setHasOlder(false);
        setLoadingOlder(false);
        prependHeightRef.current = null;
        if (typeof chatId === 'string' && chatId.startsWith('new-')) {
            setMessages([]);
            setLoadingMessages(false);
            return;
        }
        setLoadingMessages(true);
        setMessages([]);
        try {
            const res = await axios.get(`${API_BASE}/api/whatsapp/chat/conversations/${chatId}/messages`, { params: { sinceDays: 30, limit: 100 } });
            if (!isLatest()) return;
            setMessages(res.data);
            setHasOlder(res.headers['x-has-more'] === 'true');
            const conv = conversationsRef.current.find(c => c.id === chatId);
            if (conv?.unreadCount > 0) {
                await axios.post(`${API_BASE}/api/whatsapp/chat/conversations/${chatId}/read`, {});
                setConversations(prev => prev.map(c => c.id === chatId ? { ...c, unreadCount: 0 } : c));
                window.dispatchEvent(new Event('whatsapp_unread_update'));
            }
        } catch (err) { console.error('Failed to fetch messages:', err); }
        finally { if (isLatest()) setLoadingMessages(false); }
    };

    const fetchQuickReplies = async () => {
        try {
            const res = await axios.get(`${API_BASE}/api/whatsapp/chat/quick-replies`);
            setQuickReplies(res.data);
        } catch (err) { console.error('Failed to fetch quick replies:', err); }
    };

    const fetchTemplates = async () => {
        setTemplatesLoading(true);
        try {
            const [tmplRes, billingRes] = await Promise.all([
                axios.get(`${API_BASE}/api/templates`),
                axios.get(`${API_BASE}/api/billing`)
            ]);
            // Sort oldest first (same as Templates.jsx) so first N = plan-active
            const sorted = [...tmplRes.data]
                .filter(t => t.status === 'APPROVED')
                .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
            setTemplates(sorted);
            setTemplateLimit(billingRes.data?.usage?.templateLimit ?? -1);
        } catch (err) { console.error('Failed to fetch templates:', err); }
        finally { setTemplatesLoading(false); }
    };

    const openTemplateModal = () => {
        if (!isConfigured) {
            showToast('Your WhatsApp account is disconnected. Please reconnect it to send templates.', 'error');
            return;
        }
        setShowTemplateModal(true);
        setTemplateStep(1);
        setSelectedTemplate(null);
        setTemplateVariables({});
        setCardParams({});
        setCardUploading({});
        setTemplateSearch('');
        fetchTemplates();
    };

    // Upload card header image/video to Meta via backend (same as FlowConfigurator)
    const handleCardMediaUpload = async (cardIdx, file) => {
        if (!file) return;
        // Show local blob preview immediately
        const blobUrl = URL.createObjectURL(file);
        setCardParams(prev => ({
            ...prev,
            [`card_${cardIdx}_previewUrl`]: blobUrl,
            [`card_${cardIdx}_fileName`]: file.name,
        }));
        setCardUploading(prev => ({ ...prev, [cardIdx]: true }));
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await axios.post(`${API_BASE}/api/templates/upload-message-media`, fd, {
                headers: {
                    'Content-Type': 'multipart/form-data'
                }
            });
            setCardParams(prev => ({
                ...prev,
                [`card_${cardIdx}_headerMediaId`]: res.data.mediaId,
                [`card_${cardIdx}_headerLocalUrl`]: res.data.localUrl,
            }));
        } catch (err) {
            console.error('Card media upload failed:', err);
        } finally {
            setCardUploading(prev => ({ ...prev, [cardIdx]: false }));
        }
    };

    const handleSendTemplate = async () => {
        if (!selectedTemplate || !selectedChat || sendingTemplate) return;
        setSendingTemplate(true);
        try {
            const isCarousel = selectedTemplate.archetype === 'carousel';
            let components = [];

            if (isCarousel && Array.isArray(selectedTemplate.cards)) {
                // Main body vars (rare)
                const mainVarMatches = (selectedTemplate.content || '').match(/\{\{([^}]+)\}\}/g) || [];
                const mainVarNums = [...new Set(mainVarMatches.map(v => v.replace(/[{}]/g, '')))].sort();
                if (mainVarNums.length > 0) {
                    components.push({
                        type: 'body',
                        parameters: mainVarNums.map(n => ({ type: 'text', text: templateVariables[`body_${n}`] || '' }))
                    });
                }

                // Per-card components — must use card_index field
                const carouselCards = selectedTemplate.cards.map((card, cardIdx) => {
                    const cardComps = [];

                    // Header media
                    const mediaId = cardParams[`card_${cardIdx}_headerMediaId`];
                    if (card.headerType && card.headerType !== 'NONE' && mediaId) {
                        const mediaType = card.headerType.toLowerCase();
                        cardComps.push({
                            type: 'header',
                            parameters: [{ type: mediaType, [mediaType]: { id: mediaId } }]
                        });
                    }

                    // Body variables
                    const cardVarMatches = (card.content || '').match(/\{\{([^}]+)\}\}/g) || [];
                    const cardVarNums = [...new Set(cardVarMatches.map(v => v.replace(/[{}]/g, '')))].sort();
                    if (cardVarNums.length > 0) {
                        cardComps.push({
                            type: 'body',
                            parameters: cardVarNums.map(n => ({ type: 'text', text: templateVariables[`card_${cardIdx}_var_${n}`] || '' }))
                        });
                    }

                    // Buttons (URL override / quick_reply payload)
                    if (card.buttons && card.buttons.length > 0) {
                        card.buttons.forEach((btn, btnIdx) => {
                            if (btn.type === 'URL') {
                                const overrideUrl = cardParams[`card_${cardIdx}_btn_${btnIdx}_url`];
                                const btnComp = { type: 'button', sub_type: 'url', index: String(btnIdx) };
                                if (overrideUrl) btnComp.parameters = [{ type: 'text', text: overrideUrl }];
                                cardComps.push(btnComp);
                            } else if (btn.type === 'QUICK_REPLY') {
                                cardComps.push({
                                    type: 'button', sub_type: 'quick_reply',
                                    index: String(btnIdx),
                                    parameters: [{ type: 'payload', payload: btn.text || 'reply' }]
                                });
                            }
                        });
                    }

                    return { card_index: cardIdx, components: cardComps };
                });

                components.push({ type: 'carousel', cards: carouselCards });

            } else {
                // Standard template

                // 1. Header component (IMAGE / VIDEO / DOCUMENT) — if template has a media header
                const stdHeaderType = selectedTemplate.headerType?.toUpperCase();
                if (stdHeaderType && stdHeaderType !== 'NONE' && stdHeaderType !== 'TEXT') {
                    const mediaId = cardParams['std_headerMediaId'];
                    if (mediaId) {
                        const mediaType = stdHeaderType.toLowerCase(); // image | video | document
                        components.push({
                            type: 'header',
                            parameters: [{ type: mediaType, [mediaType]: { id: mediaId } }]
                        });
                    }
                }

                // 2. Body variables
                const mainVarMatches = (selectedTemplate.content || '').match(/\{\{([^}]+)\}\}/g) || [];
                const uniqueVarNums = [...new Set(mainVarMatches.map(v => v.replace(/[{}]/g, '')))].sort();
                if (uniqueVarNums.length > 0) {
                    components.push({
                        type: 'body',
                        parameters: uniqueVarNums.map(n => ({ type: 'text', text: templateVariables[n] || '' }))
                    });
                }

                // 3. Button components for standard templates
                // URL buttons with {{1}} dynamic suffix need a button component with the suffix value.
                // QUICK_REPLY buttons always need a button component with payload.
                // PHONE_NUMBER buttons never need a component.
                const stdButtons = Array.isArray(selectedTemplate.buttons) ? selectedTemplate.buttons : [];
                stdButtons.forEach((btn, btnIdx) => {
                    if (btn.type === 'URL') {
                        const hasVar = /\{\{\d+\}\}/.test(btn.url || '');
                        if (hasVar) {
                            const suffix = templateVariables[`std_btn_${btnIdx}_url`] || '';
                            components.push({
                                type: 'button',
                                sub_type: 'url',
                                index: String(btnIdx),
                                parameters: [{ type: 'text', text: suffix }]
                            });
                        }
                    } else if (btn.type === 'QUICK_REPLY') {
                        components.push({
                            type: 'button',
                            sub_type: 'quick_reply',
                            index: String(btnIdx),
                            parameters: [{ type: 'payload', payload: btn.text || `reply_${btnIdx}` }]
                        });
                    }
                    // PHONE_NUMBER: no component needed
                });
            }

            // Build request payload — pass phoneNumber+contactName so the backend can
            // auto-create the conversation when it is a placeholder (id starts with 'new-')
            const isPlaceholder = typeof selectedChat.id === 'string' && selectedChat.id.startsWith('new-');

            // Build localUrls so the server can persist media URLs in templateData for inbox display
            const localUrls = {};
            if (cardParams['std_headerLocalUrl']) localUrls.std_headerLocalUrl = cardParams['std_headerLocalUrl'];
            if (isCarousel && Array.isArray(selectedTemplate.cards)) {
                selectedTemplate.cards.forEach((_, cardIdx) => {
                    const lUrl = cardParams[`card_${cardIdx}_headerLocalUrl`];
                    if (lUrl) localUrls[`card_${cardIdx}_headerLocalUrl`] = lUrl;
                });
            }

            const resp = await axios.post(`${API_BASE}/api/whatsapp/chat/send/template`, {

                conversationId: selectedChat.id,
                templateId: selectedTemplate.id,
                templateName: selectedTemplate.name,
                languageCode: selectedTemplate.language || 'en_US',
                components,
                localUrls,
                // Only needed for placeholder conversations:

                ...(isPlaceholder && {
                    phoneNumber: selectedChat.phoneNumber,
                    contactName: selectedChat.contactName
                })
            });

            setShowTemplateModal(false);
            if (resp.data?.failed) notifyIfFailed({ status: 'failed', errorMessage: resp.data.error });

            // After a placeholder conversation was auto-created, the backend returns the real
            // conversationId. Update selectedChat so all follow-up calls use the real UUID.
            const realConvId = resp.data?.conversationId || selectedChat.id;
            if (isPlaceholder && realConvId !== selectedChat.id) {
                setSelectedChat(prev => ({ ...prev, id: realConvId }));
                setConversations(prev =>
                    prev.map(c => c.id === selectedChat.id ? { ...c, id: realConvId } : c)
                );
            }

            fetchMessages(realConvId);
            fetchConversations();
        } catch (err) {
            console.error('Failed to send template:', err);
            const errData = err.response?.data;
            if (errData?.code === 'LIMIT_REACHED') {
                const msg = `Monthly limit reached (${errData.sentThisMonth}/${errData.monthlyLimit} messages). Please upgrade your plan.`;
                showToast({ type: 'error', title: 'Limit Reached', message: msg });
                alert(`🚫 ${msg}`);
            } else {
                alert(errData?.error || 'Failed to send template');
            }
        } finally { setSendingTemplate(false); }
    };

    const handleHeaderToggleGroup = async (groupName) => {
        if (!groupName || !selectedChat) return;

        const currentGroupNames = headerGroups.map(g => typeof g === 'object' ? g.name : g);
        const exists = currentGroupNames.includes(groupName);
        const newGroups = exists ? currentGroupNames.filter(g => g !== groupName) : [...currentGroupNames, groupName];

        setHeaderGroups(newGroups); // Optimistic update
        setSelectedChat(prev => ({ ...prev, headerGroups: newGroups, tags: newGroups }));
        setConversations(prev => prev.map(c => c.id === selectedChat.id ? { ...c, headerGroups: newGroups, tags: newGroups } : c));

        let targetId = headerContactId;
        try {
            const res = await axios.post(`${API_BASE}/api/whatsapp/chat/conversations/${selectedChat.id}/contact/groups`, {
                tags: newGroups
            });

            if (res.data.id) {
                setHeaderContactId(res.data.id);
            }
        } catch (err) {
            console.error('Failed to update groups:', err);
        }
    };

    const handleBotToggle = async (newStatus) => {
        if (!selectedChat) return;
        try {
            const res = await axios.patch(`${API_BASE}/api/whatsapp/chat/conversations/${selectedChat.id}/bot-status`, { botStatus: newStatus });
            
            // Only update local state if successful (socket might also update it)
            setSelectedChat(prev => ({ ...prev, botStatus: res.data.botStatus }));
            setConversations(prev => prev.map(c => c.id === selectedChat.id ? { ...c, botStatus: res.data.botStatus } : c));
            conversationsRef.current = conversationsRef.current.map(c => c.id === selectedChat.id ? { ...c, botStatus: res.data.botStatus } : c);
            
            showToast({ type: 'success', title: newStatus === 'paused' ? '👨‍💻 Manual Override' : '🤖 Bot Activated', message: newStatus === 'paused' ? 'You have taken over this conversation.' : 'AI/Flow Bot has resumed handling this conversation.' });
        } catch (err) {
            toast.error(err.response?.data?.error || 'Failed to toggle bot status');
        }
    };

    // === AI Handlers ===
    const handleAiDraftReq = async () => {
        if (!selectedChat) return;
        setIsAiDrafting(true);
        setShowAiDraftModal(false);
        try {
            const res = await axios.post(`${API_BASE}/api/whatsapp/chat/ai-draft`, { conversationId: selectedChat.id });
            if (res.data.draft) {
                setInputText(res.data.draft);
                showToast({ type: 'success', title: '✨ AI Reply Drafted', message: `Reply ready! ${res.data.tokensDeducted} AI tokens used.` });
                if (inputRef.current) {
                    inputRef.current.classList.add('ring-2', 'ring-indigo-500', 'shadow-[0_0_15px_rgba(99,102,241,0.5)]');
                    setTimeout(() => {
                        if (inputRef.current) {
                            inputRef.current.classList.remove('ring-2', 'ring-indigo-500', 'shadow-[0_0_15px_rgba(99,102,241,0.5)]');
                        }
                    }, 2000);
                }
            }
        } catch (err) {
            console.error('AI Draft Error', err);
            toast.error(err.response?.data?.error || 'AI Drafter failed.');
        } finally {
            setIsAiDrafting(false);
        }
    };

    const handleAiEnhanceMsg = async () => {
        const text = inputText.trim();
        if (!text) return;
        setIsAiEnhancing(true);
        try {
            const res = await axios.post(`${API_BASE}/api/whatsapp/chat/ai-enhance`, { text });
            if (res.data.enhancedText) {
                setInputText(res.data.enhancedText);
                showToast({ type: 'success', title: '✨ Message Enhanced', message: `Text optimized! ${res.data.tokensDeducted} AI tokens used.` });
                if (inputRef.current) {
                    inputRef.current.classList.add('ring-2', 'ring-indigo-500', 'shadow-[0_0_15px_rgba(99,102,241,0.5)]');
                    setTimeout(() => {
                        if (inputRef.current) {
                            inputRef.current.classList.remove('ring-2', 'ring-indigo-500', 'shadow-[0_0_15px_rgba(99,102,241,0.5)]');
                        }
                    }, 2000);
                }
            }
        } catch (err) {
            console.error('AI Enhance Error', err);
            toast.error(err.response?.data?.error || 'AI Enhancer failed.');
        } finally {
            setIsAiEnhancing(false);
        }
    };

    // ── Sending ──────────────────────────────────────────────────────────
    const handleSend = async (e) => {
        e?.preventDefault();
        const text = inputText.trim();
        if (!text || !selectedChat || sending) return;
        setSendError(''); setSending(true);

        // Build body with quoted reply prefix if replying
        const body = replyTo
            ? `> ${replyTo.body?.slice(0, 60)}${replyTo.body?.length > 60 ? '...' : ''}\n\n${text}`
            : text;

        try {
            const res = await axios.post(`${API_BASE}/api/whatsapp/chat/send/text`, {
                conversationId: selectedChat.id, body
            });

            setInputText('');
            setReplyTo(null);
            setShowEmojiPicker(false);
            setShowQuickReplies(false);
            setMessages(prev => [...prev, res.data]);
            notifyIfFailed(res.data);
            fetchConversations();
        } catch (err) {
            const errData = err.response?.data;
            if (errData?.code === 'LIMIT_REACHED') {
                const msg = `Monthly limit reached (${errData.sentThisMonth}/${errData.monthlyLimit} messages). Please upgrade your plan.`;
                setSendError(`🚫 ${msg}`);
                showToast({ type: 'error', title: 'Limit Reached', message: msg });
            } else if (err.response?.status === 403 && errData?.error?.includes('assigned to you')) {
                setShowAccessDeniedModal(true);
            } else {
                setSendError(errData?.error || 'Failed to send message');
            }
        } finally { setSending(false); }
    };

    // ── Input handling (/ for quick replies, emoji) ──────────────────────────────────────────────────────────
    const handleInputChange = (e) => {
        const val = e.target.value;
        setInputText(val);
        setSendError('');

        if (val.startsWith('/')) {
            setShowQuickReplies(true);
            setQuickReplyQuery(val.slice(1));
        } else {
            setShowQuickReplies(false);
            setQuickReplyQuery('');
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
        if (e.key === 'Escape') { setReplyTo(null); setShowEmojiPicker(false); setShowQuickReplies(false); }
    };

    const handleMediaPickerSelect = async (files) => {
        const file = Array.isArray(files) ? files[0] : files;
        if (!file || !selectedChat) return;

        setShowMediaPicker(false);

        // determine type based on mimeType
        let mediaType = 'document';
        if (file.mimeType.startsWith('image/')) mediaType = 'image';
        else if (file.mimeType.startsWith('video/')) mediaType = 'video';
        else if (file.mimeType.startsWith('audio/')) mediaType = 'audio';

        // Check Meta size limits
        const sizeMB = file.sizeBytes / (1024 * 1024);
        if (mediaType === 'image' && sizeMB > 5) {
            showToast({ type: 'error', title: 'File too large', message: 'Images must be under 5MB for WhatsApp.' });
            return;
        }
        if ((mediaType === 'video' || mediaType === 'audio') && sizeMB > 16) {
            showToast({ type: 'error', title: 'File too large', message: 'Video/Audio must be under 16MB for WhatsApp.' });
            return;
        }
        if (mediaType === 'document' && sizeMB > 100) {
            showToast({ type: 'error', title: 'File too large', message: 'Documents must be under 100MB for WhatsApp.' });
            return;
        }

        file.mediaType = mediaType;
        setStagedMedia(file);
        setMediaCaption('');
    };

    const confirmSendMedia = async () => {
        if (!stagedMedia || !selectedChat) return;
        setUploadingMedia(true);
        setSendError('');
        
        const fileToUpload = stagedMedia;
        const captionToSend = mediaCaption;
        
        setStagedMedia(null);
        setMediaCaption('');

        try {
            const res = await axios.post(`${API_BASE}/api/whatsapp/chat/send/media`, {
                conversationId: selectedChat.id,
                mediaUrl: fileToUpload.url,
                mediaType: fileToUpload.mediaType,
                caption: captionToSend
            });
            setMessages(prev => [...prev, res.data]);
            notifyIfFailed(res.data);
            fetchConversations();
        } catch (err) {
            const errData = err.response?.data;
            if (errData?.code === 'LIMIT_REACHED') {
                const msg = `Monthly limit reached (${errData.sentThisMonth}/${errData.monthlyLimit} messages). Please upgrade your plan.`;
                setSendError(`🚫 ${msg}`);
                showToast({ type: 'error', title: 'Limit Reached', message: msg });
            } else {
                setSendError(errData?.error || 'Failed to send media');
                showToast({ type: 'error', title: 'Upload Failed', message: errData?.error || 'Failed to send media via WhatsApp.' });
            }
        } finally {
            setUploadingMedia(false);
        }
    };

    // ── Helpers ──────────────────────────────────────────────────────────
    const isWindowOpen = (chat) => {
        if (!chat?.lastInboundMessageAt) return false;
        const lastInbound = new Date(chat.lastInboundMessageAt).getTime();
        const now = Date.now();
        const diffHours = (now - lastInbound) / (1000 * 60 * 60);
        return diffHours < 24;
    };

    const formatTime = (dateStr) => {
        if (!dateStr) return '';
        return formatSmart(dateStr);
    };

    // ── Filtered conversation list ──────────────────────────────────────────────────────────
    const filteredConversations = conversations;

    // ── Message date grouping ──────────────────────────────────────────────────────────
    const getDateLabel = (dateStr) => {
        const key = dateKey(dateStr);
        if (key === dateKey(new Date())) return 'Today';
        if (key === dateKey(Date.now() - 86400000)) return 'Yesterday';
        return formatDate(dateStr);
    };

    const messagesWithDateSeparators = messages.reduce((acc, msg, i) => {
        const prev = messages[i - 1];
        const label = getDateLabel(msg.timestamp);
        const prevLabel = prev ? getDateLabel(prev.timestamp) : null;
        if (label !== prevLabel) acc.push({ type: 'date', label });
        acc.push(msg);
        return acc;
    }, []);

    // ── Status tick ──────────────────────────────────────────────────────────
    const StatusTick = ({ status }) => {
        if (status === 'failed') return <AlertCircle className="w-3.5 h-3.5 text-red-500" aria-label="Not delivered" />;
        if (status === 'read') return <CheckCheck className="w-3.5 h-3.5 text-blue-400" />;
        if (status === 'delivered') return <CheckCheck className="w-3.5 h-3.5 text-slate-400" />;
        if (status === 'sent') return <Check className="w-3.5 h-3.5 text-slate-400" />;
        return <Clock className="w-3 h-3 text-slate-400" />;
    };

    // ── Message alerts: actions (must run inside clicks — browsers require a user gesture) ──
    const turnOnAlerts = async () => {
        setNotificationsEnabled(true);
        const { permission, soundOk } = await enableAlerts();
        if (permission === 'granted') {
            showToast({ type: 'success', title: 'Alerts on', message: soundOk ? "You'll hear a sound and see a pop-up for new messages." : 'Pop-ups are on. Sound starts after you click anywhere on the page.' });
        } else if (permission === 'denied') {
            showToast({ type: 'warning', title: 'Desktop alerts are blocked', message: `${BLOCKED_STEPS} Sound alerts are on.`, duration: 8000 });
        } else if (permission === 'unsupported') {
            showToast({ type: 'success', title: 'Sound alerts on', message: "This browser doesn't support desktop pop-ups." });
        } else {
            showToast({ type: 'info', title: 'Desktop alerts not allowed', message: "You'll still hear a sound. Click the bell anytime to allow pop-ups." });
        }
    };

    const turnOffAlerts = () => {
        setNotificationsEnabled(false);
        setShowAlertsPanel(false);
        showToast({ type: 'info', title: 'Alerts off', message: 'No sound or pop-ups for new messages.' });
    };

    const handleBellClick = () => {
        if (!notificationsEnabled) return turnOnAlerts();
        if (alertsNeedAttention) return setShowAlertsPanel(p => !p);
        turnOffAlerts();
    };

    const dismissAlertsBanner = () => {
        setAlertsBannerDismissed(true);
        try { localStorage.setItem(ALERTS_BANNER_KEY, String(Date.now())); } catch { /* storage blocked */ }
    };

    // Close the alerts panel on outside click / Escape
    useEffect(() => {
        if (!showAlertsPanel) return;
        const onDown = (e) => { if (alertsPanelRef.current && !alertsPanelRef.current.contains(e.target)) setShowAlertsPanel(false); };
        const onKey = (e) => { if (e.key === 'Escape') setShowAlertsPanel(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
    }, [showAlertsPanel]);

    // Tell the user right away when a send comes back failed (e.g. recipient is a WhatsApp API number)
    const notifyIfFailed = (msg) => {
        if (msg?.status !== 'failed') return;
        showToast({ type: 'error', title: 'Message not sent', message: msg.errorMessage || 'WhatsApp could not deliver this message.' });
    };

    // ── Quick Reply Creation ──────────────────────────────────────────────────────────
    const handleCreateQuickReply = async (e) => {
        e.preventDefault();
        if (!newQuickReply.shortcut || !newQuickReply.message) return;
        try {
            const res = await axios.post(`${API_BASE}/api/whatsapp/chat/quick-replies`, newQuickReply);
            setQuickReplies(prev => [...prev, res.data]);
            setShowCreateQuickReply(false);
            setNewQuickReply({ shortcut: '', message: '' });
            // re-open the quick replies dropdown if they were typing
            if (inputText.startsWith('/')) {
                fetchQuickReplies();
                setShowQuickReplies(true);
            }
        } catch (err) {
            console.error("Failed to create quick reply", err);
            alert(err.response?.data?.error || 'Failed to create quick reply');
        }
    };

    // ── Total unread ──────────────────────────────────────────────────────────
    const totalUnread = conversations.reduce((s, c) => s + (c.unreadCount || 0), 0);

    return (
        <div className="flex flex-col h-full bg-white dark:bg-background-dark overflow-hidden cursor-pointer"
            onClick={() => { setShowEmojiPicker(false); }}>
            <TopHeader title="Live Chat" subtitle="Manage your WhatsApp conversations." />
            <div className="flex-1 flex overflow-hidden relative">
                {/* ═══ LEFT SIDEBAR ═══ */}
                <div className={`w-full md:w-[360px] max-w-full border-r border-slate-200 dark:border-white/5 flex flex-col bg-white dark:bg-[#111b21] shrink-0 transition-all duration-300 ${selectedChat ? 'hidden md:flex' : 'flex'}`}>

                {/* Sidebar Header */}
                <div className="px-4 py-3 bg-slate-50 dark:bg-[#202c33] flex justify-between items-center border-b border-slate-100 dark:border-white/5 shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="size-9 rounded-full bg-gradient-to-br from-indigo-400 to-purple-500 flex items-center justify-center text-white font-bold text-sm shadow">
                            {user?.name?.[0]}
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">{user?.name}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                                <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">{conversations.length} Chat{conversations.length !== 1 ? 's' : ''}</p>
                                {totalUnread > 0 && (
                                    <>
                                        <span className="text-slate-300 dark:text-white/10 text-[10px]">•</span>
                                        <p className="text-[10px] font-bold text-green-600 dark:text-green-400 uppercase tracking-wider">{totalUnread} Unread</p>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="relative" ref={alertsPanelRef}>
                        <button
                            onClick={handleBellClick}
                            className={`relative p-2 rounded-full transition-colors ${!notificationsEnabled ? 'text-slate-400 dark:text-slate-500' : alertsNeedAttention ? 'text-amber-500' : 'text-green-500'} hover:bg-slate-100 dark:hover:bg-white/5`}
                            title={bellTitle}
                            aria-label={bellTitle}
                            {...(alertsNeedAttention ? { 'aria-expanded': showAlertsPanel, 'aria-haspopup': 'dialog' } : {})}
                        >
                            {notificationsEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                            {alertsNeedAttention && (
                                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-[#111b21]" />
                            )}
                        </button>

                        {showAlertsPanel && (
                            <div role="dialog" aria-label="Message alerts" className="absolute right-0 top-full mt-2 w-72 z-50 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1f2c33] shadow-xl p-4 text-left">
                                <p className="text-sm font-bold text-slate-900 dark:text-white">Message alerts</p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">For new customer messages, on any page of OneDash.</p>

                                {/* Desktop pop-ups */}
                                <div className="flex items-start gap-2.5 py-2.5 border-t border-slate-100 dark:border-white/5">
                                    {desktopAlertsOk
                                        ? <Check className="w-4 h-4 mt-0.5 shrink-0 text-green-500" />
                                        : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />}
                                    <div className="flex-1 min-w-0">
                                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">Desktop pop-ups</p>
                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                            {notificationPermission === 'granted' ? 'Allowed'
                                                : notificationPermission === 'denied' ? 'Blocked by your browser'
                                                : notificationPermission === 'unsupported' ? 'Not supported in this browser'
                                                : 'Not allowed yet'}
                                        </p>
                                        {notificationPermission === 'denied' && (
                                            <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300 mt-1">{BLOCKED_STEPS}</p>
                                        )}
                                    </div>
                                    {notificationPermission === 'default' && (
                                        <button onClick={turnOnAlerts} className="shrink-0 px-2.5 py-1 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-semibold">Allow</button>
                                    )}
                                </div>

                                {/* Sound */}
                                <div className="flex items-start gap-2.5 py-2.5 border-t border-slate-100 dark:border-white/5">
                                    {soundUnlocked
                                        ? <Check className="w-4 h-4 mt-0.5 shrink-0 text-green-500" />
                                        : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />}
                                    <div className="flex-1 min-w-0">
                                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">Sound</p>
                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                            {soundUnlocked ? 'On' : 'Starts after you click anywhere on the page'}
                                        </p>
                                    </div>
                                    <button onClick={testSound} className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold">Test sound</button>
                                </div>

                                <button onClick={turnOffAlerts} className="mt-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white">
                                    Turn alerts off
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* One-time banner: desktop alerts not allowed yet */}
                {showAlertsBanner && (
                    <div className="mx-2 mt-2 flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 shrink-0">
                        <Bell className="w-4 h-4 shrink-0" />
                        <span className="flex-1">Don't miss customer messages. Turn on desktop alerts.</span>
                        <button onClick={turnOnAlerts} className="shrink-0 font-bold hover:underline">Turn on</button>
                        <button onClick={dismissAlertsBanner} aria-label="Dismiss" className="shrink-0 p-0.5 rounded hover:bg-amber-100 dark:hover:bg-amber-900/40">
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                )}

                {/* Search */}
                <div className="p-2 bg-white dark:bg-[#111b21] shrink-0">
                    <div className="bg-slate-100 dark:bg-[#202c33] rounded-xl flex items-center px-3 py-2 gap-2">
                        <Search className="w-4 h-4 text-slate-400 shrink-0" />
                        <input
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="Search or start new chat"
                            className="bg-transparent border-none focus:ring-0 text-sm w-full text-slate-900 dark:text-white placeholder-slate-400 outline-none"
                        />
                        {searchQuery && (
                            <button onClick={() => setSearchQuery('')} className="text-slate-400 hover:text-slate-600">
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                </div>

                {/* Filter Tabs */}
                <div className="flex px-2 pb-2 gap-1 shrink-0">
                    {[{ id: 'all', label: 'All' }, { id: 'unread', label: 'Unread' }, { id: 'mine', label: 'Mine' }].map(f => (
                        <button
                            key={f.id}
                            onClick={() => setActiveFilter(f.id)}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-all ${activeFilter === f.id
                                ? 'bg-green-500 text-white shadow-sm'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
                                }`}
                        >
                            {f.label}
                            {f.id === 'unread' && totalUnread > 0 && (
                                <span className="ml-1 bg-white/25 px-1 rounded-full">{totalUnread}</span>
                            )}
                            {f.id === 'mine' && mineCount > 0 && (
                                <span className="ml-1 bg-white/25 px-1 rounded-full">{mineCount}</span>
                            )}
                        </button>
                    ))}
                </div>

                {/* Conversation List */}
                <div className="flex-1 overflow-y-auto">
                    {loading ? (
                        // Skeleton loaders
                        (Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} className="flex items-center gap-3 p-3 animate-pulse">
                                <div className="size-12 rounded-full bg-slate-200 dark:bg-white/10 shrink-0" />
                                <div className="flex-1 space-y-2">
                                    <div className="h-3 bg-slate-200 dark:bg-white/10 rounded w-3/4" />
                                    <div className="h-2.5 bg-slate-100 dark:bg-white/5 rounded w-1/2" />
                                </div>
                            </div>
                        )))
                    ) : filteredConversations.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full p-4 md:p-6 text-center">
                            <MessageSquare className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-3" />
                            <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">
                                {searchQuery ? 'No results found' : 'No conversations yet'}
                            </p>
                            <p className="text-slate-400 dark:text-slate-500 text-xs mt-1">
                                {!searchQuery && 'All communications have been read'}
                            </p>
                        </div>
                    ) : (
                        filteredConversations.map(chat => {
                            const isActive = selectedChat?.id === chat.id;
                            const initials = realName(chat.contactName)?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || chat.phoneNumber?.slice(-2);
                            return (
                                <div
                                    key={chat.id}
                                    onClick={() => {
                                        if (isActive) {
                                            setShowContactPanel(p => !p);
                                        } else {
                                            setSelectedChat(chat);
                                            setShowContactPanel(false);
                                            setReplyTo(null);
                                        }
                                    }}
                                    className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors relative ${isActive
                                        ? 'bg-slate-100 dark:bg-[#2a3942]'
                                        : 'hover:bg-slate-50 dark:hover:bg-[#1a2328]'
                                        } cursor-pointer`}
                                >
                                    {/* Active indicator */}
                                    {isActive && <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-green-500 rounded-r-full" />}
                                    {/* Avatar with assignee badge */}
                                    <div className="relative shrink-0">
                                        <div className="size-12 rounded-full flex items-center justify-center text-white font-bold text-sm shadow-sm"
                                            style={{ background: `hsl(${(chat.phoneNumber?.charCodeAt(5) || 0) * 37 % 360}, 60%, 55%)` }}>
                                            {initials}
                                        </div>
                                        {chat.assignedToName && (
                                            <div
                                                title={`Assigned to ${chat.assignedToName}`}
                                                className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-indigo-600 border-2 border-white dark:border-[#111b21] flex items-center justify-center text-white text-[8px] font-bold shadow"
                                            >
                                                {chat.assignedToName.slice(0, 1).toUpperCase()}
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex justify-between items-baseline">
                                            <h3 className={`text-sm truncate ${chat.unreadCount > 0 ? 'font-bold text-slate-900 dark:text-white' : 'font-medium text-slate-800 dark:text-slate-200'}`}>
                                                {renderName(chat.contactName, chat.phoneNumber)}
                                            </h3>
                                            <span className={`text-[10px] shrink-0 ml-1 ${chat.unreadCount > 0 ? 'text-green-600 dark:text-green-400 font-medium' : 'text-slate-400 dark:text-slate-500'}`}>
                                                {formatTime(chat.lastMessageAt)}
                                            </span>
                                        </div>
                                        <div className="flex justify-between items-center mt-0.5">
                                            <p className={`text-xs truncate max-w-[200px] ${chat.unreadCount > 0 ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'}`}>
                                                {chat.lastMessage}
                                            </p>
                                            <div className="flex items-center gap-1 shrink-0 ml-1">
                                                {/* Label dots */}
                                                <div className="flex items-center gap-0.5 mr-1">
                                                    {chat.labels?.slice(0, 4).map(l => (
                                                        <span key={l.id || l.label} className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm" style={{ backgroundColor: l.color }} title={l.name || l.label} />
                                                    ))}
                                                    {chat.labels?.length > 4 && (
                                                        <span className="text-[9px] font-bold text-slate-400 ml-0.5">+{chat.labels.length - 4}</span>
                                                    )}
                                                </div>
                                                {chat.unreadCount > 0 && (
                                                    <span className="bg-green-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full min-w-[1.1rem] max-w-full text-center">
                                                        {chat.unreadCount}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {/* ═══ CHAT WINDOW ═══ */}
            {selectedChat ? (
                <div className="flex-1 flex overflow-hidden">
                    <div className="flex-1 flex flex-col bg-[#efeae2] dark:bg-[#0b141a] relative min-w-0">
                        {/* WhatsApp background pattern */}
                        <div className="absolute inset-0 opacity-30 dark:opacity-5 pointer-events-none"
                            style={{ backgroundImage: 'url("https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png")' }} />

                        {/* Chat Header */}
                        <div className="px-4 py-3 bg-slate-100 dark:bg-[#202c33] flex justify-between items-center border-b border-slate-200 dark:border-white/5 shrink-0 z-20">
                            <div className="flex items-center gap-1 sm:gap-2">
                                {/* Mobile Back Button */}
                                <button
                                    onClick={() => { setSelectedChat(null); setShowContactPanel(false); }}
                                    className="md:hidden p-1.5 -ml-2 rounded-full text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                                    aria-label="Back to chats"
                                >
                                    <ChevronLeft className="w-6 h-6" />
                                </button>
                                
                                <button
                                    onClick={() => setShowContactPanel(p => !p)}
                                    className="flex items-center gap-2 sm:gap-3 hover:opacity-80 transition-opacity"
                                >
                                <div className="size-10 rounded-full flex items-center justify-center text-white font-bold text-sm shadow-sm"
                                    style={{ background: `hsl(${(selectedChat.phoneNumber?.charCodeAt(5) || 0) * 37 % 360}, 60%, 55%)` }}>
                                    {realName(selectedChat.contactName)?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || selectedChat.phoneNumber?.slice(-2) || '?'}
                                </div>
                                <div className="text-left">
                                    <div className="flex items-center gap-2">
                                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                                            {renderName(selectedChat.contactName, selectedChat.phoneNumber)}
                                        </h2>
                                        {/* Label indicators */}
                                        {selectedChat.labels && selectedChat.labels.length > 0 && (
                                            <div className="flex gap-1 overflow-hidden relative" style={{ maxWidth: '240px' }}>
                                                <div className={`flex gap-1 shrink-0 ${selectedChat.labels.length > 3 ? 'animate-marquee' : ''}`}>
                                                    {selectedChat.labels.map((lbl, idx) => (
                                                        <span key={idx} className="px-2 py-0.5 rounded-md bg-opacity-90 text-[10px] font-bold text-white shadow-sm flex items-center whitespace-nowrap shrink-0" style={{ backgroundColor: lbl.color }}>
                                                            <Tag className="w-3 h-3 mr-1 shrink-0" />
                                                            {lbl.name || lbl.label}
                                                        </span>
                                                    ))}
                                                    {/* Duplicate for seamless marquee if > 3 */}
                                                    {selectedChat.labels.length > 3 && selectedChat.labels.map((lbl, idx) => (
                                                        <span key={`dup-${idx}`} className="px-2 py-0.5 rounded-md bg-opacity-90 text-[10px] font-bold text-white shadow-sm flex items-center whitespace-nowrap shrink-0" style={{ backgroundColor: lbl.color }}>
                                                            <Tag className="w-3 h-3 mr-1 shrink-0" />
                                                            {lbl.name || lbl.label}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                        {isWindowOpen(selectedChat) ? (
                                            <span className="flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 bg-green-500 rounded-full" />
                                                session active
                                            </span>
                                        ) : (
                                            <span className={isSubMember && teamPolicy.phonePrivacy === 'blurred' ? 'blur-sm select-none' : ''}>
                                                {isSubMember && teamPolicy.phonePrivacy === 'masked'
                                                    ? `****${selectedChat.phoneNumber?.slice(-4) || ''}`
                                                    : selectedChat.phoneNumber
                                                }
                                            </span>
                                        )}
                                    </p>
                                </div>
                            </button>
                            </div>
                            <div className="flex gap-1 sm:gap-2 items-center">

                                {/* Assign Agent Button + popover */}
                                {(!isSubMember || user?.teamRole === 'admin') && (
                                    <div className="relative">
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setShowAssignPopover(p => !p); }}
                                            className={`p-2 rounded-full transition-colors ${selectedChat.assignedTo
                                                ? 'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400'
                                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10'
                                                }`}
                                            title={selectedChat.assignedTo ? `Assigned to ${selectedChat.assignedToName}` : 'Assign conversation'}
                                        >
                                            <UserCheck className="w-5 h-5" />
                                        </button>
                                        {showAssignPopover && (
                                            <AssignAgentPopover
                                                conversation={selectedChat}
                                                onAssign={(assignedToId, assignedToName) => {
                                                    setSelectedChat(prev => ({ ...prev, assignedTo: assignedToId, assignedToName }));
                                                    setConversations(prev => prev.map(c =>
                                                        c.id === selectedChat.id ? { ...c, assignedTo: assignedToId, assignedToName } : c
                                                    ));
                                                }}
                                                onClose={() => setShowAssignPopover(false)}
                                            />
                                        )}
                                    </div>
                                )}

                                <button
                                    onClick={() => setShowContactPanel(p => !p)}
                                    className={`p-2 rounded-full transition-colors ${showContactPanel ? 'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10'}`}
                                >
                                    <Info className="w-5 h-5" />
                                </button>

                                {canDeleteChats && !(typeof selectedChat.id === 'string' && selectedChat.id.startsWith('new-')) && (
                                    <button
                                        onClick={() => setShowClearModal(true)}
                                        className="p-2 rounded-full transition-colors text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10"
                                        title="Clear chat"
                                        aria-label="Clear chat"
                                    >
                                        <Eraser className="w-5 h-5" />
                                    </button>
                                )}

                                {canDeleteChats && (
                                    <button
                                        onClick={() => setShowDeleteModal(true)}
                                        className="p-2 rounded-full transition-colors text-slate-500 dark:text-slate-400 hover:bg-red-100 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400"
                                        title="Delete Conversation"
                                    >
                                        <Trash2 className="w-5 h-5" />
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Top Banner if Bot is Paused and available */}
                        {hasActiveBots && selectedChat?.botStatus === 'paused' && (
                            <div className="bg-amber-100/80 dark:bg-amber-900/40 border-b border-amber-200 dark:border-amber-900 px-4 py-2 flex items-center justify-between text-xs backdrop-blur-sm shadow-sm z-10 sticky top-0 shrink-0">
                                <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 font-medium">
                                    <div className="size-2 rounded-full bg-amber-500 animate-pulse" />
                                    <span>Bot is paused. Manual messaging active.</span>
                                </div>
                                <button onClick={() => handleBotToggle('active')} className="bg-white/50 dark:bg-black/20 hover:bg-white dark:hover:bg-black/40 text-amber-900 dark:text-amber-100 px-3 py-1 rounded-md font-bold transition-colors">
                                    Re-enable Bot
                                </button>
                            </div>
                        )}

                        {/* Messages */}
                        <div
                            ref={messagesContainerRef}
                            onScroll={handleScroll}
                            className="flex-1 overflow-y-auto px-4 py-4 z-10 space-y-1"
                        >
                            {loadingMessages ? (
                                <div className="flex flex-col gap-4 animate-pulse pt-4">
                                    <div className="flex justify-start">
                                        <div className="w-48 h-12 bg-white dark:bg-[#202c33] rounded-2xl rounded-tl-sm shadow-sm" />
                                    </div>
                                    <div className="flex justify-start">
                                        <div className="w-64 h-16 bg-white dark:bg-[#202c33] rounded-2xl rounded-tl-sm shadow-sm" />
                                    </div>
                                    <div className="flex justify-end">
                                        <div className="w-56 h-12 bg-[#d9fdd3] dark:bg-[#005c4b] rounded-2xl rounded-tr-sm shadow-sm" />
                                    </div>
                                    <div className="flex justify-start">
                                        <div className="w-40 h-10 bg-white dark:bg-[#202c33] rounded-2xl rounded-tl-sm shadow-sm" />
                                    </div>
                                    <div className="flex justify-end">
                                        <div className="w-72 h-20 bg-[#d9fdd3] dark:bg-[#005c4b] rounded-2xl rounded-tr-sm shadow-sm" />
                                    </div>
                                </div>
                            ) : <>
                            {hasOlder && (
                                <div className="flex justify-center mb-2">
                                    <button
                                        type="button"
                                        onClick={loadOlderMessages}
                                        disabled={loadingOlder}
                                        className="bg-white dark:bg-[#202c33] text-slate-600 dark:text-slate-300 text-xs font-semibold px-4 py-1.5 rounded-full shadow-sm disabled:opacity-60"
                                    >
                                        {loadingOlder ? 'Loading…' : 'Load earlier messages'}
                                    </button>
                                </div>
                            )}
                            {messagesWithDateSeparators.map((item, i) => {
                                // Date separator
                                if (item.type === 'date') return (
                                    <div key={`date-${i}`} className="flex justify-center my-3">
                                        <span className="bg-white/70 dark:bg-[#202c33]/80 text-slate-500 dark:text-slate-400 text-xs px-3 py-1 rounded-full shadow-sm backdrop-blur-sm">
                                            {item.label}
                                        </span>
                                    </div>
                                );

                                // Voice call event (logged by the server): a centred system line, not a customer bubble.
                                if (item.type === 'call') {
                                    const callStatus = item.templateData?.call?.status;
                                    const bad = ['missed', 'declined', 'failed', 'rejected'].includes(callStatus);
                                    const time = item.timestamp ? new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
                                    return (
                                        <div key={item.id || i} className="flex justify-center my-1.5">
                                            <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full shadow-sm ${bad
                                                ? 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300'
                                                : 'bg-white/80 text-slate-600 dark:bg-[#202c33]/90 dark:text-slate-300'}`}>
                                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" /></svg>
                                                {item.body || 'Voice call'}
                                                {time && <span className="opacity-60">· {time}</span>}
                                            </span>
                                        </div>
                                    );
                                }

                                const isMe = item.direction === 'OUTBOUND';
                                return (
                                    <div key={item.id || i} className={`flex ${isMe ? 'justify-end' : 'justify-start'} group`}>
                                        <div className="relative max-w-[70%]">
                                            {/* Reply button on hover */}
                                            <button
                                                onClick={() => setReplyTo(item)}
                                                className={`absolute ${isMe ? '-left-8' : '-right-8'} top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 hover:text-slate-600 p-1`}
                                                title="Reply"
                                            >
                                                ↩
                                            </button>

                                            <div className={`relative rounded-2xl px-3 py-2 shadow-sm ${isMe
                                                ? 'bg-[#d9fdd3] dark:bg-[#005c4b] rounded-tr-sm'
                                                : 'bg-white dark:bg-[#202c33] rounded-tl-sm'
                                                } ${isMe && item.status === 'failed' ? 'ring-1 ring-red-300 dark:ring-red-500/50' : ''}`}>
                                                {/* Quoted reply */}
                                                {item.body?.startsWith('> ') && (
                                                    <div className="border-l-4 border-green-500 bg-black/5 dark:bg-white/5 rounded-lg px-2 py-1 mb-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-full truncate">
                                                        {item.body.split('\n\n')[0].replace('> ', '')}
                                                    </div>
                                                )}

                                                {/* Media rendering */}
                                                {item.type === 'image' && item.mediaUrl && (() => {
                                                    const src = item.mediaUrl.startsWith('/uploads') ? `${API_BASE}${item.mediaUrl}` : item.mediaUrl;
                                                    // Build lightbox item list from all image/video messages in the conversation
                                                    const openLightbox = () => {
                                                        const mediaMessages = messages.filter(m => (m.type === 'image' || m.type === 'video') && m.mediaUrl);
                                                        const lightboxList = mediaMessages.map(m => ({
                                                            url: m.mediaUrl.startsWith('/uploads') ? `${API_BASE}${m.mediaUrl}` : m.mediaUrl,
                                                            type: m.type,
                                                            caption: m.body || undefined,
                                                            senderName: m.direction === 'OUTBOUND' ? (user?.displayName || 'You') : (realName(selectedChat?.contactName) || selectedChat?.phoneNumber),
                                                            timestamp: formatDateTime(m.timestamp),
                                                        }));
                                                        const idx = mediaMessages.findIndex(m => m.id === item.id);
                                                        setLightboxItems(lightboxList);
                                                        setLightboxIndex(idx >= 0 ? idx : 0);
                                                        setShowLightbox(true);
                                                    };
                                                    return (
                                                        <div className="relative group/img mb-1 rounded-xl overflow-hidden cursor-pointer" onClick={openLightbox}>
                                                            <img src={src} alt="img" className="rounded-xl max-w-full max-h-60 object-cover w-full block" />
                                                            {/* Hover overlay */}
                                                            <div className="absolute inset-0 bg-black/0 group-hover/img:bg-black/20 transition-all flex items-center justify-center">
                                                                <div className="opacity-0 group-hover/img:opacity-100 transition-opacity bg-black/50 backdrop-blur-sm rounded-full p-2">
                                                                    <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })()}
                                                {item.type === 'video' && item.mediaUrl && (() => {
                                                    const src = item.mediaUrl.startsWith('/uploads') ? `${API_BASE}${item.mediaUrl}` : item.mediaUrl;
                                                    const openLightbox = () => {
                                                        const mediaMessages = messages.filter(m => (m.type === 'image' || m.type === 'video') && m.mediaUrl);
                                                        const lightboxList = mediaMessages.map(m => ({
                                                            url: m.mediaUrl.startsWith('/uploads') ? `${API_BASE}${m.mediaUrl}` : m.mediaUrl,
                                                            type: m.type,
                                                            caption: m.body || undefined,
                                                            senderName: m.direction === 'OUTBOUND' ? (user?.displayName || 'You') : (realName(selectedChat?.contactName) || selectedChat?.phoneNumber),
                                                            timestamp: formatDateTime(m.timestamp),
                                                        }));
                                                        const idx = mediaMessages.findIndex(m => m.id === item.id);
                                                        setLightboxItems(lightboxList);
                                                        setLightboxIndex(idx >= 0 ? idx : 0);
                                                        setShowLightbox(true);
                                                    };
                                                    return (
                                                        <div className="relative group/vid mb-1 rounded-xl overflow-hidden cursor-pointer" onClick={openLightbox}>
                                                            <video src={`${src}#t=0.001`} className="rounded-xl max-w-full max-h-60 object-cover w-full block pointer-events-none" preload="metadata" muted playsInline />
                                                            {/* Play overlay */}
                                                            <div className="absolute inset-0 bg-black/30 group-hover/vid:bg-black/50 transition-all flex items-center justify-center">
                                                                <div className="bg-black/50 backdrop-blur-sm rounded-full p-3 group-hover/vid:scale-110 transition-transform">
                                                                    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-white" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })()}
                                                {item.type === 'audio' && item.mediaUrl && (
                                                    <div className="mb-1">
                                                        <audio src={item.mediaUrl.startsWith('/uploads') ? `${API_BASE}${item.mediaUrl}` : item.mediaUrl} controls className="max-w-full h-10 w-60" />
                                                        <div className="flex justify-end mt-1">
                                                            <a
                                                                href={item.mediaUrl.startsWith('/uploads') ? `${API_BASE}${item.mediaUrl}` : item.mediaUrl}
                                                                download
                                                                className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-indigo-500 transition-colors px-1"
                                                                title="Download audio"
                                                            >
                                                                <svg xmlns="http://www.w3.org/2000/svg" className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                                                                Download
                                                            </a>
                                                        </div>
                                                    </div>
                                                )}
                                                {item.type === 'document' && item.mediaUrl && (
                                                    <a
                                                        href={item.mediaUrl.startsWith('/uploads') ? `${API_BASE}${item.mediaUrl}` : item.mediaUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="group/doc flex items-center gap-2 bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 rounded-lg px-3 py-2 mb-1 transition-colors"
                                                    >
                                                        <FileText className="w-5 h-5 text-indigo-500 shrink-0" />
                                                        <span className="text-xs text-slate-600 dark:text-slate-300 truncate flex-1">{item.body || 'Document'}</span>
                                                        <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 text-slate-400 group-hover/doc:text-indigo-500 transition-colors shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                                                    </a>
                                                )}

                                                {/* Text / Template */}
                                                {(item.type === 'template' || item.body) && item.type !== 'document' && (
                                                    <div className="text-sm text-slate-900 dark:text-white leading-relaxed whitespace-pre-wrap break-words pb-5 pr-14 pl-1 pt-1 min-w-[3rem] max-w-full">
                                                        {item.type === 'template' ? (
                                                            item.templateData ? (() => {
                                                                const comps = item.templateData.components || [];
                                                                const header = comps.find(c => c.type === 'HEADER');
                                                                const body = comps.find(c => c.type === 'BODY');
                                                                const buttons = comps.find(c => c.type === 'BUTTONS');
                                                                const carousel = comps.find(c => c.type === 'CAROUSEL');

                                                                return (
                                                                    <div className="flex flex-col" style={{ minWidth: carousel ? 260 : 200 }}>
                                                                        {/* Standard header (non-carousel) */}
                                                                        {!carousel && header?.format === 'IMAGE' && (
                                                                            <div className="w-full h-36 rounded-t-xl overflow-hidden -mx-3 -mt-2 mb-2" style={{ width: 'calc(100% + 24px)' }}>
                                                                                {header.localUrl ? (
                                                                                    <img
                                                                                        src={header.localUrl.startsWith('/uploads') ? `${API_BASE}${header.localUrl}` : header.localUrl}
                                                                                        alt="Header"
                                                                                        className="w-full h-full object-cover"
                                                                                    />
                                                                                ) : (
                                                                                    <div className="w-full h-full bg-gradient-to-br from-slate-300 to-slate-400 dark:from-slate-600 dark:to-slate-700 flex items-center justify-center">
                                                                                        <ImageIcon className="w-10 h-10 text-white/60" />
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                        {!carousel && header?.format === 'VIDEO' && (
                                                                            <div className="w-full h-36 rounded-t-xl overflow-hidden -mx-3 -mt-2 mb-2 relative" style={{ width: 'calc(100% + 24px)' }}>
                                                                                {header.localUrl ? (
                                                                                    <video
                                                                                        src={header.localUrl.startsWith('/uploads') ? `${API_BASE}${header.localUrl}` : header.localUrl}
                                                                                        className="w-full h-full object-cover"
                                                                                        muted
                                                                                        playsInline
                                                                                    />
                                                                                ) : (
                                                                                    <div className="w-full h-full bg-slate-800 dark:bg-black flex items-center justify-center">
                                                                                        <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-full flex items-center justify-center">
                                                                                            <div className="w-0 h-0 border-t-[8px] border-t-transparent border-l-[14px] border-l-white border-b-[8px] border-b-transparent ml-1" />
                                                                                        </div>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                        {!carousel && header?.format === 'DOCUMENT' && (() => {
                                                                            const docLabel = header.filename || 'Document';
                                                                            const docInner = (
                                                                                <>
                                                                                    <FileText className="w-6 h-6 text-red-400 shrink-0" />
                                                                                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate flex-1">{docLabel}</span>
                                                                                    {header.localUrl && (
                                                                                        <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 text-slate-400 group-hover/hdoc:text-indigo-500 transition-colors shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                                                                                    )}
                                                                                </>
                                                                            );
                                                                            return header.localUrl ? (
                                                                                <a
                                                                                    href={header.localUrl.startsWith('/uploads') ? `${API_BASE}${header.localUrl}` : header.localUrl}
                                                                                    target="_blank"
                                                                                    rel="noopener noreferrer"
                                                                                    title={`Open ${docLabel}`}
                                                                                    className="group/hdoc flex items-center gap-2 bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 rounded-lg px-3 py-2 mb-2 transition-colors min-w-0"
                                                                                >
                                                                                    {docInner}
                                                                                </a>
                                                                            ) : (
                                                                                <div className="flex items-center gap-2 bg-black/5 dark:bg-white/5 rounded-lg px-3 py-2 mb-2 min-w-0">
                                                                                    {docInner}
                                                                                </div>
                                                                            );
                                                                        })()}

                                                                        {/* Body text */}
                                                                        {body?.text && (
                                                                            <div className="text-[13px] text-slate-800 dark:text-slate-100 leading-snug pr-10 whitespace-pre-wrap">
                                                                                {body.text}
                                                                            </div>
                                                                        )}

                                                                        {/* Standard buttons (non-carousel) */}
                                                                        {!carousel && buttons?.buttons?.length > 0 && (
                                                                            <div className="flex flex-col gap-0 mt-2 -mx-3 -mb-2 border-t border-slate-200 dark:border-white/10">
                                                                                {buttons.buttons.map((btn, bIdx) => (
                                                                                    <div key={bIdx} className={`py-2 text-center text-[#00a884] dark:text-[#00d4a8] font-medium text-sm ${bIdx < buttons.buttons.length - 1 ? 'border-b border-slate-200 dark:border-white/10' : ''}`}>
                                                                                        {btn.type === 'URL' && '🔗 '}{btn.type === 'PHONE_NUMBER' && '📞 '}{btn.text}
                                                                                    </div>
                                                                                ))}
                                                                            </div>
                                                                        )}

                                                                        {/* Carousel cards */}
                                                                        {carousel?.cards?.length > 0 && (
                                                                            <div className="mt-2 -mx-3 -mb-2">
                                                                                <div
                                                                                    className="flex gap-2 overflow-x-auto pb-2 pt-1 px-3 carousel-scrollbar"
                                                                                    style={{ scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch' }}
                                                                                >
                                                                                    {carousel.cards.map((card, cIdx) => {
                                                                                        const cHeader = card.components?.find(c => c.type === 'HEADER');
                                                                                        const cBody = card.components?.find(c => c.type === 'BODY');
                                                                                        const cButtons = card.components?.find(c => c.type === 'BUTTONS');
                                                                                        return (
                                                                                            <div
                                                                                                key={cIdx}
                                                                                                className="flex-shrink-0 bg-white dark:bg-[#1f2c34] rounded-xl overflow-hidden shadow-sm border border-slate-200 dark:border-white/10"
                                                                                                style={{ width: 200, scrollSnapAlign: 'start' }}
                                                                                            >
                                                                                                {/* Card image area */}
                                                                                                {(cHeader?.format === 'IMAGE' || cHeader?.format === 'VIDEO') && (
                                                                                                    <div className="w-full h-28 relative overflow-hidden" style={{ background: cHeader.localUrl ? '#000' : undefined }}>
                                                                                                        {cHeader.localUrl ? (() => {
                                                                                                            // If it's a relative path starting with /uploads, prepend API_BASE
                                                                                                            const imgSrc = cHeader.localUrl.startsWith('/uploads') ? `${API_BASE}${cHeader.localUrl}` : cHeader.localUrl;
                                                                                                            return cHeader.format === 'VIDEO' ? (
                                                                                                                <video src={imgSrc} className="w-full h-full object-cover" muted playsInline />
                                                                                                            ) : (
                                                                                                                <img src={imgSrc} alt={`Card ${cIdx + 1}`} className="w-full h-full object-cover" />
                                                                                                            );
                                                                                                        })() : (
                                                                                                            <div className="w-full h-full bg-gradient-to-br from-purple-400 via-pink-400 to-orange-300 dark:from-purple-700 dark:to-pink-700 flex items-center justify-center">
                                                                                                                {cHeader.format === 'VIDEO' ? (
                                                                                                                    <div className="w-10 h-10 bg-black/30 backdrop-blur-sm rounded-full flex items-center justify-center">
                                                                                                                        <div className="w-0 h-0 border-t-[7px] border-t-transparent border-l-[12px] border-l-white border-b-[7px] border-b-transparent ml-0.5" />
                                                                                                                    </div>
                                                                                                                ) : (
                                                                                                                    <ImageIcon className="w-8 h-8 text-white/50" />
                                                                                                                )}
                                                                                                            </div>
                                                                                                        )}
                                                                                                        <div className="absolute top-1.5 right-1.5 text-[9px] bg-black/50 text-white px-1.5 py-0.5 rounded-full font-medium">
                                                                                                            {cIdx + 1}/{carousel.cards.length}
                                                                                                        </div>
                                                                                                    </div>
                                                                                                )}
                                                                                                {/* Card body */}
                                                                                                <div className="p-2.5">
                                                                                                    {cBody?.text && (
                                                                                                        <p className="text-[11px] text-slate-800 dark:text-slate-100 leading-tight line-clamp-3 mb-2">
                                                                                                            {cBody.text}
                                                                                                        </p>
                                                                                                    )}
                                                                                                    {/* Card buttons */}
                                                                                                    {cButtons?.buttons?.length > 0 && (
                                                                                                        <div className="flex flex-col gap-0 -mx-2.5 -mb-2.5 border-t border-slate-100 dark:border-white/10">
                                                                                                            {cButtons.buttons.map((b, bIdx) => (
                                                                                                                <div key={bIdx} className={`py-1.5 text-center text-[#00a884] dark:text-[#00d4a8] font-semibold text-[11px] ${bIdx < cButtons.buttons.length - 1 ? 'border-b border-slate-100 dark:border-white/10' : ''}`}>
                                                                                                                    {b.type === 'URL' && '🔗 '}{b.type === 'PHONE_NUMBER' && '📞 '}{b.text}
                                                                                                                </div>
                                                                                                            ))}
                                                                                                        </div>
                                                                                                    )}
                                                                                                </div>
                                                                                            </div>
                                                                                        );
                                                                                    })}
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()
                                                                : (
                                                                    <span className="text-slate-500 dark:text-slate-300 italic">📄 {item.body}</span>
                                                                )
                                                        ) : (
                                                            item.body?.startsWith('> ')
                                                                ? item.body.split('\n\n').slice(1).join('\n\n')
                                                                : item.body
                                                        )}
                                                    </div>
                                                )}


                                                {/* Time + tick */}
                                                <div className="absolute right-2.5 bottom-1.5 flex items-center gap-1">
                                                    <span className="text-[10px] text-slate-400 dark:text-slate-400/70">
                                                        {fmtTime(item.timestamp)}
                                                    </span>
                                                    {isMe && <StatusTick status={item.status} />}
                                                </div>
                                            </div>

                                            {/* Why it failed — shown under the bubble */}
                                            {isMe && item.status === 'failed' && (
                                                <div role="alert" className="mt-1 flex items-start justify-end gap-1 text-[11px] leading-snug text-red-600 dark:text-red-400 text-right">
                                                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
                                                    <span>{item.errorMessage || 'Not delivered. WhatsApp could not deliver this message.'}</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                            </>}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Scroll to bottom FAB */}
                        {showScrollFab && (
                            <button
                                onClick={scrollToBottom}
                                className="absolute bottom-24 right-6 z-20 bg-white dark:bg-[#202c33] text-slate-600 dark:text-slate-300 shadow-lg border border-slate-200 dark:border-white/10 rounded-full p-2 hover:bg-slate-50 dark:hover:bg-[#2a3942] transition-all"
                            >
                                <ChevronDown className="w-5 h-5" />
                            </button>
                        )}

                        {/* Footer */}
                        <div className="shrink-0 z-10">
                            {/* Reply-to preview */}
                            {replyTo && (
                                <div className="flex items-center gap-3 px-4 py-2 bg-slate-200/80 dark:bg-[#182229] border-t border-slate-300 dark:border-white/10">
                                    <div className="flex-1 border-l-4 border-green-500 pl-3">
                                        <p className="text-xs font-medium text-green-600 dark:text-green-400">Replying to</p>
                                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate">{replyTo.body}</p>
                                    </div>
                                    <button onClick={() => setReplyTo(null)} className="text-slate-400 hover:text-slate-600">
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            )}

                            <div className="px-4 py-3 bg-slate-100 dark:bg-[#202c33]">
                                {/* Reply lock for restricted team members */}
                                {isSubMember && user?.teamRole !== 'admin' &&
                                    (teamPolicy.inboxVisibility === 'see_all_reply_assigned' || teamPolicy.inboxVisibility === 'see_assigned') &&
                                    selectedChat.assignedTo !== user?.realId ? (
                                    <div
                                        onClick={() => setShowAccessDeniedModal(true)}
                                        className="flex items-center justify-center gap-2 py-3 text-xs text-slate-400 dark:text-slate-500 bg-slate-200/60 dark:bg-white/5 rounded-xl cursor-help hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                                    >
                                        <Lock className="w-4 h-4" />
                                        <span>You can only reply to conversations assigned to you</span>
                                    </div>
                                ) : selectedChat?.inFlow && selectedChat?.botStatus !== 'paused' ? (
                                    <div className="flex flex-col sm:flex-row items-center justify-between p-4 bg-gradient-to-r from-indigo-50/80 to-purple-50/80 dark:from-indigo-900/30 dark:to-purple-900/30 rounded-2xl border border-indigo-100/50 dark:border-indigo-800/60 shadow-inner relative overflow-hidden group">
                                        {/* Animated Shimmer Background */}
                                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 dark:via-white/5 to-transparent -translate-x-full animate-[shimmer_2s_infinite]" />
                                        
                                        <div className="flex items-center gap-4 z-10 w-full sm:w-auto mb-3 sm:mb-0">
                                            <div className="relative shrink-0">
                                                {/* Ping animation behind icon */}
                                                <div className="absolute inset-0 rounded-xl bg-indigo-400 dark:bg-indigo-500 animate-ping opacity-30" />
                                                <div className="w-12 h-12 bg-white dark:bg-[#1f2937] text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center relative shadow-sm border border-indigo-50 dark:border-indigo-900/50">
                                                    <Bot className="w-6 h-6 animate-pulse" />
                                                </div>
                                            </div>
                                            <div>
                                                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 leading-tight">
                                                    AI Bot is responding
                                                    <span className="flex space-x-0.5 text-indigo-500 dark:text-indigo-400">
                                                        <span className="animate-[bounce_1.4s_infinite_.2s]">.</span>
                                                        <span className="animate-[bounce_1.4s_infinite_.4s]">.</span>
                                                        <span className="animate-[bounce_1.4s_infinite_.6s]">.</span>
                                                    </span>
                                                </h3>
                                                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Input is disabled while bot is active.</p>
                                            </div>
                                        </div>
                                        
                                        <button 
                                            onClick={() => handleBotToggle('paused')}
                                            className="z-10 w-full sm:w-auto px-5 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 dark:text-slate-900 text-white rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 shadow-md hover:shadow-lg active:scale-95 group/btn border border-transparent dark:border-white/10"
                                        >
                                            <Hand className="w-4 h-4 group-hover/btn:rotate-12 transition-transform" />
                                            Takeover Control
                                        </button>
                                    </div>
                                ) : isWindowOpen(selectedChat) ? (
                                    <div className="relative">
                                        {/* Quick Reply Suggestions */}
                                        {showQuickReplies && (
                                            <QuickReplySuggestions
                                                replies={quickReplies}
                                                query={quickReplyQuery}
                                                onSelect={(msg) => { setInputText(msg); setShowQuickReplies(false); inputRef.current?.focus(); }}
                                                onCreate={() => { setShowQuickReplies(false); setShowCreateQuickReply(true); }}
                                            />
                                        )}
                                        {/* Emoji Picker */}
                                        {showEmojiPicker && (
                                            <div onClick={e => e.stopPropagation()} className="cursor-pointer">
                                                <EmojiPicker
                                                    onSelect={(emoji) => { setInputText(p => p + emoji); inputRef.current?.focus(); }}
                                                    onClose={() => setShowEmojiPicker(false)}
                                                />
                                            </div>
                                        )}

                                        <form onSubmit={handleSend} className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={e => { e.stopPropagation(); setShowEmojiPicker(p => !p); }}
                                                className={`shrink-0 transition-colors ${showEmojiPicker ? 'text-yellow-500' : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}
                                            >
                                                <Smile className="w-6 h-6" />
                                            </button>

                                            <button
                                                type="button"
                                                onClick={(e) => { e.stopPropagation(); setShowMediaPicker(true); }}
                                                className={`cursor-pointer shrink-0 transition-colors ${uploadingMedia ? 'text-indigo-500' : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}
                                            >
                                                {uploadingMedia ? (
                                                    <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                                                ) : (
                                                    <Paperclip className="w-6 h-6" />
                                                )}
                                            </button>

                                            <div className="flex-1 relative flex items-center">
                                                <input
                                                    ref={inputRef}
                                                    value={inputText}
                                                    onChange={handleInputChange}
                                                    onKeyDown={handleKeyDown}
                                                    placeholder="Type a message or / for quick replies"
                                                    className={`w-full rounded-xl px-4 py-2.5 pr-20 text-sm bg-white dark:bg-[#2a3942] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 border-none focus:ring-0 outline-none transition-all duration-300 ${isAiDrafting || isAiEnhancing ? 'opacity-70 animate-pulse cursor-wait' : ''}`}
                                                    disabled={uploadingMedia || isAiDrafting || isAiEnhancing}
                                                />
                                                {/* AI Action Buttons */}
                                                <div className="absolute right-2 flex items-center gap-1">
                                                    <div className="group relative">
                                                        <button
                                                            type="button"
                                                            onClick={handleAiEnhanceMsg}
                                                            disabled={!inputText.trim() || isAiEnhancing || isAiDrafting}
                                                            className={`p-1.5 rounded-lg transition-all ${!inputText.trim() || isAiEnhancing || isAiDrafting ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed' : 'text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 cursor-pointer hover:scale-110 active:scale-95'}`}
                                                        >
                                                            {isAiEnhancing ? <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" /> : <Sparkles className="w-4 h-4" />}
                                                        </button>
                                                        {/* Tooltip */}
                                                        <div className="absolute bottom-[110%] left-1/2 -translate-x-1/2 mb-1 px-2 py-1 bg-slate-800 text-white text-[10px] font-medium rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-20">Enhance with AI</div>
                                                    </div>

                                                    <div className="group relative">
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowAiDraftModal(true)}
                                                            disabled={isAiDrafting || isAiEnhancing}
                                                            className={`p-1.5 rounded-lg transition-all ${isAiDrafting || isAiEnhancing ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed' : 'text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 cursor-pointer hover:scale-110 active:scale-95'}`}
                                                        >
                                                            {isAiDrafting ? <div className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" /> : <Wand2 className="w-4 h-4" />}
                                                        </button>
                                                        {/* Tooltip */}
                                                        <div className="absolute bottom-[110%] left-1/2 -translate-x-1/2 mb-1 px-2 py-1 bg-slate-800 text-white text-[10px] font-medium rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-20">AI Reply Draft</div>
                                                    </div>
                                                </div>
                                            </div>
                                            <button type="submit" disabled={sending || !inputText.trim()}
                                                className={`shrink-0 transition-all ${inputText.trim() ? 'text-green-600 dark:text-green-400 hover:scale-110' : 'text-slate-400 dark:text-slate-500'}`}>
                                                {sending ? (
                                                    <div className="w-6 h-6 border-2 border-green-500 border-t-transparent rounded-full animate-spin" />
                                                ) : inputText.trim() ? (
                                                    <Send className="w-6 h-6" />
                                                ) : (
                                                    <Mic className="w-6 h-6" />
                                                )}
                                            </button>
                                        </form>
                                        {sendError && <p className="text-xs text-red-500 mt-1 px-1">{sendError}</p>}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center gap-2 py-1 text-center">
                                        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-sm font-medium">
                                            <Clock className="w-4 h-4" />
                                            <span>24-hour session expired</span>
                                        </div>
                                        <p className="text-xs text-slate-500 dark:text-slate-400">Send a template to reopen this conversation</p>
                                        <button
                                            onClick={openTemplateModal}
                                            className="px-5 py-2 bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white text-sm rounded-xl font-semibold shadow-md transition-all hover:shadow-lg hover:scale-105 active:scale-95 flex items-center gap-2"
                                        >
                                            <Layout className="w-4 h-4" />
                                            Send Template
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* ── Contact Info Panel ── */}
                    {showContactPanel && (
                        <ContactInfoPanel
                            conversation={selectedChat}
                            teamPolicy={teamPolicy}
                            isSubMember={isSubMember}
                            onClose={() => setShowContactPanel(false)}
                            onUpdate={(updated) => {
                                // If groups were updated, update headerGroups state directly
                                if (updated.headerGroups !== undefined) {
                                    setHeaderGroups(updated.headerGroups);
                                }
                                setSelectedChat(updated);
                                setConversations(prev => prev.map(c => c.id === updated.id ? updated : c));
                            }}
                            onLabelsChanged={(catalog) => {
                                // a tag was renamed, recoloured or deleted: refresh it on every chat on screen
                                const sync = (c) => (c && Array.isArray(c.labels) ? { ...c, labels: syncLabelNames(c.labels, catalog) } : c);
                                setSelectedChat(prev => sync(prev));
                                setConversations(prev => prev.map(sync));
                            }}
                        />
                    )}
                </div>
            ) : (
                /* Empty state */
                (<div className="hidden md:flex flex-1 flex-col items-center justify-center bg-[#f0f2f5] dark:bg-[#111b21] relative">
                    <div className="absolute inset-0 opacity-30 dark:opacity-5 pointer-events-none"
                        style={{ backgroundImage: 'url("https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png")' }} />
                    <div className="relative z-10 flex flex-col items-center text-center p-4 md:p-8">
                        <div className="w-24 h-24 bg-white dark:bg-[#202c33] rounded-full flex items-center justify-center shadow-xl mb-6">
                            <MessageSquare className="w-12 h-12 text-slate-300 dark:text-slate-500" />
                        </div>
                        <h1 className="text-2xl font-light text-slate-800 dark:text-slate-200 mb-3">WhatsApp Inbox</h1>
                        {!isConfigured ? (
                            <div className="flex flex-col items-center">
                                <p className="text-slate-500 dark:text-slate-400 text-sm max-w-sm leading-relaxed mb-6">
                                    Your WhatsApp Business account is not connected yet. Connect it to start chatting with your customers.
                                </p>
                                <button
                                    onClick={() => navigate('/settings', { state: { initialTab: 'whatsapp_gateway' } })}
                                    className="px-4 md:px-6 py-2.5 bg-[#1877F2] hover:bg-[#166FE5] text-white rounded-xl text-sm font-bold shadow-md shadow-blue-500/20 transition-all flex items-center gap-2"
                                >
                                    Configure WhatsApp
                                </button>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center">
                                <p className="text-slate-500 dark:text-slate-400 text-sm max-w-xs leading-relaxed mb-6">
                                    Select a conversation to start messaging.
                                    Send campaigns to engage with your contacts.
                                </p>
                                {conversations.length > 0 && (
                                    <div className="flex flex-col items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-700 delay-300 fill-mode-both">
                                        <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-[0.2em] mb-1">
                                            Inbox Overview
                                        </p>
                                        <div className="flex items-center gap-4 bg-white/80 dark:bg-white/5 backdrop-blur-md px-4 md:px-6 py-3 rounded-2xl border border-slate-200/50 dark:border-white/5 shadow-sm">
                                            <div className="flex flex-col items-center">
                                                <span className="text-lg font-bold text-slate-900 dark:text-white">{conversations.length}</span>
                                                <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total</span>
                                            </div>
                                            <div className="w-px h-8 bg-slate-200 dark:bg-white/10" />
                                            <div className="flex flex-col items-center">
                                                <span className={`text-lg font-bold ${totalUnread > 0 ? 'text-green-600 dark:text-green-400' : 'text-slate-900 dark:text-white'}`}>
                                                    {totalUnread}
                                                </span>
                                                <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">Unread</span>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>)
            )}

            {/* ── Create Quick Reply Modal ── */}
            {/* Send Template Modal */}
            {showTemplateModal && (
                <TemplateModal
                    templates={templates}
                    templateLimit={templateLimit}
                    loading={templatesLoading}
                    step={templateStep}
                    selectedTemplate={selectedTemplate}
                    templateVariables={templateVariables}
                    cardParams={cardParams}
                    cardUploading={cardUploading}
                    templateSearch={templateSearch}
                    sendingTemplate={sendingTemplate}
                    onSearchChange={setTemplateSearch}
                    onSelectTemplate={(t) => { setSelectedTemplate(t); setTemplateVariables({}); setCardParams({}); setCardUploading({}); setTemplateStep(2); }}
                    onVariableChange={(key, val) => setTemplateVariables(p => ({ ...p, [key]: val }))}
                    onCardParamChange={(key, val) => setCardParams(p => ({ ...p, [key]: val }))}
                    onCardMediaUpload={handleCardMediaUpload}
                    onBack={() => setTemplateStep(1)}
                    onSend={handleSendTemplate}
                    onClose={() => setShowTemplateModal(false)}
                />
            )}

            {showCreateQuickReply && (
                <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 cursor-pointer" onClick={() => setShowCreateQuickReply(false)}>
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200 cursor-pointer" onClick={e => e.stopPropagation()}>
                        <div className="px-4 md:px-6 py-4 border-b border-slate-100 dark:border-white/5 flex items-center justify-between">
                            <h3 className="font-semibold text-slate-800 dark:text-white">Create Quick Reply</h3>
                            <button onClick={() => setShowCreateQuickReply(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <form onSubmit={handleCreateQuickReply} className="p-4 md:p-6">
                            <div className="mb-4">
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Shortcut</label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono">/</span>
                                    <input
                                        type="text"
                                        required
                                        autoFocus
                                        value={newQuickReply.shortcut}
                                        onChange={e => setNewQuickReply({ ...newQuickReply, shortcut: e.target.value.replace(/[^a-zA-Z0-9_-]/g, '') })}
                                        className="w-full pl-7 pr-3 py-2 border border-slate-200 dark:border-white/10 rounded-lg bg-slate-50 dark:bg-black/20 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                                        placeholder="hello"
                                    />
                                </div>
                                <p className="text-xs text-slate-500 mt-1">Letters, numbers, dashes, and underscores only.</p>
                            </div>
                            <div className="mb-6">
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Message</label>
                                <textarea
                                    required
                                    rows={4}
                                    value={newQuickReply.message}
                                    onChange={e => setNewQuickReply({ ...newQuickReply, message: e.target.value })}
                                    className="w-full px-3 py-2 border border-slate-200 dark:border-white/10 rounded-lg bg-slate-50 dark:bg-black/20 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                                    placeholder="Type the full response here..."
                                />
                            </div>
                            <div className="flex justify-end gap-3">
                                <button type="button" onClick={() => setShowCreateQuickReply(false)} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg transition-colors">
                                    Cancel
                                </button>
                                <button type="submit" disabled={!newQuickReply.shortcut || !newQuickReply.message} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg shadow-sm transition-colors disabled:opacity-50">
                                    Save Shortcut
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ——— AI Reply Drafter Modal ——— */}
            {showAiDraftModal && (
                <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300">
                    <div className="bg-white dark:bg-[#1f2c34] rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200 border border-slate-200 dark:border-white/10">
                        <div className="p-4 md:p-6 flex flex-col items-center text-center">
                            <div className="size-16 bg-indigo-50 dark:bg-indigo-900/20 rounded-full flex items-center justify-center mb-5 shadow-inner">
                                <Wand2 className="w-8 h-8 text-indigo-500" />
                            </div>

                            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
                                AI Reply Drafter
                            </h3>

                            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-6">
                                The AI will securely read the last 15 messages of this chat to understand the context and draft a highly professional, concise response inside your text box.
                                <br />

                            </p>

                            <div className="w-full flex gap-3">
                                <button
                                    onClick={() => setShowAiDraftModal(false)}
                                    className="flex-1 py-2.5 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 rounded-xl font-semibold text-sm transition-all"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleAiDraftReq}
                                    className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm shadow-md shadow-indigo-500/20 transition-all focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:focus:ring-offset-[#1f2c34] active:scale-95 flex items-center justify-center gap-2"
                                >
                                    <Sparkles className="w-4 h-4" /> Yes, Draft It
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ——— Access Denied Modal ——— */}
            {showAccessDeniedModal && (
                <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300">
                    <div className="bg-white dark:bg-[#1f2c34] rounded-[24px] shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200 border border-slate-200 dark:border-white/10">
                        <div className="p-4 md:p-8 flex flex-col items-center text-center">
                            <div className="size-20 bg-amber-50 dark:bg-amber-900/20 rounded-full flex items-center justify-center mb-6 shadow-inner">
                                <Lock className="w-10 h-10 text-amber-500" />
                            </div>

                            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
                                Chat Restricted
                            </h3>

                            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-8">
                                This conversation is not assigned to you. Based on your team's policy, you can only reply to chats that are explicitly assigned to your account.
                            </p>

                            <div className="w-full flex flex-col gap-3">
                                <button
                                    onClick={() => {
                                        setActiveFilter('mine');
                                        setShowAccessDeniedModal(false);
                                    }}
                                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm shadow-lg shadow-indigo-500/20 transition-all hover:scale-[1.02] active:scale-95"
                                >
                                    View My Assignments
                                </button>
                                <button
                                    onClick={() => setShowAccessDeniedModal(false)}
                                    className="w-full py-3 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 rounded-xl font-semibold text-sm transition-all"
                                >
                                    Got it, thanks
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {stagedMedia && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-[#111b21] w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col">
                        {/* Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10">
                            <h3 className="text-lg font-semibold text-slate-800 dark:text-white">Preview Attachment</h3>
                            <button onClick={() => { setStagedMedia(null); setMediaCaption(''); }} className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 transition-colors">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        
                        {/* Preview Area */}
                        <div className="p-6 bg-slate-50 dark:bg-black/20 flex flex-col items-center justify-center min-h-[300px]">
                            {stagedMedia.mediaType === 'image' ? (
                                <img src={stagedMedia.url} alt="Preview" className="max-w-full max-h-[400px] object-contain rounded-lg shadow-sm" />
                            ) : stagedMedia.mediaType === 'video' ? (
                                <video src={stagedMedia.url} controls className="max-w-full max-h-[400px] rounded-lg shadow-sm" />
                            ) : (
                                <div className="flex flex-col items-center justify-center gap-4 text-slate-500 dark:text-slate-400">
                                    <div className="w-20 h-20 rounded-full bg-slate-200 dark:bg-white/10 flex items-center justify-center">
                                        <FileText className="w-10 h-10 text-indigo-500" />
                                    </div>
                                    <span className="font-medium">{stagedMedia.fileName || 'Document'}</span>
                                </div>
                            )}
                        </div>

                        {/* Caption Input */}
                        <div className="p-6 border-t border-slate-200 dark:border-white/10">
                            <div className="relative">
                                <input
                                    autoFocus
                                    type="text"
                                    value={mediaCaption}
                                    onChange={(e) => setMediaCaption(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') confirmSendMedia(); }}
                                    placeholder="Add a caption..."
                                    className="w-full pl-4 pr-12 py-3 bg-slate-100 dark:bg-[#202c33] border-transparent focus:border-green-500 focus:bg-white dark:focus:bg-[#2a3942] focus:ring-0 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 transition-all"
                                />
                                <button
                                    onClick={confirmSendMedia}
                                    disabled={uploadingMedia}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-green-500 hover:bg-green-600 disabled:bg-slate-300 disabled:dark:bg-slate-700 text-white rounded-lg shadow-sm transition-all hover:scale-105 active:scale-95 flex items-center justify-center"
                                >
                                    {uploadingMedia ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Send className="w-4 h-4 ml-0.5" />}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {showMediaPicker && (
                <MediaPickerModal
                    isOpen={showMediaPicker}
                    onClose={() => setShowMediaPicker(false)}
                    onSelect={handleMediaPickerSelect}
                    accessMode="dashboard"
                    allowedTypes="all"
                    mimeConstraints={MIME_PRESETS.whatsapp_media}
                    title="Select Attachment"
                    returnType="object"
                />
            )}
            </div>

            {/* Clear Chat Confirmation Modal */}
            {showClearModal && selectedChat && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !isClearing && setShowClearModal(false)} />
                    <div role="dialog" aria-modal="true" aria-labelledby="clear-chat-title" className="bg-white dark:bg-[#1a2332] border border-slate-200 dark:border-white/10 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl relative animate-in zoom-in-95 duration-200">
                        <div className="w-16 h-16 bg-slate-100 dark:bg-white/5 rounded-2xl flex items-center justify-center mb-6">
                            <Eraser className="w-8 h-8 text-slate-600 dark:text-slate-300" />
                        </div>
                        <h3 id="clear-chat-title" className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Clear this chat?</h3>
                        <p className="text-slate-500 dark:text-slate-400 mb-8">
                            All messages with <strong className="text-slate-700 dark:text-slate-300">{renderName(selectedChat.contactName, selectedChat.phoneNumber)}</strong> will be removed from the inbox for your whole team. The contact, labels, notes and assignment stay, and new messages will appear as usual. This can't be undone.
                        </p>
                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowClearModal(false)}
                                disabled={isClearing}
                                className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 rounded-xl font-bold transition-all disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleClearChat}
                                disabled={isClearing}
                                className="flex-1 px-4 py-3 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl font-bold transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                            >
                                {isClearing ? (
                                    <><div className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" /> Clearing...</>
                                ) : (
                                    <>Clear chat</>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Chat Confirmation Modal */}
            {showDeleteModal && selectedChat && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !isDeleting && setShowDeleteModal(false)} />
                    <div className="bg-white dark:bg-[#1a2332] border border-slate-200 dark:border-white/10 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl relative animate-in zoom-in-95 duration-200">
                        <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-2xl flex items-center justify-center mb-6">
                            <Trash2 className="w-8 h-8 text-red-600 dark:text-red-400" />
                        </div>
                        <h3 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Delete Conversation?</h3>
                        <p className="text-slate-500 dark:text-slate-400 mb-8">
                            Are you sure you want to delete this chat with <strong className="text-slate-700 dark:text-slate-300">{renderName(selectedChat.contactName, selectedChat.phoneNumber)}</strong>? This will permanently remove all messages from your inbox. This action cannot be undone.
                        </p>
                        
                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowDeleteModal(false)}
                                disabled={isDeleting}
                                className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 rounded-xl font-bold transition-all disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleDeleteChat}
                                disabled={isDeleting}
                                className="flex-1 px-4 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                            >
                                {isDeleting ? (
                                    <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Deleting...</>
                                ) : (
                                    <>Yes, Delete</>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* ── Media Lightbox ────────────────────────────────────────────────── */}
            {showLightbox && lightboxItems.length > 0 && (
                <MediaLightbox
                    items={lightboxItems}
                    initialIndex={lightboxIndex}
                    onClose={() => setShowLightbox(false)}
                />
            )}
        </div>
    );
};

export default WhatsAppInbox;

// ─────────────── TemplateModal Component ───────────────
const CATEGORY_COLORS = {
    MARKETING: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
    UTILITY: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    AUTHENTICATION: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
};

// Extract {{N}} placeholders from a single text string, returns numbers only e.g. ['1','2']
const extractVarsFromText = (text) => {
    if (!text) return [];
    const matches = (text.match(/\{\{(\d+)\}\}/g) || []);
    return [...new Set(matches.map(m => m.replace(/[{}]/g, '')))].sort();
};

// For standard template: flat sorted array of var numbers
// For carousel: { mainVars, cards: [{cardIndex, label, content, headerType, buttons, vars}] }
const extractVariables = (template) => {
    if (!template) return { isCarousel: false, mainVars: [], cards: [], headerType: null };
    if (template.archetype === 'carousel' && Array.isArray(template.cards) && template.cards.length > 0) {
        return {
            isCarousel: true,
            mainVars: extractVarsFromText(template.content),
            headerType: null, // carousel cards handle their own headers
            cards: template.cards.map((card, i) => ({
                cardIndex: i,
                label: `Card ${i + 1}`,
                headerType: card.headerType,
                content: card.content,
                buttons: card.buttons || [],
                vars: extractVarsFromText(card.content)
            }))
        };
    }
    // Standard template — expose headerType, textHeader and buttons so the UI can show all fields
    const ht = template.headerType?.toUpperCase() || null;
    const hasMediaHeader = ht && ht !== 'NONE' && ht !== 'TEXT';
    const stdButtons = Array.isArray(template.buttons) ? template.buttons : [];
    // URL buttons that have a {{N}} suffix variable require user input
    const btnUrlVarKeys = stdButtons
        .map((btn, i) => ({ btn, i }))
        .filter(({ btn }) => btn.type === 'URL' && /\{\{\d+\}\}/.test(btn.url || ''))
        .map(({ i }) => `std_btn_${i}_url`);
    return {
        isCarousel: false,
        mainVars: extractVarsFromText(template.content),
        headerType: hasMediaHeader ? ht : null,
        textHeader: ht === 'TEXT' ? (template.headerContent || null) : null,
        footer: template.footer || null,
        buttons: stdButtons,
        btnUrlVarKeys,
        cards: []
    };
};

// Replace {{N}} with filled values for preview
const fillVariables = (content, varMap) => {
    if (!content) return '';
    return content.replace(/\{\{(\d+)\}\}/g, (_, n) => varMap[n] || `{{${n}}}`);
};

const TemplateModal = ({
    templates, templateLimit = -1, loading, step, selectedTemplate, templateVariables, cardParams, cardUploading,
    templateSearch, sendingTemplate, onSearchChange, onSelectTemplate, onVariableChange,
    onCardParamChange, onCardMediaUpload, onBack, onSend, onClose
}) => {
    const navigate = useNavigate();
    // Media Gallery picker state: null = closed, 'std' = standard header, 'card_N' = card N header
    const [galleryPickerFor, setGalleryPickerFor] = React.useState(null);
    const [galleryUploading, setGalleryUploading] = React.useState(false);

    // Handle a file selected from the Media Gallery picker
    const handleGallerySelect = React.useCallback(async (file) => {
        if (!galleryPickerFor) return;
        const localUrl = file.url;
        const slotKey = galleryPickerFor; // 'std' or 'card_N'
        setGalleryPickerFor(null);
        setGalleryUploading(true);
        try {
            const r = await axios.post(`${API_BASE}/api/templates/upload-message-media-url`, { url: localUrl });
            const mediaId = r.data.mediaId;
            if (slotKey === 'std') {
                onCardParamChange('std_headerMediaId', mediaId);
                onCardParamChange('std_headerLocalUrl', localUrl);
                onCardParamChange('std_previewUrl', localUrl);
                onCardParamChange('std_headerFileName', file.fileName || file.url.split('/').pop());
            } else if (slotKey.startsWith('card_')) {
                const cardIdx = parseInt(slotKey.split('_')[1], 10);
                onCardParamChange(`card_${cardIdx}_headerMediaId`, mediaId);
                onCardParamChange(`card_${cardIdx}_headerLocalUrl`, localUrl);
                onCardParamChange(`card_${cardIdx}_previewUrl`, localUrl);
                onCardParamChange(`card_${cardIdx}_fileName`, file.fileName || file.url.split('/').pop());
            }
        } catch (err) {
            console.error('Gallery media upload to Meta failed:', err);
            alert('Media upload failed: ' + (err.response?.data?.error || err.message));
        } finally {
            setGalleryUploading(false);
        }
    }, [galleryPickerFor, onCardParamChange]);

    const isLocked = (index) => templateLimit !== -1 && index >= templateLimit;
    const lockedCount = templateLimit !== -1 ? Math.max(0, templates.length - templateLimit) : 0;

    const filtered = templates.filter(t =>
        !templateSearch || t.name.toLowerCase().includes(templateSearch.toLowerCase())
    );

    const { isCarousel, mainVars, cards, headerType, textHeader, footer, buttons: stdButtons, btnUrlVarKeys } =
        selectedTemplate ? extractVariables(selectedTemplate) : { isCarousel: false, mainVars: [], cards: [], headerType: null, textHeader: null, footer: null, buttons: [], btnUrlVarKeys: [] };

    // Flat set of all required keys for canSend
    const allRequiredKeys = isCarousel
        ? [
            ...mainVars.map(n => `body_${n}`),
            ...cards.flatMap(c => c.vars.map(n => `card_${c.cardIndex}_var_${n}`)),
            ...cards
                .filter(c => c.headerType && c.headerType !== 'NONE')
                .map(c => `card_${c.cardIndex}_headerMediaId`)
        ]
        : [
            ...(headerType ? ['std_headerMediaId'] : []),
            ...mainVars,
            ...(btnUrlVarKeys || [])
          ];

    const previewText = !isCarousel && selectedTemplate
        ? fillVariables(selectedTemplate.content, templateVariables)
        : '';

    // For canSend: check required keys in both templateVariables and cardParams
    const getVal = (k) => templateVariables[k]?.trim() || (cardParams || {})[k]?.trim() || '';
    const canSend = !sendingTemplate && selectedTemplate && (
        allRequiredKeys.length === 0 || allRequiredKeys.every(k => getVal(k))
    );

    return (
        <>
        <div
            className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200 cursor-pointer"
            onClick={onClose}
        >
            <div
                className="bg-white dark:bg-[#1a2332] rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden border border-white/10 animate-in zoom-in-95 duration-200 cursor-pointer"
                onClick={e => e.stopPropagation()}
            >
                {/* Modal Header */}
                <div className="flex items-center justify-between px-4 md:px-6 py-5 border-b border-slate-100 dark:border-white/5 shrink-0">
                    <div className="flex items-center gap-3">
                        {step === 2 && (
                            <button
                                onClick={onBack}
                                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-slate-500 dark:text-slate-400 transition-colors"
                            >
                                <ChevronRight className="w-5 h-5 rotate-180" />
                            </button>
                        )}
                        <div className="size-10 rounded-xl bg-gradient-to-br from-green-500 to-emerald-600 flex items-center justify-center shadow-lg shadow-green-500/20">
                            <Layout className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h2 className="text-base font-bold text-slate-900 dark:text-white">
                                {step === 1 ? 'Select Template' : selectedTemplate?.name}
                            </h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {step === 1 ? `${filtered.length} approved template${filtered.length !== 1 ? 's' : ''}` : 'Configure & Preview'}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Step 1: Select Template */}
                {step === 1 && (
                    <>
                        {/* Search */}
                        <div className="px-4 md:px-6 py-3 shrink-0">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    autoFocus
                                    type="text"
                                    value={templateSearch}
                                    onChange={e => onSearchChange(e.target.value)}
                                    placeholder="Search templates..."
                                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-green-500 transition"
                                />
                            </div>
                        </div>

                        {/* Template Grid */}
                        <div className="flex-1 overflow-y-auto px-4 md:px-6 pb-6">
                            {/* Plan limit warning banner */}
                            {lockedCount > 0 && (
                                <div className="flex items-start gap-2.5 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-700/40 rounded-xl px-4 py-3 mb-3">
                                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                    <div>
                                        <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                                            Total Template Limit: {templateLimit} of {templates.length} templates active
                                        </p>
                                        <p className="text-[10px] text-amber-600 dark:text-amber-500 mt-0.5">
                                            {lockedCount} template{lockedCount !== 1 ? 's' : ''} locked. <button onClick={() => navigate('/billing')} className="underline font-semibold hover:text-amber-800">Upgrade your plan</button> to unlock all.
                                        </p>
                                    </div>
                                </div>
                            )}
                            {loading ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                    {Array.from({ length: 6 }).map((_, i) => (
                                        <div key={i} className="animate-pulse rounded-2xl border border-slate-100 dark:border-white/5 p-4 space-y-2">
                                            <div className="h-3 bg-slate-200 dark:bg-white/10 rounded w-2/3" />
                                            <div className="h-2.5 bg-slate-100 dark:bg-white/5 rounded w-full" />
                                            <div className="h-2.5 bg-slate-100 dark:bg-white/5 rounded w-4/5" />
                                            <div className="h-5 bg-slate-100 dark:bg-white/5 rounded-full w-20 mt-2" />
                                        </div>
                                    ))}
                                </div>
                            ) : filtered.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-16 text-center">
                                    <div className="size-16 rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center mb-4">
                                        <Layout className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                                    </div>
                                    <p className="text-slate-500 dark:text-slate-400 font-medium">
                                        {templateSearch ? 'No templates match your search' : 'No approved templates yet'}
                                    </p>
                                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                                        {!templateSearch && 'Create and get templates approved in the Templates section.'}
                                    </p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                    {filtered.map((t) => {
                                        // Find original index in the full sorted array (before search filter)
                                        const originalIndex = templates.findIndex(tmpl => tmpl.id === t.id);
                                        const locked = isLocked(originalIndex);
                                        return (
                                            <div key={t.id} className="relative">
                                                <button
                                                    onClick={() => !locked && onSelectTemplate(t)}
                                                    disabled={locked}
                                                    className={`w-full text-left p-4 rounded-2xl border bg-white dark:bg-white/5 transition-all group ${locked
                                                        ? 'border-slate-200 dark:border-white/5 opacity-60 cursor-not-allowed'
                                                        : 'border-slate-200 dark:border-white/10 hover:border-green-400 dark:hover:border-green-500 hover:bg-green-50/50 dark:hover:bg-green-900/10 hover:shadow-md cursor-pointer'
                                                        }`}
                                                >
                                                    <div className="flex items-start justify-between gap-2 mb-2">
                                                        <p className={`text-sm font-semibold truncate transition-colors ${locked ? 'text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-white group-hover:text-green-700 dark:group-hover:text-green-400'
                                                            }`}>
                                                            {t.name}
                                                        </p>
                                                        {locked
                                                            ? <Lock className="w-3.5 h-3.5 shrink-0 text-slate-400 mt-0.5" />
                                                            : <ChevronRight className="w-4 h-4 shrink-0 text-slate-300 dark:text-slate-600 group-hover:text-green-500 transition-colors mt-0.5" />
                                                        }
                                                    </div>
                                                    <p className={`text-xs line-clamp-2 leading-relaxed mb-3 ${locked ? 'text-slate-400 dark:text-slate-600' : 'text-slate-500 dark:text-slate-400'
                                                        }`}>
                                                        {t.content || 'No body text'}
                                                    </p>
                                                    <div className="flex items-center gap-2">
                                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide ${locked ? 'bg-slate-100 text-slate-400 dark:bg-white/5 dark:text-slate-600' : CATEGORY_COLORS[t.category] || 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                                                            }`}>
                                                            {t.category}
                                                        </span>
                                                        <span className="text-[10px] text-slate-400 dark:text-slate-500">{t.language}</span>
                                                    </div>
                                                </button>

                                                {/* Lock overlay — same style as Templates.jsx */}
                                                {locked && (
                                                    <div className="absolute inset-0 z-10 rounded-2xl bg-white/40 dark:bg-[#1a2332]/40 flex flex-col items-center justify-center gap-2">
                                                        <div className="flex items-center gap-1.5 bg-white dark:bg-[#1a2332] border border-slate-200 dark:border-white/10 rounded-full px-3 py-1.5 shadow-md">
                                                            <Lock className="w-3.5 h-3.5 text-slate-500" />
                                                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Total Template Limit Reached</span>
                                                        </div>
                                                        <button
                                                            onClick={() => navigate('/billing')}
                                                            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold px-3.5 py-1.5 rounded-full shadow-lg shadow-indigo-500/30 transition-colors active:scale-95"
                                                        >
                                                            <Zap className="w-3 h-3" /> Upgrade Plan
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </>
                )}

                {/* Step 2: Configure & Preview */}
                {step === 2 && selectedTemplate && (
                    <div className="flex flex-col sm:flex-row flex-1 overflow-hidden">
                        {/* Left: Configure */}
                        <div className="sm:w-1/2 flex flex-col border-r border-slate-100 dark:border-white/5">
                            <div className="flex-1 overflow-y-auto p-5 space-y-4">

                                {/* === CAROUSEL configure === */}
                                {isCarousel ? (
                                    <>
                                        {/* Badges */}
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/30 dark:text-fuchsia-400 uppercase tracking-wide">🎠 Carousel · {cards.length} cards</span>
                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${CATEGORY_COLORS[selectedTemplate.category] || 'bg-slate-100 text-slate-600'}`}>{selectedTemplate.category}</span>
                                        </div>

                                        {/* Main body vars */}
                                        {mainVars.length > 0 && (
                                            <div className="space-y-2">
                                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Main Body Variables</p>
                                                {mainVars.map(n => (
                                                    <div key={n} className="flex items-center gap-2">
                                                        <span className="text-xs font-mono text-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 px-2 py-1 rounded min-w-[38px] max-w-full text-center">{`{{${n}}}`}</span>
                                                        <input type="text" value={templateVariables[`body_${n}`] || ''} onChange={e => onVariableChange(`body_${n}`, e.target.value)} placeholder={`Value for {{${n}}}`} className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-green-500" />
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {/* Per-card sections */}
                                        <div className="space-y-3">
                                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Cards ({cards.length})</p>
                                            {cards.map((card) => {
                                                const isUploading = (cardUploading || {})[card.cardIndex];
                                                const previewUrl = (cardParams || {})[`card_${card.cardIndex}_previewUrl`];
                                                const fileName = (cardParams || {})[`card_${card.cardIndex}_fileName`];
                                                const mediaId = (cardParams || {})[`card_${card.cardIndex}_headerMediaId`];
                                                const hasMedia = card.headerType && card.headerType !== 'NONE';
                                                const accept = card.headerType === 'VIDEO' ? 'video/*' : 'image/*';
                                                return (
                                                    <div key={card.cardIndex} className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
                                                        {/* Card header bar */}
                                                        <div className="flex items-center justify-between bg-slate-100 dark:bg-white/5 px-3 py-2">
                                                            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{card.label}</span>
                                                            {hasMedia && <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400 font-medium">{card.headerType}</span>}
                                                        </div>
                                                        <div className="p-3 space-y-3">

                                                                                                            {/* Card image/video upload */}
                                                            {hasMedia && (
                                                                <div>
                                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                                                        {card.headerType === 'VIDEO' ? '🎥 Card Video' : '🖼️ Card Image'} <span className="text-red-400">*</span>
                                                                    </label>
                                                                    {/* Gallery picker button */}
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setGalleryPickerFor(`card_${card.cardIndex}`)}
                                                                        disabled={galleryUploading}
                                                                        className="w-full flex items-center gap-2 border-2 border-dashed border-slate-200 dark:border-white/10 rounded-lg p-2.5 cursor-pointer hover:border-green-400 hover:bg-green-50/20 dark:hover:bg-green-900/10 transition-all group text-left"
                                                                    >
                                                                        <div className="bg-sky-500/10 p-1.5 rounded-lg">
                                                                            <span className="text-sm">{card.headerType === 'VIDEO' ? '🎥' : '🖼️'}</span>
                                                                        </div>
                                                                        {galleryUploading && galleryPickerFor === `card_${card.cardIndex}` ? (
                                                                            <div className="flex items-center gap-2">
                                                                                <div className="w-3.5 h-3.5 border-2 border-green-500/30 border-t-green-500 rounded-full animate-spin" />
                                                                                <span className="text-xs text-slate-500">Uploading to Meta...</span>
                                                                            </div>
                                                                        ) : fileName ? (
                                                                            <span className="text-xs text-green-600 dark:text-green-400 font-medium truncate">
                                                                                {mediaId ? '✓ ' : '⏳ '}{fileName}
                                                                            </span>
                                                                        ) : (
                                                                            <span className="text-xs text-slate-500 dark:text-slate-400">Select from Media Gallery</span>
                                                                        )}
                                                                    </button>
                                                                    {previewUrl && card.headerType === 'IMAGE' && (
                                                                        <img src={previewUrl} alt={`Card ${card.cardIndex + 1}`} className="w-full h-24 object-cover rounded-lg mt-1.5 border border-slate-200 dark:border-slate-700" />
                                                                    )}
                                                                    {previewUrl && card.headerType === 'VIDEO' && (
                                                                        <video src={previewUrl} className="w-full h-24 object-cover rounded-lg mt-1.5 border border-slate-200 dark:border-slate-700" muted />
                                                                    )}
                                                                </div>
                                                            )}

                                                            {/* Card body text */}
                                                            {card.content && (
                                                                <p className="text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap bg-slate-50 dark:bg-white/5 rounded-lg p-2.5">{card.content}</p>
                                                            )}

                                                            {/* Card body variable inputs */}
                                                            {card.vars.length > 0 && (
                                                                <div className="space-y-1.5">
                                                                    {card.vars.map(n => {
                                                                        const key = `card_${card.cardIndex}_var_${n}`;
                                                                        return (
                                                                            <div key={key} className="flex items-center gap-2">
                                                                                <span className="text-[10px] font-mono text-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-900/20 px-1.5 py-1 rounded min-w-[36px] max-w-full text-center">{`{{${n}}}`}</span>
                                                                                <input type="text" value={templateVariables[key] || ''} onChange={e => onVariableChange(key, e.target.value)} placeholder={`Card ${card.cardIndex + 1} var ${n}`} className="flex-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-green-500" />
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}

                                                            {/* Card buttons */}
                                                            {card.buttons.length > 0 && (
                                                                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/5">
                                                                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Buttons</p>
                                                                    {card.buttons.map((btn, btnIdx) => {
                                                                        const urlKey = `card_${card.cardIndex}_btn_${btnIdx}_url`;
                                                                        return (
                                                                            <div key={btnIdx}>
                                                                                <div className="flex items-center gap-1.5 text-[10px] mb-1">
                                                                                    <span className="px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 font-bold">{btn.type}</span>
                                                                                    <span className="text-slate-600 dark:text-slate-300 font-medium">{btn.text}</span>
                                                                                </div>
                                                                                {btn.type === 'URL' && (
                                                                                    <input
                                                                                        type="text"
                                                                                        value={(cardParams || {})[urlKey] || btn.url || ''}
                                                                                        onChange={e => onCardParamChange(urlKey, e.target.value)}
                                                                                        placeholder={btn.url || 'https://...'}
                                                                                        className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-900 dark:text-white text-[10px] font-mono focus:outline-none focus:ring-2 focus:ring-green-500"
                                                                                    />
                                                                                )}
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        {cards.length === 0 && mainVars.length === 0 && (
                                            <div className="flex flex-col items-center justify-center py-8 text-center">
                                                <div className="size-12 rounded-xl bg-green-50 dark:bg-green-900/20 flex items-center justify-center mb-3">
                                                    <Check className="w-6 h-6 text-green-500" />
                                                </div>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">No variables — ready to send!</p>
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    /* === STANDARD configure === */
                                    (<>
                                        {/* Header media upload (IMAGE / VIDEO / DOCUMENT) */}
                                                                                {headerType && (
                                            <div>
                                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                                                    {headerType === 'VIDEO' ? '🎥 Header Video' : headerType === 'DOCUMENT' ? '📄 Header Document' : '🖼️ Header Image'}
                                                    <span className="text-red-400 ml-1">*</span>
                                                </p>
                                                {/* Gallery picker button — replaces bare file input */}
                                                <button
                                                    type="button"
                                                    onClick={() => setGalleryPickerFor('std')}
                                                    disabled={galleryUploading}
                                                    className="w-full flex items-center gap-3 border-2 border-dashed border-slate-200 dark:border-white/10 rounded-xl p-3 cursor-pointer hover:border-green-400 hover:bg-green-50/20 dark:hover:bg-green-900/10 transition-all group text-left"
                                                >
                                                    <div className="bg-sky-500/10 p-2 rounded-lg">
                                                        <span className="text-base">{headerType === 'VIDEO' ? '🎥' : headerType === 'DOCUMENT' ? '📄' : '🖼️'}</span>
                                                    </div>
                                                    {galleryUploading && galleryPickerFor === 'std' ? (
                                                        <div className="flex items-center gap-2">
                                                            <div className="w-3.5 h-3.5 border-2 border-green-500/30 border-t-green-500 rounded-full animate-spin" />
                                                            <span className="text-xs text-slate-500">Uploading to Meta...</span>
                                                        </div>
                                                    ) : (cardParams || {})['std_headerFileName'] ? (
                                                        <span className="text-xs text-green-600 dark:text-green-400 font-medium truncate">
                                                            {(cardParams || {})['std_headerMediaId'] ? '✓ ' : '⏳ '}{(cardParams || {})['std_headerFileName']}
                                                        </span>
                                                    ) : (
                                                        <span className="text-xs text-slate-500 dark:text-slate-400">Select from Media Gallery</span>
                                                    )}
                                                </button>
                                                {/* Preview */}
                                                {(cardParams || {})['std_previewUrl'] && headerType === 'IMAGE' && (
                                                    <img src={(cardParams || {})['std_previewUrl']} alt="Header preview" className="w-full h-28 object-cover rounded-xl mt-2 border border-slate-200 dark:border-white/10" />
                                                )}
                                                {(cardParams || {})['std_previewUrl'] && headerType === 'VIDEO' && (
                                                    <video src={(cardParams || {})['std_previewUrl']} muted className="w-full h-28 object-cover rounded-xl mt-2 border border-slate-200 dark:border-white/10" />
                                                )}
                                            </div>
                                        )}

                                        {/* Body variables */}
                                        {mainVars.length > 0 && (
                                            <div>
                                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Body Variables</p>
                                                <div className="space-y-3">
                                                    {mainVars.map(n => (
                                                        <div key={n}>
                                                            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                                                                Variable <span className="font-mono bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 rounded text-xs">{`{{${n}}}`}</span>
                                                            </label>
                                                            <input type="text" value={templateVariables[n] || ''} onChange={e => onVariableChange(n, e.target.value)} placeholder={`Enter value for {{${n}}}`} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-green-500 transition" />
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Buttons section */}
                                        {stdButtons && stdButtons.length > 0 && (
                                            <div>
                                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Buttons</p>
                                                <div className="space-y-2">
                                                    {stdButtons.map((btn, btnIdx) => {
                                                        const hasVar = btn.type === 'URL' && /\{\{\d+\}\}/.test(btn.url || '');
                                                        const varKey = `std_btn_${btnIdx}_url`;
                                                        // Extract static prefix (before {{1}}) for placeholder hint
                                                        const urlPrefix = btn.type === 'URL' ? (btn.url || '').replace(/\{\{\d+\}\}.*$/, '').slice(-30) : '';
                                                        return (
                                                            <div key={btnIdx} className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
                                                                <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 dark:bg-white/5">
                                                                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                                                                        btn.type === 'URL' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' :
                                                                        btn.type === 'PHONE_NUMBER' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' :
                                                                        'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400'
                                                                    }`}>
                                                                        {btn.type === 'URL' ? '🔗 URL' : btn.type === 'PHONE_NUMBER' ? '📞 Phone' : '↩ Reply'}
                                                                    </span>
                                                                    <span className="text-xs text-slate-700 dark:text-slate-300 font-medium truncate">{btn.text}</span>
                                                                </div>
                                                                {/* URL button with dynamic suffix variable */}
                                                                {hasVar && (
                                                                    <div className="px-3 pb-2.5 pt-1.5 bg-white dark:bg-white/5">
                                                                        <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                                                                            URL suffix <span className="font-mono text-blue-500">{"{{"}1{"}}"}</span> <span className="text-red-400">*</span>
                                                                        </label>
                                                                        <input
                                                                            type="text"
                                                                            value={templateVariables[varKey] || ''}
                                                                            onChange={e => onVariableChange(varKey, e.target.value)}
                                                                            placeholder={urlPrefix ? `…${urlPrefix}[suffix]` : 'e.g. ORDER-12345'}
                                                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/20 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
                                                                        />
                                                                    </div>
                                                                )}
                                                                {/* Phone number info */}
                                                                {btn.type === 'PHONE_NUMBER' && (
                                                                    <div className="px-3 py-1.5 bg-white dark:bg-white/5">
                                                                        <p className="text-[10px] text-slate-400 font-mono">{btn.phoneNumber || btn.phone_number || 'Static number'}</p>
                                                                    </div>
                                                                )}
                                                                {/* Static URL info */}
                                                                {btn.type === 'URL' && !hasVar && (
                                                                    <div className="px-3 py-1.5 bg-white dark:bg-white/5">
                                                                        <p className="text-[10px] text-slate-400 font-mono truncate">{btn.url || 'Static URL'}</p>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}

                                        {/* No fields at all */}
                                        {mainVars.length === 0 && (!stdButtons || stdButtons.length === 0) && !headerType && (
                                            <div className="flex flex-col items-center justify-center py-8 text-center">
                                                <div className="size-12 rounded-xl bg-green-50 dark:bg-green-900/20 flex items-center justify-center mb-3">
                                                    <Check className="w-6 h-6 text-green-500" />
                                                </div>
                                                <p className="text-sm text-slate-500 dark:text-slate-400">No variables — ready to send!</p>
                                            </div>
                                        )}
                                    </>)
                                )}
                            </div>
                        </div>

                        {/* Right: Live Preview */}
                        <div className="sm:w-1/2 flex flex-col" style={{ background: '#e5ddd5' }}>
                            {/* WhatsApp-style chat header */}
                            <div className="px-4 py-2.5 flex items-center gap-3 shrink-0" style={{ background: '#075e54' }}>
                                <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                                    <Eye className="w-4 h-4 text-white/80" />
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-white leading-none">Live Preview</p>
                                    <p className="text-[10px] text-white/60 mt-0.5">WhatsApp template preview</p>
                                </div>
                            </div>

                            {/* Chat area */}
                            <div className="flex-1 overflow-y-auto p-4 flex flex-col justify-end gap-3"
                                style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'none\' fill-rule=\'evenodd\'%3E%3Cg fill=\'%239C92AC\' fill-opacity=\'0.04\'%3E%3Cpath d=\'M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")' }}
                            >
                                {isCarousel ? (
                                    /* Carousel message bubble */
                                    (<div className="w-full max-w-[92%] self-end">
                                        {/* Message bubble wrapper */}
                                        <div className="rounded-2xl rounded-br-sm overflow-hidden shadow-md" style={{ background: '#dcf8c6' }}>

                                            {/* Main template body text (shown above cards) */}
                                            {selectedTemplate.content && (
                                                <div className="px-3.5 pt-3 pb-1">
                                                    <p className="text-[12.5px] leading-[1.5] text-slate-800 whitespace-pre-wrap break-words">
                                                        {fillVariables(selectedTemplate.content, (() => {
                                                            const m = {};
                                                            mainVars.forEach(n => { m[n] = templateVariables[`body_${n}`] || ''; });
                                                            return m;
                                                        })())}
                                                    </p>
                                                </div>
                                            )}

                                            {/* Scrollable card strip */}
                                            <div
                                                className="flex gap-2.5 overflow-x-auto pt-2 pb-3 px-2.5"
                                                style={{
                                                    scrollbarWidth: 'thin',
                                                    scrollbarColor: '#25d366 transparent',
                                                    WebkitOverflowScrolling: 'touch',
                                                }}
                                            >
                                                {cards.map((card) => {
                                                    const varMap = {};
                                                    card.vars.forEach(n => { varMap[n] = templateVariables[`card_${card.cardIndex}_var_${n}`] || ''; });
                                                    const imgPreview = (cardParams || {})[`card_${card.cardIndex}_previewUrl`];
                                                    const bodyText = fillVariables(card.content, varMap);
                                                    return (
                                                        <div
                                                            key={card.cardIndex}
                                                            className="flex-none rounded-xl overflow-hidden shadow-sm border border-black/5"
                                                            style={{ width: '180px', background: '#fff' }}
                                                        >
                                                            {/* Card header media */}
                                                            {card.headerType && card.headerType !== 'NONE' && (
                                                                imgPreview ? (
                                                                    card.headerType === 'VIDEO'
                                                                        ? <video src={imgPreview} className="w-full object-cover" style={{ height: '110px' }} muted playsInline />
                                                                        : <img src={imgPreview} alt={`Card ${card.cardIndex + 1}`} className="w-full object-cover" style={{ height: '110px' }} />
                                                                ) : (
                                                                    <div className="w-full flex flex-col items-center justify-center gap-1" style={{ height: '110px', background: '#f0f2f5' }}>
                                                                        <span className="text-3xl">{card.headerType === 'VIDEO' ? '🎥' : '🖼️'}</span>
                                                                        <span className="text-[9px] text-slate-400 font-medium">{card.headerType}</span>
                                                                    </div>
                                                                )
                                                            )}

                                                            {/* Card body text */}
                                                            <div className="px-3 pt-2.5 pb-1.5">
                                                                <p className="text-[12px] leading-[1.45] text-slate-800 whitespace-pre-wrap break-words" style={{ minHeight: '36px' }}>
                                                                    {bodyText || <span className="text-slate-300 italic">Body text...</span>}
                                                                </p>
                                                            </div>

                                                            {/* Card buttons */}
                                                            {card.buttons.length > 0 && (
                                                                <div className="border-t border-slate-100">
                                                                    {card.buttons.map((btn, i) => (
                                                                        <div
                                                                            key={i}
                                                                            className="text-center py-2 text-[11px] font-semibold border-b border-slate-100 last:border-0"
                                                                            style={{ color: '#0a85e3' }}
                                                                        >
                                                                            {btn.type === 'URL' ? '🔗 ' : btn.type === 'PHONE_NUMBER' ? '📞 ' : ''}{btn.text}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            {/* Card counter */}
                                                            <div className="flex justify-end px-2 py-1">
                                                                <span className="text-[9px] text-slate-300">{card.cardIndex + 1} / {cards.length}</span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* Scroll hint + dots */}
                                            {cards.length > 1 && (
                                                <div className="flex items-center justify-center gap-1 pb-2">
                                                    {cards.map((_, i) => (
                                                        <div key={i} className="rounded-full" style={{ width: i === 0 ? 14 : 6, height: 4, background: i === 0 ? '#25d366' : '#ccc', transition: 'all 0.2s' }} />
                                                    ))}
                                                </div>
                                            )}

                                            {/* Timestamp */}
                                            <div className="flex justify-end items-center gap-1 px-3 pb-2">
                                                <span className="text-[10px]" style={{ color: '#919191' }}>Now</span>
                                                <svg width="16" height="11" viewBox="0 0 16 11" fill="none"><path d="M11.071 0L5 6.071l-2.071-2.07L1.5 5.43l3.5 3.5 7.5-7.5-1.429-1.43z" fill="#53bdeb" /><path d="M15.071 0L9 6.071 7.5 4.571 6.071 6l2.929 2.929 7.5-7.5-1.429-1.43z" fill="#53bdeb" /></svg>
                                            </div>
                                        </div>
                                        <p className="text-[10px] text-center text-white/50 mt-2">← Swipe cards →</p>
                                    </div>)
                                ) : (
                                    /* Standard preview — full WhatsApp template bubble */
                                    (<div className="self-end max-w-[90%] w-full">
                                        <div className="rounded-2xl rounded-br-sm shadow-md overflow-hidden" style={{ background: '#dcf8c6' }}>

                                            {/* Header — IMAGE/VIDEO/DOCUMENT */}
                                            {headerType && (
                                                (cardParams || {})['std_previewUrl'] ? (
                                                    headerType === 'VIDEO'
                                                        ? <video src={(cardParams || {})['std_previewUrl']} muted className="w-full object-cover" style={{ maxHeight: '160px' }} />
                                                        : headerType === 'DOCUMENT'
                                                            ? <div className="flex items-center gap-2 px-3.5 py-2 bg-white/50">
                                                                <span className="text-2xl">📄</span>
                                                                <span className="text-xs text-slate-600 truncate">{(cardParams || {})['std_headerFileName'] || 'Document'}</span>
                                                              </div>
                                                            : <img src={(cardParams || {})['std_previewUrl']} alt="Header" className="w-full object-cover" style={{ maxHeight: '160px' }} />
                                                ) : (
                                                    <div className="w-full flex flex-col items-center justify-center gap-1.5" style={{ height: '110px', background: 'rgba(0,0,0,0.06)' }}>
                                                        <span className="text-3xl">{headerType === 'VIDEO' ? '🎥' : headerType === 'DOCUMENT' ? '📄' : '🖼️'}</span>
                                                        <span className="text-[10px] text-slate-500 font-medium uppercase tracking-wide">{headerType} Header</span>
                                                    </div>
                                                )
                                            )}

                                            {/* Header — TEXT */}
                                            {textHeader && (
                                                <div className="px-3.5 pt-3 pb-0">
                                                    <p className="text-[13px] font-bold text-slate-900 leading-snug">{textHeader}</p>
                                                </div>
                                            )}

                                            {/* Category badge */}
                                            <div className="px-3.5 pt-2.5 pb-0.5">
                                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase ${CATEGORY_COLORS[selectedTemplate.category] || 'bg-slate-100 text-slate-600'}`}>
                                                    {selectedTemplate.category}
                                                </span>
                                            </div>

                                            {/* Body text */}
                                            <div className="px-3.5 pt-1.5 pb-1">
                                                <p className="text-[13px] leading-[1.45] text-slate-800 whitespace-pre-wrap break-words" style={{ minHeight: '20px' }}>
                                                    {previewText || <span className="text-slate-400 italic text-xs">Template body will appear here</span>}
                                                </p>
                                            </div>

                                            {/* Footer */}
                                            {footer && (
                                                <div className="px-3.5 pb-1">
                                                    <p className="text-[11px] text-slate-400">{footer}</p>
                                                </div>
                                            )}

                                            {/* Timestamp */}
                                            <div className="flex justify-end items-center gap-1 px-3.5 pb-2">
                                                <span className="text-[10px]" style={{ color: '#919191' }}>Now</span>
                                                <svg width="16" height="11" viewBox="0 0 16 11" fill="none"><path d="M11.071 0L5 6.071l-2.071-2.07L1.5 5.43l3.5 3.5 7.5-7.5-1.429-1.43z" fill="#53bdeb" /><path d="M15.071 0L9 6.071 7.5 4.571 6.071 6l2.929 2.929 7.5-7.5-1.429-1.43z" fill="#53bdeb" /></svg>
                                            </div>
                                        </div>

                                        {/* Buttons row outside bubble — as WA renders them */}
                                        {stdButtons && stdButtons.length > 0 && (
                                            <div className="mt-1 space-y-1">
                                                {stdButtons.map((btn, i) => (
                                                    <div
                                                        key={i}
                                                        className="rounded-xl shadow-sm text-center py-2 text-[12px] font-semibold"
                                                        style={{ background: '#dcf8c6', color: '#0a85e3' }}
                                                    >
                                                        {btn.type === 'URL' ? '🔗 ' : btn.type === 'PHONE_NUMBER' ? '📞 ' : '↩ '}{btn.text}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>)
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* Footer */}
                {step === 2 && (
                    <div className="flex items-center justify-between gap-3 px-4 md:px-6 py-4 border-t border-slate-100 dark:border-white/5 shrink-0">
                        <button
                            onClick={onBack}
                            className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl transition-colors"
                        >
                            ← Back
                        </button>
                        <button
                            onClick={onSend}
                            disabled={!canSend}
                            className="px-4 md:px-6 py-2.5 bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl shadow-lg shadow-green-500/20 transition-all hover:shadow-xl hover:scale-105 active:scale-95 flex items-center gap-2"
                        >
                            {sendingTemplate ? (
                                <>
                                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                    Sending...
                                </>
                            ) : (
                                <>
                                    <Send className="w-4 h-4" />
                                    Send Template
                                </>
                            )}
                        </button>
                    </div>
                )}
            </div>
        </div>

        {/* ── Media Gallery Picker Overlay ────────────────────────────────── */}
        {galleryPickerFor && (
            <div
                className="fixed inset-0 z-[300] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
                onClick={() => setGalleryPickerFor(null)}
            >
                <div
                    className="bg-white dark:bg-[#1a2332] rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-hidden flex flex-col"
                    onClick={e => e.stopPropagation()}
                >
                    <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/10 shrink-0">
                        <div>
                            <h3 className="font-bold text-slate-800 dark:text-white text-base">Select Media</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {galleryPickerFor === 'std' ? 'Select header media for this template' : `Select media for Card ${parseInt(galleryPickerFor.split('_')[1], 10) + 1}`}
                            </p>
                        </div>
                        <button
                            onClick={() => setGalleryPickerFor(null)}
                            className="p-2 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                    <div className="flex-1 overflow-y-auto">
                        <MediaGallery
                            accessMode="dashboard"
                            pickerMode={true}
                            onSelect={handleGallerySelect}
                        />
                    </div>
                </div>
            </div>
        )}
        </>
    );
};

