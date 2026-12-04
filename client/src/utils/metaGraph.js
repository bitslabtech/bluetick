// The Meta Graph API version for the browser's Facebook SDK (Embedded Signup) and login dialog.
// It comes from the server (META_GRAPH_API_VERSION in the server .env, via /api/settings/public), so the
// whole app uses one version and changing it needs no client rebuild.
import { getPublicSettings } from './publicSettings';

const DEFAULT_VERSION = 'v25.0';
let version = DEFAULT_VERSION;

/** Resolves to the server's version (or the default if the server can't be reached). */
export const loadGraphVersion = () =>
    getPublicSettings()
        .then((s) => {
            if (/^v\d+\.\d+$/.test(s?.metaGraphVersion || '')) version = s.metaGraphVersion;
            return version;
        })
        .catch(() => version);

/** The version known right now, for code that can't wait (e.g. opening a popup on click). */
export const graphVersion = () => version;

loadGraphVersion();
