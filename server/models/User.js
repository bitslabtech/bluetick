const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { moneyType } = require('./moneyType');
const { encryptedAttribute, encryptedJsonAttribute, encryptSecret, decryptSecret, hasEncryptionKey } = require('../utils/secretBox');
const { encrypt: legacyEncrypt } = require('../utils/encryption');

const User = sequelize.define('User', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false
    },
    email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: {
            isEmail: true
        }
    },
    password: {
        type: DataTypes.STRING,
        allowNull: false
    },
    isAdmin: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    // New Fields for Dashboard
    plan: {
        type: DataTypes.STRING,
        defaultValue: 'Free'
    },
    // Plan-ids migration (stage 1): id of the plan named in `plan`, or null for
    // the unpaid/expired state (there is no "Free" plan row). `plan` stays the
    // source of truth until stage 2 reads switch to this. Backfilled by
    // commands/migratePlanIds.js --apply and dual-written wherever `plan` is set.
    planId: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'Plan-ids migration: id of the plan in `plan`; null = unpaid/expired (no Free plan)'
    },
    planStatus: {
        type: DataTypes.STRING,
        defaultValue: 'Active'
    },
    planExpiry: {
        type: DataTypes.DATE,
        allowNull: true
    },
    hasUsedTrial: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        comment: 'Set to true once a user starts a trial to prevent multiple trials'
    },
    // Team & Collaboration Fields
    parentUserId: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'If set, this user acts as a team member under this parent user'
    },
    teamRole: {
        type: DataTypes.STRING,
        defaultValue: 'owner',
        comment: 'owner | admin | editor | viewer'
    },
    teamPermissions: {
        type: DataTypes.JSON,
        defaultValue: []
    },
    // Team member enable/disable: an owner can suspend a member's access without
    // removing them from the workspace. Only meaningful on member rows (parentUserId set).
    teamMemberDisabled: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        comment: 'If true, this team member is suspended by their owner: blocked at login and mid-session'
    },
    teamMemberDisabledAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'When the owner last disabled this team member (null when active)'
    },
    inviteToken: {
        type: DataTypes.STRING,
        allowNull: true
    },
    company: {
        type: DataTypes.STRING,
        allowNull: true
    },
    phone: {
        type: DataTypes.STRING,
        allowNull: true
    },
    jobTitle: {
        type: DataTypes.STRING,
        allowNull: true
    },
    lastLogin: {
        type: DataTypes.DATE,
        allowNull: true
    },
    purchasedAddons: {
        type: DataTypes.JSON, // Stores array of module identifiers
        defaultValue: []
    },
    aiTokenBalance: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        comment: 'Persistent lifetime balance of AI tokens for the user'
    },
    extraTopupMessages: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        comment: 'Bonus message limit added via Store Top-ups'
    },
    extraTopupContacts: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        comment: 'Bonus contact limit added via Store Top-ups'
    },
    // Extra Team Member Seats (purchased via Store Top-ups)
    extraTopupTeamMembers: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        comment: 'Number of extra team member seats purchased via Store Top-ups'
    },
    teamMemberTopupExpiry: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: '1-year expiry from purchase date for extra team member seats; null = no topup purchased'
    },
    // Sub-User specific inbox control
    teamPolicy: {
        type: DataTypes.JSON,
        defaultValue: {
            inboxVisibility: 'see_all', 
            phonePrivacy: 'visible',
            canDeleteChats: false
        }
    },
    // Referral System
    referralCode: {
        type: DataTypes.STRING,
        unique: true,
        allowNull: true
    },
    referredBy: {
        type: DataTypes.UUID,
        allowNull: true
    },
    // Tech Partner Program
    techPartnerStatus: {
        type: DataTypes.ENUM('none', 'pending', 'approved', 'rejected'),
        defaultValue: 'none',
        comment: 'none = not applied, pending = awaiting review, approved = active partner, rejected = denied'
    },
    techPartnerBalance: {
        ...moneyType('techPartnerBalance'),
        defaultValue: 0,
        comment: 'Accumulated but unpaid commission balance in base currency'
    },
    techPartnerNotes: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment: 'Admin notes on approval/rejection'
    },
    // B2B Tech Partner Attribution — FK to TechPartner entity
    techPartnerId: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'Set when user registered via a ?partner=CODE link'
    },
    // WhatsApp Integration Fields
    fbAccessToken: {
        type: DataTypes.TEXT, // Access tokens can be long
        allowNull: true,
        // Encrypted at rest when TOKEN_ENCRYPTION_KEY is set (utils/secretBox.js).
        ...encryptedAttribute('fbAccessToken'),
    },
    wabaId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    metaPhoneNumberId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    metaDisplayPhoneNumber: {
        type: DataTypes.STRING,
        allowNull: true
    },
    // Time zone used to count days and months in reports and the plan message limit
    timezone: {
        type: DataTypes.STRING(64),
        allowNull: false,
        defaultValue: 'Asia/Kolkata'
    },
    metaQualityRating: {
        type: DataTypes.STRING,
        allowNull: true
    },
    metaTier: {
        type: DataTypes.STRING,
        allowNull: true
    },
    metaVerifiedName: {
        type: DataTypes.STRING,
        allowNull: true
    },
    metaNameStatus: {
        type: DataTypes.STRING,
        allowNull: true
    },
    // Latest Meta account_alerts warning that needs action (limit increase deferred, OBA rejected...).
    // Shown in Settings > WhatsApp until resolved or dismissed. See services/waAccountAlerts.js.
    metaAccountAlert: {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: null
    },
    // Cached 24-hour conversation count fetched live from Meta conversation_analytics API
    metaConversations24h: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Number of unique business-initiated conversations opened in the last 24 hrs (from Meta analytics)'
    },
    metaConversationsFetchedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        defaultValue: null,
        comment: 'When metaConversations24h was last fetched from Meta'
    },
    // Meta Ads Integration Fields (CTWA)
    metaAdsToken: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment: 'Long-lived User Access Token with ads_read permission',
        // #29: unified onto AES-256-GCM (secretBox). Reads transparently handle GCM, the retired
        // AES-CBC blobs, and plain text. On write we prefer GCM; only when TOKEN_ENCRYPTION_KEY is
        // not yet set do we fall back to the legacy CBC scheme, so an existing deployment keeps
        // today's protection instead of silently downgrading the token to plain text.
        get() {
            return decryptSecret(this.getDataValue('metaAdsToken'));
        },
        set(val) {
            this.setDataValue('metaAdsToken', hasEncryptionKey() ? encryptSecret(val) : legacyEncrypt(val));
        }
    },
    metaPageId: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'Facebook Page ID linked to WhatsApp Business Account'
    },
    metaAdAccountId: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'Selected Ad Account ID for CTWA Analytics (e.g., act_123456789)'
    },
    metaBusinessId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    // Vcard Global Settings
    vcardPreferences: {
        type: DataTypes.JSON,
        defaultValue: {
            emailNotifications: true,
            defaultEnquiryEmail: '',
            appointmentTimezone: 'UTC'
        }
    },
    // Storage Tracking
    storageUsed: {
        type: DataTypes.BIGINT, // in bytes
        defaultValue: 0,
        comment: 'Total storage used by the user across all modules in bytes'
    },
    mediaStorageUsed: {
        type: DataTypes.BIGINT,
        defaultValue: 0,
        comment: 'Storage used (bytes) by Online Store + vCard uploads only. Enforced against plan quota.'
    },
    // Notification Tracking
    lastExpiryAlertDay: {
        type: DataTypes.INTEGER,
        allowNull: true,
        comment: 'Tracks the last reminder day (e.g. 15, 7, 3) sent for expiry alert'
    },
    lastQuotaAlerts: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Tracks the last threshold percentage sent per limit type (e.g., {messages: 80, contacts: 100})'
    },
    lastInactiveReminderSent: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Date the last inactive login reminder WA template was sent to this user'
    },
    // Phase 5: Meta Conversions API (CAPI)
    capiConfig: {
        type: DataTypes.JSONB,
        defaultValue: null,
        allowNull: true,
        comment: 'Stores CAPI config: { pixelId, accessToken, testEventCode }',
        // #29: accessToken is encrypted at rest when TOKEN_ENCRYPTION_KEY is set (secretBox.js).
        ...encryptedJsonAttribute('capiConfig', ['accessToken']),
    },
    // Feature Notifications
    lastSeenRoadmapAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Timestamp when the user last viewed the Product Roadmap'
    },
    // ── Account Lifecycle ──────────────────────────────────────────────────────
    // Name and email are intentionally kept on soft-deleted accounts so that
    // admin dashboard JOINs (Top Token Consumers, Activity Logs, Recent Purchases)
    // continue showing real identity in historical reports.
    status: {
        type: DataTypes.STRING,
        defaultValue: 'active',
        validate: {
            isIn: [['active', 'suspended', 'deleted']]
        },
        comment: 'active = normal, suspended = admin blocked, deleted = account closed (soft delete)'
    },
    deletedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Timestamp when the account was soft-deleted'
    },
    deletionScheduledFor: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Owner asked to delete the workspace; it is purged at this time (30-day grace) unless cancelled'
    },
    sessionsRevokedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Any auth token issued before this instant is rejected. Set on password change / "log out everywhere" so existing sessions end at once (#7).'
    },

    // ── Billing / GST Profile ──────────────────────────────────────────────────
    // Filled by user in profile settings or at checkout ("Add GST Details" prompt)
    // Snapshotted into Invoice.buyerXxx fields at purchase time.
    billingProfile: {
        type: DataTypes.JSON,
        defaultValue: {
            company: '',     // Business / company name
            gstin: '',       // GST Identification Number (optional, B2B)
            pan: '',         // PAN number (optional)
            address: '',     // Full billing address
            state: '',       // Indian state name e.g. "Telangana"
            stateCode: '',   // 2-digit state code e.g. "36"
            country: 'India',
            pincode: '',
            phone: ''        // Billing contact phone (may differ from login phone)
        },
        comment: 'User billing/GST details used for invoice generation. Snapshotted at purchase time.'
    },

    // Immutable consent record written once at registration.
    // { registeredAt, ip, privacyVersion, termsVersion, policies: ['privacy','terms'] }
    consentLog: {
        type: DataTypes.JSONB,
        allowNull: true,
        defaultValue: null,
        comment: 'Immutable record of policy versions the user consented to at registration.'
    }
}, {
    timestamps: true
});

