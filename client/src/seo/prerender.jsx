// Build-time only (loaded by the publicPageHeads plugin in vite.config.js, never by the app).
// Renders the real React page for routes whose text is built into the code, so the HTML file
// nginx serves already contains that text. nginx uses this copy unless Superadmin has replaced
// the page's text (see server/routes/seoRender.js).
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { PrerenderContext } from './PrerenderContext';
import AboutUs from '../pages/AboutUs';
import PartnerWithUs from '../pages/PartnerWithUs';
import PrivacyPolicy from '../pages/PrivacyPolicy';
import TermsOfService from '../pages/TermsOfService';
import RefundPolicy from '../pages/RefundPolicy';
import FAQ from '../pages/FAQ';

const PAGES = {
    '/about': AboutUs,
    '/partner': PartnerWithUs,
    '/privacy': PrivacyPolicy,
    '/terms': TermsOfService,
    '/refund-policy': RefundPolicy,
    '/faq': FAQ,
};

export const prerenderRoutes = Object.keys(PAGES);

export function render(route) {
    const Page = PAGES[route];
    if (!Page) return '';
    const html = renderToStaticMarkup(
        <PrerenderContext.Provider value={true}>
            <MemoryRouter initialEntries={[route]}>
                <Page />
            </MemoryRouter>
        </PrerenderContext.Provider>
    );
    return html
        // Icons carry no text
        .replace(/<svg\b[\s\S]*?<\/svg>/gi, '')
        // Animation start styles (opacity:0 …) would hide the text until the app loads
        .replace(/\sstyle="[^"]*"/gi, '')
        // Forms and buttons do nothing before the app starts
        .replace(/<form\b[\s\S]*?<\/form>/gi, '');
}
