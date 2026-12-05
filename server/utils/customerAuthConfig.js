/**
 * Store customer login settings (WaStore.customerAuthConfig), resolved to what actually works.
 *
 * "Require login to checkout" only makes sense when customers have a way to log in. With
 * customer accounts off, or no usable login method, login is never required and guest
 * checkout stays on; otherwise checkout would show an empty login box and nobody could buy.
 */
const KNOWN_METHODS = ['email_password', 'whatsapp_otp'];

/** Login methods customers can really use. WhatsApp OTP needs an OTP template selected. */
const usableMethods = (cfg = {}) => {
    const raw = Array.isArray(cfg.methods) ? cfg.methods : ['email_password'];
    return raw.filter((m) => KNOWN_METHODS.includes(m))
        .filter((m) => m !== 'whatsapp_otp' || Boolean(cfg.otpTemplateName));
};

/** The subset the storefront needs, with login required only when it can be done. */
const publicCustomerAuthConfig = (cfg) => {
    const c = cfg || {};
    const methods = usableMethods(c);
    const enabled = Boolean(c.enabled) && methods.length > 0;
    const loginRequired = enabled && (c.requireLoginForCheckout === true || c.allowGuestCheckout === false);
    return {
        enabled,
        methods,
        allowGuestCheckout: !loginRequired,
        requireLoginForCheckout: loginRequired,
        whatsappRequirement: c.whatsappRequirement || 'optional',
    };
};

/**
 * Applied when the owner saves: if accounts are off or no login method is picked,
 * turn "require login" off and guest checkout on. Other fields are kept as sent.
 */
const normalizeCustomerAuthConfig = (cfg) => {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return cfg;
    const methods = Array.isArray(cfg.methods) ? cfg.methods.filter((m) => KNOWN_METHODS.includes(m)) : cfg.methods;
    const out = { ...cfg, ...(Array.isArray(methods) ? { methods } : {}) };
    const hasMethod = Array.isArray(methods) ? methods.length > 0 : true; // methods not sent: default is email_password
    if (!out.enabled || !hasMethod) {
        out.requireLoginForCheckout = false;
        out.allowGuestCheckout = true;
    }
    return out;
};

module.exports = { usableMethods, publicCustomerAuthConfig, normalizeCustomerAuthConfig };
