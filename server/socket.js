const socketIo = require('socket.io');
const jwt = require('jsonwebtoken');
const { applyPrivacyMask } = require('./utils/privacy');

let io;

// Track online users: { socketId: userId }
const onlineUsers = new Map();

// Track user's team room (usually their parentUserId or their own id)
const userRooms = new Map();

// ── Socket.IO CORS origin resolver ───────────────────────────────────────────
// Mirrors the same multi-origin allowlist used by Express cors() in index.js.
// Socket.IO manages its own CORS layer independently of Express middleware,
// so we must replicate the logic here to support multiple platform domains
// (e.g. bluetick.cloud AND onedash.cloud) and custom merchant domains.
const { isPlatformOrigin: _isSocketOriginAllowed } = require('./utils/platformHost');

/**
 * Why a verified token may still not open a live connection — the same account rules the
 * HTTP auth middleware applies on every request: a deleted or suspended account, a session
 * ended by "log out everywhere", or a team member their owner has disabled. Without this a
 * disabled member could keep (or open) a socket and go on receiving the team's live chats.
 * Returns a short reason, or null when the connection is allowed.
 */
function socketRefusal(dbUser, iat) {
    if (!dbUser) return 'account not found';
    if (dbUser.status === 'deleted' || dbUser.status === 'suspended') return 'account ' + dbUser.status;
    if (dbUser.sessionsRevokedAt && typeof iat === 'number'
        && iat < Math.floor(new Date(dbUser.sessionsRevokedAt).getTime() / 1000)) return 'session ended';
    if (dbUser.parentUserId && dbUser.teamMemberDisabled) return 'team access disabled';
    return null;
}

/**
 * Join the rooms this authenticated user needs, using the verified JWT (never client input):
 *   - `<userId>`            personal room (assignment notices, and the owner's workspace room,
 *                           which is where the WhatsApp webhook emits new_message)
 *   - `team_<ownerId>`      the workspace team room (team members receive new_message here)
 * and mark them online for team presence. Mirrors what the web client does by emitting
 * join_waba / join_personal / user_connected, so web behaviour is unchanged.
 * Best-effort: a failure here must never drop the connection.
 */
async function autoJoinRooms(socket) {
    try {
        const userId = socket.user?.id;
        if (!userId) return;
        const User = require('./models/User'); // lazy: avoids a circular import at load time
        const dbUser = await User.findByPk(userId, { attributes: ['id', 'parentUserId', 'teamRole', 'teamPolicy', 'isAdmin'] });
        if (!dbUser) return;
        const ownerId = dbUser.parentUserId || dbUser.id;

        socket.join(userId);
        socket.join(`team_${ownerId}`);
        // Admins also get admin badge changes (support, contact, purchases, admin bell). Database plan, Phase 4.2
        if (dbUser.isAdmin) socket.join(require('./utils/badgeEvents').ADMIN_ROOM);

        // Cache the member's identity + privacy policy on socket.data so the live-feed
        // broadcaster can apply the SAME rules the inbox page uses (#4), without a DB
        // hit per message. socket.data is the only field fetchSockets() replicates.
        socket.data.userId = userId;               // the member's OWN id (= Conversation.assignedTo)
        socket.data.ownerId = ownerId;
        socket.data.member = {
            teamRole: dbUser.teamRole,
            isAdmin: !!dbUser.isAdmin,
            phonePrivacy: dbUser.teamPolicy?.phonePrivacy || 'visible',
            inboxVisibility: dbUser.teamPolicy?.inboxVisibility || 'see_all',
        };

        onlineUsers.set(socket.id, userId);
        userRooms.set(socket.id, ownerId);
        io.to(`team_${ownerId}`).emit('user_status_change', { userId, isOnline: true });
    } catch (e) {
        console.error('[SOCKET] autoJoinRooms failed:', e.message);
    }
}

