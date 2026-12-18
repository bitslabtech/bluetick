import { useState, useEffect, useRef } from 'react';
import TrialBanner from '../components/TrialBanner';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useLatest } from '../utils/useLatest';
import Papa from 'papaparse';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useUI } from '../context/UIContext';
import ThemeToggle from '../components/ThemeToggle';
import NotificationBell from '../components/NotificationBell';
import UserDropdown from '../components/UserDropdown';
import {
    Search, Filter, Tag, LayoutGrid, List, Users, CheckCircle, Ban,
    Upload, UserPlus, MoreVertical, Trash2, FolderPlus, Download,
    ChevronLeft, ChevronRight, Menu, HelpCircle, Bell, User, UploadCloud, Plus,
    X, MessageSquare, Clock, CheckCircle2, ChevronDown, AlertCircle, Tags, Lock, AlertTriangle, Phone,
    Zap, ToggleLeft, ToggleRight, Edit2, Save, Hash, Type, Code2, MousePointerClick, Sparkles, XCircle, Loader2, FolderCog
} from 'lucide-react';
import ManageLabelsModal from '../components/ManageLabelsModal';
import ImportSortingBins from '../components/ImportSortingBins';

const groupColors = [
    { name: 'Blue', value: '#3B82F6' },
    { name: 'Indigo', value: '#6366F1' },
    { name: 'Purple', value: '#A855F7' },
    { name: 'Pink', value: '#EC4899' },
    { name: 'Rose', value: '#F43F5E' },
    { name: 'Orange', value: '#F97316' },
    { name: 'Amber', value: '#F59E0B' },
    { name: 'Emerald', value: '#10B981' },
    { name: 'Teal', value: '#14B8A6' },
    { name: 'Cyan', value: '#06B6D4' },
    { name: 'Slate', value: '#64748B' },
];

// ── VCF (vCard) client-side parser — no npm package needed ──────────────
const parseVCF = (text) => {
    const cards = text.split(/BEGIN:VCARD/i).slice(1);
    return cards.map(card => {
        const lines = card.split(/\r?\n/);
        let name = '', phone = '', email = '';
        for (const line of lines) {
            if (/^FN[;:]/i.test(line) && !name)
                name = line.split(':').slice(1).join(':').trim();
            else if (/^TEL[;:]/i.test(line) && !phone)
                phone = line.split(':').slice(1).join(':').replace(/[\s\-\(\)]/g, '').trim();
            else if (/^EMAIL[;:]/i.test(line) && !email)
                email = line.split(':').slice(1).join(':').trim();
        }
        return { name, phone, email };
    }).filter(c => c.name || c.phone);
};

// ── CSV flexible column normaliser — matches common header variations ─────
const normaliseCSVRow = (row) => {
    const find = (patterns) => {
        const key = Object.keys(row).find(k => patterns.some(p => p.test(k)));
        return key ? String(row[key] || '').trim() : '';
    };

    const groupStr = find([/^group$/i, /^list$/i]);
    const parsedGroups = groupStr ? groupStr.split(',').map(t => t.trim()).filter(Boolean) : [];

    const tagStr = find([/^tag$/i, /^tags$/i, /^label$/i, /^labels$/i]);
    const parsedTags = tagStr ? tagStr.split(',').map(t => t.trim()).filter(Boolean) : [];

    return {
        name: find([/^name$/i, /^full.?name$/i, /^contact.?name$/i, /^first.?name$/i]),
        phone: find([/^phone$/i, /^mobile$/i, /^tel/i, /^number$/i, /^whatsapp$/i, /^cell$/i]),
        email: find([/^email$/i, /^e-mail$/i, /^mail$/i]),
        tags: parsedGroups, // Backend 'tags' field holds Groups
        csvLabels: parsedTags // We'll map these to label objects inside the component
    };
};

