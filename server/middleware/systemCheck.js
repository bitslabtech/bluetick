const jwt = require('jsonwebtoken');
const SystemConfig = require('../models/SystemConfig');
const { getRealIp } = require('../utils/ip');

const systemCheck = async (req, res, next) => {
    try {
        const config = await SystemConfig.getCachedConfig();

        // 1. IP Blacklist Check
        const clientIp = getRealIp(req);
        if (config.ipBlacklist && config.ipBlacklist.includes(clientIp)) {
            return res.status(403).json({ error: 'Access Denied: Your IP is blacklisted.' });
        }

        // 2. Maintenance Mode Check
        if (config.maintenanceMode) {
            const path = req.originalUrl; // e.g. /api/auth/login or /api/system

            // CRITICAL: Always allow Auth routes (Login/Register) so users can actually log in!
            // Also allow /api/system so the frontend knows maintenance is ON.
            // Allow /api/landing and /api/plans/public so the public website is still accessible.
            if (
                path.includes('/api/auth') ||
                path.includes('/api/system') ||
                path.includes('/api/webhook') ||
                path.includes('/api/landing') ||
                path.includes('/api/plans/public')
            ) {
                return next();
            }

            // Check for Admin Bypass.
            // This runs before the auth middleware, so req.user is undefined — peek at the
            // token manually. Web admins authenticate via the bt_token HttpOnly COOKIE (the
            // old code only read headers, so it locked web admins out). Mobile/API admins
            // use the header. Read both, then confirm admin status against the DATABASE —
            // never trust the token's self-asserted isAdmin claim.
            const token = req.cookies?.bt_token
                || req.header('x-auth-token')
                || req.header('Authorization')?.replace('Bearer ', '');
            if (token) {
                try {
                    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
                    if (decoded.user && decoded.user.id) {
                        const User = require('../models/User');
                        const dbUser = await User.findByPk(decoded.user.id, { attributes: ['id', 'isAdmin'] });
                        if (dbUser && dbUser.isAdmin) {
                            return next(); // Verified admin -> full access during maintenance
                        }
                    }
                } catch (e) {
                    // Invalid token, ignore and proceed to block
                }
            }

            // Block all other data routes with 503
            return res.status(503).json({
                error: 'System is under maintenance.',
                maintenance: true
            });
        }

        next();
    } catch (err) {
        console.error("System Check Error:", err);
        next();
    }
};

module.exports = systemCheck;