const initSocket = (server) => {
    io = socketIo(server, {
        cors: {
            // Dynamic origin function — supports multiple platform domains,
            // EXTRA_CORS_ORIGINS, EXTRA_PLATFORM_DOMAINS, and localhost.
            origin: (origin, callback) => {
                if (_isSocketOriginAllowed(origin)) {
                    return callback(null, true);
                }
                callback(new Error(`Socket.IO CORS: origin not allowed: ${origin}`));
            },
            methods: ["GET", "POST"],
            credentials: true
        }
    });

    io.use(async (socket, next) => {
        // Extract token from HttpOnly cookie in handshake headers, fallback to auth.token
        let token = null;
        const cookieHeader = socket.handshake.headers?.cookie || '';
        if (cookieHeader) {
            const cookies = Object.fromEntries(
                cookieHeader.split('; ').filter(Boolean).map(c => {
                    const [k, ...v] = c.split('=');
                    return [k, v.join('=')];
                })
            );
            token = cookies['bt_token'];
        }
        // Fallback for backward compat (e.g., mobile clients)
        if (!token) token = socket.handshake.auth?.token;

        if (!token) return next(new Error('Authentication required'));
        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
            socket.user = decoded.user;
            socket.tokenIat = decoded.iat;
        } catch (e) {
            return next(new Error('Invalid token'));
        }
        // Account rules (see socketRefusal). A database hiccup must not take live updates
        // down for everyone, so only a definite refusal blocks the connection.
        try {
            const User = require('./models/User'); // lazy: avoids a circular import at load time
            const dbUser = await User.findByPk(socket.user?.id, { attributes: ['id', 'status', 'sessionsRevokedAt', 'parentUserId', 'teamMemberDisabled'] });
            let refusal = socketRefusal(dbUser, socket.tokenIat);
            // A team member of a closed (deleted or awaiting deletion) workspace is refused too.
            if (!refusal && dbUser?.parentUserId) {
                const owner = await User.findByPk(dbUser.parentUserId, { attributes: ['status'] });
                if (owner && (owner.status === 'deleted' || owner.status === 'suspended')) refusal = 'workspace closed';
            }
            if (refusal) return next(new Error('Access denied: ' + refusal));
        } catch (e) {
            console.error('[SOCKET] account check failed:', e.message);
        }
        next();
    });

    io.on('connection', (socket) => {
        console.log('New client connected: ' + socket.id);

        // Mobile clients cannot be trusted to send (or know) their room ids, and they emit
        // join_waba / join_personal with no arguments. Derive the rooms from the verified token.
        autoJoinRooms(socket);

        // join_waba / join_personal: rooms are already joined by autoJoinRooms above.
        // These stubs exist only so older web/mobile clients that still emit the events
        // don't get a "no handler" warning — the client-supplied id is ignored.
        socket.on('join_waba', () => {});
        socket.on('join_personal', () => {});

        // Team Live Status & Presence Tracking
        // userId and parentId are derived from the verified token, never from client input.
        socket.on('user_connected', () => {
            const userId = socket.user?.id;
            if (userId) {
                const roomToJoin = userRooms.get(socket.id);
                if (roomToJoin) {
                    console.log(`User ${userId} confirmed in team room team_${roomToJoin}`);
                    io.to(`team_${roomToJoin}`).emit('user_status_change', { userId, isOnline: true });
                }
            }
        });

        socket.on('disconnect', () => {
            console.log('Client disconnected: ' + socket.id);

            // Handle Presence Disconnect
            const userId = onlineUsers.get(socket.id);
            const roomId = userRooms.get(socket.id);

            if (userId && roomId) {
                // Broadcast to the team room that they went offline
                io.to(`team_${roomId}`).emit('user_status_change', { userId, isOnline: false });

                onlineUsers.delete(socket.id);
                userRooms.delete(socket.id);
            }
        });
    });

    return io;
};

const getIo = () => {
    if (!io) {
        throw new Error("Socket.io not initialized!");
    }
    return io;
};

/**
 * Emit a new_message to a workspace's TEAM MEMBERS with per-member privacy (#4).
 *
 * The owner's own sockets are skipped here — the caller still emits the full payload to
 * io.to(ownerId). For every other connected member we mirror exactly what the inbox page
 * (routes/chat.js) does:
 *   - admins (teamRole 'admin' or platform isAdmin) see everything, unmasked;
 *   - a member whose inboxVisibility is 'see_assigned' only receives messages for a
 *     conversation assigned to THEM (Conversation.assignedTo === their own id);
 *   - phone numbers are masked per the member's phonePrivacy ('masked' / 'blurred').
 *
 * payload is { conversation, message }. Best-effort: never throws.
 */
async function emitNewMessageToTeam(ownerId, payload) {
    if (!io || !ownerId || !payload) return;
    let sockets;
    try {
        sockets = await io.in(`team_${ownerId}`).fetchSockets();
    } catch (e) {
        return; // socket layer not ready — the page's fallback refresh covers it
    }
    const assignedTo = payload.conversation?.assignedTo;
    for (const s of sockets) {
        try {
            const uid = s.data?.userId;
            if (!uid || uid === ownerId) continue; // owner is served via their personal room
            const m = s.data?.member || {};
            const privileged = m.isAdmin || m.teamRole === 'admin';

            if (!privileged) {
                // Visibility: a 'see_assigned' member only sees chats assigned to them.
                if ((m.inboxVisibility || 'see_all') === 'see_assigned'
                    && String(assignedTo || '') !== String(uid)) {
                    continue;
                }
            }

            let out = payload;
            if (!privileged && m.phonePrivacy && m.phonePrivacy !== 'visible') {
                const pseudoUser = { parentUserId: ownerId, isAdmin: false, teamPolicy: { phonePrivacy: m.phonePrivacy } };
                out = {
                    ...payload,
                    conversation: applyPrivacyMask(payload.conversation, pseudoUser),
                    message: applyPrivacyMask(payload.message, pseudoUser),
                };
            }
            s.emit('new_message', out);
        } catch (_) { /* one bad socket must not stop the rest */ }
    }
}

/**
 * Close every live connection a user has open (each socket sits in the user's personal
 * room). Used when their access ends mid-session — a team member disabled or removed, an
 * account deleted — so they stop receiving the workspace's live chats at once instead of
 * at their next page load. Best-effort: never throws.
 */
function disconnectUser(userId) {
    if (!io || !userId) return;
    try { io.in(String(userId)).disconnectSockets(true); } catch (e) { /* socket layer not ready */ }
}

// Helper function to check if a specific user is currently online
const isUserOnline = (userId) => {
    // Check if the userId exists as a value in our Map
    for (let uId of onlineUsers.values()) {
        if (uId === userId) return true;
    }
    return false;
};

module.exports = { initSocket, getIo, isUserOnline, emitNewMessageToTeam, disconnectUser, socketRefusal };
