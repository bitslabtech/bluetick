// Search-engine tags for the platform's public pages.
//
// Used in two places:
//  1. vite.config.js writes a copy of index.html per page (dist/about.html, dist/faq.html …) with
//     these tags baked in, so Google sees a distinct title, description and canonical for each page
//     without running JavaScript. nginx serves /about from about.html (see nginx.conf).
//  2. PublicLayout re-applies them when visitors move between pages inside the app.
//
// The homepage is not listed: it keeps the tags in index.html and the Superadmin SEO settings.

export const SITE_URL = 'https://onedash.cloud';
export const SITE_NAME = 'OneDash';
// Picture shown when a page link is shared on Facebook, X, WhatsApp, LinkedIn … (1200x630, public/og-default.png)
export const OG_IMAGE = `${SITE_URL}/og-default.png`;
export const OG_IMAGE_ALT = 'OneDash: WhatsApp marketing, automation and online store';

export const PUBLIC_PAGES = {
    '/about': {
        title: 'About Us - OneDash',
        description: 'OneDash is built by Bitslab Technologies in Chennai to help businesses sell, market and support customers on WhatsApp with one simple platform.',
    },
    '/contact': {
        title: 'Contact Us - OneDash',
        description: 'Talk to the OneDash team about WhatsApp Business API setup, pricing, partnerships or support. We reply within one business day.',
    },
    '/pricing': {
        title: 'WhatsApp Business API Pricing & Plans - OneDash',
        description: 'OneDash plan prices in rupees, what each plan includes, and Meta’s per-message WhatsApp charges for marketing, utility and authentication templates.',
    },
    '/faq': {
        title: 'Frequently Asked Questions - OneDash',
        description: 'Answers about the WhatsApp Business API, OneDash plans and billing, Meta message charges, chatbots, broadcasts and the online store.',
    },
    '/partner': {
        title: 'Partner with Us - OneDash',
        description: 'Join the OneDash partner program. Resell or refer the WhatsApp marketing and automation platform and earn commission on every customer.',
    },
    '/blog': {
        title: 'Blog - OneDash',
        description: 'Guides and updates on WhatsApp marketing, Click-to-WhatsApp ads, chatbots, broadcasts and selling online with OneDash.',
    },
    '/register': {
        title: 'Create Your Account - OneDash',
        description: 'Sign up for OneDash and start sending WhatsApp broadcasts, building chatbots and selling through your own online store.',
    },
    '/login': {
        title: 'Log In - OneDash',
        description: 'Log in to your OneDash account.',
        // A login screen is not useful in search results; Google was showing it instead of the homepage
        robots: 'noindex, follow',
    },
    '/privacy': {
        title: 'Privacy Policy - OneDash',
        description: 'How OneDash and Bitslab Technologies collect, use, store and protect your data and your customers’ data.',
    },
    '/terms': {
        title: 'Terms of Service - OneDash',
        description: 'The terms that apply when you use OneDash, the WhatsApp marketing, automation and online store platform by Bitslab Technologies.',
    },
    '/refund-policy': {
        title: 'Cancellation & Refund Policy - OneDash',
        description: 'How OneDash billing works, the 48-hour refund on your first plan purchase, what is not refundable and how to request a refund.',
    },
};
