// Shared by the public feature page and its Superadmin editor.
import {
    Zap, Send, Bot, Users, Inbox, Megaphone, ShoppingBag, ContactRound, MessageCircle, BarChart3,
    ShieldCheck, Clock, Tag, CalendarCheck, CreditCard, QrCode, Smartphone, Sparkles, Target,
    FileText, Workflow, Globe, Bell, CheckCircle2,
} from 'lucide-react';

export const FEATURE_ICONS = {
    Zap, Send, Bot, Users, Inbox, Megaphone, ShoppingBag, ContactRound, MessageCircle, BarChart3,
    ShieldCheck, Clock, Tag, CalendarCheck, CreditCard, QrCode, Smartphone, Sparkles, Target,
    FileText, Workflow, Globe, Bell, CheckCircle2,
};

// Full class names, so Tailwind keeps them in the build
export const ACCENTS = {
    indigo: { swatch: 'bg-indigo-600', text: 'text-indigo-600', soft: 'bg-indigo-50 text-indigo-700', button: 'bg-indigo-600 hover:bg-indigo-700', band: 'from-indigo-600 to-violet-600', glow: 'from-indigo-100 via-white to-transparent' },
    emerald: { swatch: 'bg-emerald-600', text: 'text-emerald-700', soft: 'bg-emerald-50 text-emerald-700', button: 'bg-emerald-700 hover:bg-emerald-800', band: 'from-emerald-700 to-teal-600', glow: 'from-emerald-100 via-white to-transparent' },
    violet: { swatch: 'bg-violet-600', text: 'text-violet-600', soft: 'bg-violet-50 text-violet-700', button: 'bg-violet-600 hover:bg-violet-700', band: 'from-violet-600 to-fuchsia-600', glow: 'from-violet-100 via-white to-transparent' },
    rose: { swatch: 'bg-rose-600', text: 'text-rose-600', soft: 'bg-rose-50 text-rose-700', button: 'bg-rose-600 hover:bg-rose-700', band: 'from-rose-600 to-orange-500', glow: 'from-rose-100 via-white to-transparent' },
    amber: { swatch: 'bg-amber-500', text: 'text-amber-700', soft: 'bg-amber-50 text-amber-800', button: 'bg-amber-700 hover:bg-amber-800', band: 'from-amber-700 to-orange-600', glow: 'from-amber-100 via-white to-transparent' },
    sky: { swatch: 'bg-sky-600', text: 'text-sky-700', soft: 'bg-sky-50 text-sky-700', button: 'bg-sky-700 hover:bg-sky-800', band: 'from-sky-700 to-indigo-600', glow: 'from-sky-100 via-white to-transparent' },
};

export const PILLAR_SLUG = 'whatsapp-business-api';
export const featurePath = (slug) => (slug === PILLAR_SLUG ? `/${PILLAR_SLUG}` : `/features/${slug}`);