const MultiSelectDropdown = ({ options, value, onChange, placeholder }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState('');
    const dropdownRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const filteredOptions = options.filter(opt => opt.label.toLowerCase().includes(search.toLowerCase()));

    const handleSelect = (val) => {
        if (value.includes(val)) {
            onChange(value.filter(v => v !== val));
        } else {
            onChange([...value, val]);
        }
    };

    const removeValue = (val, e) => {
        e.stopPropagation();
        onChange(value.filter(v => v !== val));
    };

    return (
        <div className="relative w-full" ref={dropdownRef}>
            <div
                onClick={() => setIsOpen(!isOpen)}
                className="w-full min-h-[42px] bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-1.5 flex flex-wrap gap-1 items-center cursor-pointer transition-all focus-within:border-primary"
            >
                {value.length === 0 && <span className="text-slate-400 text-sm px-1">{placeholder}</span>}
                {value.map(val => {
                    const opt = options.find(o => o.value === val);
                    return (
                        <span key={val} className="bg-primary/10 text-primary text-xs font-semibold px-2 py-1 rounded-md flex items-center gap-1">
                            {opt?.label || val}
                            <X className="w-3 h-3 hover:text-red-500 cursor-pointer" onClick={(e) => removeValue(val, e)} />
                        </span>
                    );
                })}
            </div>
            {isOpen && (
                <div className="absolute z-50 w-full mt-1 bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-xl shadow-lg max-h-60 flex flex-col">
                    <div className="sticky top-0 bg-white dark:bg-surface-dark p-2 border-b border-slate-200 dark:border-white/10 z-10">
                        <input
                            type="text"
                            placeholder="Search..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full bg-slate-100 dark:bg-black/20 text-slate-700 dark:text-white text-sm px-3 py-2 rounded-lg outline-none cursor-pointer"
                            onClick={(e) => e.stopPropagation()}
                        />
                    </div>
                    <div className="p-1 overflow-y-auto">
                        {filteredOptions.length === 0 && <div className="p-2 text-sm text-slate-500 text-center">No results found</div>}
                        {filteredOptions.map(opt => (
                            <div
                                key={opt.value}
                                onClick={() => handleSelect(opt.value)}
                                className="px-3 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer rounded-lg flex items-center gap-2"
                            >
                                <input type="checkbox" checked={value.includes(opt.value)} readOnly className="rounded border-slate-300 text-primary focus:ring-0" />
                                {opt.label}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

const Contacts = () => {
    const location = useLocation();
    const { showModal, showToast } = useUI();
    const { user } = useAuth();
    const teamPolicy = user?.teamPolicy || { inboxVisibility: 'see_all', phonePrivacy: 'visible' };
    const isSubMember = !!user?.parentUserId;

    const renderName = (name, phone) => {
        const isActuallyPhone = !name || name === phone || /^\d+$/.test(name.replace(/\D/g, ''));
        if (isActuallyPhone && isSubMember) {
            if (teamPolicy.phonePrivacy === 'blurred') return <span className="blur-sm select-none">{phone || name}</span>;
            if (teamPolicy.phonePrivacy === 'masked') return `****${(phone || name)?.slice(-4)}`;
        }
        const displayName = name || phone || '';
        return displayName.length > 35 ? displayName.substring(0, 35) + '...' : displayName;
    };
    // Mock Data matching the design
    const [contacts, setContacts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showAddModal, setShowAddModal] = useState(false);
    const [showImportModal, setShowImportModal] = useState(false); // kept for backward compat
    const [showContactModal, setShowContactModal] = useState(false); // unified add/import modal
    const [contactModalTab, setContactModalTab] = useState('file'); // 'file' | 'google' | 'manual'
    const [newContact, setNewContact] = useState({ name: '', phone: '', email: '', tags: '', labelId: '' });
    const [bulkImportGroups, setBulkImportGroups] = useState([]);
    const [bulkImportLabelIds, setBulkImportLabelIds] = useState([]);
    const [countryCodePrefix, setCountryCodePrefix] = useState('');
    const [importValidationPreview, setImportValidationPreview] = useState(null);
    const [isImporting, setIsImporting] = useState(false);
    const [activeFilter, setActiveFilter] = useState('all');
    const [showGroupsModal, setShowGroupsModal] = useState(false);

    // { contacts, fileName } while the sorting-bins animation plays; the report shows after it
    const [importProcessing, setImportProcessing] = useState(null);


    const [availableGroups, setAvailableGroups] = useState([]);
    const [groupSearchTerm, setGroupSearchTerm] = useState('');
    const [contactLimit, setContactLimit] = useState(-1);
    const [editingContact, setEditingContact] = useState(null); // for edit modal
    const navigate = useNavigate();

    // Selection. selectAllMatching = every contact matching the filters, on all pages, is selected
    const [selectedIds, setSelectedIds] = useState([]);
    const [selectAllMatching, setSelectAllMatching] = useState(false);
    const clearSelection = () => { setSelectedIds([]); setSelectAllMatching(false); };

    // Pagination
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalContacts, setTotalContacts] = useState(0);
    // Account-wide counts for the stat cards (plan bug 5.15: they counted the current page only)
    const [statusCounts, setStatusCounts] = useState(null);
    const selectedCount = selectAllMatching ? totalContacts : selectedIds.length;
    // Contacts per page, picked in the page bar and remembered on this browser
    const PAGE_SIZE_OPTIONS = [25, 50, 100, 200, 500];
    const [limit, setLimit] = useState(() => {
        const saved = parseInt(localStorage.getItem('contactsPageSize'), 10);
        return PAGE_SIZE_OPTIONS.includes(saved) ? saved : 50;
    });
    const handlePageSizeChange = (size) => {
        localStorage.setItem('contactsPageSize', String(size));
        setLimit(size);
        setPage(1);
    };

    // Label & Group Picker States for Slide-over
    const [availableLabels, setAvailableLabels] = useState([]);
    const [showLabelsModal, setShowLabelsModal] = useState(false);
    const [showLabelPickerFor, setShowLabelPickerFor] = useState(null); // contact id
    const [showGroupPickerFor, setShowGroupPickerFor] = useState(null); // contact id
    const [isUpdatingLabel, setIsUpdatingLabel] = useState(false);

    // Google Contacts Popup Message Listener
    useEffect(() => {
        const handleMessage = async (event) => {
            if (event.data?.type === 'GOOGLE_CONTACTS') {
                const contactsToImport = event.data.contacts || [];

                // Fetch existing phones from DB for duplicate detection
                let existingPhonesSet = new Set();
                try {
                    const existRes = await axios.get(`${import.meta.env.VITE_API_URL}/api/contacts/existing-phones`);
                    (existRes.data.phones || []).forEach(p => existingPhonesSet.add(p));
                } catch (e) { /* non-fatal, skip DB check */ }

                const seenPhones = new Set();
                const mappedContacts = contactsToImport.map(c => {
                    const finalGroups = [...(c.tags || [])];
                    bulkImportGroups.forEach(g => {
                        if (!finalGroups.includes(g)) finalGroups.push(g);
                    });
                    const finalLabels = [];
                    bulkImportLabelIds.forEach(id => {
                        const matchedLabel = availableLabels.find(l => l.id === id);
                        if (matchedLabel && !finalLabels.some(l => l.id === matchedLabel.id)) {
                            finalLabels.push(matchedLabel);
                        }
                    });
                    let originalPhoneStr = c.phone ? c.phone.toString() : '';
                    let phoneWithPrefix = originalPhoneStr;
                    if (countryCodePrefix && originalPhoneStr) {
                        phoneWithPrefix = countryCodePrefix + originalPhoneStr;
                    }
                    const rawPhone = phoneWithPrefix.replace(/\D/g, '');
                    const alreadyExists = rawPhone && existingPhonesSet.has(rawPhone);
                    const isDuplicate = rawPhone && seenPhones.has(rawPhone) && !alreadyExists;
                    if (rawPhone) { seenPhones.add(rawPhone); }
                    const isValid = !!(c.name && phoneWithPrefix && !isDuplicate && !alreadyExists);
                    return {
                        name: c.name, phone: phoneWithPrefix, email: c.email,
                        tags: finalGroups, labels: finalLabels, isValid, isDuplicate, alreadyExists
                    };
                });

                if (mappedContacts.length === 0) {
                    showToast({ type: 'warning', title: 'No Contacts Found', message: 'No valid contacts with phone numbers found in Google Contacts.' });
                    return;
                }

                // Ensure the modal is open and clear previous previews
                setShowContactModal(true);
                setImportValidationPreview(null);
                setImportProcessing({ contacts: mappedContacts, fileName: 'Google Contacts' });
            }
            if (event.data?.type === 'GOOGLE_CONTACTS_ERROR') {
                showToast({ type: 'error', title: 'Google Sync Error', message: event.data.error || 'Failed to fetch Google contacts.' });
            }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, [bulkImportGroups, bulkImportLabelIds, availableLabels, countryCodePrefix, showToast]);


    // Filters
    const [searchTerm, setSearchTerm] = useState('');
    const [tempSearch, setTempSearch] = useState(''); // debounced search
    const [statusFilter, setStatusFilter] = useState('All');
    const [groupFilter, setGroupFilter] = useState('All');
    const [labelFilter, setLabelFilter] = useState('All');
    const [viewMode, setViewMode] = useState('list'); // 'list' or 'grid'

    // Filtered Contacts Logic
    // We now filter on backend, so filteredContacts is just contacts
    const filteredContacts = contacts;

    // Reset pagination and the selection when filters change (a selection made under other
    // filters would act on contacts the user no longer sees)
    useEffect(() => {
        setPage(1);
        setSelectedIds([]);
        setSelectAllMatching(false);
    }, [searchTerm, statusFilter, groupFilter, labelFilter]);

    // Debounce search input
    useEffect(() => {
        const timeoutId = setTimeout(() => {
            setSearchTerm(tempSearch);
        }, 500);
        return () => clearTimeout(timeoutId);
    }, [tempSearch]);

    // Group Management States
    const [isCreatingGroup, setIsCreatingGroup] = useState(false);
    const [editingGroup, setEditingGroup] = useState(null); // null = none, object = editing
    const [groupForm, setGroupForm] = useState({ name: '', description: '', color: '#3B82F6' });

    const fetchGroups = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/groups`);
            setAvailableGroups(res.data);
        } catch (err) {
            console.error(err);
        }
    };

    // CRUD Handlers
    const handleSaveGroup = async () => {
        try {
            const isEditing = !!editingGroup;
            if (isEditing) {
                await axios.put(`${import.meta.env.VITE_API_URL}/api/groups/${editingGroup.id}`, groupForm);
            } else {
                await axios.post(`${import.meta.env.VITE_API_URL}/api/groups`, groupForm);
            }
            fetchGroups();
            setEditingGroup(null);
            setIsCreatingGroup(false); // Return to the group list inside the modal
            setGroupForm({ name: '', description: '', color: '#3B82F6' });
            showToast({
                type: 'success',
                title: isEditing ? 'Group Updated' : 'Group Created',
                message: isEditing
                    ? `"${groupForm.name}" has been updated successfully.`
                    : `"${groupForm.name}" group created successfully.`
            });
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: 'Error saving group: ' + (err.response?.data?.error || err.message) });
        }
    };

    const handleDeleteGroup = async (id) => {
        showModal({
            type: 'warning',
            title: 'Delete Group',
            message: 'Are you sure? This will delete the group from the list, but not contacts.',
            confirmText: 'Delete',
            cancelText: 'Cancel',
            onConfirm: async () => {
                try {
                    await axios.delete(`${import.meta.env.VITE_API_URL}/api/groups/${id}`);
                    fetchGroups();
                    showToast({ type: 'success', title: 'Group Deleted', message: 'Group deleted successfully' });
                } catch (err) {
                    showToast({ type: 'error', title: 'Error', message: err.message });
                }
            }
        });
    };

    useEffect(() => {
        if (showGroupsModal) {
            fetchGroups();
            // Always open on the list view — reset any leftover create/edit state
            setIsCreatingGroup(false);
            setEditingGroup(null);
            setGroupForm({ name: '', description: '', color: '#3B82F6' });
        }
    }, [showGroupsModal]);

    // Fetch Contacts, Groups, Labels
    const contactsRequest = useLatest();
    const fetchContacts = async (forcePage) => {
        const isLatest = contactsRequest.next();
        try {
            setLoading(true);
            const currentPage = forcePage || page;
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/contacts`, {
                params: {
                    page: currentPage,
                    limit: limit,
                    search: searchTerm,
                    status: statusFilter,
                    group: groupFilter,
                    label: labelFilter
                }
            });
            if (!isLatest()) return;
            setContacts(res.data.contacts);
            setTotalPages(res.data.totalPages);
            setTotalContacts(res.data.total);
            if (res.data.statusCounts) setStatusCounts(res.data.statusCounts);
            setPage(res.data.currentPage);
        } catch (err) {
            if (!isLatest()) return;
            console.error(err);
        } finally {
            if (isLatest()) setLoading(false);
        }
    };

    const fetchLabels = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/labels`);
            setAvailableLabels(res.data);
        } catch (err) {
            console.error(err);
        }
    };

    const fetchBilling = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/billing`);
            setContactLimit(res.data?.usage?.contactLimit ?? -1);
        } catch (err) {
            console.error('Failed to fetch billing info:', err);
        }
    };

    useEffect(() => {
        fetchContacts();
        fetchGroups();
        fetchLabels();
        fetchBilling();
    }, [page, limit, searchTerm, statusFilter, groupFilter, labelFilter]);

    useEffect(() => {
        if (!showLabelsModal) {
            fetchLabels(); // Re-fetch on close
            fetchContacts(); // Get updated labels for contacts
        }
    }, [showLabelsModal]);

    useEffect(() => {
        if (location.state?.openGroupManager) {
            setShowGroupsModal(true);
            window.history.replaceState({}, document.title);
        }
        if (location.state?.openAddContact) {
            setContactModalTab('manual');
            setShowContactModal(true);
            window.history.replaceState({}, document.title);
        }
        if (location.state?.openImportModal) {
            setContactModalTab('file');
            setShowContactModal(true);
            window.history.replaceState({}, document.title);
        }
        // Handle Google OAuth callback redirect
        const params = new URLSearchParams(window.location.search);
        if (params.get('import') === 'google') {
            const count = params.get('count') || 0;
            showToast({ type: 'success', title: 'Google Import Complete', message: `${count} contacts imported from Google Contacts.` });
            fetchContacts();
            window.history.replaceState({}, '', '/contacts');
        }
    }, [location]);

    // Add/Edit Contact Handler
    const handleAddContact = async (e) => {
        e.preventDefault();
        try {
            const tagsArray = typeof newContact.tags === 'string'
                ? newContact.tags.split(',').map(t => t.trim()).filter(t => t)
                : newContact.tags;

            let labelsArray = [];
            if (newContact.labelId) {
                const selectedLabel = availableLabels.find(l => l.id === newContact.labelId);
                if (selectedLabel) {
                    labelsArray = [{ id: selectedLabel.id, name: selectedLabel.name, color: selectedLabel.color }];
                }
            }

            if (editingContact) {
                await axios.put(`${import.meta.env.VITE_API_URL}/api/contacts/${editingContact.id}`, {
                    ...newContact,
                    tags: tagsArray,
                    labels: labelsArray
                });
                showToast({ type: 'success', title: 'Contact Updated', message: 'Contact details updated successfully.' });
            } else {
                await axios.post(`${import.meta.env.VITE_API_URL}/api/contacts`, {
                    ...newContact,
                    tags: tagsArray,
                    labels: labelsArray
                });
                showToast({ type: 'success', title: 'Contact Added', message: 'New contact added successfully.' });
            }

            setShowAddModal(false);
            setShowContactModal(false); // close unified modal if add was triggered from there
            setEditingContact(null);
            setNewContact({ name: '', phone: '', email: '', tags: '', labelId: '' });
            fetchContacts();
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: 'Error saving contact: ' + (err.response?.data?.error || err.message) });
        }
    };

    const handleDeleteContact = async (contact) => {
        showModal({
            type: 'warning',
            title: 'Delete Contact',
            message: `Are you sure you want to delete ${contact.name}? This action cannot be undone.`,
            confirmText: 'Delete',
            cancelText: 'Cancel',
            onConfirm: async () => {
                try {
                    await axios.delete(`${import.meta.env.VITE_API_URL}/api/contacts/${contact.id}`);
                    setViewingContact(null);
                    fetchContacts();
                    showToast({ type: 'success', title: 'Contact Deleted', message: 'Contact has been removed.' });
                } catch (err) {
                    showToast({ type: 'error', title: 'Error', message: 'Failed to delete contact: ' + (err.message) });
                }
            }
        });
    };

    const [viewingContact, setViewingContact] = useState(null);
    const contactPanelRef = useRef(null);

    // Handle ESC and Click-Outside for Contact details slide-over
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && viewingContact) {
                setViewingContact(null);
            }
        };

        const handleClickOutside = (e) => {
            if (viewingContact && contactPanelRef.current && !contactPanelRef.current.contains(e.target)) {
                // If they clicked on a contact row/card, let the onClick handle it to prevent open/close loops
                if (!e.target.closest('.contact-trigger')) {
                    setViewingContact(null);
                }
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        document.addEventListener('mousedown', handleClickOutside, true);

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('mousedown', handleClickOutside, true);
        };
    }, [viewingContact]);

    // Individual Contact Update Handlers
    const handleToggleLabel = async (contact, label) => {
        setIsUpdatingLabel(true);
        try {
            const currentLabels = contact.labels || [];
            const hasLabel = currentLabels.some(l => l.id === label.id);
            const updatedLabels = hasLabel ? [] : [{ id: label.id, name: label.name, color: label.color }];

            await axios.put(`${import.meta.env.VITE_API_URL}/api/contacts/${contact.id}`, {
                labels: updatedLabels
            });

            setContacts(prev => prev.map(c => c.id === contact.id ? { ...c, labels: updatedLabels } : c));
            if (viewingContact && viewingContact.id === contact.id) {
                setViewingContact({ ...viewingContact, labels: updatedLabels });
            }
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: 'Failed to update label' });
        } finally {
            setIsUpdatingLabel(false);
            setShowLabelPickerFor(null);
        }
    };

    const handleToggleGroup = async (contact, groupName) => {
        try {
            const currentTags = contact.tags || [];
            const hasGroup = currentTags.includes(groupName);
            const updatedTags = hasGroup ? currentTags.filter(t => t !== groupName) : [...currentTags, groupName];

            await axios.put(`${import.meta.env.VITE_API_URL}/api/contacts/${contact.id}`, {
                tags: updatedTags
            });

            setContacts(prev => prev.map(c => c.id === contact.id ? { ...c, tags: updatedTags } : c));
            if (viewingContact && viewingContact.id === contact.id) {
                setViewingContact({ ...viewingContact, tags: updatedTags });
            }
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: 'Failed to update group' });
        }
    };

    // Bulk Actions
    const hasFilters = !!searchTerm || statusFilter !== 'All' || groupFilter !== 'All' || labelFilter !== 'All';
    // What the bulk endpoints act on: the ticked ids, or everything matching the current filters
    const bulkTarget = () => selectAllMatching
        ? { all: true, filters: { search: searchTerm, status: statusFilter, group: groupFilter, label: labelFilter } }
        : { ids: selectedIds };

    const handleBulkDelete = async () => {
        if (selectedCount === 0) return;
        const target = bulkTarget();

        showModal({
            type: 'warning',
            title: 'Delete Contacts',
            message: selectAllMatching
                ? `Are you sure you want to delete all ${selectedCount} contacts${hasFilters ? ' matching the current filters' : ''}? This cannot be undone.`
                : `Are you sure you want to delete ${selectedCount} contacts? This cannot be undone.`,
            confirmText: 'Delete All',
            cancelText: 'Cancel',
            onConfirm: async () => {
                try {
                    await axios.post(`${import.meta.env.VITE_API_URL}/api/contacts/bulk-delete`, target);
                    clearSelection();
                    fetchContacts();
                    showToast({ type: 'success', title: 'Contacts Deleted', message: 'Selected contacts have been deleted.' });
                } catch (err) {
                    showToast({ type: 'error', title: 'Error', message: 'Error deleting contacts: ' + (err.response?.data?.error || err.message) });
                }
            }
        });
    };

    const handleBulkAddToGroup = async (groupName) => {
        try {
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/contacts/bulk-tag`, { ...bulkTarget(), tag: groupName });
            fetchContacts();
            showToast({ type: 'success', title: 'Group Updated', message: `Added ${res.data?.count ?? selectedCount} contacts to "${groupName}"` });
            setShowGroupsModal(false);
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: 'Error adding to group: ' + (err.response?.data?.error || err.message) });
        }
    };

    // Helper to open group picker for bulk action
    const [showBulkGroupPicker, setShowBulkGroupPicker] = useState(false);

    // ── Auto-Tag Rules State ────────────────────────────────────────────────
    const [showAutoTagModal, setShowAutoTagModal] = useState(false);
    const [autoTagRules, setAutoTagRules] = useState([]);
    const [autoTagLoading, setAutoTagLoading] = useState(false);
    const [autoTagForm, setAutoTagForm] = useState({ name: '', type: 'keyword', pattern: '', applyTag: '', expiresInHours: '' });
    const [autoTagEditing, setAutoTagEditing] = useState(null); // null = creating, object = editing
    const [autoTagFormOpen, setAutoTagFormOpen] = useState(false);
    const [autoTagSaving, setAutoTagSaving] = useState(false);

    const fetchAutoTagRules = async () => {
        setAutoTagLoading(true);
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/auto-tag-rules`);
            setAutoTagRules(res.data);
        } catch (err) {
            console.error('Failed to fetch auto-tag rules:', err);
        } finally {
            setAutoTagLoading(false);
        }
    };

    useEffect(() => { if (showAutoTagModal) fetchAutoTagRules(); }, [showAutoTagModal]);

    const handleSaveAutoTagRule = async () => {
        if (!autoTagForm.name.trim() || !autoTagForm.applyTag.trim()) {
            showToast({ type: 'error', title: 'Validation Error', message: 'Name and Tag to Apply are required.' });
            return;
        }
        if (['keyword', 'contains', 'regex'].includes(autoTagForm.type) && !autoTagForm.pattern.trim()) {
            showToast({ type: 'error', title: 'Validation Error', message: `Pattern is required for ${autoTagForm.type} rules.` });
            return;
        }
        setAutoTagSaving(true);
        try {
            const payload = {
                name: autoTagForm.name.trim(),
                type: autoTagForm.type,
                pattern: autoTagForm.pattern.trim() || null,
                applyTag: autoTagForm.applyTag.trim(),
                expiresInHours: autoTagForm.expiresInHours ? parseInt(autoTagForm.expiresInHours) : null
            };
            if (autoTagEditing) {
                await axios.put(`${import.meta.env.VITE_API_URL}/api/auto-tag-rules/${autoTagEditing.id}`, payload);
                showToast({ type: 'success', title: 'Rule Updated', message: `"${payload.name}" updated successfully.` });
            } else {
                await axios.post(`${import.meta.env.VITE_API_URL}/api/auto-tag-rules`, payload);
                showToast({ type: 'success', title: 'Rule Created', message: `"${payload.name}" is now active.` });
            }
            setAutoTagForm({ name: '', type: 'keyword', pattern: '', applyTag: '', expiresInHours: '' });
            setAutoTagEditing(null);
            setAutoTagFormOpen(false);
            fetchAutoTagRules();
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: err.response?.data?.error || err.message });
        } finally {
            setAutoTagSaving(false);
        }
    };

    const handleToggleAutoTagRule = async (rule) => {
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/auto-tag-rules/${rule.id}`, { isActive: !rule.isActive });
            fetchAutoTagRules();
        } catch (err) {
            showToast({ type: 'error', title: 'Error', message: err.message });
        }
    };

    const handleDeleteAutoTagRule = (rule) => {
        showModal({
            type: 'warning',
            title: 'Delete Auto-Tag Rule',
            message: `Delete "${rule.name}"? Contacts already tagged will keep their tags.`,
            confirmText: 'Delete',
            cancelText: 'Cancel',
            onConfirm: async () => {
                try {
                    await axios.delete(`${import.meta.env.VITE_API_URL}/api/auto-tag-rules/${rule.id}`);
                    showToast({ type: 'success', title: 'Rule Deleted', message: 'Auto-tag rule removed.' });
                    fetchAutoTagRules();
                } catch (err) {
                    showToast({ type: 'error', title: 'Error', message: err.message });
                }
            }
        });
    };

    const handleEditAutoTagRule = (rule) => {
        setAutoTagEditing(rule);
        setAutoTagForm({
            name: rule.name,
            type: rule.type,
            pattern: rule.pattern || '',
            applyTag: rule.applyTag,
            expiresInHours: rule.expiresInHours || ''
        });
        setAutoTagFormOpen(true);
    };

    const ruleTypeConfig = {
        keyword: { label: 'Keyword', icon: Hash, color: 'text-blue-400', desc: 'Exact whole-word match' },
        contains: { label: 'Contains', icon: Type, color: 'text-violet-400', desc: 'Message includes this phrase' },
        regex: { label: 'Regex', icon: Code2, color: 'text-orange-400', desc: 'Advanced pattern match' },
        ctwa: { label: 'Ad Click', icon: MousePointerClick, color: 'text-pink-400', desc: 'Contact from WhatsApp Ad' },
        first_message: { label: 'First Message', icon: Sparkles, color: 'text-emerald-400', desc: 'Brand new contact' },
    };

    const pageIds = contacts.map(c => c.id);
    const allOnPageSelected = pageIds.length > 0 && (selectAllMatching || pageIds.every(id => selectedIds.includes(id)));

    // Header checkbox: ticks or unticks the contacts on this page (keeps ticks made on other pages)
    const handleSelectAll = (e) => {
        if (e.target.checked) {
            setSelectedIds(prev => [...new Set([...prev, ...pageIds])]);
        } else {
            setSelectAllMatching(false);
            setSelectedIds(prev => prev.filter(id => !pageIds.includes(id)));
        }
    };

    const isSelected = (id) => selectAllMatching || selectedIds.includes(id);

    const handleSelectOne = (id) => {
        if (selectAllMatching) {
            // Unticking one contact while "all" is selected: keep this page ticked except that one
            setSelectAllMatching(false);
            setSelectedIds(pageIds.filter(pid => pid !== id));
            return;
        }
        if (selectedIds.includes(id)) {
            setSelectedIds(selectedIds.filter(sid => sid !== id));
        } else {
            setSelectedIds([...selectedIds, id]);
        }
    };

    // Gmail-style: once the whole page is ticked, offer to select every matching contact
    const selectAllBanner = allOnPageSelected && totalContacts > pageIds.length ? (
        <div className="px-4 py-2.5 text-sm text-center bg-primary/5 border-b border-primary/10 text-slate-700 dark:text-gray-200">
            {selectAllMatching ? (
                <>
                    All <b>{totalContacts}</b> contacts{hasFilters ? ' matching the filters' : ''} are selected.{' '}
                    <button onClick={clearSelection} className="font-semibold text-primary hover:underline">Clear selection</button>
                </>
            ) : (
                <>
                    All <b>{pageIds.length}</b> contacts on this page are selected.{' '}
                    <button onClick={() => setSelectAllMatching(true)} className="font-semibold text-primary hover:underline">
                        Select all {totalContacts} contacts
                    </button>
                </>
            )}
        </div>
    ) : null;

    const paginationBar = (
        <div className="bg-slate-50 dark:bg-background-dark/30 border-t border-slate-200 dark:border-white/5 px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500 dark:text-text-secondary">
                <label className="flex items-center gap-2">
                    <span>Show</span>
                    <select
                        value={limit}
                        onChange={(e) => handlePageSizeChange(Number(e.target.value))}
                        className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-surface-dark text-slate-900 dark:text-white text-sm py-1 pl-2 pr-8 focus:ring-1 focus:ring-primary focus:border-primary"
                    >
                        {PAGE_SIZE_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                    <span className="hidden sm:inline">per page</span>
                </label>
                <span>
                    Showing <span className="font-medium text-slate-900 dark:text-white">{Math.min((page - 1) * limit + 1, totalContacts)}</span> to <span className="font-medium text-slate-900 dark:text-white">{Math.min(page * limit, totalContacts)}</span> of <span className="font-medium text-slate-900 dark:text-white">{totalContacts}</span>
                </span>
            </div>
            <div className="flex items-center gap-2">
                <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page <= 1} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-surface-dark text-slate-500 dark:text-text-secondary text-sm hover:bg-slate-50 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 transition-colors">
                    Previous
                </button>
                <span className="text-sm text-slate-500 dark:text-text-secondary whitespace-nowrap">Page {page} of {Math.max(1, totalPages)}</span>
                <button onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page >= totalPages || totalPages === 0} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-surface-dark text-slate-500 dark:text-text-secondary text-sm hover:bg-slate-50 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 transition-colors">
                    Next
                </button>
            </div>
        </div>
    );

    return (
        <div className="flex flex-col h-full bg-slate-50 dark:bg-background-dark text-slate-900 dark:text-white font-display transition-colors duration-300">
            {/* Header */}
            <header className="hidden md:flex items-center justify-between border-b border-slate-200 dark:border-surface-dark px-4 md:px-6 py-4 bg-white dark:bg-background-dark shrink-0 transition-colors duration-300 sticky top-0 z-10">
                <div className="flex items-center gap-6 w-full">
                    {/* Search Bar relocated to Filters */}
                    <div></div>
                </div>
                <div className="flex items-center gap-4">

                    <TrialBanner />
                    <ThemeToggle />
                    <NotificationBell />
                    <UserDropdown />
                </div>
            </header>
            {/* Main Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 hide-scrollbar">
                <div className="w-full flex flex-col gap-6">

                    {/* Page Header */}
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-text-secondary mb-1">
                                <span className="hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors">Dashboard</span>
                                <span>/</span>
                                <span className="text-slate-900 dark:text-white font-medium">Contacts</span>
                            </div>
                            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Manage Contacts</h1>
                            <p className="text-slate-500 dark:text-text-secondary text-sm">View, filter and manage your subscriber list for campaigns.</p>
                        </div>
                        <div className="flex flex-wrap gap-3 w-full md:w-auto">
                            <button onClick={() => setShowLabelsModal(true)} className="flex-1 md:flex-none items-center justify-center h-10 px-4 rounded-lg bg-white dark:bg-surface-dark border border-slate-200 dark:border-surface-dark text-slate-700 dark:text-white text-sm font-medium hover:bg-slate-50 dark:hover:bg-[#2f455a] transition-colors gap-2 shadow-sm flex">
                                <Tags className="w-4 h-4" />
                                <span className="hidden sm:inline">Manage Tags</span>
                                <span className="sm:hidden">Tags</span>
                            </button>
                            <button onClick={() => setShowGroupsModal(true)} className="flex-1 md:flex-none items-center justify-center h-10 px-4 rounded-lg bg-white dark:bg-surface-dark border border-slate-200 dark:border-surface-dark text-slate-700 dark:text-white text-sm font-medium hover:bg-slate-50 dark:hover:bg-[#2f455a] transition-colors gap-2 shadow-sm flex">
                                <FolderCog className="w-4 h-4" />
                                <span className="hidden sm:inline">Manage Groups</span>
                                <span className="sm:hidden">Groups</span>
                            </button>
                            <button onClick={() => setShowAutoTagModal(true)} className="flex-1 md:flex-none items-center justify-center h-10 px-4 rounded-lg bg-white dark:bg-surface-dark border border-amber-300/60 dark:border-amber-400/20 text-amber-600 dark:text-amber-400 text-sm font-medium hover:bg-amber-50 dark:hover:bg-amber-400/10 transition-colors gap-2 shadow-sm flex">
                                <Zap className="w-4 h-4" />
                                <span className="hidden sm:inline">Auto-Tag Rules</span>
                                <span className="sm:hidden">Auto-Tag</span>
                                {autoTagRules.filter(r => r.isActive).length > 0 && (
                                    <span className="bg-amber-400 text-amber-900 text-[10px] font-bold px-1.5 py-0.5 rounded-full ml-1">{autoTagRules.filter(r => r.isActive).length}</span>
                                )}
                            </button>
                            <button
                                onClick={() => {
                                    if (contacts.length >= contactLimit && contactLimit !== -1) {
                                        showToast({ type: 'warning', title: 'Limit Reached', message: 'You have reached your contact limit. Upgrade to add more.' });
                                    } else {
                                        setContactModalTab('file');
                                        setShowContactModal(true);
                                    }
                                }}
                                className={`flex-1 md:flex-none justify-center ${contacts.length >= contactLimit && contactLimit !== -1 ? 'opacity-50 cursor-not-allowed shadow-none' : 'shadow-lg shadow-blue-500/20 active:scale-95'} bg-primary hover:bg-blue-600 text-white px-4 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 transition-all`}
                            >
                                <Plus className="w-4 h-4" />
                                <span className="hidden sm:inline">Add Contact</span>
                                <span className="sm:hidden">Add</span>
                            </button>
                        </div>
                    </div>

                    {/* Warning Banner */}
                    {contactLimit !== -1 && contacts.length > contactLimit && (
                        <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2 duration-300">
                            <div className="flex items-center gap-3">
                                <AlertTriangle className="w-6 h-6 text-amber-500" />
                                <div>
                                    <h4 className="text-amber-500 font-bold text-sm">Contact Limit Exceeded</h4>
                                    <p className="text-amber-500/80 text-xs text-left">
                                        You have <strong>{contacts.length}</strong> contacts but your plan allows <strong>{contactLimit}</strong>.
                                        {contacts.length - contactLimit} contacts are currently locked and excluded from campaigns.
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => navigate('/billing')}
                                className="bg-amber-500 text-white px-4 py-2 rounded-lg text-xs font-bold hover:bg-amber-600 transition-colors shrink-0"
                            >
                                ⚡ Upgrade Plan
                            </button>
                        </div>
                    )}

                    {/* Stats Summary */}
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4">
                        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-xl p-3 md:p-4 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-2 sm:gap-4 shadow-sm transition-colors duration-300">
                            <div className="p-3 rounded-lg bg-blue-500/10 text-blue-500 dark:text-blue-400">
                                <Users className="w-6 h-6" />
                            </div>
                            <div>
                                <p className="text-slate-500 dark:text-text-secondary text-[10px] sm:text-xs font-medium uppercase tracking-wider leading-tight">Total Contacts</p>
                                <p className="text-slate-900 dark:text-white text-lg sm:text-xl font-bold mt-1 sm:mt-0">{statusCounts?.total ?? totalContacts}</p>
                            </div>
                        </div>
                        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-xl p-3 md:p-4 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-2 sm:gap-4 shadow-sm transition-colors duration-300">
                            <div className="p-3 rounded-lg bg-red-500/10 text-red-500 dark:text-red-400">
                                <Ban className="w-6 h-6" />
                            </div>
                            <div>
                                <p className="text-slate-500 dark:text-text-secondary text-[10px] sm:text-xs font-medium uppercase tracking-wider leading-tight">Not on WhatsApp</p>
                                <p className="text-slate-900 dark:text-white text-lg sm:text-xl font-bold mt-1 sm:mt-0">{statusCounts?.notOnWhatsApp ?? contacts.filter(c => c.status === 'Not on WhatsApp').length}</p>
                            </div>
                        </div>
                        {/* NEW: Opted Out stat card */}
                        <div
                            className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-xl p-3 md:p-4 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-2 sm:gap-4 shadow-sm transition-colors duration-300 cursor-pointer hover:border-slate-400 dark:hover:border-white/20"
                            onClick={() => setStatusFilter(statusFilter === 'Opted Out' ? 'All' : 'Opted Out')}
                            title="Click to filter by Opted Out"
                        >
                            <div className={`p-3 rounded-lg ${statusFilter === 'Opted Out' ? 'bg-slate-600/20 text-slate-500' : 'bg-slate-400/10 text-slate-500 dark:text-slate-400'}`}>
                                <XCircle className="w-6 h-6" />
                            </div>
                            <div>
                                <p className="text-slate-500 dark:text-text-secondary text-[10px] sm:text-xs font-medium uppercase tracking-wider leading-tight">Opted Out</p>
                                <p className={`text-lg sm:text-xl font-bold mt-1 sm:mt-0 ${statusFilter === 'Opted Out' ? 'text-slate-600 dark:text-slate-300' : 'text-slate-900 dark:text-white'}`}>{statusCounts?.optedOut ?? contacts.filter(c => c.status === 'Opted Out').length}</p>
                            </div>
                        </div>
                        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-xl p-3 md:p-4 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-2 sm:gap-4 shadow-sm transition-colors duration-300">
                            <div className="p-3 rounded-lg bg-indigo-500/10 text-indigo-500 dark:text-indigo-400">
                                <Tags className="w-6 h-6" />
                            </div>
                            <div>
                                <p className="text-slate-500 dark:text-text-secondary text-[10px] sm:text-xs font-medium uppercase tracking-wider leading-tight">Tags</p>
                                <p className="text-slate-900 dark:text-white text-lg sm:text-xl font-bold mt-1 sm:mt-0">{availableLabels.length}</p>
                            </div>
                        </div>
                        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-xl p-3 md:p-4 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-2 sm:gap-4 shadow-sm transition-colors duration-300">
                            <div className="p-3 rounded-lg bg-purple-500/10 text-purple-500 dark:text-purple-400">
                                <Tag className="w-6 h-6" />
                            </div>
                            <div>
                                <p className="text-slate-500 dark:text-text-secondary text-[10px] sm:text-xs font-medium uppercase tracking-wider leading-tight">Groups</p>
                                <p className="text-slate-900 dark:text-white text-lg sm:text-xl font-bold mt-1 sm:mt-0">{availableGroups.length}</p>
                            </div>
                        </div>
                    </div>

                    {/* Filters & Search */}
                    <div className="flex flex-wrap gap-3 justify-between items-center bg-white dark:bg-surface-dark p-4 rounded-xl border border-slate-200 dark:border-white/5 shadow-sm transition-colors duration-300">
                        {/* Search Bar & View Mode */}
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className="flex-1 min-w-0 flex items-center rounded-lg bg-slate-100 dark:bg-background-dark h-10 px-3 border border-transparent focus-within:border-primary transition-colors">
                                <Search className="w-5 h-5 text-slate-400 dark:text-text-secondary shrink-0" />
                                <input
                                    value={tempSearch}
                                    onChange={(e) => setTempSearch(e.target.value)}
                                    className="w-full bg-transparent border-none text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-text-secondary text-sm focus:outline-none ml-2 min-w-0"
                                    placeholder="Search contacts..."
                                />
                            </div>

                            <div className="flex items-center bg-slate-100 dark:bg-background-dark rounded-lg p-1 shrink-0">
                                <button
                                    onClick={() => setViewMode('grid')}
                                    className={`p-1.5 rounded-md transition-colors ${viewMode === 'grid' ? 'bg-white dark:bg-surface-dark shadow-sm text-primary' : 'bg-transparent text-slate-500 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white'}`}
                                >
                                    <LayoutGrid className="w-4 h-4 md:w-5 md:h-5" />
                                </button>
                                <button
                                    onClick={() => setViewMode('list')}
                                    className={`p-1.5 rounded-md transition-colors ${viewMode === 'list' ? 'bg-white dark:bg-surface-dark shadow-sm text-primary' : 'bg-transparent text-slate-500 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white'}`}
                                >
                                    <List className="w-4 h-4 md:w-5 md:h-5" />
                                </button>
                            </div>
                        </div>

                        <div className="flex gap-3 shrink-0 overflow-x-auto pb-2 sm:pb-0 hide-scrollbar">
                            <div className="relative shrink-0">
                                <Filter className="absolute left-3 top-2.5 text-slate-400 dark:text-text-secondary w-4 h-4 pointer-events-none" />
                                <select
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                    className="appearance-none bg-slate-100 dark:bg-background-dark text-slate-700 dark:text-white text-sm font-medium pl-10 pr-8 py-2 rounded-lg border border-transparent hover:border-slate-300 dark:hover:border-white/10 focus:outline-none focus:border-primary focus:ring-0 cursor-pointer transition-colors"
                                >
                                    <option value="All">All Status</option>
                                    <option value="New">🟠 New</option>
                                    <option value="Active">🟢 Active</option>
                                    <option value="Not on WhatsApp">🔴 Not on WhatsApp</option>
                                    <option value="Opted Out">⛔ Opted Out</option>
                                </select>
                            </div>

                            <div className="relative shrink-0">
                                <Tag className="absolute left-3 top-2.5 text-slate-400 dark:text-text-secondary w-4 h-4 pointer-events-none" />
                                <select
                                    value={groupFilter}
                                    onChange={(e) => setGroupFilter(e.target.value)}
                                    className="appearance-none bg-slate-100 dark:bg-background-dark text-slate-700 dark:text-white text-sm font-medium pl-10 pr-8 py-2 rounded-lg border border-transparent hover:border-slate-300 dark:hover:border-white/10 focus:outline-none focus:border-primary focus:ring-0 cursor-pointer transition-colors"
                                >
                                    <option value="All">All Groups</option>
                                    {availableGroups.map(g => (
                                        <option key={g.id} value={g.name}>{g.name}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="relative shrink-0">
                                <Tags className="absolute left-3 top-2.5 text-slate-400 dark:text-text-secondary w-4 h-4 pointer-events-none" />
                                <select
                                    value={labelFilter}
                                    onChange={(e) => setLabelFilter(e.target.value)}
                                    className="appearance-none bg-slate-100 dark:bg-background-dark text-slate-700 dark:text-white text-sm font-medium pl-10 pr-8 py-2 rounded-lg border border-transparent hover:border-slate-300 dark:hover:border-white/10 focus:outline-none focus:border-primary focus:ring-0 cursor-pointer transition-colors"
                                >
                                    <option value="All">All Tags</option>
                                    {availableLabels.map(l => (
                                        <option key={l.id} value={l.id}>{l.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* Contact List View */}
                    {loading ? (
                        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-xl overflow-hidden shadow-sm transition-colors duration-300">
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm table-fixed md:table-auto">
                                    <thead className="bg-slate-50 dark:bg-background-dark/50 text-slate-500 dark:text-text-secondary font-semibold border-b border-slate-200 dark:border-white/5">
                                        <tr>
                                            <th className="px-1 md:px-6 py-4 w-8 md:w-12 text-center">
                                                <div className="size-4 rounded bg-slate-200 dark:bg-white/10 animate-pulse mx-auto"></div>
                                            </th>
                                            <th className="pl-3 pr-1 md:px-6 py-4 w-auto"><div className="h-4 w-24 bg-slate-200 dark:bg-white/10 rounded animate-pulse"></div></th>
                                            <th className="hidden md:table-cell px-4 md:px-6 py-4"><div className="h-4 w-32 bg-slate-200 dark:bg-white/10 rounded animate-pulse"></div></th>
                                            <th className="px-1 md:px-6 py-4 w-[35%] md:w-auto"><div className="h-4 w-20 bg-slate-200 dark:bg-white/10 rounded animate-pulse"></div></th>
                                            <th className="hidden md:table-cell px-4 md:px-6 py-4"><div className="h-4 w-16 bg-slate-200 dark:bg-white/10 rounded animate-pulse"></div></th>
                                            <th className="hidden md:table-cell px-4 md:px-6 py-4"><div className="h-4 w-16 bg-slate-200 dark:bg-white/10 rounded animate-pulse"></div></th>
                                            <th className="hidden md:table-cell px-2 md:px-6 py-4 w-8 md:w-12 text-right"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-slate-700 dark:text-gray-200">
                                        {[...Array(6)].map((_, i) => (
                                            <tr key={i}>
                                                <td className="px-1 md:px-6 py-4 text-center">
                                                    <div className="size-4 rounded bg-slate-100 dark:bg-white/5 animate-pulse mx-auto"></div>
                                                </td>
                                                <td className="pl-3 pr-1 md:px-6 py-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className="size-8 rounded-full bg-slate-100 dark:bg-white/5 animate-pulse shrink-0 hidden md:block"></div>
                                                        <div className="h-4 w-24 md:w-32 bg-slate-100 dark:bg-white/5 rounded animate-pulse"></div>
                                                    </div>
                                                </td>
                                                <td className="hidden md:table-cell px-4 md:px-6 py-4"><div className="h-4 w-24 bg-slate-100 dark:bg-white/5 rounded animate-pulse"></div></td>
                                                <td className="px-1 md:px-6 py-4">
                                                    <div className="flex gap-2">
                                                        <div className="h-5 w-12 rounded-full bg-slate-100 dark:bg-white/5 animate-pulse"></div>
                                                        <div className="h-5 w-16 rounded-full bg-slate-100 dark:bg-white/5 animate-pulse hidden md:block"></div>
                                                    </div>
                                                </td>
                                                <td className="hidden md:table-cell px-4 md:px-6 py-4"><div className="h-5 w-20 rounded-md bg-slate-100 dark:bg-white/5 animate-pulse"></div></td>
                                                <td className="hidden md:table-cell px-4 md:px-6 py-4"><div className="h-5 w-24 rounded-full bg-slate-100 dark:bg-white/5 animate-pulse"></div></td>
                                                <td className="hidden md:table-cell px-2 md:px-6 py-4 text-right">
                                                    <div className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-white/5 animate-pulse ml-auto"></div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ) : filteredContacts.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-20 px-4 bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-2xl shadow-sm transition-colors duration-300">
                            <div className="w-24 h-24 mb-6 rounded-full bg-slate-50 dark:bg-white/5 flex items-center justify-center border border-slate-100 dark:border-white/10">
                                <Users className="w-10 h-10 text-slate-300 dark:text-slate-600" />
                            </div>
                            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">No contacts found</h3>
                            <p className="text-slate-500 dark:text-slate-400 text-center max-w-sm mb-8">
                                {searchTerm || groupFilter !== 'All' || labelFilter !== 'All' 
                                    ? "We couldn't find any contacts matching your current filters. Try adjusting your search."
                                    : "You haven't added any contacts yet. Add your first contacts to get started."}
                            </p>
                            {!(searchTerm || groupFilter !== 'All' || labelFilter !== 'All') && (
                                <button
                                    onClick={() => {
                                        if (contacts.length >= contactLimit && contactLimit !== -1) {
                                            showToast({ type: 'warning', title: 'Limit Reached', message: 'You have reached your contact limit. Upgrade to add more.' });
                                        } else {
                                            setContactModalTab('file');
                                            setShowContactModal(true);
                                        }
                                    }}
                                    className="flex items-center gap-2 px-6 py-3 bg-primary hover:bg-blue-600 text-white rounded-xl font-semibold shadow-md shadow-primary/20 transition-all hover:-translate-y-0.5 active:scale-95"
                                >
                                    <Plus className="w-5 h-5" />
                                    Add Your First Contacts
                                </button>
                            )}
                        </div>
                    ) : viewMode === 'list' ? (
                        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-xl overflow-hidden shadow-sm transition-colors duration-300">
                            {selectAllBanner}
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm table-fixed md:table-auto">
                                    <thead className="bg-slate-50 dark:bg-background-dark/50 text-slate-500 dark:text-text-secondary font-semibold border-b border-slate-200 dark:border-white/5">
                                        <tr>
                                            <th className="px-1 md:px-6 py-4 w-8 md:w-12 text-center">
                                                <input
                                                    type="checkbox"
                                                    className="rounded border-slate-300 dark:border-gray-600 bg-white dark:bg-background-dark text-primary focus:ring-0 focus:ring-offset-0 size-4"
                                                    checked={allOnPageSelected}
                                                    onChange={handleSelectAll}
                                                />
                                            </th>
                                            <th className="pl-3 pr-1 md:px-6 py-4 w-auto">Name</th>
                                            <th className="hidden md:table-cell px-4 md:px-6 py-4">Phone Number</th>
                                            <th className="px-1 md:px-6 py-4 w-[35%] md:w-auto">Tags</th>
                                            <th className="hidden md:table-cell px-4 md:px-6 py-4">Group</th>
                                            <th className="hidden md:table-cell px-4 md:px-6 py-4">Status</th>
                                            <th className="hidden md:table-cell px-2 md:px-6 py-4 w-8 md:w-12 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-slate-700 dark:text-gray-200">
                                        {filteredContacts.map((contact, index) => {
                                            const actualIndex = (page - 1) * limit + index;
                                            const isLocked = contactLimit !== -1 && actualIndex >= contactLimit;
                                            return (
                                                <tr
                                                    key={contact.id}
                                                    onClick={() => {
                                                        if (isLocked) return;
                                                        if (viewingContact?.id === contact.id) setViewingContact(null);
                                                        else setViewingContact(contact);
                                                    }}
                                                    className={`contact-trigger hover:bg-slate-50 dark:hover:bg-white/5 transition-colors group ${isLocked ? 'cursor-default opacity-60 grayscale-[0.5]' : 'cursor-pointer'} ${isSelected(contact.id) ? 'bg-primary/5' : ''} cursor-pointer`}
                                                >
                                                    <td className="px-1 md:px-6 py-4 text-center cursor-pointer" onClick={(e) => e.stopPropagation()}>
                                                        {!isLocked && (
                                                            <input
                                                                type="checkbox"
                                                                className="rounded border-slate-300 dark:border-gray-600 bg-white dark:bg-background-dark text-primary focus:ring-0 focus:ring-offset-0 size-4 cursor-pointer"
                                                                checked={isSelected(contact.id)}
                                                                onChange={() => handleSelectOne(contact.id)}
                                                            />
                                                        )}
                                                        {isLocked && <Lock className="w-4 h-4 text-slate-400 mx-auto" />}
                                                    </td>
                                                    <td className="pl-3 pr-1 md:px-6 py-4">
                                                        <div className="flex items-center gap-2 md:gap-3">
                                                            {contact.avatarImage ? (
                                                                <div
                                                                    className="size-7 md:size-9 rounded-full bg-cover bg-center border border-slate-200 dark:border-white/10 shrink-0"
                                                                    style={{ backgroundImage: `url('${contact.avatarImage}')` }}
                                                                ></div>
                                                            ) : (
                                                                <div className={`size-7 md:size-9 rounded-full ${contact.avatarColor || 'bg-slate-400 dark:bg-slate-600'} flex items-center justify-center text-white font-bold text-[10px] md:text-xs shrink-0`}>
                                                                    {contact.initials || (contact.name ? contact.name.charAt(0).toUpperCase() : '?')}
                                                                </div>
                                                            )}
                                                            <div className="flex flex-col min-w-0">
                                                                <span className="font-medium text-slate-900 dark:text-white truncate">{renderName(contact.name, contact.phone)}</span>
                                                                {contact.email && <span className="hidden md:block text-slate-500 dark:text-text-secondary text-xs truncate">{contact.email}</span>}
                                                                <span className="md:hidden text-slate-500 dark:text-text-secondary text-[10px] font-mono mt-0.5 truncate">{contact.phone}</span>
                                                                {/* Mobile-only Groups */}
                                                                <div className="md:hidden flex flex-wrap gap-1 mt-1.5">
                                                                    {(contact.tags && contact.tags.length > 0) && (
                                                                        <>
                                                                            {contact.tags.slice(0, 1).map((tag, i) => {
                                                                                const groupMeta = availableGroups.find(g => g.name === tag);
                                                                                const tagColor = groupMeta?.color || '#6366F1';
                                                                                return (
                                                                                    <span key={i} className="px-1.5 py-0.5 rounded text-[8px] font-medium flex items-center border shrink-0" style={{ backgroundColor: `${tagColor}15`, borderColor: `${tagColor}30`, color: tagColor }}>
                                                                                        {tag}
                                                                                    </span>
                                                                                );
                                                                            })}
                                                                            {contact.tags.length > 1 && (
                                                                                <span className="px-1.5 py-0.5 rounded text-[8px] font-medium border bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 shrink-0">
                                                                                    +{contact.tags.length - 1}
                                                                                </span>
                                                                            )}
                                                                        </>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="hidden md:table-cell px-4 md:px-6 py-4 font-mono text-slate-600 dark:text-gray-300">
                                                        <span className={isSubMember && teamPolicy.phonePrivacy === 'blurred' ? 'blur-sm select-none' : ''}>
                                                            {isSubMember && teamPolicy.phonePrivacy === 'masked'
                                                                ? `****${contact.phone?.slice(-4) || ''}`
                                                                : contact.phone
                                                            }
                                                        </span>
                                                    </td>
                                                    <td className="px-1 md:px-6 py-4">
                                                        <div className="flex flex-wrap gap-1">
                                                            {(contact.labels && contact.labels.length > 0) ? (
                                                                <>
                                                                    {contact.labels.slice(0, 1).map(l => (
                                                                        <span key={l.id} className="px-1.5 py-0.5 rounded text-[8px] md:text-xs font-medium border flex items-center gap-1 shrink-0" style={{ backgroundColor: `${l.color}15`, borderColor: `${l.color}30`, color: l.color }}>
                                                                            <div className="hidden md:block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: l.color }}></div>
                                                                            {l.name}
                                                                        </span>
                                                                    ))}
                                                                    {contact.labels.length > 1 && (
                                                                        <span className="px-1.5 py-0.5 rounded text-[8px] md:text-xs font-medium border bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 shrink-0">
                                                                            +{contact.labels.length - 1}
                                                                        </span>
                                                                    )}
                                                                </>
                                                            ) : (
                                                                <span className="text-slate-400 dark:text-text-secondary text-[10px] md:text-xs italic opacity-60">No tags</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="hidden md:table-cell px-4 md:px-6 py-4">
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {(contact.tags && contact.tags.length > 0) ? contact.tags.map((tag, i) => {
                                                                const groupMeta = availableGroups.find(g => g.name === tag);
                                                                const tagColor = groupMeta?.color || '#6366F1';
                                                                return (
                                                                    <span key={i} className="px-2 py-0.5 rounded text-xs font-medium flex items-center gap-1 border" style={{ backgroundColor: `${tagColor}15`, borderColor: `${tagColor}30`, color: tagColor }}>
                                                                        <Users className="w-3 h-3" />
                                                                        {tag}
                                                                    </span>
                                                                );
                                                            }) : (
                                                                <span className="text-slate-400 dark:text-text-secondary text-xs">—</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="hidden md:table-cell px-2 md:px-6 py-4">
                                                        <div className="flex items-center gap-1.5 md:gap-2">
                                                            {(contact.status === 'Active') && (
                                                                <>
                                                                    <div className="size-1.5 md:size-2 rounded-full bg-emerald-500 animate-pulse"></div>
                                                                    <span className="text-emerald-500 dark:text-emerald-400 font-medium text-[10px] md:text-xs">Active</span>
                                                                </>
                                                            )}
                                                            {(contact.status === 'New' || contact.status === null || contact.status === undefined) && (
                                                                <>
                                                                    <div className="size-1.5 md:size-2 rounded-full bg-orange-400"></div>
                                                                    <span className="text-orange-500 dark:text-orange-400 font-medium text-[10px] md:text-xs">New</span>
                                                                </>
                                                            )}
                                                            {contact.status === 'Not on WhatsApp' && (
                                                                <>
                                                                    <div className="size-1.5 md:size-2 rounded-full bg-red-500"></div>
                                                                    <span className="text-red-500 dark:text-red-400 font-medium text-[10px] md:text-xs leading-tight">Not on WhatsApp</span>
                                                                </>
                                                            )}
                                                            {contact.status === 'Opted Out' && (
                                                                <>
                                                                    <div className="size-1.5 md:size-2 rounded-full bg-slate-400"></div>
                                                                    <span className="text-slate-400 dark:text-slate-500 font-medium text-[10px] md:text-xs line-through">Opted Out</span>
                                                                </>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="hidden md:table-cell px-2 md:px-6 py-4 text-right">
                                                        <button className="text-slate-400 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 transition-colors">
                                                            <MoreVertical className="w-4 h-4 md:w-5 md:h-5" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {paginationBar}
                        </div>
                    ) : (
                        <>
                        <div className="flex items-center gap-2 mb-3 text-sm text-slate-600 dark:text-text-secondary">
                            <input
                                type="checkbox"
                                className="rounded border-slate-300 dark:border-gray-600 bg-white dark:bg-background-dark text-primary focus:ring-0 focus:ring-offset-0 size-4"
                                checked={allOnPageSelected}
                                onChange={handleSelectAll}
                            />
                            <span>Select this page</span>
                        </div>
                        {selectAllBanner && <div className="mb-3 rounded-xl overflow-hidden">{selectAllBanner}</div>}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                            {filteredContacts.map((contact, index) => {
                                // We need actual index in the full sorted list for locking
                                const actualIndex = (page - 1) * limit + index;
                                const isLocked = contactLimit !== -1 && actualIndex >= contactLimit;

                                return (
                                    <div
                                        key={contact.id}
                                        onClick={() => {
                                            if (isLocked) return;
                                            if (viewingContact?.id === contact.id) setViewingContact(null);
                                            else setViewingContact(contact);
                                        }}
                                        className={`contact-trigger group bg-white dark:bg-surface-dark border transition-all duration-200 rounded-xl p-4 flex flex-col items-center text-center gap-3 relative overflow-hidden ${isLocked ? 'cursor-default opacity-80 grayscale-[0.2] border-slate-200 dark:border-white/5' : 'cursor-pointer border-slate-200 dark:border-white/5 hover:border-slate-300 dark:hover:border-white/10 hover:shadow-lg'} ${isSelected(contact.id) ? 'border-primary/50 shadow-[0_0_15px_rgba(37,99,235,0.1)]' : ''} cursor-pointer`}
                                    >
                                        {/* Locked Overlay */}
                                        {isLocked && (
                                            <div className="absolute inset-0 z-20 bg-slate-100/40 dark:bg-background-dark/40 backdrop-blur-[1px] flex flex-col items-center justify-center p-4">
                                                <div className="bg-white dark:bg-surface-dark p-2 rounded-full shadow-lg border border-slate-200 dark:border-white/10 mb-2">
                                                    <Lock className="w-5 h-5 text-slate-500" />
                                                </div>
                                                <span className="text-[10px] font-bold text-slate-600 dark:text-text-secondary uppercase tracking-tighter">Locked</span>
                                            </div>
                                        )}
                                        {/* Selection Overlay/Checkbox */}
                                        {!isLocked && (
                                            <div className="absolute top-3 right-3 z-10">
                                                <input
                                                    type="checkbox"
                                                    className="rounded border-slate-300 dark:border-gray-600 bg-white dark:bg-background-dark text-primary focus:ring-0 focus:ring-offset-0 size-3.5 cursor-pointer"
                                                    checked={isSelected(contact.id)}
                                                    onChange={() => handleSelectOne(contact.id)}
                                                />
                                            </div>
                                        )}
                                        {/* Action Menu (Hover) */}
                                        <button className="absolute top-3 left-3 z-10 text-text-secondary hover:text-white p-1 rounded-lg hover:bg-white/10 transition-all opacity-0 group-hover:opacity-100 focus:opacity-100">
                                            <MoreVertical className="w-4 h-4" />
                                        </button>
                                        {/* Centered Avatar */}
                                        {contact.avatarImage ? (
                                            <div
                                                className="size-16 rounded-full bg-cover bg-center border-4 border-surface-dark shadow-lg ring-1 ring-white/10"
                                                style={{ backgroundImage: `url('${contact.avatarImage}')` }}
                                            ></div>
                                        ) : (
                                            <div className={`size-16 rounded-full ${contact.avatarColor || 'bg-gradient-to-br from-indigo-500 to-purple-600'} flex items-center justify-center text-white font-bold text-2xl border-4 border-surface-dark shadow-lg ring-1 ring-white/10`}>
                                                {contact.initials || contact.name?.charAt(0) || 'U'}
                                            </div>
                                        )}
                                        {/* Basic Info */}
                                        <div className="flex flex-col gap-0.5 w-full z-0">
                                            <h3 className="font-bold text-white text-base truncate w-full px-2">{renderName(contact.name, contact.phone)}</h3>
                                            <p className="text-gray-300 text-xs font-mono tracking-wide">
                                                <span className={isSubMember && teamPolicy.phonePrivacy === 'blurred' ? 'blur-sm select-none' : ''}>
                                                    {isSubMember && teamPolicy.phonePrivacy === 'masked'
                                                        ? `****${contact.phone?.slice(-4) || ''}`
                                                        : contact.phone
                                                    }
                                                </span>
                                            </p>
                                            {contact.email && <p className="text-text-secondary text-[10px] truncate w-full px-4 text-opacity-80">{contact.email}</p>}
                                        </div>
                                        {/* Labels */}
                                        <div className="flex flex-wrap justify-center gap-1 w-full px-1">
                                            {(contact.labels && contact.labels.length > 0) ? contact.labels.map(l => (
                                                <span key={l.id} className="px-1.5 py-0.5 rounded-md text-[9px] font-bold border flex items-center gap-1" style={{ backgroundColor: `${l.color}15`, borderColor: `${l.color}30`, color: l.color }}>
                                                    <div className="w-1 h-1 rounded-full" style={{ backgroundColor: l.color }}></div>
                                                    {l.name}
                                                </span>
                                            )) : (
                                                <span className="text-text-secondary text-[10px] italic opacity-40">No labels</span>
                                            )}
                                        </div>
                                        {/* Groups */}
                                        <div className="flex flex-wrap justify-center gap-1 w-full px-1">
                                            {(contact.tags && contact.tags.length > 0) ? contact.tags.map((tag, i) => {
                                                const groupMeta = availableGroups.find(g => g.name === tag);
                                                const tagColor = groupMeta?.color || '#3B82F6';
                                                return (
                                                    <span key={i} className="px-1.5 py-0.5 rounded-md text-[9px] font-bold border flex items-center gap-1" style={{ backgroundColor: `${tagColor}15`, borderColor: `${tagColor}30`, color: tagColor }}>
                                                        <Users className="w-2.5 h-2.5" />
                                                        {tag}
                                                    </span>
                                                );
                                            }) : (
                                                <span className="text-text-secondary text-[10px] italic opacity-40">No group</span>
                                            )}
                                        </div>
                                        <div className="h-px bg-white/5 w-3/4 my-1"></div>
                                        {/* Status Badge */}
                                        <div className="mt-auto">
                                            {contact.status === 'Active' && (
                                                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                                                    <div className="size-1.5 rounded-full bg-emerald-500 animate-pulse"></div>
                                                    <span className="text-emerald-400 font-bold text-[10px] uppercase tracking-wide">Active</span>
                                                </div>
                                            )}
                                            {(contact.status === 'New' || contact.status === null || contact.status === undefined) && (
                                                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-500/10 border border-orange-500/20">
                                                    <div className="size-1.5 rounded-full bg-orange-400"></div>
                                                    <span className="text-orange-400 font-bold text-[10px] uppercase tracking-wide">New</span>
                                                </div>
                                            )}
                                            {contact.status === 'Not on WhatsApp' && (
                                                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/10 border border-red-500/20">
                                                    <div className="size-1.5 rounded-full bg-red-500"></div>
                                                    <span className="text-red-400 font-bold text-[10px] uppercase tracking-wide">Not on WhatsApp</span>
                                                </div>
                                            )}
                                            {contact.status === 'Opted Out' && (
                                                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-400/10 border border-slate-400/20">
                                                    <div className="size-1.5 rounded-full bg-slate-400"></div>
                                                    <span className="text-slate-400 font-bold text-[10px] uppercase tracking-wide line-through">Opted Out</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        <div className="mt-4 bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/5 rounded-xl overflow-hidden">
                            {paginationBar}
                        </div>
                        </>
                    )}
                </div>
            </div>
            {/* Floating Action Bar */}
            {
                selectedCount > 0 && (
                    <div className="fixed bottom-4 md:bottom-8 left-1/2 transform -translate-x-1/2 bg-primary text-white px-4 md:px-6 py-3 rounded-full shadow-2xl flex items-center gap-3 md:gap-6 z-50 animate-in slide-in-from-bottom-5 duration-300 w-[95%] md:w-auto justify-center max-w-full overflow-x-auto hide-scrollbar">
                        <div className="flex items-center gap-3 border-r border-white/20 pr-4">
                            <span className="bg-white text-primary font-bold rounded-full min-w-6 h-6 px-1.5 flex items-center justify-center text-xs">{selectedCount}</span>
                            <span className="font-medium text-sm">Selected</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <button onClick={handleBulkDelete} className="p-2 hover:bg-white/20 rounded-full transition-colors" title="Delete">
                                <Trash2 className="w-5 h-5" />
                            </button>
                            <button onClick={() => setShowBulkGroupPicker(true)} className="p-2 hover:bg-white/20 rounded-full transition-colors" title="Add to Group">
                                <FolderPlus className="w-5 h-5" />
                            </button>
                            <button className="p-2 hover:bg-white/20 rounded-full transition-colors" title="Export">
                                <Download className="w-5 h-5" />
                            </button>
                        </div>
                        <button
                            onClick={clearSelection}
                            className="ml-2 text-xs font-semibold uppercase tracking-wider hover:text-white/80"
                        >
                            Cancel
                        </button>
                    </div>
                )
            }
            {/* Bulk Group Picker Modal */}
            {
                showBulkGroupPicker && (
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
                        <div className="bg-surface-dark border border-white/10 rounded-2xl p-4 md:p-6 w-full max-w-sm shadow-2xl">
                            <h3 className="text-lg font-bold text-white mb-4">Add selection to group</h3>
                            <div className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar mb-4">
                                {availableGroups.map(g => (
                                    <button
                                        key={g.id}
                                        onClick={() => { handleBulkAddToGroup(g.name); setShowBulkGroupPicker(false); }}
                                        className="w-full text-left px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-white transition-colors flex items-center justify-between group"
                                    >
                                        <span>{g.name}</span>
                                        <Plus className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                                    </button>
                                ))}
                                {availableGroups.length === 0 && (
                                    <p className="text-text-secondary text-sm text-center py-4">No groups available. Create one first.</p>
                                )}
                            </div>
                            <button onClick={() => setShowBulkGroupPicker(false)} className="w-full py-2 text-text-secondary hover:text-white transition-colors">Cancel</button>
                        </div>
                    </div>
                )
            }
            {/* Contact Details Slide-over Redesign */}
            <div ref={contactPanelRef} className={`fixed inset-y-0 right-0 w-full sm:w-96 bg-slate-50 dark:bg-[#111b21] shadow-[0_0_40px_rgba(0,0,0,0.1)] transform transition-transform duration-300 ease-in-out z-50 ${viewingContact ? 'translate-x-0' : 'translate-x-full'}`}>
                {viewingContact && (
                    <div className="h-full flex flex-col items-stretch overflow-hidden">

                        {/* Clean Close Button (using requested color) */}
                        <div className="flex justify-end p-4 shrink-0 bg-[#233648]">
                            <button onClick={() => setViewingContact(null)} className="p-2 text-white/70 hover:text-white hover:bg-white/10 rounded-full transition-all">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Centered Profile Section (No Banner) */}
                        <div className="px-4 md:px-6 pb-6 flex flex-col items-center bg-white dark:bg-surface-dark border-b border-slate-200 dark:border-white/5 rounded-b-3xl shadow-sm z-10 shrink-0 animate-in fade-in slide-in-from-top-4 duration-500">
                            {viewingContact.avatarImage ? (
                                <div className="w-24 h-24 rounded-3xl bg-cover bg-center border-4 border-slate-50 dark:border-[#111b21] shadow-md mb-4" style={{ backgroundImage: `url('${viewingContact.avatarImage}')` }}></div>
                            ) : (
                                <div className={`w-24 h-24 rounded-3xl ${viewingContact.avatarColor || 'bg-gradient-to-br from-indigo-500 to-purple-600'} flex items-center justify-center text-white text-3xl font-bold border-4 border-slate-50 dark:border-[#111b21] shadow-md mb-4`}>
                                    {viewingContact.initials || viewingContact.name[0]}
                                </div>
                            )}
                            <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-1 text-center">{renderName(viewingContact.name, viewingContact.phone)}</h2>
                            <p className="text-slate-500 dark:text-text-secondary font-mono flex items-center gap-1.5 bg-slate-50 dark:bg-white/5 px-3 py-1 rounded-lg text-xs">
                                <Phone className="w-3.5 h-3.5" />
                                <span className={isSubMember && teamPolicy.phonePrivacy === 'blurred' ? 'blur-sm select-none' : ''}>
                                    {isSubMember && teamPolicy.phonePrivacy === 'masked'
                                        ? `****${viewingContact.phone?.slice(-4) || ''}`
                                        : viewingContact.phone
                                    }
                                </span>
                            </p>

                            {/* Quick Actions (Functional) */}
                            <div className="flex w-full gap-3 mt-6">
                                <button
                                    onClick={() => navigate('/whatsapp', { state: { startChatWith: viewingContact } })}
                                    className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-primary hover:bg-blue-600 text-white rounded-xl font-bold shadow-md shadow-primary/20 transition-all hover:-translate-y-0.5"
                                >
                                    <MessageSquare className="w-5 h-5" />
                                    Message
                                </button>
                                <button
                                    onClick={() => {
                                        setEditingContact(viewingContact);
                                        setNewContact({
                                            name: viewingContact.name,
                                            phone: viewingContact.phone,
                                            email: viewingContact.email || '',
                                            tags: (viewingContact.tags || []).join(', '),
                                            labelId: viewingContact.labels?.[0]?.id || ''
                                        });
                                        setShowAddModal(true);
                                    }}
                                    className="p-2.5 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-white rounded-xl transition-colors tooltip" title="Edit Contact"
                                >
                                    <Edit2 className="w-5 h-5" />
                                </button>
                                <button
                                    onClick={() => handleDeleteContact(viewingContact)}
                                    className="p-2.5 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400 rounded-xl transition-colors tooltip" title="Delete Contact"
                                >
                                    <Trash2 className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        {/* Scrollable Details Flow */}
                        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 bg-slate-50 dark:bg-[#111b21]">

                            {/* Contact Info Card */}
                            <div className="bg-white dark:bg-surface-dark rounded-2xl p-4 border border-slate-200 dark:border-white/5 shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500 delay-100 fill-mode-both">
                                <div className="flex items-center gap-2 mb-4 text-slate-800 dark:text-white font-semibold">
                                    <User className="w-4 h-4 text-primary" />
                                    <h3>Information</h3>
                                </div>
                                <div className="space-y-4">
                                    <div>
                                        <p className="text-xs text-slate-500 dark:text-text-secondary uppercase tracking-wider mb-1">Email Address</p>
                                        <p className="text-sm font-medium text-slate-900 dark:text-gray-200">
                                            {viewingContact.email ? viewingContact.email : <span className="text-slate-400 italic">Not provided</span>}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-slate-500 dark:text-text-secondary uppercase tracking-wider mb-1">WhatsApp Status</p>
                                        {viewingContact.status === 'Active' ? (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                                                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></div> Active
                                            </span>
                                        ) : viewingContact.status === 'Not on WhatsApp' ? (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-bold">
                                                <div className="w-1.5 h-1.5 rounded-full bg-red-500"></div> Not on WhatsApp
                                            </span>
                                        ) : viewingContact.status === 'Opted Out' ? (
                                            <div className="space-y-1.5">
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-400/10 text-slate-500 dark:text-slate-400 text-xs font-bold">
                                                    <div className="w-1.5 h-1.5 rounded-full bg-slate-400"></div>
                                                    <span className="line-through">Opted Out</span>
                                                </span>
                                                <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-snug">⛔ This contact opted out and will not receive marketing broadcasts.</p>
                                            </div>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-orange-500/10 text-orange-600 dark:text-orange-400 text-xs font-bold">
                                                <div className="w-1.5 h-1.5 rounded-full bg-orange-400"></div> New
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Groups Card */}
                            <div className="bg-white dark:bg-surface-dark rounded-2xl p-4 border border-slate-200 dark:border-white/5 shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500 delay-200 fill-mode-both">
                                <div className="flex items-center gap-2 mb-4 text-slate-800 dark:text-white font-semibold">
                                    <Users className="w-4 h-4 text-indigo-500" />
                                    <h3>Groups</h3>
                                </div>

                                {/* Selected Groups Pills */}
                                <div className="flex flex-wrap gap-2 mb-4 min-h-[32px]">
                                    {(viewingContact.tags && viewingContact.tags.length > 0) ? viewingContact.tags.map((tag, i) => (
                                        <span key={i} className="pl-2.5 pr-1 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20 text-indigo-700 dark:text-indigo-400 text-xs font-bold flex items-center gap-1.5 group shadow-sm transition-all hover:border-indigo-300">
                                            {tag}
                                            <button
                                                onClick={() => handleToggleGroup(viewingContact, tag)}
                                                className="p-1 rounded-md hover:bg-indigo-200 dark:hover:bg-indigo-500/30 transition-colors opacity-60 hover:opacity-100 text-indigo-800 dark:text-indigo-300"
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </span>
                                    )) : (
                                        <span className="text-xs text-slate-400 italic py-2">No groups assigned</span>
                                    )}
                                </div>

                                {/* Group Selector (Inbox Style) */}
                                <div className="relative" tabIndex={0} onBlur={(e) => {
                                    if (!e.currentTarget.contains(e.relatedTarget)) {
                                        setShowGroupPickerFor(null);
                                    }
                                }}>
                                    <button
                                        onClick={() => setShowGroupPickerFor(showGroupPickerFor === viewingContact.id ? null : viewingContact.id)}
                                        className="w-full text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all font-bold cursor-pointer shadow-sm hover:border-slate-300 dark:hover:border-white/20 flex items-center justify-between"
                                    >
                                        <span className="truncate">
                                            {(viewingContact.tags && viewingContact.tags.length > 0) ? viewingContact.tags[0] : "+ Add to group..."}
                                            {(viewingContact.tags && viewingContact.tags.length > 1) && ` (+${viewingContact.tags.length - 1})`}
                                        </span>
                                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                    </button>

                                    {showGroupPickerFor === viewingContact.id && (
                                        <div className="absolute top-full left-0 right-0 pt-2 z-50">
                                            <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl py-2 animate-in fade-in zoom-in-95 duration-200 max-h-60 overflow-y-auto custom-scrollbar">
                                                {availableGroups.length === 0 ? (
                                                    <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 italic">No groups found</div>
                                                ) : (
                                                    availableGroups.map((g) => {
                                                        const isSelected = (viewingContact.tags || []).includes(g.name);
                                                        return (
                                                            <button
                                                                key={g.id}
                                                                onMouseDown={(e) => {
                                                                    e.preventDefault();
                                                                    handleToggleGroup(viewingContact, g.name);
                                                                }}
                                                                className="w-full text-left px-4 py-3 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors flex items-center justify-between"
                                                            >
                                                                <span className={isSelected ? 'font-bold text-indigo-600 dark:text-indigo-400' : 'font-medium'}>
                                                                    {g.name}
                                                                </span>
                                                                {isSelected && <CheckCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
                                                            </button>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Labels Card */}
                            <div className="bg-white dark:bg-surface-dark rounded-2xl p-4 border border-slate-200 dark:border-white/5 shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500 delay-300 fill-mode-both">
                                <div className="flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-2 text-slate-800 dark:text-white font-semibold">
                                        <Tag className="w-4 h-4 text-purple-500" />
                                        <h3>Tags</h3>
                                    </div>
                                    <button
                                        onClick={() => setShowLabelsModal(true)}
                                        className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-500/10 px-2 py-1 rounded transition-colors"
                                    >
                                        Manage
                                    </button>
                                </div>

                                {/* Selected Labels Pills */}
                                <div className="flex flex-wrap gap-2 mb-4 min-h-[32px]">
                                    {(viewingContact.labels && viewingContact.labels.length > 0) ? viewingContact.labels.map(l => (
                                        <span key={l.id} className="pl-3 pr-1.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all" style={{ backgroundColor: `${l.color}15`, borderColor: `${l.color}30`, color: l.color }}>
                                            <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: l.color }}></div>
                                            {l.name}
                                            <button
                                                onClick={() => handleToggleLabel(viewingContact, l)}
                                                className="p-1 rounded-md opacity-60 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-colors ml-1"
                                                style={{ color: l.color }}
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </span>
                                    )) : (
                                        <span className="text-xs text-slate-400 italic py-2">No tags assigned</span>
                                    )}
                                </div>

                                {/* Label Selector (Inbox Style) */}
                                <div className="relative" tabIndex={0} onBlur={(e) => {
                                    if (!e.currentTarget.contains(e.relatedTarget)) {
                                        setShowLabelPickerFor(null);
                                    }
                                }}>
                                    <button
                                        onClick={() => setShowLabelPickerFor(showLabelPickerFor === viewingContact.id ? null : viewingContact.id)}
                                        className="w-full text-xs bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all font-bold cursor-pointer shadow-sm hover:border-slate-300 dark:hover:border-white/20 flex items-center justify-between"
                                        disabled={isUpdatingLabel}
                                    >
                                        <span className="truncate">
                                            {(viewingContact.labels && viewingContact.labels.length > 0) ? viewingContact.labels[0].name : "+ Add tag..."}
                                            {(viewingContact.labels && viewingContact.labels.length > 1) && ` (+${viewingContact.labels.length - 1})`}
                                        </span>
                                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                    </button>

                                    {showLabelPickerFor === viewingContact.id && (
                                        <div className="absolute top-full left-0 right-0 pt-2 z-50">
                                            <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl py-2 animate-in fade-in zoom-in-95 duration-200 max-h-60 overflow-y-auto custom-scrollbar">
                                                {availableLabels.length === 0 ? (
                                                    <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 italic text-center">No tags found</div>
                                                ) : (
                                                    availableLabels.map(label => {
                                                        const isSelected = (viewingContact.labels || []).some(l => l.id === label.id);
                                                        return (
                                                            <button
                                                                key={label.id}
                                                                onMouseDown={(e) => {
                                                                    e.preventDefault();
                                                                    handleToggleLabel(viewingContact, label);
                                                                }}
                                                                className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg transition-colors text-left"
                                                            >
                                                                <div className="flex items-center gap-3">
                                                                    <div className="w-3 h-3 rounded-full shadow-sm" style={{ backgroundColor: label.color }}></div>
                                                                    <span className={`text-sm ${isSelected ? 'font-bold text-purple-600 dark:text-purple-400' : 'text-slate-700 dark:text-white font-medium'}`}>
                                                                        {label.name}
                                                                    </span>
                                                                </div>
                                                                {isSelected && <CheckCircle className="w-4 h-4 text-purple-600 dark:text-purple-400" />}
                                                            </button>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
            {/* ── Unified Contact Modal (3 tabs) ─────────────────────────── */}
            {showContactModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
                    <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl w-full max-w-[600px] shadow-2xl animate-in fade-in zoom-in duration-300 overflow-hidden flex flex-col max-h-[95vh] min-h-[85vh]">

                        {/* Header */}
                        <div className="flex items-center justify-between px-4 md:px-6 py-4 border-b border-slate-200 dark:border-white/10 shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="p-2 rounded-xl bg-indigo-50 dark:bg-primary/10 text-primary">
                                    <UserPlus className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Add Contacts</h3>
                                    <p className="text-xs text-slate-500 dark:text-text-secondary">Upload a file, sync Google, or add manually</p>
                                </div>
                            </div>
                            <button
                                onClick={() => {
                                    setShowContactModal(false);
                                    setNewContact({ name: '', phone: '', email: '', tags: '', labelId: '' });
                                    setBulkImportGroups([]);
                                    setBulkImportLabelIds([]);
                                    setCountryCodePrefix('');
                                    setImportProcessing(null);
                                    setImportValidationPreview(null);
                                    setActiveFilter('all');
                                }}
                                className="p-2 rounded-lg text-slate-500 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Tabs */}
                        {!importValidationPreview && !importProcessing && (
                            <div className="flex border-b border-white/10 shrink-0">
                                {[
                                    { id: 'file', label: 'Upload CSV/VCF', shortLabel: 'Upload', icon: UploadCloud },
                                    { id: 'google', label: 'Google Contacts', shortLabel: 'Google', icon: Users },
                                    { id: 'manual', label: 'Add Manually', shortLabel: 'Manual', icon: UserPlus },
                                ].map(tab => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setContactModalTab(tab.id)}
                                        className={`flex-1 flex items-center justify-center gap-1.5 py-3.5 text-xs font-bold transition-all border-b-2 ${contactModalTab === tab.id
                                            ? 'text-indigo-600 dark:text-white border-indigo-600 dark:border-white bg-indigo-50 dark:bg-white/10'
                                            : 'text-slate-500 dark:text-text-secondary border-transparent hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/5'
                                            }`}
                                    >
                                        <tab.icon className="w-3.5 h-3.5" />
                                        <span className="hidden sm:inline">{tab.label}</span>
                                        <span className="sm:hidden">{tab.shortLabel}</span>
                                    </button>
                                ))}
                            </div>
                        )}

                        {/* Tab Content */}
                        <div className="overflow-y-auto flex-1 custom-scrollbar">

                            {importProcessing && (
                                <ImportSortingBins
                                    contacts={importProcessing.contacts}
                                    fileName={importProcessing.fileName}
                                    onFinished={() => {
                                        setImportValidationPreview(importProcessing.contacts.map((c, i) => ({ ...c, _rowId: i })));
                                        setImportProcessing(null);
                                    }}
                                />
                            )}

                            {!importProcessing && (contactModalTab === 'file' || importValidationPreview) && (
                                <div className="p-4 md:p-6 space-y-4">
                                    {importValidationPreview ? (
                                        <div className="space-y-4 animate-in fade-in zoom-in-95 duration-300">
                                            <div className="flex flex-col items-center justify-center gap-3 border-b border-slate-100 dark:border-white/5 pb-3 text-center">
                                                <div>
                                                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center justify-center gap-2">
                                                        <span>Validation Report</span>
                                                        <span className="text-[10px] bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-text-secondary px-2 py-0.5 rounded-full font-medium">Ready</span>
                                                    </h4>
                                                    <p className="text-[11px] text-slate-500 dark:text-text-secondary mt-0.5">Filter results to inspect import errors</p>
                                                </div>

                                                {/* Interactive Filters */}
                                                <div className="flex flex-wrap justify-center gap-1.5 text-xs font-bold shrink-0">
                                                    <button
                                                        onClick={() => setActiveFilter('all')}
                                                        className={`px-3 py-1.5 rounded-xl transition-all border ${activeFilter === 'all' ? 'bg-slate-950 dark:bg-white text-white dark:text-black border-transparent shadow-sm' : 'bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-text-secondary border-slate-200 dark:border-white/5 hover:bg-slate-100 dark:hover:bg-white/10'}`}
                                                    >
                                                        All ({importValidationPreview.length})
                                                    </button>
                                                    <button
                                                        onClick={() => setActiveFilter('valid')}
                                                        className={`px-3 py-1.5 rounded-xl transition-all border flex items-center gap-1 ${activeFilter === 'valid' ? 'bg-emerald-500 text-white border-transparent shadow-lg shadow-emerald-500/20' : 'bg-slate-50 dark:bg-white/5 text-emerald-600 dark:text-emerald-400 border-slate-200 dark:border-white/5 hover:bg-emerald-50/50 dark:hover:bg-emerald-500/5'}`}
                                                    >
                                                        <CheckCircle className="w-3.5 h-3.5" />
                                                        Valid ({importValidationPreview.filter(c => c.isValid).length})
                                                    </button>
                                                    <button
                                                        onClick={() => setActiveFilter('duplicate')}
                                                        className={`px-3 py-1.5 rounded-xl transition-all border flex items-center gap-1 ${activeFilter === 'duplicate' ? 'bg-amber-500 text-white border-transparent shadow-lg shadow-amber-500/20' : 'bg-slate-50 dark:bg-white/5 text-amber-600 dark:text-amber-400 border-slate-200 dark:border-white/5 hover:bg-amber-50/50 dark:hover:bg-amber-500/5'}`}
                                                    >
                                                        <Tags className="w-3.5 h-3.5" />
                                                        Duplicate ({importValidationPreview.filter(c => c.isDuplicate).length})
                                                    </button>
                                                    <button
                                                        onClick={() => setActiveFilter('exists')}
                                                        className={`px-3 py-1.5 rounded-xl transition-all border flex items-center gap-1 ${activeFilter === 'exists' ? 'bg-blue-500 text-white border-transparent shadow-lg shadow-blue-500/20' : 'bg-slate-50 dark:bg-white/5 text-blue-600 dark:text-blue-400 border-slate-200 dark:border-white/5 hover:bg-blue-50/50 dark:hover:bg-blue-500/5'}`}
                                                    >
                                                        <CheckCircle className="w-3.5 h-3.5" />
                                                        Exists ({importValidationPreview.filter(c => c.alreadyExists).length})
                                                    </button>
                                                    <button
                                                        onClick={() => setActiveFilter('invalid')}
                                                        className={`px-3 py-1.5 rounded-xl transition-all border flex items-center gap-1 ${activeFilter === 'invalid' ? 'bg-red-500 text-white border-transparent shadow-lg shadow-red-500/20' : 'bg-slate-50 dark:bg-white/5 text-red-600 dark:text-red-400 border-slate-200 dark:border-white/5 hover:bg-red-50/50 dark:hover:bg-red-500/5'}`}
                                                    >
                                                        <AlertTriangle className="w-3.5 h-3.5" />
                                                        Invalid ({importValidationPreview.filter(c => !c.isValid && !c.isDuplicate && !c.alreadyExists).length})
                                                    </button>
                                                </div>
                                            </div>

                                            <div
                                                className="h-[340px] overflow-y-auto custom-scrollbar border border-slate-200 dark:border-white/10 rounded-2xl bg-slate-50/50 dark:bg-black/10 p-3 space-y-2"
                                            >
                                                <AnimatePresence initial={false}>
                                                    {importValidationPreview
                                                        .filter(c => {
                                                            if (activeFilter === 'valid') return c.isValid;
                                                            if (activeFilter === 'duplicate') return c.isDuplicate;
                                                            if (activeFilter === 'exists') return c.alreadyExists;
                                                            if (activeFilter === 'invalid') return !c.isValid && !c.isDuplicate && !c.alreadyExists;
                                                            return true;
                                                        })
                                                        .map((contact, idx) => (
                                                            <motion.div
                                                                key={contact._rowId ?? `${contact.phone || 'no-phone'}-${idx}`}
                                                                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                                                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                                                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                                                                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                                                                className={`group relative flex items-center justify-between p-3 rounded-xl text-sm transition-all border hover:shadow-md ${contact.isValid
                                                                    ? 'bg-white dark:bg-surface-dark border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                                                                    : 'bg-red-50/40 dark:bg-red-950/10 border-red-100 dark:border-red-900/20 hover:border-red-200 dark:hover:border-red-900/40'}`}
                                                            >
                                                                <div className="flex items-center gap-3 overflow-hidden">
                                                                    <div className={`p-2 rounded-lg ${contact.isValid ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-500' : 'bg-red-50 dark:bg-red-500/10 text-red-500'}`}>
                                                                        {contact.isValid ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                                                                    </div>
                                                                    <div className="truncate flex flex-col">
                                                                        <span className="font-bold text-slate-800 dark:text-slate-200 truncate leading-tight transition-colors group-hover:text-slate-900 dark:group-hover:text-white">
                                                                            {contact.name || <span className="italic font-normal text-slate-400">Missing Name</span>}
                                                                        </span>
                                                                        <span className="text-xs text-slate-500 dark:text-text-secondary truncate mt-0.5 leading-tight">
                                                                            {contact.phone || <span className="italic text-slate-400">Missing Phone</span>}
                                                                        </span>
                                                                        {(contact.tags?.length > 0 || contact.labels?.length > 0) && (
                                                                            <div className="flex gap-1 mt-1 flex-wrap">
                                                                                {contact.tags?.map((g, i) => (
                                                                                    <span key={`g-${i}`} className="text-[9px] bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded">
                                                                                        {g}
                                                                                    </span>
                                                                                ))}
                                                                                {contact.labels?.map((l, i) => (
                                                                                    <span key={`l-${i}`} className="text-[9px] px-1.5 py-0.5 rounded text-white" style={{ backgroundColor: l.color || '#3B82F6' }}>
                                                                                        {l.name}
                                                                                    </span>
                                                                                ))}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                {/* Status Badges */}
                                                                <div className="flex flex-wrap gap-1 shrink-0 ml-2">
                                                                    {contact.alreadyExists && (
                                                                        <span className="text-[9px] font-extrabold text-blue-600 dark:text-blue-400 bg-blue-100/50 dark:bg-blue-500/10 px-2 py-0.5 rounded-md uppercase tracking-wider">Already Exists</span>
                                                                    )}
                                                                    {!contact.isValid && !contact.alreadyExists && (
                                                                        <>
                                                                            {!contact.name && (
                                                                                <span className="text-[9px] font-extrabold text-red-500 dark:text-red-400 bg-red-100/50 dark:bg-red-500/10 px-2 py-0.5 rounded-md uppercase tracking-wider">No Name</span>
                                                                            )}
                                                                            {!contact.phone && (
                                                                                <span className="text-[9px] font-extrabold text-red-500 dark:text-red-400 bg-red-100/50 dark:bg-red-500/10 px-2 py-0.5 rounded-md uppercase tracking-wider">No Phone</span>
                                                                            )}
                                                                            {contact.isDuplicate && (
                                                                                <span className="text-[9px] font-extrabold text-amber-600 dark:text-amber-400 bg-amber-100/50 dark:bg-amber-500/10 px-2 py-0.5 rounded-md uppercase tracking-wider">Duplicate In File</span>
                                                                            )}
                                                                        </>
                                                                    )}
                                                                </div>
                                                            </motion.div>
                                                        ))}
                                                </AnimatePresence>
                                            </div>
                                            <div className="flex gap-3 pt-2">
                                                <button
                                                    onClick={() => {
                                                        setImportValidationPreview(null);
                                                        setActiveFilter('all');
                                                    }}
                                                    className="flex-1 py-2.5 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-white rounded-xl font-bold transition-all text-sm border border-slate-200 dark:border-white/5"
                                                >
                                                    Cancel
                                                </button>
                                                <button
                                                    disabled={isImporting || importValidationPreview.filter(c => c.isValid).length === 0}
                                                    onClick={() => {
                                                        const validContacts = importValidationPreview.filter(c => c.isValid && !c.alreadyExists).map(c => ({
                                                            name: c.name,
                                                            phone: c.phone,
                                                            email: c.email,
                                                            tags: c.tags,
                                                            labels: c.labels
                                                        }));
                                                        setIsImporting(true);
                                                        axios.post(`${import.meta.env.VITE_API_URL}/api/contacts/import`, { contacts: validContacts })
                                                            .then(res => {
                                                                showToast({ type: 'success', title: 'Import Successful', message: `${res.data.count} contacts imported!` });
                                                                setShowContactModal(false);
                                                                setImportValidationPreview(null);
                                                                fetchContacts();
                                                            })
                                                            .catch(err => {
                                                                showToast({ type: 'error', title: 'Import Failed', message: err.response?.data?.error || err.message });
                                                            })
                                                            .finally(() => {
                                                                setIsImporting(false);
                                                            });
                                                    }}
                                                    className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-gradient-to-r from-primary to-indigo-600 hover:from-primary-hover hover:to-indigo-700 text-white rounded-xl font-bold transition-all shadow-lg shadow-primary/20 text-sm disabled:opacity-50"
                                                >
                                                    {isImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                                                    {isImporting ? 'Importing...' : `Import ${importValidationPreview.filter(c => c.isValid && !c.alreadyExists).length} New`}
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-4 md:space-y-6 animate-in fade-in zoom-in-95 duration-300">
                                            {/* Step 1 */}
                                            <div className="bg-slate-50/50 dark:bg-white/5 border border-slate-100 dark:border-white/10 rounded-2xl p-4 md:p-5">
                                                <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                                                    <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs shadow-sm">1</span>
                                                    Apply Tags & Groups <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-text-secondary uppercase tracking-wider">Optional</span>
                                                </h4>
                                                <div className="flex flex-col sm:flex-row gap-4">
                                                    <div className="flex-1">
                                                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Apply Group to All</label>
                                                        <MultiSelectDropdown
                                                            placeholder="Search & Select Groups..."
                                                            options={availableGroups.map(g => ({ label: g.name, value: g.name }))}
                                                            value={bulkImportGroups}
                                                            onChange={setBulkImportGroups}
                                                        />
                                                    </div>
                                                    <div className="flex-1">
                                                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Apply Tag to All</label>
                                                        <MultiSelectDropdown
                                                            placeholder="Search & Select Tags..."
                                                            options={availableLabels.map(l => ({ label: l.name, value: l.id }))}
                                                            value={bulkImportLabelIds}
                                                            onChange={setBulkImportLabelIds}
                                                        />
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Step 2 */}
                                            <div className="bg-slate-50/50 dark:bg-white/5 border border-slate-100 dark:border-white/10 rounded-2xl p-4 md:p-5">
                                                <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                                                    <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs shadow-sm">2</span>
                                                    Country Code Prefix <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-text-secondary uppercase tracking-wider">Optional</span>
                                                </h4>
                                                <div>
                                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Add prefix to all contacts (e.g. 91 or +1)</label>
                                                    <input
                                                        type="text"
                                                        placeholder="e.g. 91"
                                                        value={countryCodePrefix}
                                                        onChange={(e) => setCountryCodePrefix(e.target.value.replace(/[^0-9+]/g, ''))}
                                                        className="w-full sm:w-1/2 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg px-4 py-2 text-sm text-slate-900 dark:text-white focus:border-primary outline-none transition-colors"
                                                    />
                                                    <p className="text-[11px] text-slate-500 dark:text-text-secondary mt-1.5">
                                                        This will automatically prepend the country code to all phone numbers in the file.
                                                    </p>
                                                </div>
                                            </div>

                                            {/* Step 3 */}
                                            <div className="bg-slate-50/50 dark:bg-white/5 border border-slate-100 dark:border-white/10 rounded-2xl p-4 md:p-5">
                                                <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                                                    <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs shadow-sm">3</span>
                                                    Upload File
                                                </h4>
                                                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                                                    <p className="text-xs text-slate-600 dark:text-text-secondary leading-relaxed max-w-[280px]">
                                                        Upload an <span className="text-slate-900 dark:text-white font-semibold">.xlsx</span>, <span className="text-slate-900 dark:text-white font-semibold">.csv</span> or{' '}
                                                        <span className="text-slate-900 dark:text-white font-semibold">.vcf</span> file.
                                                    </p>
                                                    <button
                                                        onClick={async () => {
                                                            try {
                                                                const { default: ExcelJS } = await import('exceljs'); // loaded on use (#64)
                                                                const workbook = new ExcelJS.Workbook();
                                                                const sheet = workbook.addWorksheet('Contacts');

                                                                // Add hidden sheet for data validation source
                                                                const metaSheet = workbook.addWorksheet('ValidationData', { state: 'hidden' });
                                                                const groupNames = availableGroups.map(g => g.name);
                                                                const tagNames = availableLabels.map(l => l.name);
                                                                if (groupNames.length > 0) {
                                                                    // Put them in column A of metaSheet
                                                                    groupNames.forEach((name, idx) => {
                                                                        metaSheet.getCell(`A${idx + 1}`).value = name;
                                                                    });
                                                                }
                                                                if (tagNames.length > 0) {
                                                                    // Put them in column B of metaSheet
                                                                    tagNames.forEach((name, idx) => {
                                                                        metaSheet.getCell(`B${idx + 1}`).value = name;
                                                                    });
                                                                }

                                                                // Setup main sheet columns
                                                                sheet.columns = [
                                                                    { header: 'Name', key: 'name', width: 20 },
                                                                    { header: 'Phone', key: 'phone', width: 20 },
                                                                    { header: 'Email', key: 'email', width: 25 },
                                                                    { header: 'Group', key: 'group', width: 20 },
                                                                    { header: 'Tag', key: 'tag', width: 20 }
                                                                ];

                                                                // Apply headers styling
                                                                sheet.getRow(1).font = { bold: true };

                                                                // Add sample data
                                                                sheet.addRow({ name: 'John Doe', phone: '+1234567890', email: 'john@example.com', group: groupNames[0] || '', tag: tagNames[0] || '' });
                                                                sheet.addRow({ name: 'Jane Smith', phone: '+9876543210', email: 'jane@test.com', group: groupNames[0] || '', tag: tagNames[0] || '' });

                                                                // Add Data Validation to Group column (Column D) and Tag column (Column E)
                                                                if (groupNames.length > 0) {
                                                                    for (let i = 2; i <= 1000; i++) {
                                                                        sheet.getCell(`D${i}`).dataValidation = {
                                                                            type: 'list',
                                                                            allowBlank: true,
                                                                            // Reference the hidden sheet A1:A<length>
                                                                            formulae: [`ValidationData!$A$1:$A$${groupNames.length}`]
                                                                        };
                                                                    }
                                                                }
                                                                if (tagNames.length > 0) {
                                                                    for (let i = 2; i <= 1000; i++) {
                                                                        sheet.getCell(`E${i}`).dataValidation = {
                                                                            type: 'list',
                                                                            allowBlank: true,
                                                                            formulae: [`ValidationData!$B$1:$B$${tagNames.length}`]
                                                                        };
                                                                    }
                                                                }

                                                                // Generate buffer and download
                                                                const buffer = await workbook.xlsx.writeBuffer();
                                                                const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
                                                                const url = URL.createObjectURL(blob);
                                                                const a = document.createElement('a');
                                                                a.href = url;
                                                                a.download = 'contacts_template.xlsx';
                                                                document.body.appendChild(a);
                                                                a.click();
                                                                document.body.removeChild(a);
                                                                URL.revokeObjectURL(url);
                                                            } catch (err) {
                                                                showToast({ type: 'error', title: 'Error', message: 'Could not generate template' });
                                                                console.error(err);
                                                            }
                                                        }}
                                                        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 rounded-lg text-xs font-medium text-slate-700 dark:text-white transition-colors border border-slate-200 dark:border-white/10 shrink-0"
                                                    >
                                                        <Download className="w-3.5 h-3.5" /> Excel Template (.xlsx)
                                                    </button>
                                                </div>



                                                <label className="flex flex-col items-center justify-center w-full h-36 border-2 border-dashed border-slate-300 dark:border-white/10 rounded-xl cursor-pointer bg-slate-50 dark:bg-background-dark/40 hover:bg-slate-100 dark:hover:bg-background-dark hover:border-primary/50 transition-all group">
                                                    <UploadCloud className="w-9 h-9 text-slate-400 dark:text-text-secondary group-hover:text-primary mb-2 transition-colors" />
                                                    <p className="text-sm text-slate-500 dark:text-text-secondary">
                                                        <span className="font-bold text-primary">Click to upload</span> or drag and drop
                                                    </p>
                                                    <p className="text-xs text-slate-400 dark:text-text-secondary mt-1">.xlsx, .csv, or .vcf — max 5MB</p>
                                                    <input
                                                        type="file"
                                                        className="hidden"
                                                        accept=".xlsx,.csv,.vcf,text/vcard,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                                                        onChange={(e) => {
                                                            const file = e.target.files[0];
                                                            if (!file) return;
                                                            const ext = file.name.split('.').pop().toLowerCase();

                                                            const doImport = async (contactsToImport) => {
                                                                // Fetch existing phones from DB for duplicate detection
                                                                let existingPhonesSet = new Set();
                                                                try {
                                                                    const existRes = await axios.get(`${import.meta.env.VITE_API_URL}/api/contacts/existing-phones`);
                                                                    (existRes.data.phones || []).forEach(p => existingPhonesSet.add(p));
                                                                } catch (e) { /* non-fatal, skip DB check */ }

                                                                const seenPhones = new Set();

                                                                const mappedContacts = contactsToImport.map(c => {
                                                                    const finalGroups = [...(c.tags || [])];
                                                                    bulkImportGroups.forEach(g => {
                                                                        if (!finalGroups.includes(g)) finalGroups.push(g);
                                                                    });

                                                                    const finalLabels = [];
                                                                    if (c.csvLabels && c.csvLabels.length > 0) {
                                                                        c.csvLabels.forEach(tagName => {
                                                                            const matchedLabel = availableLabels.find(l => l.name.toLowerCase() === tagName.toLowerCase());
                                                                            if (matchedLabel && !finalLabels.some(l => l.id === matchedLabel.id)) {
                                                                                finalLabels.push(matchedLabel);
                                                                            }
                                                                        });
                                                                    }

                                                                    bulkImportLabelIds.forEach(id => {
                                                                        const matchedLabel = availableLabels.find(l => l.id === id);
                                                                        if (matchedLabel && !finalLabels.some(l => l.id === matchedLabel.id)) {
                                                                            finalLabels.push(matchedLabel);
                                                                        }
                                                                    });

                                                                    let originalPhoneStr = c.phone ? c.phone.toString() : '';
                                                                    let phoneWithPrefix = originalPhoneStr;
                                                                    if (countryCodePrefix && originalPhoneStr) {
                                                                        phoneWithPrefix = countryCodePrefix + originalPhoneStr;
                                                                    }

                                                                    const rawPhone = phoneWithPrefix.replace(/\D/g, '');
                                                                    const alreadyExists = rawPhone && existingPhonesSet.has(rawPhone);
                                                                    const isDuplicate = rawPhone && seenPhones.has(rawPhone) && !alreadyExists;
                                                                    if (rawPhone) {
                                                                        seenPhones.add(rawPhone);
                                                                    }

                                                                    const isValid = !!(c.name && phoneWithPrefix && !isDuplicate && !alreadyExists);

                                                                    return {
                                                                        name: c.name,
                                                                        phone: phoneWithPrefix,
                                                                        email: c.email,
                                                                        tags: finalGroups,
                                                                        labels: finalLabels,
                                                                        isValid,
                                                                        isDuplicate,
                                                                        alreadyExists
                                                                    };
                                                                });

                                                                if (mappedContacts.length === 0) {
                                                                    showToast({ type: 'warning', title: 'No Contacts Found', message: 'The file appears to be empty or improperly formatted.' });
                                                                    return;
                                                                }

                                                                setImportValidationPreview(null);
                                                                setImportProcessing({ contacts: mappedContacts, fileName: file.name });
                                                            };

                                                            if (ext === 'vcf') {
                                                                const reader = new FileReader();
                                                                reader.onload = (ev) => {
                                                                    const parsed = parseVCF(ev.target.result);
                                                                    doImport(parsed.filter(c => c.phone).map(c => ({
                                                                        name: c.name || c.phone,
                                                                        phone: c.phone,
                                                                        email: c.email || '',
                                                                        tags: [],
                                                                        csvLabels: []
                                                                    })));
                                                                };
                                                                reader.readAsText(file);
                                                            } else if (ext === 'xlsx') {
                                                                // Excel
                                                                const reader = new FileReader();
                                                                reader.onload = async (ev) => {
                                                                    try {
                                                                        const { default: ExcelJS } = await import('exceljs'); // loaded on use (#64)
                                                                        const workbook = new ExcelJS.Workbook();
                                                                        await workbook.xlsx.load(ev.target.result);
                                                                        const worksheet = workbook.worksheets[0];

                                                                        if (!worksheet) {
                                                                            showToast({ type: 'error', title: 'Parse Error', message: 'No worksheets found in Excel file.' });
                                                                            return;
                                                                        }

                                                                        const contacts = [];
                                                                        let headers = [];

                                                                        worksheet.eachRow((row, rowNumber) => {
                                                                            if (rowNumber === 1) {
                                                                                // Map headers
                                                                                headers = row.values.map(v => String(v || '').trim());
                                                                            } else {
                                                                                // Build row object
                                                                                const rowObj = {};
                                                                                row.values.forEach((val, idx) => {
                                                                                    if (headers[idx]) {
                                                                                        // Get value, handle rich text or formulas if any
                                                                                        let finalVal = val;
                                                                                        if (val && typeof val === 'object') {
                                                                                            if (val.richText) {
                                                                                                finalVal = val.richText.map(rt => rt.text).join('');
                                                                                            } else if (val.result) {
                                                                                                finalVal = val.result;
                                                                                            } else if (val.text) {
                                                                                                finalVal = val.text;
                                                                                            }
                                                                                        }
                                                                                        rowObj[headers[idx]] = String(finalVal || '').trim();
                                                                                    }
                                                                                });

                                                                                const norm = normaliseCSVRow(rowObj);
                                                                                if (norm.name && norm.phone) {
                                                                                    contacts.push(norm);
                                                                                }
                                                                            }
                                                                        });
                                                                        doImport(contacts);
                                                                    } catch (err) {
                                                                        showToast({ type: 'error', title: 'Parse Error', message: 'Could not read Excel file: ' + err.message });
                                                                    }
                                                                };
                                                                reader.readAsArrayBuffer(file);
                                                            } else {
                                                                // CSV (flexible column detection)
                                                                Papa.parse(file, {
                                                                    header: true,
                                                                    skipEmptyLines: true,
                                                                    complete: (results) => {
                                                                        const contacts = results.data
                                                                            .map(normaliseCSVRow)
                                                                            .filter(r => r.name && r.phone);
                                                                        doImport(contacts);
                                                                    },
                                                                    error: (err) => {
                                                                        showToast({ type: 'error', title: 'Parse Error', message: 'Could not read file: ' + err.message });
                                                                    }
                                                                });
                                                            }
                                                            e.target.value = ''; // reset input
                                                        }}
                                                    />
                                                </label>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* ── Tab 2: Google Contacts ── */}
                            {!importProcessing && !importValidationPreview && contactModalTab === 'google' && (
                                <div className="p-4 md:p-6 space-y-4 md:space-y-6 animate-in fade-in zoom-in-95 duration-300">
                                    {/* Step 1 */}
                                    <div className="bg-slate-50/50 dark:bg-white/5 border border-slate-100 dark:border-white/10 rounded-2xl p-4 md:p-5">
                                        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                                            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs shadow-sm">1</span>
                                            Apply Tags & Groups <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-text-secondary uppercase tracking-wider">Optional</span>
                                        </h4>
                                        <div className="flex flex-col sm:flex-row gap-4">
                                            <div className="flex-1">
                                                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Apply Group to All</label>
                                                <MultiSelectDropdown
                                                    placeholder="Search & Select Groups..."
                                                    options={availableGroups.map(g => ({ label: g.name, value: g.name }))}
                                                    value={bulkImportGroups}
                                                    onChange={setBulkImportGroups}
                                                />
                                            </div>
                                            <div className="flex-1">
                                                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Apply Tag to All</label>
                                                <MultiSelectDropdown
                                                    placeholder="Search & Select Tags..."
                                                    options={availableLabels.map(l => ({ label: l.name, value: l.id }))}
                                                    value={bulkImportLabelIds}
                                                    onChange={setBulkImportLabelIds}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Step 2 */}
                                    <div className="bg-slate-50/50 dark:bg-white/5 border border-slate-100 dark:border-white/10 rounded-2xl p-4 md:p-5">
                                        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                                            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs shadow-sm">2</span>
                                            Country Code Prefix <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-text-secondary uppercase tracking-wider">Optional</span>
                                        </h4>
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Add prefix to all contacts (e.g. 91 or +1)</label>
                                            <input
                                                type="text"
                                                placeholder="e.g. 91"
                                                value={countryCodePrefix}
                                                onChange={(e) => setCountryCodePrefix(e.target.value.replace(/[^0-9+]/g, ''))}
                                                className="w-full sm:w-1/2 bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg px-4 py-2 text-sm text-slate-900 dark:text-white focus:border-primary outline-none transition-colors"
                                            />
                                            <p className="text-[11px] text-slate-500 dark:text-text-secondary mt-1.5">
                                                This will automatically prepend the country code to all imported phone numbers.
                                            </p>
                                        </div>
                                    </div>

                                    {/* Step 3: Google Import */}
                                    <div className="bg-slate-50/50 dark:bg-white/5 border border-slate-100 dark:border-white/10 rounded-2xl p-4 md:p-5 flex flex-col items-center text-center gap-5">
                                        <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center self-start gap-2 w-full mb-2">
                                            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs shadow-sm shrink-0">3</span>
                                            Connect & Import
                                        </h4>
                                        <div className="w-16 h-16 rounded-2xl bg-white dark:bg-white/5 border border-white/10 flex items-center justify-center shadow-lg mb-2">
                                            <svg width="32" height="32" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                                                <path d="M47.532 24.5528C47.532 22.9214 47.3997 21.2811 47.1175 19.6761H24.48V29.0033H37.4434C36.9055 31.983 35.177 34.6127 32.6461 36.3067V42.3007H40.3801C44.9217 38.1454 47.532 31.9387 47.532 24.5528Z" fill="#4285F4" />
                                                <path d="M24.48 48C30.9529 48 36.4116 45.8748 40.3888 42.3007L32.6548 36.3067C30.5031 37.7582 27.7252 38.5741 24.4888 38.5741C18.2275 38.5741 12.9187 34.3785 11.0139 28.748H3.03296V34.9262C7.10718 43.0263 15.4056 48 24.48 48Z" fill="#34A853" />
                                                <path d="M11.0051 28.748C10.5143 27.2965 10.2411 25.7527 10.2411 24.1586C10.2411 22.5645 10.5232 21.0207 11.0051 19.5691V13.3909H3.02413C1.38282 16.6386 0.453125 20.3022 0.453125 24.1586C0.453125 28.015 1.38282 31.6786 3.02413 34.9262L11.0051 28.748Z" fill="#FBBC04" />
                                                <path d="M24.48 9.74337C28.0016 9.74337 31.1716 11.0033 33.6677 13.4552L40.5586 6.56432C36.4027 2.71756 30.9529 0.457275 24.48 0.457275C15.4056 0.457275 7.10718 5.43095 3.03296 13.5228L11.014 19.701C12.9187 14.0706 18.2275 9.74337 24.48 9.74337Z" fill="#EA4335" />
                                            </svg>
                                        </div>
                                        <div>
                                            <p className="text-sm text-slate-500 dark:text-text-secondary max-w-xs leading-relaxed">Connect your Google account to import contacts directly into your list. Read-only access — nothing is stored without your confirmation.</p>
                                        </div>
                                        <button
                                            onClick={async () => {
                                                try {
                                                    const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/contacts/google/auth-url`);

                                                    // Open in a centered popup window
                                                    const width = 500;
                                                    const height = 650;
                                                    const left = window.screenX + (window.outerWidth - width) / 2;
                                                    const top = window.screenY + (window.outerHeight - height) / 2;

                                                    window.open(
                                                        res.data.url,
                                                        'GoogleAuth',
                                                        `width=${width},height=${height},left=${left},top=${top},location=no,status=no`
                                                    );
                                                } catch {
                                                    showToast({
                                                        type: 'warning',
                                                        title: 'Not Configured',
                                                        message: 'Google Contacts integration is not enabled. Ask your administrator to configure Google OAuth in Admin Settings → Integrations.'
                                                    });
                                                }
                                            }}
                                            className="flex items-center gap-3 px-4 md:px-6 py-3 bg-white text-slate-800 font-bold rounded-xl hover:bg-slate-100 transition-all shadow-lg hover:shadow-xl hover:-translate-y-0.5 active:scale-95 border border-slate-200"
                                        >
                                            Continue with Google
                                        </button>
                                        <div className="flex items-start gap-2 bg-amber-50 dark:bg-white/5 rounded-xl p-4 border border-amber-200 dark:border-white/5 text-left max-w-xs mt-2">
                                            <AlertCircle className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
                                            <p className="text-[10px] text-slate-600 dark:text-text-secondary leading-relaxed">This requires Google OAuth to be configured by your admin in <span className="text-slate-800 dark:text-white font-medium">Superadmin → System Controls → Integrations</span>.</p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* ── Tab 3: Add Manually ── */}
                            {!importProcessing && !importValidationPreview && contactModalTab === 'manual' && (
                                <div className="p-4 md:p-6">
                                    <form onSubmit={handleAddContact} className="space-y-4">
                                        <div>
                                            <label className="block text-sm text-slate-600 dark:text-text-secondary mb-1">Name <span className="text-red-500 dark:text-red-400">*</span></label>
                                            <input
                                                required
                                                value={newContact.name}
                                                onChange={e => setNewContact({ ...newContact, name: e.target.value })}
                                                className="w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg px-4 py-2.5 text-slate-900 dark:text-white focus:border-primary outline-none transition-colors"
                                                placeholder="John Doe"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm text-slate-600 dark:text-text-secondary mb-1">Phone — with country code <span className="text-red-500 dark:text-red-400">*</span></label>
                                            <input
                                                required
                                                value={newContact.phone}
                                                onChange={e => setNewContact({ ...newContact, phone: e.target.value })}
                                                className="w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg px-4 py-2.5 text-slate-900 dark:text-white focus:border-primary outline-none transition-colors"
                                                placeholder="+91 9876543210"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm text-slate-600 dark:text-text-secondary mb-1">Email <span className="text-slate-400 dark:text-text-secondary text-xs">(optional)</span></label>
                                            <input
                                                value={newContact.email}
                                                onChange={e => setNewContact({ ...newContact, email: e.target.value })}
                                                className="w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg px-4 py-2.5 text-slate-900 dark:text-white focus:border-primary outline-none transition-colors"
                                                placeholder="john@example.com"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm text-slate-600 dark:text-text-secondary mb-1">Group <span className="text-slate-400 dark:text-text-secondary text-xs">(optional)</span></label>
                                            <select
                                                value={newContact.tags}
                                                onChange={async (e) => {
                                                    if (e.target.value === 'CREATE_NEW_GROUP') {
                                                        setShowGroupsModal(true);
                                                    } else {
                                                        setNewContact({ ...newContact, tags: e.target.value });
                                                    }
                                                }}
                                                className="w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg px-4 py-2.5 text-slate-900 dark:text-white focus:border-primary outline-none appearance-none cursor-pointer transition-colors"
                                            >
                                                <option value="">Select Group</option>
                                                {availableGroups.map(g => <option key={g.id} value={g.name}>{g.name}</option>)}
                                                <option value="CREATE_NEW_GROUP" className="font-bold text-primary">+ Create New Group</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-sm text-slate-600 dark:text-text-secondary mb-1">Tag <span className="text-slate-400 dark:text-text-secondary text-xs">(optional)</span></label>
                                            <select
                                                value={newContact.labelId}
                                                onChange={async (e) => {
                                                    if (e.target.value === 'CREATE_NEW_LABEL') {
                                                        setShowLabelsModal(true);
                                                    } else {
                                                        setNewContact({ ...newContact, labelId: e.target.value });
                                                    }
                                                }}
                                                className="w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg px-4 py-2.5 text-slate-900 dark:text-white focus:border-primary outline-none appearance-none cursor-pointer transition-colors"
                                            >
                                                <option value="">Select Tag</option>
                                                {availableLabels.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                                                <option value="CREATE_NEW_LABEL" className="font-bold text-primary">+ Create New Tag</option>
                                            </select>
                                        </div>
                                        <div className="flex justify-end gap-3 pt-2">
                                            <button
                                                type="button"
                                                onClick={() => { setShowContactModal(false); setNewContact({ name: '', phone: '', email: '', tags: '', labelId: '' }); }}
                                                className="px-4 py-2 rounded-lg text-slate-600 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="submit"
                                                className="px-4 md:px-6 py-2.5 bg-primary rounded-lg text-white font-bold hover:bg-blue-600 transition-colors shadow-lg shadow-blue-500/20"
                                            >
                                                Save Contact
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            )}

                        </div>
                    </div>
                </div>
            )}
            {/* Import CSV Modal (legacy — no longer opened from UI, kept for safety) */}
            {
                showImportModal && (
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
                        <div className="bg-surface-dark border border-white/10 rounded-2xl p-4 md:p-6 w-full max-w-lg shadow-2xl">
                            <div className="flex justify-between items-start mb-4">
                                <div>
                                    <h3 className="text-xl font-bold text-white">Import Contacts</h3>
                                    <p className="text-sm text-text-secondary mt-1">Upload a CSV file to bulk import contacts.</p>
                                </div>
                                <button
                                    onClick={() => {
                                        const csvContent = "Name,Phone,Email\nJohn Doe,+1234567890,john@example.com\nJane Smith,+9876543210,jane@test.com";
                                        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                                        const link = document.createElement("a");
                                        if (link.download !== undefined) {
                                            const url = URL.createObjectURL(blob);
                                            link.setAttribute("href", url);
                                            link.setAttribute("download", "contacts_template.csv");
                                            link.style.visibility = 'hidden';
                                            document.body.appendChild(link);
                                            link.click();
                                            document.body.removeChild(link);
                                        }
                                    }}
                                    className="flex items-center gap-2 px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-xs font-medium text-white transition-colors border border-white/10"
                                >
                                    <Download className="w-4 h-4" />
                                    Sample Template
                                </button>
                            </div>

                            <div className="mb-6">
                                <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-white/10 rounded-xl cursor-pointer bg-background-dark/50 hover:bg-background-dark hover:border-primary/50 transition-all group">
                                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                        <UploadCloud className="w-8 h-8 text-text-secondary group-hover:text-primary mb-2 transition-colors" />
                                        <p className="mb-1 text-sm text-text-secondary"><span className="font-semibold text-primary">Click to upload</span> or drag and drop</p>
                                        <p className="text-xs text-text-secondary">CSV file (max 5MB)</p>
                                    </div>
                                    <input
                                        type="file"
                                        className="hidden"
                                        accept=".csv"
                                        onChange={(e) => {
                                            const file = e.target.files[0];
                                            if (file) {
                                                Papa.parse(file, {
                                                    header: true,
                                                    skipEmptyLines: true,
                                                    complete: (results) => {
                                                        // Basic validation preview
                                                        console.log("Parsed:", results.data);
                                                        if (results.data.length > 0) {
                                                            const validCount = results.data.filter(r => r.Name && r.Phone).length;

                                                            showModal({
                                                                type: 'info',
                                                                title: 'Confirm Import',
                                                                message: `Found ${results.data.length} rows (${validCount} valid). Do you want to import them now?`,
                                                                confirmText: 'Import',
                                                                cancelText: 'Cancel',
                                                                onConfirm: () => {
                                                                    const contactsToImport = results.data
                                                                        .filter(r => r.Name && r.Phone) // Filter empty rows or missing required
                                                                        .map(r => ({
                                                                            name: r.Name,
                                                                            phone: r.Phone,
                                                                            email: r.Email || '',
                                                                            tags: []
                                                                        }));

                                                                    if (contactsToImport.length === 0) {
                                                                        showModal({
                                                                            type: 'warning',
                                                                            title: 'No Valid Contacts',
                                                                            message: 'No valid contacts found. Please check required fields (Name, Phone).',
                                                                            confirmText: 'Got it'
                                                                        });
                                                                        return;
                                                                    }

                                                                    axios.post(`${import.meta.env.VITE_API_URL}/api/contacts/import`, { contacts: contactsToImport })
                                                                        .then(res => {
                                                                            showModal({
                                                                                type: 'success',
                                                                                title: 'Import Successful',
                                                                                message: `Successfully imported ${res.data.count} contacts!`,
                                                                                confirmText: 'Awesome'
                                                                            });
                                                                            setShowImportModal(false);
                                                                            fetchContacts();
                                                                        })
                                                                        .catch(err => {
                                                                            showModal({
                                                                                type: 'error',
                                                                                title: 'Import Failed',
                                                                                message: err.response?.data?.error || err.message,
                                                                                confirmText: 'Close'
                                                                            });
                                                                        });
                                                                }
                                                            });
                                                        } else {
                                                            showModal({
                                                                type: 'warning',
                                                                title: 'Empty File',
                                                                message: 'The selected CSV file appears to be empty.',
                                                                confirmText: 'Close'
                                                            });
                                                        }
                                                    },
                                                    error: (err) => {
                                                        showModal({
                                                            type: 'error',
                                                            title: 'Parsing Error',
                                                            message: "Could not parse CSV: " + err.message,
                                                            confirmText: 'Close'
                                                        });
                                                    }
                                                });
                                            }
                                        }}
                                    />
                                </label>
                            </div>

                            <div className="flex justify-end pt-2">
                                <button type="button" onClick={() => setShowImportModal(false)} className="px-4 py-2 rounded-lg text-text-secondary hover:text-white transition-colors">Close</button>
                            </div>
                        </div>
                    </div>
                )
            }
            {/* Add/Edit Contact Modal */}
            {
                showAddModal && (
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[100]">
                        <div className="bg-surface-dark border border-white/10 rounded-2xl p-4 md:p-6 w-full max-w-md shadow-2xl animate-in fade-in zoom-in duration-300">
                            <h3 className="text-xl font-bold text-white mb-4">{editingContact ? 'Edit Contact' : 'Add New Contact'}</h3>
                            <form onSubmit={handleAddContact} className="space-y-4">
                                <div>
                                    <label className="block text-sm text-text-secondary mb-1">Name</label>
                                    <input required value={newContact.name} onChange={e => setNewContact({ ...newContact, name: e.target.value })} className="w-full bg-background-dark border border-white/10 rounded-lg px-4 py-2 text-white focus:border-primary outline-none" placeholder="John Doe" />
                                </div>
                                <div>
                                    <label className="block text-sm text-text-secondary mb-1">Phone (with Country Code)</label>
                                    <input
                                        required
                                        disabled={editingContact && newContact.phone.toString().startsWith('****')}
                                        value={newContact.phone}
                                        onChange={e => setNewContact({ ...newContact, phone: e.target.value })}
                                        className={`w-full bg-background-dark border border-white/10 rounded-lg px-4 py-2 text-white outline-none ${editingContact && newContact.phone.toString().startsWith('****') ? 'opacity-50 cursor-not-allowed' : 'focus:border-primary'}`}
                                        placeholder="+1234567890"
                                    />
                                    {editingContact && newContact.phone.toString().startsWith('****') && (
                                        <p className="text-[10px] text-amber-500 mt-1 flex items-center gap-1">
                                            <Lock className="w-3 h-3" /> Phone number modification restricted due to privacy policy.
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-sm text-text-secondary mb-1">Email (Optional)</label>
                                    <input value={newContact.email} onChange={e => setNewContact({ ...newContact, email: e.target.value })} className="w-full bg-background-dark border border-white/10 rounded-lg px-4 py-2 text-white focus:border-primary outline-none" placeholder="john@example.com" />
                                </div>
                                <div>
                                    <label className="block text-sm text-text-secondary mb-1">Group (Optional)</label>
                                    <select
                                        value={newContact.tags}
                                        onChange={async (e) => {
                                            if (e.target.value === 'CREATE_NEW_GROUP') {
                                                setShowGroupsModal(true);
                                            } else {
                                                setNewContact({ ...newContact, tags: e.target.value });
                                            }
                                        }}
                                        className="w-full bg-background-dark border border-white/10 rounded-lg px-4 py-2 text-white focus:border-primary outline-none appearance-none cursor-pointer"
                                    >
                                        <option value="">Select Group (None)</option>
                                        {availableGroups.map(group => (
                                            <option key={group.id} value={group.name}>{group.name}</option>
                                        ))}
                                        <option value="CREATE_NEW_GROUP" className="font-bold text-primary">+ Create New Group</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm text-text-secondary mb-1">Label (Optional)</label>
                                    <select
                                        value={newContact.labelId}
                                        onChange={async (e) => {
                                            if (e.target.value === 'CREATE_NEW_LABEL') {
                                                setShowLabelsModal(true);
                                            } else {
                                                setNewContact({ ...newContact, labelId: e.target.value });
                                            }
                                        }}
                                        className="w-full bg-background-dark border border-white/10 rounded-lg px-4 py-2 text-white focus:border-primary outline-none appearance-none cursor-pointer"
                                    >
                                        <option value="">Select Label (None)</option>
                                        {availableLabels.map(label => (
                                            <option key={label.id} value={label.id}>{label.name}</option>
                                        ))}
                                        <option value="CREATE_NEW_LABEL" className="font-bold text-primary">+ Create New Label</option>
                                    </select>
                                </div>
                                <div className="flex justify-end gap-3 pt-4">
                                    <button
                                        type="button"
                                        onClick={() => { setShowAddModal(false); setEditingContact(null); }}
                                        className="px-4 py-2 rounded-lg text-text-secondary hover:text-white transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button type="submit" className="px-4 md:px-6 py-2 bg-primary rounded-lg text-white font-bold hover:bg-blue-600 transition-colors">
                                        {editingContact ? 'Update Contact' : 'Save Contact'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            }
            {/* Manage Groups Modal */}
            {
                showGroupsModal && (
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[200]">
                        <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-white/10 rounded-2xl p-4 md:p-6 w-full max-w-md shadow-2xl flex flex-col max-h-[85vh]">
                            <div className="flex justify-between items-center mb-6 shrink-0">
                                <div>
                                    <h3 className="text-xl font-bold text-slate-900 dark:text-white">Manage Groups</h3>
                                    <p className="text-sm text-slate-500 dark:text-text-secondary mt-1">Organize contacts into segments.</p>
                                </div>
                                {!isCreatingGroup && !editingGroup && (
                                    <button
                                        onClick={() => { setIsCreatingGroup(true); setGroupForm({ name: '', description: '' }); }}
                                        className="px-3 py-1.5 bg-primary rounded-lg text-white text-xs font-bold hover:bg-blue-600 transition-colors flex items-center gap-1.5"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                        New Group
                                    </button>
                                )}
                            </div>

                            {(isCreatingGroup || editingGroup) ? (
                                <div className="space-y-4 animate-in fade-in zoom-in duration-200">
                                    <div>
                                        <label className="block text-sm text-slate-600 dark:text-text-secondary mb-1">Group Name</label>
                                        <input
                                            autoFocus
                                            value={groupForm.name}
                                            onChange={e => setGroupForm({ ...groupForm, name: e.target.value })}
                                            className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg px-4 py-2 text-slate-900 dark:text-white focus:border-primary outline-none transition-colors"
                                            placeholder="e.g. Early Adopters"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm text-slate-600 dark:text-text-secondary mb-1">Description (Optional)</label>
                                        <input
                                            value={groupForm.description}
                                            onChange={e => setGroupForm({ ...groupForm, description: e.target.value })}
                                            className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg px-4 py-2 text-slate-900 dark:text-white focus:border-primary outline-none transition-colors"
                                            placeholder="VIP customers from 2024"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm text-slate-600 dark:text-text-secondary mb-3">Group Color</label>
                                        <div className="flex flex-wrap gap-2.5 items-center">
                                            {groupColors.map((color) => {
                                                const isSelected = groupForm.color === color.value;
                                                return (
                                                    <button
                                                        key={color.value}
                                                        type="button"
                                                        onClick={() => setGroupForm({ ...groupForm, color: color.value })}
                                                        title={color.name}
                                                        style={{
                                                            backgroundColor: color.value,
                                                            boxShadow: isSelected ? `0 0 0 2px white, 0 0 0 4px ${color.value}` : 'none'
                                                        }}
                                                        className={`relative size-8 rounded-full transition-all duration-200 flex items-center justify-center ${isSelected ? 'scale-110' : 'hover:scale-105 hover:brightness-110'}`}
                                                    >
                                                        {isSelected && (
                                                            <svg className="w-4 h-4 text-white drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                            </svg>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                            {/* Custom color picker */}
                                            <div className="relative size-8 rounded-full overflow-hidden border-2 border-dashed border-slate-300 dark:border-white/20 hover:border-primary transition-colors cursor-pointer" title="Custom color">
                                                <input
                                                    type="color"
                                                    value={groupForm.color}
                                                    onChange={(e) => setGroupForm({ ...groupForm, color: e.target.value })}
                                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                                />
                                                <div className="w-full h-full rounded-full flex items-center justify-center text-slate-400 dark:text-white/40 text-xs font-bold pointer-events-none"
                                                    style={{ backgroundColor: groupColors.some(c => c.value === groupForm.color) ? 'transparent' : groupForm.color }}>
                                                    {groupColors.some(c => c.value === groupForm.color) ? '+' : (
                                                        <svg className="w-3 h-3 text-white drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                        </svg>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex justify-end gap-3 pt-2">
                                        <button
                                            onClick={() => { setIsCreatingGroup(false); setEditingGroup(null); }}
                                            className="px-4 py-2 rounded-lg text-slate-600 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white transition-colors"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            onClick={handleSaveGroup}
                                            disabled={!groupForm.name}
                                            className="px-4 md:px-6 py-2 bg-primary rounded-lg text-white font-bold hover:bg-blue-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {editingGroup ? 'Update Group' : 'Create Group'}
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-col gap-4 overflow-hidden">
                                    {/* Search Bar */}
                                    <div className="relative shrink-0">
                                        <Search className="absolute left-3 top-2.5 text-slate-400 dark:text-text-secondary w-4 h-4" />
                                        <input
                                            type="text"
                                            placeholder="Search groups..."
                                            value={groupSearchTerm}
                                            onChange={(e) => setGroupSearchTerm(e.target.value)}
                                            className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-white/10 rounded-lg pl-9 pr-4 py-2 text-sm text-slate-900 dark:text-white focus:border-primary outline-none transition-colors"
                                        />
                                    </div>

                                    <div className="flex-1 overflow-y-auto border border-slate-200 dark:border-white/5 rounded-lg bg-slate-50 dark:bg-background-dark/50 custom-scrollbar min-h-[300px]">
                                        {availableGroups.filter(g => g.name.toLowerCase().includes(groupSearchTerm.toLowerCase())).length > 0 ? (
                                            <ul className="divide-y divide-slate-200 dark:divide-white/5">
                                                {availableGroups
                                                    .filter(g => g.name.toLowerCase().includes(groupSearchTerm.toLowerCase()))
                                                    .map(group => {
                                                        const memberCount = group.memberCount || 0;
                                                        return (
                                                            <li key={group.id} className="flex items-center justify-between p-3 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors group">
                                                                <div className="flex items-start gap-3">
                                                                    <div className="p-2 rounded-lg text-white border border-white/5 mt-0.5" style={{ backgroundColor: `${group.color || '#3B82F6'}20`, color: group.color || '#3B82F6', borderColor: `${group.color || '#3B82F6'}40` }}>
                                                                        <Users className="w-4 h-4" />
                                                                    </div>
                                                                    <div>
                                                                        <div className="flex items-center gap-2">
                                                                            <p className="text-slate-900 dark:text-white font-bold text-sm">{group.name}</p>
                                                                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/5 text-slate-600 dark:text-text-secondary border border-slate-300 dark:border-white/5">
                                                                                {memberCount} members
                                                                            </span>
                                                                        </div>
                                                                        <p className="text-slate-500 dark:text-text-secondary text-xs mt-0.5 line-clamp-1">{group.description || 'No description'}</p>
                                                                    </div>
                                                                </div>
                                                                <div className="flex gap-2">
                                                                    <button
                                                                        onClick={() => {
                                                                            setEditingGroup(group);
                                                                            setGroupForm({
                                                                                name: group.name,
                                                                                description: group.description || '',
                                                                                color: group.color || '#3B82F6'
                                                                            });
                                                                        }}
                                                                        className="p-1.5 text-slate-500 dark:text-text-secondary hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 rounded-lg transition-colors"
                                                                        title="Edit"
                                                                    >
                                                                        <FolderCog className="w-4 h-4" />
                                                                    </button>
                                                                    <button
                                                                        onClick={() => handleDeleteGroup(group.id)}
                                                                        className="p-1.5 text-slate-500 dark:text-text-secondary hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-400/10 rounded-lg transition-colors"
                                                                        title="Delete"
                                                                    >
                                                                        <Trash2 className="w-4 h-4" />
                                                                    </button>
                                                                </div>
                                                            </li>
                                                        );
                                                    })}
                                            </ul>
                                        ) : (
                                            <div className="p-8 text-center flex flex-col items-center justify-center">
                                                <div className="p-3 bg-slate-100 dark:bg-white/5 rounded-full mb-3">
                                                    <Search className="w-5 h-5 text-slate-400 dark:text-text-secondary" />
                                                </div>
                                                <p className="text-slate-500 dark:text-text-secondary text-sm">No groups found.</p>
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex justify-end pt-2 shrink-0">
                                        <button onClick={() => { setShowGroupsModal(false); setGroupSearchTerm(''); }} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-surface-dark text-slate-700 dark:text-white text-sm font-medium hover:bg-slate-200 dark:hover:bg-white/5 transition-colors border border-slate-200 dark:border-white/10">Close</button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            {showLabelsModal && (
                <ManageLabelsModal onClose={() => setShowLabelsModal(false)} />
            )}
            {/* ── Auto-Tag Rules Modal ──────────────────────────────────────────── */}
            {showAutoTagModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-[#1a2535] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col border border-slate-200 dark:border-white/10 overflow-hidden">

                        {/* Modal Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10 bg-gradient-to-r from-amber-500/10 to-orange-500/5 shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="p-2 rounded-xl bg-amber-400/20">
                                    <Zap className="w-5 h-5 text-amber-400" />
                                </div>
                                <div>
                                    <h2 className="text-slate-900 dark:text-white font-bold text-base">Auto-Tag Rules</h2>
                                    <p className="text-slate-500 dark:text-text-secondary text-xs mt-0.5">Automatically tag contacts based on what they message you</p>
                                </div>
                            </div>
                            <button onClick={() => { setShowAutoTagModal(false); setAutoTagFormOpen(false); setAutoTagEditing(null); setAutoTagForm({ name: '', type: 'keyword', pattern: '', applyTag: '', expiresInHours: '' }); }} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-text-secondary transition-colors">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Modal Body */}
                        <div className="flex-1 overflow-y-auto hide-scrollbar">

                            {/* Add / Edit Form */}
                            <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-white/5">
                                {!autoTagFormOpen ? (
                                    <button
                                        onClick={() => { setAutoTagEditing(null); setAutoTagForm({ name: '', type: 'keyword', pattern: '', applyTag: '', expiresInHours: '' }); setAutoTagFormOpen(true); }}
                                        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-amber-400/40 hover:border-amber-400/70 text-amber-500 dark:text-amber-400 text-sm font-semibold hover:bg-amber-50 dark:hover:bg-amber-400/5 transition-all"
                                    >
                                        <Plus className="w-4 h-4" />
                                        Add New Rule
                                    </button>
                                ) : (
                                    <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-200 dark:border-white/10 space-y-4">
                                        <div className="flex items-center justify-between mb-1">
                                            <p className="text-slate-800 dark:text-white font-semibold text-sm">{autoTagEditing ? 'Edit Rule' : 'New Rule'}</p>
                                            <button onClick={() => { setAutoTagFormOpen(false); setAutoTagEditing(null); }} className="text-slate-400 hover:text-slate-600 dark:hover:text-white">
                                                <X className="w-4 h-4" />
                                            </button>
                                        </div>

                                        {/* Rule Name */}
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 dark:text-text-secondary uppercase tracking-wider mb-1.5">Rule Name</label>
                                            <input
                                                type="text"
                                                placeholder="e.g. Tag Pricing Inquiries"
                                                value={autoTagForm.name}
                                                onChange={e => setAutoTagForm(f => ({ ...f, name: e.target.value }))}
                                                className="w-full bg-white dark:bg-[#1a2535] border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                                            />
                                        </div>

                                        {/* Trigger Type */}
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 dark:text-text-secondary uppercase tracking-wider mb-1.5">Trigger Type</label>
                                            <div className="grid grid-cols-5 gap-2">
                                                {Object.entries(ruleTypeConfig).map(([val, cfg]) => {
                                                    const Icon = cfg.icon;
                                                    const active = autoTagForm.type === val;
                                                    return (
                                                        <button
                                                            key={val}
                                                            onClick={() => setAutoTagForm(f => ({ ...f, type: val, pattern: '' }))}
                                                            className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border-2 text-center transition-all ${active ? 'border-amber-400 bg-amber-50 dark:bg-amber-400/10' : 'border-slate-200 dark:border-white/10 hover:border-amber-300 dark:hover:border-amber-400/30'}`}
                                                        >
                                                            <Icon className={`w-4 h-4 ${active ? 'text-amber-500' : cfg.color} opacity-90`} />
                                                            <span className={`text-[10px] font-bold leading-tight ${active ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-text-secondary'}`}>{cfg.label}</span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <p className="text-[11px] text-slate-400 dark:text-text-secondary mt-1.5">{ruleTypeConfig[autoTagForm.type]?.desc}</p>
                                        </div>

                                        {/* Pattern — only shown for keyword / contains / regex */}
                                        {['keyword', 'contains', 'regex'].includes(autoTagForm.type) && (
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-600 dark:text-text-secondary uppercase tracking-wider mb-1.5">
                                                    {autoTagForm.type === 'keyword' ? 'Keyword' : autoTagForm.type === 'contains' ? 'Phrase to Match' : 'Regex Pattern'}
                                                </label>
                                                <input
                                                    type="text"
                                                    placeholder={autoTagForm.type === 'keyword' ? 'e.g. pricing' : autoTagForm.type === 'contains' ? 'e.g. free demo' : 'e.g. (price|cost|fee)'}
                                                    value={autoTagForm.pattern}
                                                    onChange={e => setAutoTagForm(f => ({ ...f, pattern: e.target.value }))}
                                                    className="w-full bg-white dark:bg-[#1a2535] border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white font-mono placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                                                />
                                            </div>
                                        )}

                                        {/* Apply Tag */}
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 dark:text-text-secondary uppercase tracking-wider mb-1.5">Apply This Tag (Group Name)</label>
                                            <div className="flex gap-2">
                                                <input
                                                    type="text"
                                                    placeholder="e.g. Interested: Pricing"
                                                    value={autoTagForm.applyTag}
                                                    onChange={e => setAutoTagForm(f => ({ ...f, applyTag: e.target.value }))}
                                                    className="flex-1 bg-white dark:bg-[#1a2535] border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                                                />
                                                {/* Quick pick from existing groups */}
                                                {availableGroups.length > 0 && (
                                                    <select
                                                        onChange={e => { if (e.target.value) setAutoTagForm(f => ({ ...f, applyTag: e.target.value })); }}
                                                        defaultValue=""
                                                        className="bg-white dark:bg-[#1a2535] border border-slate-200 dark:border-white/10 rounded-lg px-2 py-2 text-xs text-slate-600 dark:text-text-secondary focus:outline-none focus:ring-2 focus:ring-amber-400/40 cursor-pointer"
                                                    >
                                                        <option value="" disabled>Pick group</option>
                                                        {availableGroups.map(g => <option key={g.id} value={g.name}>{g.name}</option>)}
                                                    </select>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-slate-400 dark:text-text-secondary mt-1">Must match an existing Group name exactly, or type a new one.</p>
                                        </div>

                                        {/* Expiry */}
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 dark:text-text-secondary uppercase tracking-wider mb-1.5">Auto-Expire Tag After (optional)</label>
                                            <div className="flex gap-2 items-center">
                                                <input
                                                    type="number"
                                                    min="1"
                                                    placeholder="Hours, e.g. 72"
                                                    value={autoTagForm.expiresInHours}
                                                    onChange={e => setAutoTagForm(f => ({ ...f, expiresInHours: e.target.value }))}
                                                    className="w-36 bg-white dark:bg-[#1a2535] border border-slate-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                                                />
                                                <span className="text-xs text-slate-400 dark:text-text-secondary">hours&nbsp;· Leave blank for permanent tag</span>
                                            </div>
                                        </div>

                                        {/* Save Button */}
                                        <div className="flex justify-end gap-2 pt-1">
                                            <button onClick={() => { setAutoTagFormOpen(false); setAutoTagEditing(null); }} className="px-4 py-2 rounded-lg text-sm text-slate-600 dark:text-text-secondary hover:bg-slate-100 dark:hover:bg-white/10 transition-colors">
                                                Cancel
                                            </button>
                                            <button
                                                onClick={handleSaveAutoTagRule}
                                                disabled={autoTagSaving}
                                                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-amber-900 font-bold text-sm transition-all disabled:opacity-60 shadow-md shadow-amber-400/20"
                                            >
                                                {autoTagSaving ? <span className="animate-spin w-4 h-4 border-2 border-amber-900/40 border-t-amber-900 rounded-full inline-block" /> : <Save className="w-4 h-4" />}
                                                {autoTagEditing ? 'Save Changes' : 'Create Rule'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Rules List */}
                            <div className="px-6 py-4">
                                {autoTagLoading ? (
                                    <div className="flex items-center justify-center py-10">
                                        <div className="w-7 h-7 border-2 border-amber-400/30 border-t-amber-400 rounded-full animate-spin" />
                                    </div>
                                ) : autoTagRules.length === 0 ? (
                                    <div className="text-center py-12 flex flex-col items-center">
                                        <div className="p-4 bg-amber-400/10 rounded-full mb-4">
                                            <Zap className="w-8 h-8 text-amber-400" />
                                        </div>
                                        <p className="text-slate-700 dark:text-white font-semibold">No rules yet</p>
                                        <p className="text-slate-400 dark:text-text-secondary text-sm mt-1 max-w-xs text-center">Create your first rule to start auto-tagging contacts when they message you.</p>
                                    </div>
                                ) : (
                                    <ul className="space-y-3">
                                        {autoTagRules.map(rule => {
                                            const cfg = ruleTypeConfig[rule.type] || ruleTypeConfig.keyword;
                                            const Icon = cfg.icon;
                                            return (
                                                <li key={rule.id} className={`flex items-start gap-3 p-4 rounded-xl border transition-all ${rule.isActive ? 'bg-white dark:bg-white/5 border-slate-200 dark:border-white/10' : 'bg-slate-50 dark:bg-white/[0.02] border-slate-200 dark:border-white/5 opacity-60'}`}>
                                                    {/* Icon */}
                                                    <div className={`p-2 rounded-lg bg-white/60 dark:bg-white/5 border border-slate-100 dark:border-white/10 mt-0.5 shrink-0`}>
                                                        <Icon className={`w-4 h-4 ${cfg.color}`} />
                                                    </div>

                                                    {/* Info */}
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="font-semibold text-slate-900 dark:text-white text-sm truncate">{rule.name}</span>
                                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${cfg.color} bg-current/10`} style={{ backgroundColor: 'transparent' }}>
                                                                <span className={`inline-block px-1.5 py-0.5 rounded-full text-[10px] font-bold ${rule.type === 'keyword' ? 'bg-blue-100 dark:bg-blue-400/10 text-blue-600 dark:text-blue-400' : rule.type === 'contains' ? 'bg-violet-100 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400' : rule.type === 'regex' ? 'bg-orange-100 dark:bg-orange-400/10 text-orange-600 dark:text-orange-400' : rule.type === 'ctwa' ? 'bg-pink-100 dark:bg-pink-400/10 text-pink-600 dark:text-pink-400' : 'bg-emerald-100 dark:bg-emerald-400/10 text-emerald-600 dark:text-emerald-400'}`}>{cfg.label}</span>
                                                            </span>
                                                        </div>
                                                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-text-secondary">
                                                            {rule.pattern && <span>Pattern: <code className="bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 rounded text-[11px] text-slate-700 dark:text-slate-300">{rule.pattern}</code></span>}
                                                            <span>→ <span className="font-semibold text-slate-700 dark:text-slate-200">{rule.applyTag}</span></span>
                                                            {rule.expiresInHours && <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> Expires in {rule.expiresInHours}h</span>}
                                                            <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3 text-emerald-400" /> {rule.matchCount} matches</span>
                                                        </div>
                                                    </div>

                                                    {/* Actions */}
                                                    <div className="flex items-center gap-1 shrink-0">
                                                        <button
                                                            onClick={() => handleToggleAutoTagRule(rule)}
                                                            title={rule.isActive ? 'Disable rule' : 'Enable rule'}
                                                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                                                        >
                                                            {rule.isActive
                                                                ? <ToggleRight className="w-5 h-5 text-amber-400" />
                                                                : <ToggleLeft className="w-5 h-5 text-slate-400" />
                                                            }
                                                        </button>
                                                        <button
                                                            onClick={() => handleEditAutoTagRule(rule)}
                                                            title="Edit"
                                                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
                                                        >
                                                            <Edit2 className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeleteAutoTagRule(rule)}
                                                            title="Delete"
                                                            className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 text-slate-400 hover:text-red-500 transition-colors"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="px-6 py-3 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] shrink-0 flex items-center justify-between">
                            <p className="text-xs text-slate-400 dark:text-text-secondary">{autoTagRules.filter(r => r.isActive).length} active · {autoTagRules.filter(r => !r.isActive).length} disabled</p>
                            <button onClick={() => { setShowAutoTagModal(false); setAutoTagFormOpen(false); setAutoTagEditing(null); }} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-surface-dark text-slate-700 dark:text-white text-sm font-medium hover:bg-slate-200 dark:hover:bg-white/10 transition-colors border border-slate-200 dark:border-white/10">
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Contacts;
