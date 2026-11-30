import { createContext } from 'react';

// True only while the build writes the static copy of a public page (src/seo/prerender.jsx).
// Pages then render their built-in text straight away instead of a loading spinner.
export const PrerenderContext = createContext(false);
