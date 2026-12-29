// Where each add-on is set up once it is owned. The add-on's module_key is set by the superadmin;
// a key with no page of its own has no Manage link (the old `/addons/<key>` link was a 404 for those,
// e.g. voice_calling, whose page is the Voice Calls screen).
const MANAGE_PATHS = {
    voice_calling: '/calls',
    ai_bot: '/addons/ai_bot',
    forms: '/addons/forms',
};

/** The page to manage an owned add-on, or null when it has none. */
export const addonManagePath = (moduleKey) => MANAGE_PATHS[moduleKey] || null;