// Plan-ids migration (stage 1): keep User.planId in step with User.plan whenever
// the plan is set. Runs on create and only when `plan` actually changes, so
// routine saves (lastLogin, quota counters, Meta fields) add no query. planId is
// null for the "Free" sentinel or any name with no plan row — the unpaid/expired
// state (user decision #1: no Free plan). Best-effort; the backfill command is
// the source of truth, so a lookup failure never blocks the save.
User.addHook('beforeSave', async (user) => {
    try {
        if (!user.isNewRecord && !user.changed('plan')) return;
        const Plan = require('./Plan');
        const { planIdOf } = require('../services/planIds');
        const plans = await Plan.findAll({ attributes: ['id', 'name', 'aliases'], raw: true });
        user.planId = planIdOf(user.plan, plans);
    } catch (err) {
        console.error('[planIds] User.planId sync skipped:', err.message);
    }
});

module.exports = User;

// Define Relationship
const ActivityLog = require('./ActivityLog');
const ApiKey = require('./ApiKey');
const Webhook = require('./Webhook');
const AiTokenLog = require('./AiTokenLog');
const ReferralReward = require('./ReferralReward');

User.hasMany(ActivityLog, { foreignKey: 'userId' });
User.hasMany(ApiKey, { foreignKey: 'userId', as: 'apiKeys' });
User.hasMany(Webhook, { foreignKey: 'userId', as: 'webhooks' });

User.hasMany(AiTokenLog, { foreignKey: 'userId', as: 'aiTokenLogs' });
AiTokenLog.belongsTo(User, { foreignKey: 'userId' });

User.hasMany(ReferralReward, { foreignKey: 'referrerId', as: 'rewardsEarned' });
User.hasMany(ReferralReward, { foreignKey: 'referredUserId', as: 'referralInfo' });
ReferralReward.belongsTo(User, { foreignKey: 'referrerId', as: 'referrer' });
ReferralReward.belongsTo(User, { foreignKey: 'referredUserId', as: 'referredUser' });

const TechPartner = require('./TechPartner');
User.hasOne(TechPartner, { foreignKey: 'userId', as: 'techPartnerProfile' });

const MetaAdCampaign = require('./MetaAdCampaign');
User.hasMany(MetaAdCampaign, { foreignKey: 'userId', as: 'metaAdCampaigns' });
MetaAdCampaign.belongsTo(User, { foreignKey: 'userId' });
