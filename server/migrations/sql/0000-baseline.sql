-- Migration 0000 baseline: the production database structure (pg_dump --schema-only of whatsapp_saas, Postgres 16.14,
-- taken 8 December 2026, no rows). Runs only on an empty database; see migrations/0000-baseline.js.

--

--
-- Name: enum_AdminNotifications_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_AdminNotifications_type" AS ENUM (
    'USER_REGISTER',
    'PLAN_CHANGE',
    'SUPPORT_TICKET',
    'TECH_PARTNER_APP',
    'SYSTEM_ERROR',
    'SYSTEM_ALERT'
);

--
-- Name: enum_AiTokenLogs_feature; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_AiTokenLogs_feature" AS ENUM (
    'ai_chatbot',
    'ai_form_generator',
    'ai_template_enhancer',
    'ai_chat_drafter',
    'ai_chat_enhancer',
    'ai_template_draft',
    'ai_meta_ads_research',
    'ai_meta_ads_copy',
    'ai_meta_ads_image',
    'ai_store_copilot'
);

--
-- Name: enum_AutoTagRules_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_AutoTagRules_type" AS ENUM (
    'keyword',
    'contains',
    'regex',
    'ctwa',
    'first_message'
);

--
-- Name: enum_ChatMessages_direction; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_ChatMessages_direction" AS ENUM (
    'INBOUND',
    'OUTBOUND'
);

--
-- Name: enum_ContactMessages_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_ContactMessages_status" AS ENUM (
    'unread',
    'read'
);

--
-- Name: enum_Conversations_botStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Conversations_botStatus" AS ENUM (
    'active',
    'paused'
);

--
-- Name: enum_Coupons_discountType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Coupons_discountType" AS ENUM (
    'percentage',
    'fixed'
);

--
-- Name: enum_FlowExecutionLogs_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_FlowExecutionLogs_status" AS ENUM (
    'triggered',
    'completed',
    'dropped'
);

--
-- Name: enum_FlowExecutionLogs_triggerType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_FlowExecutionLogs_triggerType" AS ENUM (
    'keyword',
    'any',
    'jump',
    'api'
);

--
-- Name: enum_FormResponses_paymentStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_FormResponses_paymentStatus" AS ENUM (
    'none',
    'pending',
    'paid',
    'failed'
);

--
-- Name: enum_Invoices_adminCcStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Invoices_adminCcStatus" AS ENUM (
    'pending',
    'sent',
    'failed',
    'skipped'
);

--
-- Name: enum_Invoices_invoiceType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Invoices_invoiceType" AS ENUM (
    'tax_invoice',
    'quotation'
);

--
-- Name: enum_Invoices_taxScheme; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Invoices_taxScheme" AS ENUM (
    'igst',
    'cgst_sgst',
    'none'
);

--
-- Name: enum_Invoices_whatsappStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Invoices_whatsappStatus" AS ENUM (
    'pending',
    'sent',
    'failed',
    'skipped_no_phone'
);

--
-- Name: enum_MediaFiles_mediaType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_MediaFiles_mediaType" AS ENUM (
    'image',
    'video',
    'document',
    'other'
);

--
-- Name: enum_MediaFiles_source; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_MediaFiles_source" AS ENUM (
    'wastore',
    'vcard',
    'general_media'
);

--
-- Name: enum_MetaAdCampaigns_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_MetaAdCampaigns_status" AS ENUM (
    'Draft',
    'Published',
    'Active',
    'Paused',
    'Error'
);

--
-- Name: enum_NfcCards_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_NfcCards_status" AS ENUM (
    'unassigned',
    'assigned'
);

--
-- Name: enum_NfcCards_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_NfcCards_type" AS ENUM (
    'metal_card',
    'pvc_card',
    'keychain'
);

--
-- Name: enum_NfcOrders_paymentStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_NfcOrders_paymentStatus" AS ENUM (
    'pending',
    'paid',
    'failed'
);

--
-- Name: enum_NfcOrders_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_NfcOrders_status" AS ENUM (
    'pending',
    'processing',
    'shipped',
    'delivered',
    'cancelled'
);

--
-- Name: enum_Plans_interval; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Plans_interval" AS ENUM (
    'month',
    'year',
    'lifetime',
    'half-year'
);

--
-- Name: enum_RoadmapItems_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_RoadmapItems_status" AS ENUM (
    'Requested',
    'Approved',
    'In Progress',
    'Live'
);

--
-- Name: enum_Settings_theme; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Settings_theme" AS ENUM (
    'light',
    'dark',
    'system'
);

--
-- Name: enum_StoreItems_itemType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_StoreItems_itemType" AS ENUM (
    'ai_tokens',
    'messages',
    'contacts',
    'templates',
    'team_members'
);

--
-- Name: enum_SystemNotifications_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_SystemNotifications_type" AS ENUM (
    'Info',
    'Success',
    'Warning',
    'Error'
);

--
-- Name: enum_TechPartnerEarnings_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_TechPartnerEarnings_status" AS ENUM (
    'pending',
    'paid'
);

--
-- Name: enum_TechPartnerPayouts_commissionType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_TechPartnerPayouts_commissionType" AS ENUM (
    'percentage',
    'flat',
    'validity_months'
);

--
-- Name: enum_TechPartnerPayouts_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_TechPartnerPayouts_status" AS ENUM (
    'pending',
    'paid'
);

--
-- Name: enum_TechPartners_commissionType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_TechPartners_commissionType" AS ENUM (
    'percentage',
    'flat',
    'validity_months'
);

--
-- Name: enum_Tickets_priority; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Tickets_priority" AS ENUM (
    'Low',
    'Medium',
    'High',
    'Critical'
);

--
-- Name: enum_Tickets_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Tickets_status" AS ENUM (
    'Open',
    'In Progress',
    'Resolved',
    'Closed'
);

--
-- Name: enum_Users_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Users_status" AS ENUM (
    'active',
    'suspended',
    'deleted'
);

--
-- Name: enum_Users_techPartnerStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Users_techPartnerStatus" AS ENUM (
    'none',
    'pending',
    'approved',
    'rejected'
);

--
-- Name: enum_VcardEnquiries_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_VcardEnquiries_status" AS ENUM (
    'new',
    'read',
    'replied',
    'archived'
);

--
-- Name: enum_VcardEnquiries_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_VcardEnquiries_type" AS ENUM (
    'enquiry',
    'booking'
);

--
-- Name: enum_Vcards_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_Vcards_status" AS ENUM (
    'active',
    'draft',
    'inactive'
);

--
-- Name: enum_WaOrders_source; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_WaOrders_source" AS ENUM (
    'online',
    'pos'
);

--
-- Name: enum_WaOrders_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_WaOrders_status" AS ENUM (
    'pending',
    'confirmed',
    'processing',
    'shipped',
    'delivered',
    'cancelled'
);

--
-- Name: enum_WaStoreCoupons_discountType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_WaStoreCoupons_discountType" AS ENUM (
    'percentage',
    'fixed'
);

--
-- Name: enum_WaStores_checkoutMode; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_WaStores_checkoutMode" AS ENUM (
    'whatsapp',
    'gateway'
);

--
-- Name: enum_WaStores_domainStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."enum_WaStores_domainStatus" AS ENUM (
    'pending',
    'verified',
    'failed'
);

--
-- Name: ActivityLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ActivityLogs" (
    id uuid NOT NULL,
    "userId" uuid,
    action character varying(255) NOT NULL,
    details text,
    ip character varying(255),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: Addons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Addons" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    "shortDescription" character varying(500),
    "longDescription" text,
    "moduleHash" character varying(255),
    module_key character varying(255) NOT NULL,
    icon character varying(255),
    "bannerUrl" character varying(255),
    "demoVideoUrl" character varying(255),
    features json DEFAULT '[]'::json,
    price numeric(10,2) DEFAULT 0 NOT NULL,
    currency character varying(255) DEFAULT 'USD'::character varying,
    "isRecurring" boolean DEFAULT true,
    "recurringInterval" character varying(255),
    "stripeProductId" character varying(255),
    "stripePriceId" character varying(255),
    "isActive" boolean DEFAULT true,
    badge character varying(255),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    slug character varying(255)
);

--
-- Name: AdminNotifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AdminNotifications" (
    id uuid NOT NULL,
    type public."enum_AdminNotifications_type" NOT NULL,
    message character varying(255) NOT NULL,
    data json,
    "isRead" boolean DEFAULT false,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "lastOccurredAt" timestamp with time zone
);

--
-- Name: AiTokenLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AiTokenLogs" (
    id integer NOT NULL,
    "userId" uuid NOT NULL,
    feature public."enum_AiTokenLogs_feature" NOT NULL,
    "tokensUsed" integer DEFAULT 0 NOT NULL,
    "balanceAfter" integer DEFAULT 0 NOT NULL,
    meta json,
    "createdAt" timestamp with time zone NOT NULL
);

--
-- Name: AiTokenLogs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AiTokenLogs_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: AiTokenLogs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AiTokenLogs_id_seq" OWNED BY public."AiTokenLogs".id;

--
-- Name: ApiKeys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ApiKeys" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    label character varying(255) DEFAULT 'Default Key'::character varying NOT NULL,
    "keyPrefix" character varying(12),
    "keyHash" character varying(255) NOT NULL,
    last4 character varying(4) NOT NULL,
    "lastUsedAt" timestamp with time zone,
    "isActive" boolean DEFAULT true,
    scopes json DEFAULT '["messages:send","contacts:read"]'::json,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "ApiKeys"."keyPrefix"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiKeys"."keyPrefix" IS 'First 12 chars of the raw key (e.g. sk_live_ab12). Safe to display. Never reveals the secret.';

--
-- Name: COLUMN "ApiKeys".scopes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiKeys".scopes IS 'Permissions granted to this key. e.g. messages:send, contacts:read, contacts:write';

--
-- Name: ApiUsageLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ApiUsageLogs" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    "apiKeyId" uuid,
    method character varying(10) NOT NULL,
    endpoint character varying(255) NOT NULL,
    "statusCode" integer NOT NULL,
    "responseTimeMs" integer,
    "recipientPhone" character varying(255),
    "templateName" character varying(255),
    "metaMessageId" character varying(255),
    "errorCode" character varying(255),
    "errorMessage" text,
    "ipAddress" character varying(255),
    "userAgent" character varying(512),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "ApiUsageLogs"."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiUsageLogs"."userId" IS 'Owner of the API key (parent user if team member)';

--
-- Name: COLUMN "ApiUsageLogs"."apiKeyId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiUsageLogs"."apiKeyId" IS 'The ApiKey record that authenticated this request';

--
-- Name: COLUMN "ApiUsageLogs".method; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiUsageLogs".method IS 'HTTP method: GET, POST, etc.';

--
-- Name: COLUMN "ApiUsageLogs".endpoint; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiUsageLogs".endpoint IS 'Normalized endpoint path e.g. POST /v1/messages/template';

--
-- Name: COLUMN "ApiUsageLogs"."statusCode"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiUsageLogs"."statusCode" IS 'HTTP status code returned: 200, 201, 400, 401, 403, 429, 500';

--
-- Name: COLUMN "ApiUsageLogs"."responseTimeMs"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiUsageLogs"."responseTimeMs" IS 'How long the request took to process in milliseconds';

--
-- Name: COLUMN "ApiUsageLogs"."recipientPhone"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiUsageLogs"."recipientPhone" IS 'Masked recipient number (last 4 digits only) for privacy';

--
-- Name: COLUMN "ApiUsageLogs"."metaMessageId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiUsageLogs"."metaMessageId" IS 'Message ID returned by Meta on success';

--
-- Name: COLUMN "ApiUsageLogs"."errorCode"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ApiUsageLogs"."errorCode" IS 'Internal error code e.g. PLAN_EXPIRED, RATE_LIMITED';

--
-- Name: AppVersions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AppVersions" (
    id uuid NOT NULL,
    version character varying(255) NOT NULL,
    title character varying(255) NOT NULL,
    changelog text,
    "releasedAt" timestamp with time zone,
    "isCurrent" boolean DEFAULT false,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "AppVersions".version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AppVersions".version IS 'Semantic version string, e.g. 1.2.0';

--
-- Name: COLUMN "AppVersions".title; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AppVersions".title IS 'Short release title, e.g. Bug Fixes & Performance';

--
-- Name: COLUMN "AppVersions".changelog; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AppVersions".changelog IS 'Detailed changelog text (supports markdown)';

--
-- Name: COLUMN "AppVersions"."isCurrent"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AppVersions"."isCurrent" IS 'Only one version should be marked current at a time';

--
-- Name: Articles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Articles" (
    id uuid NOT NULL,
    title character varying(255) NOT NULL,
    category character varying(255) DEFAULT 'General'::character varying,
    content text NOT NULL,
    "isPublished" boolean DEFAULT true,
    views integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: AutoTagRules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AutoTagRules" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    name character varying(255) NOT NULL,
    type public."enum_AutoTagRules_type" DEFAULT 'keyword'::public."enum_AutoTagRules_type" NOT NULL,
    pattern character varying(255),
    "applyTag" character varying(255) NOT NULL,
    "expiresInHours" integer,
    "isActive" boolean DEFAULT true,
    "matchCount" integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "AutoTagRules"."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AutoTagRules"."userId" IS 'Owner of this rule (the business account)';

--
-- Name: COLUMN "AutoTagRules".name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AutoTagRules".name IS 'Friendly display name, e.g. "Tag price inquirers"';

--
-- Name: COLUMN "AutoTagRules".pattern; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AutoTagRules".pattern IS 'The keyword, substring, or regex pattern to match. Null for ctwa/first_message types.';

--
-- Name: COLUMN "AutoTagRules"."applyTag"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AutoTagRules"."applyTag" IS 'The Group name (tag) to apply to the contact when this rule fires';

--
-- Name: COLUMN "AutoTagRules"."expiresInHours"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AutoTagRules"."expiresInHours" IS 'If set, the applied tag will auto-expire after this many hours. Null = permanent.';

--
-- Name: COLUMN "AutoTagRules"."isActive"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AutoTagRules"."isActive" IS 'Enable or disable this rule without deleting it';

--
-- Name: COLUMN "AutoTagRules"."matchCount"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."AutoTagRules"."matchCount" IS 'How many times this rule has fired (analytics)';

--
-- Name: Calls; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Calls" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    "conversationId" uuid,
    "metaCallId" character varying(255) NOT NULL,
    direction character varying(255) DEFAULT 'INBOUND'::character varying,
    "phoneNumber" character varying(255) NOT NULL,
    "contactName" character varying(255),
    status character varying(255) DEFAULT 'ringing'::character varying,
    "endReason" character varying(255),
    "sdpOffer" text,
    "ringStage" integer DEFAULT 1,
    "stage2At" timestamp with time zone,
    "ringTargets" json DEFAULT '[]'::json,
    "declinedBy" json DEFAULT '[]'::json,
    "answeredBy" uuid,
    "answeredByName" character varying(255),
    "startedAt" timestamp with time zone,
    "answeredAt" timestamp with time zone,
    "endedAt" timestamp with time zone,
    "durationSec" integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "autoMessage" json
);

--
-- Name: ChatMessages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ChatMessages" (
    id uuid NOT NULL,
    "conversationId" uuid NOT NULL,
    "messageId" character varying(255),
    direction public."enum_ChatMessages_direction" NOT NULL,
    type character varying(255) DEFAULT 'text'::character varying,
    body text,
    status character varying(255) DEFAULT 'sent'::character varying,
    "mediaUrl" character varying(255),
    "timestamp" timestamp with time zone,
    "templateData" jsonb,
    referral jsonb,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    source character varying,
    "errorMessage" text
);

--
-- Name: COLUMN "ChatMessages"."templateData"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ChatMessages"."templateData" IS 'Stores the exact payload sent (name, components) to render templates accurately in chat UI';

--
-- Name: COLUMN "ChatMessages".referral; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ChatMessages".referral IS 'CTWA referral data from Meta (source_id, headline, image_url, etc.) if message originated from a WhatsApp Ad';

--
-- Name: COLUMN "ChatMessages"."errorMessage"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ChatMessages"."errorMessage" IS 'Why an outbound message failed (Meta error, or blocked API-to-API send). Shown under the bubble.';

--
-- Name: ContactFlowStates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContactFlowStates" (
    id uuid NOT NULL,
    "contactId" uuid NOT NULL,
    "flowId" uuid NOT NULL,
    "currentNodeId" character varying(255) NOT NULL,
    variables json DEFAULT '{}'::json,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "ContactFlowStates"."currentNodeId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ContactFlowStates"."currentNodeId" IS 'The React Flow node ID where the user is currently paused (waiting for input)';

--
-- Name: COLUMN "ContactFlowStates".variables; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ContactFlowStates".variables IS 'Extracted data from their answers to use later in the flow';

--
-- Name: ContactMessages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContactMessages" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255) NOT NULL,
    "countryCode" character varying(255) DEFAULT ''::character varying NOT NULL,
    phone character varying(255) DEFAULT ''::character varying NOT NULL,
    message text NOT NULL,
    status public."enum_ContactMessages_status" DEFAULT 'unread'::public."enum_ContactMessages_status",
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: Contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Contacts" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    phone character varying(255) NOT NULL,
    email character varying(255),
    tags character varying(255)[] DEFAULT (ARRAY[]::character varying[])::character varying(255)[],
    labels json DEFAULT '[]'::json,
    "userId" uuid NOT NULL,
    "createdById" uuid,
    "ctwaSource" jsonb,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    status character varying(255) DEFAULT NULL::character varying,
    "tagExpiry" jsonb
);

--
-- Name: COLUMN "Contacts"."createdById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Contacts"."createdById" IS 'Tracks the specific team member who created this resource';

--
-- Name: COLUMN "Contacts"."ctwaSource"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Contacts"."ctwaSource" IS 'Stores origin ad referral data (e.g. source_id, headline) if contact was created via a Click to WhatsApp Ad';

--
-- Name: COLUMN "Contacts".status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Contacts".status IS 'Set to "Invalid" automatically when Meta returns error 131026 (not a WhatsApp number)';

--
-- Name: COLUMN "Contacts"."tagExpiry"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Contacts"."tagExpiry" IS 'Maps tag names to their expiry ISO timestamps. e.g. { "Flash_Sale": "2026-06-24T12:00:00Z" }. Null means all tags are permanent.';

--
-- Name: Conversations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Conversations" (
    id uuid NOT NULL,
    "phoneNumber" character varying(255) NOT NULL,
    "contactName" character varying(255),
    "lastMessage" text,
    "lastMessageAt" timestamp with time zone,
    "unreadCount" integer DEFAULT 0,
    "lastInboundMessageAt" timestamp with time zone,
    labels json DEFAULT '[]'::json,
    notes text,
    "assignedTo" uuid,
    "assignedToName" character varying(255),
    "userId" uuid NOT NULL,
    "botStatus" public."enum_Conversations_botStatus" DEFAULT 'active'::public."enum_Conversations_botStatus",
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "clearedAt" timestamp with time zone,
    "deletedAt" timestamp with time zone
);

--
-- Name: COLUMN "Conversations"."clearedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Conversations"."clearedAt" IS '"Clear chat": messages created before this are hidden in the inbox (kept for billing/usage counts)';

--
-- Name: Coupons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Coupons" (
    id uuid NOT NULL,
    code character varying(255) NOT NULL,
    "discountType" public."enum_Coupons_discountType" DEFAULT 'percentage'::public."enum_Coupons_discountType" NOT NULL,
    "discountValue" double precision NOT NULL,
    "isActive" boolean DEFAULT true,
    "isValidForUpgrades" boolean DEFAULT false,
    "startDate" timestamp with time zone,
    "expiryDate" timestamp with time zone,
    "maxUses" integer DEFAULT 0,
    "usesCount" integer DEFAULT 0,
    "userLimit" integer DEFAULT 1,
    "applicablePlans" json DEFAULT '[]'::json,
    "minPurchaseAmount" double precision DEFAULT '0'::double precision,
    "isFirstPurchaseOnly" boolean DEFAULT false,
    "validIntervals" json DEFAULT '[]'::json,
    "maxDiscountCap" double precision DEFAULT '0'::double precision,
    "allowedEmails" json DEFAULT '[]'::json,
    "techPartnerId" uuid,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "applicablePlanIds" json DEFAULT '[]'::json
);

--
-- Name: COLUMN "Coupons"."isValidForUpgrades"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."isValidForUpgrades" IS 'Whether this coupon can be applied when upgrading from an existing plan';

--
-- Name: COLUMN "Coupons"."maxUses"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."maxUses" IS 'Maximum overall times this coupon can be used by anyone';

--
-- Name: COLUMN "Coupons"."userLimit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."userLimit" IS 'How many times a single user can use this coupon';

--
-- Name: COLUMN "Coupons"."applicablePlans"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."applicablePlans" IS 'Array of plan names this coupon applies to. Empty means all plans.';

--
-- Name: COLUMN "Coupons"."minPurchaseAmount"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."minPurchaseAmount" IS 'Minimum plan price required to apply this coupon';

--
-- Name: COLUMN "Coupons"."isFirstPurchaseOnly"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."isFirstPurchaseOnly" IS 'If true, coupon can only be used by users who have 0 prior successful transactions';

--
-- Name: COLUMN "Coupons"."validIntervals"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."validIntervals" IS 'Array of intervals this coupon applies to (empty means all intervals)';

--
-- Name: COLUMN "Coupons"."maxDiscountCap"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."maxDiscountCap" IS 'Maximum absolute amount that can be discounted (0 means no limit)';

--
-- Name: COLUMN "Coupons"."allowedEmails"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."allowedEmails" IS 'Array of exact emails or domains (@domain.com) allowed to use this coupon';

--
-- Name: COLUMN "Coupons"."techPartnerId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."techPartnerId" IS 'If set, this coupon was generated by a Tech Partner to subsidize their own referrals';

--
-- Name: COLUMN "Coupons"."applicablePlanIds"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Coupons"."applicablePlanIds" IS 'Plan-ids migration: ids of the plans in applicablePlans. Empty means all plans.';

--
-- Name: DeviceTokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."DeviceTokens" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    token character varying(255) NOT NULL,
    platform character varying(255),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    kind character varying(20) DEFAULT 'expo'::character varying NOT NULL
);

--
-- Name: FlowExecutionLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FlowExecutionLogs" (
    id uuid NOT NULL,
    "flowId" uuid NOT NULL,
    "userId" uuid NOT NULL,
    "contactId" uuid,
    status public."enum_FlowExecutionLogs_status" DEFAULT 'triggered'::public."enum_FlowExecutionLogs_status",
    "triggerType" public."enum_FlowExecutionLogs_triggerType" DEFAULT 'keyword'::public."enum_FlowExecutionLogs_triggerType",
    "nodesExecuted" integer DEFAULT 0,
    "completedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "FlowExecutionLogs".status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."FlowExecutionLogs".status IS 'triggered = flow started, completed = flow reached end or handoff, dropped = contact abandoned mid-flow';

--
-- Name: COLUMN "FlowExecutionLogs"."triggerType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."FlowExecutionLogs"."triggerType" IS 'How the flow was invoked';

--
-- Name: COLUMN "FlowExecutionLogs"."nodesExecuted"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."FlowExecutionLogs"."nodesExecuted" IS 'Number of nodes the runner traversed before stopping';

--
-- Name: COLUMN "FlowExecutionLogs"."completedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."FlowExecutionLogs"."completedAt" IS 'When the flow naturally ended or was handed off';

--
-- Name: Flows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Flows" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    name character varying(255) DEFAULT 'Untitled Flow'::character varying NOT NULL,
    "triggerKeyword" character varying(255),
    "isAny" boolean DEFAULT false,
    "isActive" boolean DEFAULT false,
    nodes json DEFAULT '[]'::json,
    edges json DEFAULT '[]'::json,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "Flows"."triggerKeyword"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Flows"."triggerKeyword" IS 'If null, it might be triggered by an API or matches Any';

--
-- Name: COLUMN "Flows"."isAny"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Flows"."isAny" IS 'If true, triggers on any unhandled message';

--
-- Name: COLUMN "Flows".nodes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Flows".nodes IS 'Stores the React Flow nodes array';

--
-- Name: COLUMN "Flows".edges; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Flows".edges IS 'Stores the React Flow edges array';

--
-- Name: FormResponses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FormResponses" (
    id uuid NOT NULL,
    "formId" uuid NOT NULL,
    "contactNumber" character varying(255),
    answers jsonb DEFAULT '{}'::jsonb NOT NULL,
    status character varying(255) DEFAULT 'new'::character varying,
    "ipAddress" character varying(255),
    "paymentStatus" public."enum_FormResponses_paymentStatus" DEFAULT 'none'::public."enum_FormResponses_paymentStatus",
    "transactionId" character varying(255),
    "amountPaid" numeric(10,2),
    currency character varying(255),
    "gatewayUsed" character varying(255),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: Forms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Forms" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    fields jsonb DEFAULT '[]'::jsonb,
    theme character varying(255) DEFAULT 'light'::character varying,
    "isPublished" boolean DEFAULT false,
    "brandConfig" jsonb DEFAULT '{}'::jsonb,
    "formLogic" jsonb DEFAULT '{}'::jsonb,
    automation jsonb DEFAULT '{}'::jsonb,
    restrictions jsonb DEFAULT '{}'::jsonb,
    "paymentConfig" jsonb DEFAULT '{}'::jsonb,
    views integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: Groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Groups" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description character varying(255),
    "userId" uuid NOT NULL,
    color character varying(255) DEFAULT '#3B82F6'::character varying,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: Invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Invoices" (
    id uuid NOT NULL,
    "invoiceNumber" character varying(255) NOT NULL,
    "invoiceType" public."enum_Invoices_invoiceType" DEFAULT 'tax_invoice'::public."enum_Invoices_invoiceType",
    "invoiceDate" date NOT NULL,
    "transactionId" uuid NOT NULL,
    "userId" uuid NOT NULL,
    "buyerName" character varying(255),
    "buyerEmail" character varying(255),
    "buyerPhone" character varying(255),
    "buyerCompany" character varying(255),
    "buyerAddress" text,
    "buyerState" character varying(255),
    "buyerStateCode" character varying(5),
    "buyerGstin" character varying(255),
    "buyerPan" character varying(255),
    "buyerCountry" character varying(255) DEFAULT 'India'::character varying,
    "buyerPincode" character varying(255),
    "sellerName" character varying(255),
    "sellerAddress" text,
    "sellerState" character varying(255),
    "sellerStateCode" character varying(5),
    "sellerGstin" character varying(255),
    "sellerPan" character varying(255),
    "sellerCin" character varying(255),
    "sellerEmail" character varying(255),
    "sellerPhone" character varying(255),
    "itemDescription" text NOT NULL,
    "itemHsnSac" character varying(255) DEFAULT '998314'::character varying,
    quantity integer DEFAULT 1,
    "unitPrice" numeric(12,2) NOT NULL,
    "discountAmount" numeric(12,2) DEFAULT 0,
    "taxableAmount" numeric(12,2) NOT NULL,
    "gstRate" numeric(5,2) DEFAULT 0,
    "taxScheme" public."enum_Invoices_taxScheme" DEFAULT 'none'::public."enum_Invoices_taxScheme",
    "igstAmount" numeric(12,2) DEFAULT 0,
    "cgstAmount" numeric(12,2) DEFAULT 0,
    "sgstAmount" numeric(12,2) DEFAULT 0,
    "totalTaxAmount" numeric(12,2) DEFAULT 0,
    "reverseCharge" boolean DEFAULT false,
    "grandTotal" numeric(12,2) NOT NULL,
    currency character varying(255) DEFAULT 'INR'::character varying,
    "pdfPath" character varying(255),
    "pdfUrl" character varying(255),
    "whatsappStatus" public."enum_Invoices_whatsappStatus" DEFAULT 'pending'::public."enum_Invoices_whatsappStatus",
    "whatsappSentAt" timestamp with time zone,
    "whatsappError" text,
    "adminCcSentAt" timestamp with time zone,
    "adminCcStatus" public."enum_Invoices_adminCcStatus" DEFAULT 'pending'::public."enum_Invoices_adminCcStatus",
    "placeOfSupply" character varying(255),
    notes text,
    "isDuplicate" boolean DEFAULT false,
    "downloadCount" integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "Invoices"."invoiceNumber"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."invoiceNumber" IS 'Formatted invoice number e.g. INV-2025-0001';

--
-- Name: COLUMN "Invoices"."invoiceType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."invoiceType" IS 'tax_invoice shows full GST breakdown; quotation hides GST lines';

--
-- Name: COLUMN "Invoices"."transactionId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."transactionId" IS 'FK to Transaction.id — one invoice per transaction, strictly enforced';

--
-- Name: COLUMN "Invoices"."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."userId" IS 'FK to User.id — preserved even if user is soft-deleted';

--
-- Name: COLUMN "Invoices"."buyerState"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."buyerState" IS 'Used for IGST vs CGST+SGST determination';

--
-- Name: COLUMN "Invoices"."buyerGstin"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."buyerGstin" IS 'Buyer GSTIN if provided (B2B invoice)';

--
-- Name: COLUMN "Invoices"."itemDescription"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."itemDescription" IS 'e.g. "Pro Plan - Monthly Subscription" or "AI Bot Add-on - Monthly"';

--
-- Name: COLUMN "Invoices"."itemHsnSac"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."itemHsnSac" IS 'SAC code for SaaS services; configurable in invoiceConfig';

--
-- Name: COLUMN "Invoices"."unitPrice"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."unitPrice" IS 'Price before any discount';

--
-- Name: COLUMN "Invoices"."discountAmount"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."discountAmount" IS 'Coupon or upgrade credit discount applied';

--
-- Name: COLUMN "Invoices"."taxableAmount"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."taxableAmount" IS 'Amount on which GST is calculated (after discount, exclusive of GST)';

--
-- Name: COLUMN "Invoices"."gstRate"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."gstRate" IS 'GST % applied e.g. 18.00';

--
-- Name: COLUMN "Invoices"."taxScheme"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."taxScheme" IS 'igst=inter-state; cgst_sgst=intra-state; none=non-INR or GST not applicable';

--
-- Name: COLUMN "Invoices"."reverseCharge"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."reverseCharge" IS 'Reverse charge mechanism applicable (required field on GST invoice)';

--
-- Name: COLUMN "Invoices"."grandTotal"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."grandTotal" IS 'Final amount charged = taxableAmount + totalTaxAmount';

--
-- Name: COLUMN "Invoices"."pdfPath"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."pdfPath" IS 'Relative path from server/public: uploads/invoices/INV-2025-0001.pdf';

--
-- Name: COLUMN "Invoices"."pdfUrl"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."pdfUrl" IS 'Publicly accessible HTTPS URL for WhatsApp document delivery';

--
-- Name: COLUMN "Invoices"."whatsappError"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."whatsappError" IS 'Error message if WA delivery failed';

--
-- Name: COLUMN "Invoices"."placeOfSupply"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."placeOfSupply" IS 'State name where service is supplied (buyer state for B2C)';

--
-- Name: COLUMN "Invoices"."isDuplicate"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Invoices"."isDuplicate" IS 'True when user downloads the invoice a second time (watermark DUPLICATE)';

--
-- Name: KBCategories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."KBCategories" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    icon character varying(255) DEFAULT 'Book'::character varying,
    "order" integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: Labels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Labels" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    color character varying(255) DEFAULT '#3b82f6'::character varying,
    "userId" uuid NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: LandingPages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LandingPages" (
    id uuid NOT NULL,
    hero json DEFAULT '{"title":"5X Your Leads\nwith the Power of WhatsApp","subtitle":"Broadcast, Automate, Engage, Sell - do everything with the AI-powered WhatsApp Marketing & Engagement Platform.","ctaText":"Start Free Trial","ctaLink":"/register","image":"","gradientStart":"#4f46e5","gradientEnd":"#9333ea"}'::json,
    features json DEFAULT '[{"title":"Bulk Messaging","description":"Send thousands of messages in seconds with high delivery rates.","icon":"MessageSquare"},{"title":"Smart Networking","description":"Real-time analytics and detailed delivery reports.","icon":"BarChart"},{"title":"Secure & Private","description":"Enterprise-grade encryption for your customer data.","icon":"Shield"}]'::json,
    stats json DEFAULT '[{"label":"Messages Sent","value":"10M+","icon":"Send"},{"label":"Happy Users","value":"50k+","icon":"Users"},{"label":"Uptime","value":"99.9%","icon":"Server"}]'::json,
    testimonials json DEFAULT '[{"name":"Sarah Johnson","role":"Marketing Director","quote":"This tool revolutionized our customer outreach. The ROI is incredible.","avatar":""},{"name":"David Chen","role":"CEO, TechStart","quote":"Simple, powerful, and reliable. Exactly what we needed.","avatar":""}]'::json,
    cta json DEFAULT '{"title":"Ready to grow your business?","subtitle":"Join thousands of businesses using our platform today.","buttonText":"Start Your Free Trial"}'::json,
    brand json DEFAULT '{"name":"Bluetick","logo":"","footerText":"© 2024 Bluetick. All rights reserved."}'::json,
    "trustedBy" json DEFAULT '[{"name":"Google","logo":"https://upload.wikimedia.org/wikipedia/commons/2/2f/Google_2015_logo.svg"},{"name":"Microsoft","logo":"https://upload.wikimedia.org/wikipedia/commons/9/96/Microsoft_logo_%282012%29.svg"},{"name":"Spotify","logo":"https://upload.wikimedia.org/wikipedia/commons/1/19/Spotify_logo_without_text.svg"},{"name":"Amazon","logo":"https://upload.wikimedia.org/wikipedia/commons/a/a9/Amazon_logo.svg"},{"name":"Slack","logo":"https://upload.wikimedia.org/wikipedia/commons/d/d5/Slack_icon_2019.svg"}]'::json,
    faqs json DEFAULT '[{"question":"Is there a free trial?","answer":"Yes, we offer a 14-day free trial on all plans."},{"question":"Can I cancel anytime?","answer":"Absolutely. There are no lock-in contracts."}]'::json,
    steps json DEFAULT '[{"title":"Create Your Account","description":"Sign up in under 2 minutes. No credit card required - get started instantly.","icon":"UserPlus"},{"title":"Connect via Meta Signup","description":"Use our embedded Meta Business signup flow to securely connect your WhatsApp Business number — no QR code, no manual setup.","icon":"Smartphone"},{"title":"Launch Your First Campaign","description":"Import contacts, pick a template and broadcast to thousands of customers in seconds.","icon":"Send"}]'::json,
    seo json DEFAULT '{"title":"Bluetick - Bulk Messaging Platform","description":"The best platform for WhatsApp marketing and automation.","keywords":"whatsapp, marketing, bulk sender, automation, business api","ogImage":"","canonicalUrl":"","robots":"index, follow","twitterCard":"summary_large_image","socialTitle":"","socialDescription":"","socialLinks":{"facebook":"","twitter":"","instagram":"","linkedin":""}}'::json,
    footer json DEFAULT '{"columns":[{"heading":"Product","links":[{"label":"Features","href":"#platform"},{"label":"Pricing","href":"#pricing"},{"label":"Blog","href":"/blog"},{"label":"Integrations","href":"#integrations"}]},{"heading":"Company","links":[{"label":"About Us","href":"/about"},{"label":"Partner with Us","href":"/partner"},{"label":"Blog","href":"/blog"},{"label":"Contact Support","href":"/contact"}]},{"heading":"Legal","links":[{"label":"Privacy Policy","href":"/privacy"},{"label":"Terms of Service","href":"/terms"}]}],"bottomBarLeft":"© {year} {brand}. All rights reserved.","bottomBarRight":"Built for Scale • 99.9% Uptime"}'::json,
    theme character varying(255) DEFAULT 'light'::character varying,
    "publicPages" json DEFAULT '{"about":"","partner":"","contact":"","privacy":"","terms":""}'::json,
    "aiChatbot" json DEFAULT '{"enabled":false,"welcomeMessage":"Hi there! How can I help you learn more about our platform?","knowledgeBase":"We are a powerful WhatsApp Business API platform designed to automate your marketing, sales, and customer support."}'::json,
    "contactInfo" json DEFAULT '{"email":"hello@example.com","supportEmail":"support@example.com","phone":"+1 234 567 8900","addressLine1":"Global remote team","addressLine2":"Building the future of messaging"}'::json,
    capabilities json DEFAULT '{"title":"Powerful Capabilities That Maximize Your Reach","subtitle":"Everything you need to market, sell, and support on WhatsApp.","cards":[{"id":"marketing","title":"Maximize Leads, \nOptimize Sales","desc":"Run Click-to-WhatsApp ads to capture leads instantly on Meta platforms and run personalized broadcast campaigns.","tag":"Marketing","link":"#","image":""},{"id":"support","title":"Shared Team Inbox","desc":"Collaborate with multiple agents on a single WhatsApp number to resolve queries lightning fast.","tag":"Support","link":"#","image":""},{"id":"automation","title":"No-Code AI Chatbots","desc":"","tag":"Automation","link":"","image":""},{"id":"commerce","title":"Product Catalogs","desc":"","tag":"Commerce","link":"","image":""},{"id":"crm","title":"Organize & Track Leads","desc":"","tag":"Sales CRM","link":"","image":""}]}'::json,
    "advancedFeatures" json DEFAULT '{"title":"Advanced Features that drive Conversions","subtitle":"Everything you need to market, sell, and support customers — all inside WhatsApp.","features":[{"id":"chatbot","label":"No-Code Flow Bots","tagText":"Automation","title":"Build No-Code Chatbot in Minutes","desc":"Visual drag-and-drop flow builder for WhatsApp chatbots & product catalog journeys — no code, no complexity.","stats":["80% Auto-resolved","24/7 Running","5 min Setup"],"image":""},{"id":"livechat","label":"Multi-Agent Inbox","tagText":"Support","title":"Shared Team Inbox for WhatsApp","desc":"Let multiple agents handle conversations from one WhatsApp number. Smart routing, labels, quick replies, and internal notes included.","stats":["60% Faster Support","Smart Routing","Team Collab"],"image":""},{"id":"analytics_wa","label":"Delivery Reports","tagText":"Insights","title":"Message Delivery & Read Rates","desc":"Monitor exactly how many messages are sent, delivered, and read in real-time. Understand agent performance and customer engagement.","stats":["Read Rates","Agent Performance","Engagement KPIs"],"image":""},{"id":"aibot","label":"Generative AI Bot","tagText":"AI-Powered","title":"Generative AI that Sells & Supports","desc":"Train your own GPT-powered bot on product knowledge, FAQs, pricing and policies. It answers, qualifies and converts leads — 24/7, autonomously.","stats":["GPT-4 Powered","Custom Training","Zero Hallucination"],"image":""},{"id":"broadcast","label":"Meta Ads & Broadcasts","tagText":"Marketing","title":"Click-to-WhatsApp (CTWA) & Bulk Broadcasts","desc":"Launch Meta Ads that drive traffic straight to your WhatsApp inbox, and broadcast personalized campaigns to thousands instantly.","stats":["98% Open Rate","5x Lead Gen","3x ROI"],"image":""},{"id":"retarget","label":"Smart Retargeting","tagText":"Re-engagement","title":"Retarget to 3X Conversions","desc":"Re-engage customers who didn''t respond or purchase with hyper-personalized automated follow-up campaigns and smart audience segments.","stats":["3x Conversions","Auto Follow-up","Smart Segments"],"image":""},{"id":"audience_sync","label":"CRM Audience Sync","tagText":"Integration","title":"Auto-Sync Contacts to Meta","desc":"Seamlessly sync your WhatsApp contacts and segmented CRM lists directly to Meta Custom Audiences for highly targeted Facebook & Instagram ads.","stats":["Lookalike Sync","Zero Manual Export","High Match Rate"],"image":""},{"id":"analytics_meta","label":"Ad Performance","tagText":"Insights","title":"Real-Time Meta Campaign Analytics","desc":"Monitor Ad Spend, Click-to-WhatsApp conversions, and ROAS live. Track exactly which ads drive the most engaged conversations.","stats":["Live Dashboard","Campaign ROI","Ad Spend Tracking"],"image":""},{"id":"meta_lead_ads","label":"Click-to-WhatsApp Ads","tagText":"Advertising","title":"Launch CTWA Ads in 1-Click","desc":"Connect your Meta Business Manager to launch high-converting Click-to-WhatsApp ads directly from our dashboard without ever logging into Ads Manager.","stats":["1-Click Ads","Auto-Sync","Lowest CPA"],"image":""},{"id":"meta_pixel_sync","label":"Meta Pixel Sync","tagText":"Tracking","title":"Send Conversions to Meta Pixel","desc":"Automatically send WhatsApp purchases, leads, and custom events back to your Meta Pixel via Conversion API to optimize your ad delivery engine.","stats":["CAPI Integration","Zero Data Loss","Smart Optimization"],"image":""},{"id":"meta_custom_audience","label":"Dynamic Audiences","tagText":"Targeting","title":"Sync WhatsApp Segments to Meta","desc":"Automatically build highly targeted Facebook Custom Audiences by syncing WhatsApp segments (like VIP customers or abandoned carts) in real-time.","stats":["Lookalike Sync","Real-time Updates","Higher ROAS"],"image":""},{"id":"meta_catalog_sales","label":"Advantage+ Catalog Sales","tagText":"Commerce","title":"Sync Store Inventory with Meta","desc":"Keep your native Online Store catalog perfectly synced with your Meta Commerce Manager to run dynamic Advantage+ catalog sales campaigns seamlessly.","stats":["2-Way Sync","Dynamic Ads","Auto-Updates"],"image":""},{"id":"meta_ab_testing","label":"A/B Testing","tagText":"Optimization","title":"A/B Test Ad Creatives & Messages","desc":"Split-test different Facebook ad creatives against varying WhatsApp welcome messages to scientifically discover the highest converting funnel.","stats":["Split Testing","Winner Selection","Funnel Optimization"],"image":""},{"id":"meta_campaign_builder","label":"Unified Campaign Builder","tagText":"Strategy","title":"AI-Powered Campaign Architect","desc":"Generate end-to-end campaigns—from Facebook ad copy to the WhatsApp chatbot flow—using our built-in Generative AI Campaign Builder.","stats":["AI Copywriting","Flow Generation","Instant Launch"],"image":""},{"id":"catalog","label":"Native Online Store","tagText":"Commerce","title":"Sell Products Inside WhatsApp","desc":"Share your full product catalog, collect orders and receive payments natively within WhatsApp. Zero-friction in-chat checkout.","stats":["In-chat Checkout","UPI & Cards","2x Orders"],"image":""},{"id":"cart_payment","label":"Cart & Payments","tagText":"Checkout","title":"Seamless In-Chat Checkout","desc":"Allow customers to build their cart and complete payments using UPI, credit cards, or net banking without ever leaving WhatsApp.","stats":["UPI Supported","One-Click Pay","Zero Drops"],"image":""},{"id":"order_track","label":"Order Tracking","tagText":"Post-Purchase","title":"Automated Shipping Updates","desc":"Send proactive notifications for order confirmations, shipping dispatch, and live tracking updates directly to the customer''s inbox.","stats":["Live Tracking","Auto Updates","High Trust"],"image":""},{"id":"store_categories","label":"Smart Categories","tagText":"Navigation","title":"Intelligent Product Categories","desc":"Organize thousands of products into smart categories and collections, allowing customers to seamlessly browse your entire catalog directly inside WhatsApp.","stats":["Nested Categories","Smart Search","Easy Browsing"],"image":""},{"id":"store_orders","label":"Order Management","tagText":"Fulfillment","title":"Kanban Order Dashboard","desc":"Manage your entire fulfillment workflow with a powerful drag-and-drop Kanban dashboard. Track every order from \"Placed\" to \"Delivered\" with automatic customer notifications.","stats":["Kanban Board","Auto-Updates","Team Access"],"image":""},{"id":"store_coupons","label":"Dynamic Coupons","tagText":"Promotions","title":"Native WhatsApp Promo Codes","desc":"Create dynamic discount codes, flash sales, and BOGO offers that customers can natively apply to their cart during the seamless in-chat checkout process.","stats":["Flash Sales","BOGO Offers","Usage Limits"],"image":""},{"id":"store_invoices","label":"Automated Invoices","tagText":"Accounting","title":"Instant PDF Receipts","desc":"Automatically generate and instantly send beautiful PDF invoices and payment receipts to the customer’s WhatsApp inbox the moment a payment is confirmed.","stats":["Tax Compliant","PDF Generation","Instant Delivery"],"image":""},{"id":"vcard","label":"Interactive veCards","tagText":"Networking","title":"Premium Digital Business Cards","desc":"Share stunning, mobile-first interactive business cards with custom QR codes to capture leads straight into your WhatsApp CRM.","stats":["10+ Themes","Custom QR","Direct Save"],"image":""},{"id":"vcard_lead","label":"Instant Lead Capture","tagText":"CRM Sync","title":"Turn Scans into WhatsApp Leads","desc":"When someone scans your veCard QR code, their details are instantly captured and they are redirected to your WhatsApp inbox to start a conversation.","stats":["Auto-Save Contacts","CRM Integration","1-Click Connect"],"image":""},{"id":"vcard_theme","label":"Premium Themes","tagText":"Customization","title":"Stunning Designer Layouts","desc":"Choose from 10+ gorgeous, mobile-optimized business card templates. Completely customize colors, fonts, and layouts to match your brand.","stats":["10+ Themes","Color Customizer","CSS Editing"],"image":""},{"id":"vcard_analytics","label":"Profile Analytics","tagText":"Insights","title":"Track Scans & Link Clicks","desc":"Get deep insights into your networking performance. Monitor total QR scans, unique profile views, and see exactly which links are getting the most engagement.","stats":["Scan Tracking","Link Analytics","Lead Sources"],"image":""},{"id":"vcard_appointments","label":"Appointment Booking","tagText":"Scheduling","title":"Built-in Scheduling Calendar","desc":"Eliminate back-and-forth emails. Let clients book appointments directly from your veCard, and receive instant booking notifications and reminders via WhatsApp.","stats":["Time Slots","Auto-Reminders","WhatsApp Sync"],"image":""},{"id":"vcard_nfc","label":"NFC Integration","tagText":"Hardware","title":"Tap-to-Share NFC Compatibility","desc":"Connect your digital profile to a physical NFC card. Share your details instantly by simply tapping your card against any modern smartphone—no app required.","stats":["Tap-to-Share","No App Needed","Write to NFC"],"image":""},{"id":"vcard_domain","label":"Custom Domains","tagText":"Branding","title":"White-Label Custom Domains","desc":"Elevate your personal brand by hosting your veCard on your own custom domain (e.g., card.yourbrand.com) rather than a generic platform URL.","stats":["SSL Included","White-Label","DNS Mapping"],"image":""}]}'::json,
    industries json DEFAULT '{"title":"Built for every industry","subtitle":"See how leading verticals leverage WhatsApp to cut costs and drive unprecedented revenue.","items":[{"id":"ecommerce","icon":"ShoppingCart","title":"E-Commerce","desc":"Recover abandoned carts, send shipping updates, and run flash sales directly on WhatsApp.","metrics":["80% higher cart recovery","3x repeat purchase rate"],"image":""},{"id":"education","icon":"GraduationCap","title":"Education (Edtech)","desc":"Send fee reminders, zoom links, and automated course updates to students and parents instantly.","metrics":["99% communication delivery","Cut admin time by 60%"],"image":""},{"id":"realestate","icon":"Building","title":"Real Estate","desc":"Share property brochures, schedule site visits, and qualify leads 24/7 with an AI Agent.","metrics":["5x more leads qualified","Instant prospect engagement"],"image":""},{"id":"healthcare","icon":"HeartPulse","title":"Healthcare","desc":"Automate appointment booking, send prescription reminders, and handle basic triage automatically.","metrics":["Reduce no-shows by 40%","HIPAA-compliant secure chats"],"image":""},{"id":"travel","icon":"Plane","title":"Travel & Tours","desc":"Send booking confirmations, flight updates, and offer 24/7 concierge services efficiently.","metrics":["24/7 instant support","95% faster query resolution"],"image":""},{"id":"finance","icon":"Landmark","title":"Fintech & Banking","desc":"Share real-time transaction alerts, automate loan queries, and provide secure account updates.","metrics":["End-to-end encryption","2x faster document collection"],"image":""},{"id":"automotive","icon":"Car","title":"Automotive","desc":"Schedule test drives, automate service reminders, and share interactive vehicle brochures.","metrics":["3x test drives booked","Higher service retention"],"image":""},{"id":"retail","icon":"Store","title":"Retail & FMCG","desc":"Run localized promotional campaigns, build loyal customer communities, and handle store inquiries.","metrics":["Boost footfall by 40%","Higher coupon redemption"],"image":""}]}'::json,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "bookDemo" json DEFAULT '{"buttonText":"Book Free Demo","modalTitle":"Book a Free Demo","modalSubtitle":"Leave your details and our team will get back to you shortly.","successMessage":"Thank you! We have received your request.","triggerTemplate":"","crmOwners":[],"crmTags":[],"crmGroups":[]}'::json,
    "customPages" json DEFAULT '[]'::json,
    "publicPagesVersions" json,
    "featurePages" json DEFAULT '[]'::json,
    "pageDates" json DEFAULT '{}'::json
);

--
-- Name: COLUMN "LandingPages"."customPages"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."LandingPages"."customPages" IS 'Superadmin-created public pages served at /p/:slug: [{ id, title, slug, content }]';

--
-- Name: COLUMN "LandingPages"."publicPagesVersions"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."LandingPages"."publicPagesVersions" IS 'Version metadata for each public policy page. Updated whenever the admin bumps a version.';

--
-- Name: COLUMN "LandingPages"."featurePages"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."LandingPages"."featurePages" IS 'Superadmin feature pages served at /features/:slug (see utils/featurePages.js)';

--
-- Name: MediaFiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MediaFiles" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    source public."enum_MediaFiles_source" DEFAULT 'general_media'::public."enum_MediaFiles_source",
    url text NOT NULL,
    "fileKey" character varying(255),
    "fileName" character varying(255),
    "mimeType" character varying(255),
    "sizeBytes" bigint DEFAULT 0,
    folder character varying(255),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "mediaType" public."enum_MediaFiles_mediaType" DEFAULT 'other'::public."enum_MediaFiles_mediaType"
);

--
-- Name: COLUMN "MediaFiles"."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."MediaFiles"."userId" IS 'Owner of this media file';

--
-- Name: COLUMN "MediaFiles".source; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."MediaFiles".source IS 'Which module created this file';

--
-- Name: COLUMN "MediaFiles".url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."MediaFiles".url IS 'Public URL of the file';

--
-- Name: COLUMN "MediaFiles"."fileKey"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."MediaFiles"."fileKey" IS 'S3/R2 object key, or local relative path — used for deletion';

--
-- Name: COLUMN "MediaFiles"."fileName"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."MediaFiles"."fileName" IS 'Original filename (after compression / webp conversion)';

--
-- Name: COLUMN "MediaFiles"."mimeType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."MediaFiles"."mimeType" IS 'MIME type of the stored file';

--
-- Name: COLUMN "MediaFiles"."sizeBytes"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."MediaFiles"."sizeBytes" IS 'Final size in bytes (post-compression)';

--
-- Name: COLUMN "MediaFiles".folder; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."MediaFiles".folder IS 'Storage folder/prefix, e.g. wastore-products';

--
-- Name: COLUMN "MediaFiles"."mediaType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."MediaFiles"."mediaType" IS 'Classified type of media for tabbed gallery filtering';

--
-- Name: MessageBillings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MessageBillings" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    "messageId" character varying(255) NOT NULL,
    source character varying(32),
    status character varying(16),
    "pricingModel" character varying(16),
    "pricingType" character varying(40),
    "pricingCategory" character varying(40),
    billable boolean,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: MessageLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MessageLogs" (
    id uuid NOT NULL,
    "messageId" character varying(255),
    status character varying(255) DEFAULT 'PENDING'::character varying,
    phone character varying(255) NOT NULL,
    "contactId" uuid,
    "campaignId" uuid NOT NULL,
    error text,
    "metaTimestamp" character varying(255),
    "clickedButton" character varying(255),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "retryCount" integer DEFAULT 0 NOT NULL,
    "retryAfter" timestamp with time zone,
    "errorCode" integer,
    "inboxPayload" text
);

--
-- Name: Messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Messages" (
    id uuid NOT NULL,
    "recipientCount" integer DEFAULT 0,
    "campaignName" character varying(255),
    status character varying(255) DEFAULT 'QUEUED'::character varying,
    "errorMessage" text,
    "scheduledFor" timestamp with time zone,
    "targetConfig" jsonb DEFAULT '{}'::jsonb,
    logs jsonb DEFAULT '[]'::jsonb,
    "sentCount" integer DEFAULT 0,
    "deliveredCount" integer DEFAULT 0,
    "failedCount" integer DEFAULT 0,
    "readCount" integer DEFAULT 0,
    "userId" uuid NOT NULL,
    "createdById" uuid,
    referral jsonb,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "templateId" uuid,
    "optOutCount" integer DEFAULT 0
);

--
-- Name: COLUMN "Messages"."createdById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Messages"."createdById" IS 'Tracks the specific team member who created this resource';

--
-- Name: COLUMN "Messages".referral; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Messages".referral IS 'CTWA referral data from Meta (source_id=ad_id, headline, source_type, source_url, body, media_type, image_url, ctwa_clid)';

--
-- Name: MetaAdCampaigns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MetaAdCampaigns" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    "campaignName" character varying(255) NOT NULL,
    objective character varying(255) DEFAULT 'OUTCOME_ENGAGEMENT'::character varying,
    "dailyBudget" double precision DEFAULT '500'::double precision,
    targeting json DEFAULT '{}'::json,
    creatives json DEFAULT '{}'::json,
    status public."enum_MetaAdCampaigns_status" DEFAULT 'Draft'::public."enum_MetaAdCampaigns_status",
    "metaCampaignId" character varying(255),
    "metaAdsetId" character varying(255),
    "metaAdId" character varying(255),
    insights json DEFAULT '{}'::json,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "budgetType" character varying(255) DEFAULT 'daily'::character varying,
    "scheduleStart" timestamp with time zone,
    "scheduleEnd" timestamp with time zone
);

--
-- Name: NfcCards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."NfcCards" (
    id uuid NOT NULL,
    "shortCode" character varying(255) NOT NULL,
    "batchId" character varying(255) NOT NULL,
    type public."enum_NfcCards_type" DEFAULT 'pvc_card'::public."enum_NfcCards_type",
    status public."enum_NfcCards_status" DEFAULT 'unassigned'::public."enum_NfcCards_status",
    "vcardId" uuid,
    "userId" uuid,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "NfcCards"."shortCode"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."NfcCards"."shortCode" IS 'Unique 6-8 char code for URL redirect, e.g., domain.com/n/CODE';

--
-- Name: NfcOrders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."NfcOrders" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    "productType" character varying(255) NOT NULL,
    quantity integer DEFAULT 1,
    status public."enum_NfcOrders_status" DEFAULT 'pending'::public."enum_NfcOrders_status",
    "shippingAddress" text,
    "contactNumber" character varying(255),
    amount double precision DEFAULT '0'::double precision,
    "paymentStatus" public."enum_NfcOrders_paymentStatus" DEFAULT 'pending'::public."enum_NfcOrders_paymentStatus",
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "paymentGateway" character varying(255),
    "paymentId" character varying(255),
    "paymentSessionId" character varying(255)
);

--
-- Name: OutboundMessages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OutboundMessages" (
    id uuid NOT NULL,
    "ownerId" uuid NOT NULL,
    "actorId" uuid,
    platform boolean DEFAULT false NOT NULL,
    source character varying(40) NOT NULL,
    wamid character varying(255),
    "toPhone" character varying(32),
    "messageType" character varying(24),
    "templateName" character varying(255),
    "campaignId" uuid,
    "conversationId" uuid,
    "contactId" uuid,
    "refType" character varying(24),
    "refId" character varying(255),
    "retryOf" uuid,
    status character varying(16) DEFAULT 'queued'::character varying NOT NULL,
    "errorCode" character varying(32),
    "errorReason" text,
    "countsTowardPlan" boolean DEFAULT true NOT NULL,
    counted boolean DEFAULT false NOT NULL,
    "periodKey" character varying(7),
    "sentAt" timestamp with time zone,
    "deliveredAt" timestamp with time zone,
    "readAt" timestamp with time zone,
    "readInferred" boolean DEFAULT false NOT NULL,
    "clickedAt" timestamp with time zone,
    "failedAt" timestamp with time zone,
    "pricingModel" character varying(16),
    "pricingType" character varying(40),
    "pricingCategory" character varying(40),
    billable boolean,
    backfilled boolean DEFAULT false NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "deletedAt" timestamp with time zone
);

--
-- Name: OutboundUsages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OutboundUsages" (
    id uuid NOT NULL,
    "ownerId" uuid NOT NULL,
    period character varying(7) NOT NULL,
    used integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: PaymentSessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PaymentSessions" (
    id uuid NOT NULL,
    "formId" uuid NOT NULL,
    gateway character varying(255) NOT NULL,
    "transactionId" character varying(255) NOT NULL,
    amount numeric(10,2) NOT NULL,
    currency character varying(255) DEFAULT 'USD'::character varying,
    "answersData" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: Plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Plans" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description character varying(255),
    price numeric(10,2) DEFAULT 0 NOT NULL,
    "monthlyPrice" numeric(10,2) DEFAULT 0,
    "halfYearlyPrice" numeric(10,2) DEFAULT 0,
    "yearlyPrice" numeric(10,2) DEFAULT 0,
    currency character varying(255) DEFAULT 'USD'::character varying,
    "interval" public."enum_Plans_interval" DEFAULT 'month'::public."enum_Plans_interval",
    "trialDays" integer DEFAULT 0,
    "messageLimit" integer DEFAULT 30,
    "contactLimit" integer DEFAULT 10,
    "templateLimit" integer DEFAULT 2,
    "quickReplyLimit" integer DEFAULT 10,
    "tagLimit" integer DEFAULT 10,
    "groupLimit" integer DEFAULT 5,
    "teamMemberLimit" integer DEFAULT 0,
    features json DEFAULT '[]'::json,
    "flowBotEnabled" boolean DEFAULT false,
    "includedAddons" json DEFAULT '[]'::json,
    "allowApiAccess" boolean DEFAULT false,
    "aiTokensAllowance" integer DEFAULT 0,
    "allowCtwaAnalytics" boolean DEFAULT false,
    "allowMetaAds" boolean DEFAULT false,
    "allowVcard" boolean DEFAULT false,
    "vcardLimit" integer DEFAULT 0,
    "allowWaLinks" boolean DEFAULT true,
    "allowWaStore" boolean DEFAULT false,
    "waStoreLimit" integer DEFAULT 0,
    color character varying(255) DEFAULT 'blue'::character varying,
    "isPopular" boolean DEFAULT false,
    "isActive" boolean DEFAULT true,
    "isDefault" boolean DEFAULT false,
    "isPublic" boolean DEFAULT true,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "coreFeatures" json DEFAULT '[]'::json,
    "taxEnabled" boolean DEFAULT false,
    "taxText" character varying(255) DEFAULT 'excluding 18% GST'::character varying,
    "storageLimitMb" integer DEFAULT 100,
    "flowLimit" integer DEFAULT 5,
    "featureOrder" json DEFAULT '{}'::json,
    aliases json DEFAULT '[]'::json,
    "isInternal" boolean DEFAULT false
);

--
-- Name: COLUMN "Plans".price; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans".price IS 'Legacy fallback price. Unused in multi-interval setup.';

--
-- Name: COLUMN "Plans"."interval"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."interval" IS 'Legacy fallback interval. Used structurally but largely overridden dynamically.';

--
-- Name: COLUMN "Plans"."trialDays"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."trialDays" IS 'Number of free trial days before payment is required. Set to 0 to disable.';

--
-- Name: COLUMN "Plans"."tagLimit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."tagLimit" IS 'Limit for number of labels/tags';

--
-- Name: COLUMN "Plans"."teamMemberLimit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."teamMemberLimit" IS 'Maximum number of team members allowed for this plan';

--
-- Name: COLUMN "Plans"."flowBotEnabled"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."flowBotEnabled" IS 'Whether this plan includes access to the FlowBot Builder feature';

--
-- Name: COLUMN "Plans"."includedAddons"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."includedAddons" IS 'List of add-on module_key strings that are automatically enrolled when a user Subscribes to this plan';

--
-- Name: COLUMN "Plans"."allowApiAccess"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."allowApiAccess" IS 'Whether this plan allows access to Developer API Keys & Webhooks';

--
-- Name: COLUMN "Plans"."aiTokensAllowance"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."aiTokensAllowance" IS 'One-time bulk addition of AI tokens granted when purchasing or renewing this plan';

--
-- Name: COLUMN "Plans"."allowCtwaAnalytics"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."allowCtwaAnalytics" IS 'Whether this plan includes access to CTWA (Click to WhatsApp Ads) Analytics';

--
-- Name: COLUMN "Plans"."allowMetaAds"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."allowMetaAds" IS 'Whether this plan includes access to the Meta Ads Manager';

--
-- Name: COLUMN "Plans"."allowVcard"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."allowVcard" IS 'Whether this plan allows access to create vCards';

--
-- Name: COLUMN "Plans"."vcardLimit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."vcardLimit" IS 'Limit for number of digital business cards/vCards';

--
-- Name: COLUMN "Plans"."allowWaLinks"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."allowWaLinks" IS 'Whether this plan allows access to the WhatsApp Link & QR Generator';

--
-- Name: COLUMN "Plans"."allowWaStore"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."allowWaStore" IS 'Whether this plan allows access to create WhatsApp Stores';

--
-- Name: COLUMN "Plans"."waStoreLimit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."waStoreLimit" IS 'Limit for number of WhatsApp Stores';

--
-- Name: COLUMN "Plans"."isDefault"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."isDefault" IS 'Only 1 plan can be default. Hidden from public, assigned to direct registrations.';

--
-- Name: COLUMN "Plans"."isPublic"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."isPublic" IS 'Whether plan is visible on public pricing page. Default plan should be false.';

--
-- Name: COLUMN "Plans"."storageLimitMb"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."storageLimitMb" IS 'Storage quota in MB for Online Store + vCard uploads. 0 = unlimited.';

--
-- Name: COLUMN "Plans"."flowLimit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."flowLimit" IS 'Max number of FlowBot flows a user can create. 0 = unlimited.';

--
-- Name: COLUMN "Plans"."featureOrder"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."featureOrder" IS 'Superadmin-defined display order for all items in each product section on the pricing card';

--
-- Name: COLUMN "Plans".aliases; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans".aliases IS 'Plan-ids migration: previous names of this plan, matched as a fallback by id lookups';

--
-- Name: COLUMN "Plans"."isInternal"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Plans"."isInternal" IS 'Plan-ids migration: internal (never sold/trialled) plan, e.g. System CRM';

--
-- Name: PolicyVersions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PolicyVersions" (
    id uuid NOT NULL,
    "policyKey" character varying(64) NOT NULL,
    version character varying(32) NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    note character varying(500) DEFAULT NULL::character varying,
    "publishedAt" timestamp with time zone NOT NULL,
    "publishedBy" uuid
);

--
-- Name: QuickReplies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."QuickReplies" (
    id uuid NOT NULL,
    shortcut character varying(255) NOT NULL,
    message text NOT NULL,
    "userId" uuid NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: ReferralRewards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ReferralRewards" (
    id uuid NOT NULL,
    "referrerId" uuid NOT NULL,
    "referredUserId" uuid NOT NULL,
    "rewardLog" json NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "ReferralRewards"."rewardLog"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."ReferralRewards"."rewardLog" IS 'JSON dump of the dynamic rewards granted at the time';

--
-- Name: RoadmapItems; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."RoadmapItems" (
    id uuid NOT NULL,
    title character varying(255) NOT NULL,
    description character varying(255),
    status public."enum_RoadmapItems_status" DEFAULT 'Requested'::public."enum_RoadmapItems_status",
    upvotes integer DEFAULT 0,
    voters json DEFAULT '[]'::json,
    date timestamp with time zone,
    "suggesterId" uuid,
    "suggesterName" character varying(255),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: Settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Settings" (
    id uuid NOT NULL,
    "metaPhoneNumberId" character varying(255) DEFAULT ''::character varying,
    "metaAccessToken" text DEFAULT ''::character varying,
    "metaBusinessAccountId" character varying(255) DEFAULT ''::character varying,
    "webhookVerifyToken" character varying(255) DEFAULT ''::character varying,
    "appName" character varying(255) DEFAULT 'Bluetick'::character varying,
    "supportEmail" character varying(255) DEFAULT ''::character varying,
    currency character varying(255) DEFAULT 'USD'::character varying,
    timezone character varying(255) DEFAULT 'UTC'::character varying,
    "primaryColor" character varying(255) DEFAULT '#4f46e5'::character varying,
    "secondaryColor" character varying(255) DEFAULT '#ec4899'::character varying,
    "logoUrl" character varying(255) DEFAULT ''::character varying,
    theme public."enum_Settings_theme" DEFAULT 'system'::public."enum_Settings_theme",
    language character varying(255) DEFAULT 'en'::character varying,
    "dateFormat" character varying(255) DEFAULT 'DD/MM/YYYY'::character varying,
    "notificationTemplates" json DEFAULT '{}'::json,
    "paymentGateways" json DEFAULT '{}'::json,
    "smtpConfig" json DEFAULT '{}'::json,
    "securityConfig" json DEFAULT '{}'::json,
    "whatsappProfile" json DEFAULT '{"description":"","address":"","email":"","websites":[],"vertical":""}'::json,
    "whatsappAutomations" json DEFAULT '{"welcomeMessage":{"enabled":false,"text":""},"offHoursMessage":{"enabled":false,"text":"","timezone":"UTC","schedule":[]}}'::json,
    "teamPolicy" json DEFAULT '{"inboxVisibility":"see_all","phonePrivacy":"visible"}'::json,
    "userId" uuid NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "faviconUrl" character varying(255) DEFAULT ''::character varying,
    "ctwaAutoReplyTemplate" json DEFAULT '{"enabled":false,"templateName":"","language":"en","injectName":false}'::json,
    "registerBannerUrl" character varying(255) DEFAULT ''::character varying,
    "callSettings" json DEFAULT '{"enabled":false,"allowOutsideHours":false,"hours":null,"missedCallMessage":{"enabled":true,"text":"Sorry we missed your call. Please send us a message here and we''ll get back to you shortly."},"closedMessage":{"enabled":true,"text":"Thanks for calling. We''re currently closed. Please leave us a message here and we''ll get back to you during business hours."},"fallbackAfterSec":20}'::json
);

--
-- Name: StoreCustomers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."StoreCustomers" (
    id uuid NOT NULL,
    "storeId" uuid NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255),
    phone character varying(255),
    password character varying(255),
    "isVerified" boolean DEFAULT false,
    "savedAddresses" json DEFAULT '[]'::json,
    "resetToken" character varying(255),
    "resetTokenExpiry" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "passwordChangedAt" timestamp with time zone
);

--
-- Name: COLUMN "StoreCustomers".phone; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."StoreCustomers".phone IS 'E.164 format, e.g. 919876543210 (no + prefix, digits only)';

--
-- Name: COLUMN "StoreCustomers"."isVerified"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."StoreCustomers"."isVerified" IS 'True once they verify email or WhatsApp OTP for the first time';

--
-- Name: COLUMN "StoreCustomers"."savedAddresses"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."StoreCustomers"."savedAddresses" IS 'Array of { label, name, phone, address, city, state, pincode, isDefault }';

--
-- Name: COLUMN "StoreCustomers"."passwordChangedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."StoreCustomers"."passwordChangedAt" IS 'Set when the store owner resets the password; storefront tokens issued before this are refused';

--
-- Name: StoreItems; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."StoreItems" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description character varying(255),
    price numeric(10,2) DEFAULT 0 NOT NULL,
    currency character varying(255) DEFAULT 'USD'::character varying,
    "itemType" character varying(50) NOT NULL,
    amount integer DEFAULT 0 NOT NULL,
    "isActive" boolean DEFAULT true,
    icon character varying(255) DEFAULT 'Zap'::character varying,
    color character varying(255) DEFAULT 'indigo'::character varying,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "validityMonths" integer DEFAULT 12
);

--
-- Name: COLUMN "StoreItems".amount; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."StoreItems".amount IS 'The quantity of the resource granted (e.g., 5000 AI tokens)';

--
-- Name: COLUMN "StoreItems".icon; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."StoreItems".icon IS 'Lucide icon name to display in the UI';

--
-- Name: COLUMN "StoreItems".color; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."StoreItems".color IS 'Color theme for the store card (e.g., blue, indigo, emerald)';

--
-- Name: COLUMN "StoreItems"."validityMonths"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."StoreItems"."validityMonths" IS 'For team_members items: validity duration in months (1, 3, 6, 12). Null = 12.';

--
-- Name: SystemConfigs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SystemConfigs" (
    id integer NOT NULL,
    "singletonDetails" character varying(255) DEFAULT 'CONFIG'::character varying,
    "maintenanceMode" boolean DEFAULT false,
    version character varying(255) DEFAULT '1.0.0'::character varying,
    "throughputLimit" integer DEFAULT 50,
    "globalAnnouncement" json DEFAULT '{"active":false,"message":"","type":"info","buttonText":"","buttonUrl":""}'::json,
    "ipBlacklist" json DEFAULT '[]'::json,
    integrations json DEFAULT '{"google":{"enabled":false,"clientId":"","clientSecret":"","redirectUri":""}}'::json,
    "menuOrder" json DEFAULT '[]'::json,
    settings json DEFAULT '{"appName":"Bluetick","allowRegistration":true,"debugMode":false,"linkedAdminUserId":null,"rateLimit":{"windowMs":900000,"maxRequests":1000},"aiTokenMultipliers":{"ai_chatbot":1,"ai_form_generator":1,"ai_meta_ads_builder":5},"aiModel":"gemini-2.0-flash","storage":{"type":"local","s3":{"endpoint":"","region":"","bucket":"","accessKeyId":"","secretAccessKey":"","publicUrlPrefix":""}},"referralRules":{"enabled":true,"referrerRewards":[{"type":"validity_months","value":2}],"refereeRewards":[{"type":"validity_months","value":1},{"type":"ai_tokens","value":200}]},"techPartnerProgram":{"enabled":true,"commissionRate":20,"minPayoutBalance":10000,"requiresYearlyPlan":true}}'::json,
    "lastSessionKill" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "SystemConfigs"."throughputLimit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."SystemConfigs"."throughputLimit" IS 'Global messages per second limit';

--
-- Name: COLUMN "SystemConfigs".integrations; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."SystemConfigs".integrations IS 'Third-party OAuth / integration credentials managed by superadmin';

--
-- Name: COLUMN "SystemConfigs"."menuOrder"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."SystemConfigs"."menuOrder" IS 'Ordered list of navigation item labels or keys for global sidebar menu arrangement';

--
-- Name: SystemConfigs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."SystemConfigs_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: SystemConfigs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."SystemConfigs_id_seq" OWNED BY public."SystemConfigs".id;

--
-- Name: SystemNotifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SystemNotifications" (
    id uuid NOT NULL,
    recipient character varying(255) DEFAULT 'All Users'::character varying NOT NULL,
    type public."enum_SystemNotifications_type" DEFAULT 'Info'::public."enum_SystemNotifications_type",
    title character varying(255) NOT NULL,
    message text NOT NULL,
    target character varying(255) DEFAULT 'All Users'::character varying,
    "buttonName" character varying(255),
    "buttonUrl" character varying(255),
    status character varying(255) DEFAULT 'Sent'::character varying,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "targetPlanId" uuid
);

--
-- Name: COLUMN "SystemNotifications"."targetPlanId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."SystemNotifications"."targetPlanId" IS 'Plan-ids migration: id of the plan for a "Plan: X" targeted notification';

--
-- Name: TechPartnerEarnings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TechPartnerEarnings" (
    id uuid NOT NULL,
    "referrerId" uuid NOT NULL,
    "referredUserId" uuid NOT NULL,
    "planName" character varying(255) NOT NULL,
    "planPrice" double precision NOT NULL,
    "commissionRate" double precision DEFAULT '20'::double precision,
    "commissionAmount" double precision NOT NULL,
    currency character varying(255) DEFAULT 'INR'::character varying,
    status public."enum_TechPartnerEarnings_status" DEFAULT 'pending'::public."enum_TechPartnerEarnings_status",
    "paidAt" timestamp with time zone,
    "adminNotes" text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "TechPartnerEarnings"."referrerId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartnerEarnings"."referrerId" IS 'The user whose techPartnerStatus === approved';

--
-- Name: COLUMN "TechPartnerEarnings"."planPrice"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartnerEarnings"."planPrice" IS 'Full plan price at time of purchase (currency units)';

--
-- Name: COLUMN "TechPartnerEarnings"."commissionRate"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartnerEarnings"."commissionRate" IS 'Commission percentage applied (e.g. 20 = 20%)';

--
-- Name: COLUMN "TechPartnerEarnings"."commissionAmount"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartnerEarnings"."commissionAmount" IS 'Actual commission in currency units = planPrice * commissionRate / 100';

--
-- Name: TechPartnerPayouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TechPartnerPayouts" (
    id uuid NOT NULL,
    "techPartnerId" uuid NOT NULL,
    "userId" uuid NOT NULL,
    "planName" character varying(255) NOT NULL,
    "planPrice" double precision NOT NULL,
    currency character varying(255) DEFAULT 'INR'::character varying,
    "commissionType" public."enum_TechPartnerPayouts_commissionType" NOT NULL,
    "commissionValue" double precision NOT NULL,
    "commissionAmount" double precision NOT NULL,
    status public."enum_TechPartnerPayouts_status" DEFAULT 'pending'::public."enum_TechPartnerPayouts_status",
    "paidAt" timestamp with time zone,
    "adminNotes" text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "TechPartnerPayouts"."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartnerPayouts"."userId" IS 'The platform user who purchased the plan';

--
-- Name: COLUMN "TechPartnerPayouts"."planPrice"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartnerPayouts"."planPrice" IS 'Full plan price at time of purchase';

--
-- Name: COLUMN "TechPartnerPayouts"."commissionAmount"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartnerPayouts"."commissionAmount" IS 'Actual computed commission amount in currency units';

--
-- Name: TechPartners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TechPartners" (
    id uuid NOT NULL,
    "userId" uuid,
    name character varying(255) NOT NULL,
    email character varying(255) NOT NULL,
    code character varying(255) NOT NULL,
    "phoneNumber" character varying(255),
    "commissionType" public."enum_TechPartners_commissionType" DEFAULT 'percentage'::public."enum_TechPartners_commissionType",
    "commissionValue" double precision DEFAULT '20'::double precision,
    enabled boolean DEFAULT true,
    notes text,
    "totalSignups" integer DEFAULT 0,
    "totalPayouts" double precision DEFAULT '0'::double precision,
    "pendingBalance" double precision DEFAULT '0'::double precision,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "TechPartners"."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners"."userId" IS 'Link to a system user if they applied internally';

--
-- Name: COLUMN "TechPartners".name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners".name IS 'Partner company or person name';

--
-- Name: COLUMN "TechPartners".email; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners".email IS 'Partner contact email for notifications/payouts';

--
-- Name: COLUMN "TechPartners".code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners".code IS 'Unique partner code used in ?partner=CODE URL param';

--
-- Name: COLUMN "TechPartners"."commissionType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners"."commissionType" IS 'How the commission is calculated';

--
-- Name: COLUMN "TechPartners"."commissionValue"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners"."commissionValue" IS 'e.g. 20 for 20%, 500 for flat ₹500, 2 for 2 validity months';

--
-- Name: COLUMN "TechPartners".enabled; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners".enabled IS 'Whether this partner is currently active';

--
-- Name: COLUMN "TechPartners".notes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners".notes IS 'Internal admin notes about this partner';

--
-- Name: COLUMN "TechPartners"."totalSignups"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners"."totalSignups" IS 'Cached count of users registered via this partner code';

--
-- Name: COLUMN "TechPartners"."totalPayouts"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners"."totalPayouts" IS 'Total commission amount accumulated (all time)';

--
-- Name: COLUMN "TechPartners"."pendingBalance"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."TechPartners"."pendingBalance" IS 'Unpaid accumulated commission balance';

--
-- Name: Templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Templates" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    content text NOT NULL,
    language character varying(255) DEFAULT 'en_US'::character varying,
    category character varying(255) DEFAULT 'MARKETING'::character varying,
    status character varying(255) DEFAULT 'PENDING'::character varying,
    "metaTemplateId" character varying(255),
    archetype character varying(255) DEFAULT 'standard'::character varying,
    cards jsonb,
    buttons jsonb,
    "headerType" character varying(255),
    "headerContent" text,
    "headerHandle" character varying(255),
    footer character varying(255),
    "userId" uuid NOT NULL,
    "createdById" uuid,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "Templates"."createdById"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Templates"."createdById" IS 'Tracks the specific team member who created this resource';

--
-- Name: Tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Tickets" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    subject character varying(255) NOT NULL,
    category character varying(255) DEFAULT 'General'::character varying,
    priority public."enum_Tickets_priority" DEFAULT 'Medium'::public."enum_Tickets_priority",
    status public."enum_Tickets_status" DEFAULT 'Open'::public."enum_Tickets_status",
    messages json DEFAULT '[]'::json,
    "lastReplyAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "hasUnreadAdminReply" boolean DEFAULT false,
    "hasUnreadUserReply" boolean DEFAULT false
);

--
-- Name: Transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Transactions" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    amount double precision NOT NULL,
    currency character varying(255) DEFAULT 'INR'::character varying,
    "planName" character varying(255) NOT NULL,
    status character varying(255) DEFAULT 'COMPLETED'::character varying,
    "razorpayOrderId" character varying(255),
    "razorpayPaymentId" character varying(255),
    "couponCode" character varying(255),
    "discountApplied" double precision DEFAULT '0'::double precision,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "paymentGateway" character varying(255),
    "transactionReference" character varying(255),
    "userName" character varying(255),
    "userEmail" character varying(255),
    "userPhone" character varying(255),
    "isRead" boolean DEFAULT false,
    "manualPaymentRef" character varying(255),
    "manualPaymentNote" text,
    "paymentScreenshotUrls" json DEFAULT '[]'::json,
    "billingInterval" character varying(255),
    "upgradeCredit" double precision DEFAULT '0'::double precision,
    "shortId" character varying(16),
    "itemRef" character varying(80),
    "planId" uuid,
    kind character varying(255)
);

--
-- Name: COLUMN "Transactions"."userName"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."userName" IS 'User full name at the time of purchase — frozen for audit trail';

--
-- Name: COLUMN "Transactions"."userEmail"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."userEmail" IS 'User email at the time of purchase — frozen for audit trail';

--
-- Name: COLUMN "Transactions"."userPhone"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."userPhone" IS 'User phone at the time of purchase — frozen for audit trail';

--
-- Name: COLUMN "Transactions"."isRead"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."isRead" IS 'Whether the superadmin has seen this transaction';

--
-- Name: COLUMN "Transactions"."manualPaymentRef"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."manualPaymentRef" IS 'UTR/reference number provided by user for bank transfer payment';

--
-- Name: COLUMN "Transactions"."manualPaymentNote"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."manualPaymentNote" IS 'Optional note from user for manual payment (e.g. payment details)';

--
-- Name: COLUMN "Transactions"."paymentScreenshotUrls"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."paymentScreenshotUrls" IS 'Array of URLs for the payment proof screenshots uploaded by user (up to 3)';

--
-- Name: COLUMN "Transactions"."billingInterval"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."billingInterval" IS 'Billing interval selected by user: ''month'', ''half-year'', ''year'', or null for lifetime/one-time';

--
-- Name: COLUMN "Transactions"."upgradeCredit"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."upgradeCredit" IS 'Pro-rated credit deducted from price when user upgrades from an existing active plan';

--
-- Name: COLUMN "Transactions"."shortId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."shortId" IS 'Short random human-readable reference ID shown to user (e.g. A3X7K2M). Non-sequential, unambiguous alphabet, DB-unique enforced.';

--
-- Name: COLUMN "Transactions"."itemRef"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."itemRef" IS 'What this order buys, by id, e.g. ''addon:<uuid>''. Verify and recovery match on this, not on the display name.';

--
-- Name: COLUMN "Transactions"."planId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions"."planId" IS 'Plan-ids migration: id of the plan for kind=plan; null otherwise';

--
-- Name: COLUMN "Transactions".kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Transactions".kind IS 'What planName represents: ''plan'' | ''store'' | ''addon'' | ''topup''';

--
-- Name: UserAddons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."UserAddons" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    "addonId" uuid NOT NULL,
    status character varying(255) DEFAULT 'active'::character varying,
    config json DEFAULT '{}'::json,
    "stripeSubscriptionId" character varying(255),
    "currentPeriodStart" timestamp with time zone,
    "currentPeriodEnd" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "reminderState" character varying(64)
);

--
-- Name: COLUMN "UserAddons".config; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."UserAddons".config IS 'Stores add-on specific settings for the user';

--
-- Name: COLUMN "UserAddons"."reminderState"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."UserAddons"."reminderState" IS 'Last expiry reminder sent, as ''<period end ISO>|soon'' or ''|expired'', so each is sent once per period';

--
-- Name: Users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Users" (
    id uuid NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255) NOT NULL,
    password character varying(255) NOT NULL,
    "isAdmin" boolean DEFAULT false,
    plan character varying(255) DEFAULT 'Free'::character varying,
    "planStatus" character varying(255) DEFAULT 'Active'::character varying,
    "planExpiry" timestamp with time zone,
    "parentUserId" uuid,
    "teamRole" character varying(255) DEFAULT 'owner'::character varying,
    "teamPermissions" json DEFAULT '[]'::json,
    "inviteToken" character varying(255),
    company character varying(255),
    phone character varying(255),
    "jobTitle" character varying(255),
    "lastLogin" timestamp with time zone,
    "purchasedAddons" json DEFAULT '[]'::json,
    "aiTokenBalance" integer DEFAULT 0,
    "extraTopupMessages" integer DEFAULT 0,
    "extraTopupContacts" integer DEFAULT 0,
    "teamPolicy" json DEFAULT '{"inboxVisibility":"see_all","phonePrivacy":"visible"}'::json,
    "referralCode" character varying(255),
    "referredBy" uuid,
    "techPartnerStatus" public."enum_Users_techPartnerStatus" DEFAULT 'none'::public."enum_Users_techPartnerStatus",
    "techPartnerBalance" double precision DEFAULT '0'::double precision,
    "techPartnerNotes" text,
    "techPartnerId" uuid,
    "fbAccessToken" text,
    "wabaId" character varying(255),
    "metaAdsToken" character varying(2048),
    "metaAdAccountId" character varying(255),
    "metaBusinessId" character varying(255),
    "vcardPreferences" json DEFAULT '{"emailNotifications":true,"defaultEnquiryEmail":"","appointmentTimezone":"UTC"}'::json,
    "storageUsed" bigint DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "metaPhoneNumberId" character varying(255),
    "metaDisplayPhoneNumber" character varying(255),
    "metaQualityRating" character varying(255),
    "metaTier" character varying(255),
    "metaVerifiedName" character varying(255),
    "metaNameStatus" character varying(255),
    "lastExpiryAlertDay" integer,
    "lastQuotaAlerts" json DEFAULT '{}'::json,
    "hasUsedTrial" boolean DEFAULT false,
    "capiConfig" jsonb,
    "metaPageId" character varying(255),
    "mediaStorageUsed" bigint DEFAULT 0,
    status character varying(255) DEFAULT 'active'::character varying,
    "deletedAt" timestamp with time zone,
    "lastSeenRoadmapAt" timestamp with time zone,
    "metaConversations24h" integer,
    "metaConversationsFetchedAt" timestamp with time zone,
    "billingProfile" json DEFAULT '{"company":"","gstin":"","pan":"","address":"","state":"","stateCode":"","country":"India","pincode":"","phone":""}'::json,
    "extraTopupTeamMembers" integer DEFAULT 0,
    "teamMemberTopupExpiry" timestamp with time zone,
    "lastInactiveReminderSent" timestamp with time zone,
    timezone character varying(64) DEFAULT 'Asia/Kolkata'::character varying NOT NULL,
    "consentLog" jsonb,
    "deletionScheduledFor" timestamp with time zone,
    "planId" uuid
);

--
-- Name: COLUMN "Users"."parentUserId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."parentUserId" IS 'If set, this user acts as a team member under this parent user';

--
-- Name: COLUMN "Users"."teamRole"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."teamRole" IS 'owner | admin | editor | viewer';

--
-- Name: COLUMN "Users"."aiTokenBalance"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."aiTokenBalance" IS 'Persistent lifetime balance of AI tokens for the user';

--
-- Name: COLUMN "Users"."extraTopupMessages"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."extraTopupMessages" IS 'Bonus message limit added via Store Top-ups';

--
-- Name: COLUMN "Users"."extraTopupContacts"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."extraTopupContacts" IS 'Bonus contact limit added via Store Top-ups';

--
-- Name: COLUMN "Users"."techPartnerStatus"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."techPartnerStatus" IS 'none = not applied, pending = awaiting review, approved = active partner, rejected = denied';

--
-- Name: COLUMN "Users"."techPartnerBalance"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."techPartnerBalance" IS 'Accumulated but unpaid commission balance in base currency';

--
-- Name: COLUMN "Users"."techPartnerNotes"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."techPartnerNotes" IS 'Admin notes on approval/rejection';

--
-- Name: COLUMN "Users"."techPartnerId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."techPartnerId" IS 'Set when user registered via a ?partner=CODE link';

--
-- Name: COLUMN "Users"."metaAdsToken"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."metaAdsToken" IS 'Long-lived User Access Token with ads_read permission';

--
-- Name: COLUMN "Users"."metaAdAccountId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."metaAdAccountId" IS 'Selected Ad Account ID for CTWA Analytics (e.g., act_123456789)';

--
-- Name: COLUMN "Users"."storageUsed"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."storageUsed" IS 'Total storage used by the user across all modules in bytes';

--
-- Name: COLUMN "Users"."lastExpiryAlertDay"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."lastExpiryAlertDay" IS 'Tracks the last reminder day (e.g. 15, 7, 3) sent for expiry alert';

--
-- Name: COLUMN "Users"."lastQuotaAlerts"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."lastQuotaAlerts" IS 'Tracks the last threshold percentage sent per limit type (e.g., {messages: 80, contacts: 100})';

--
-- Name: COLUMN "Users"."hasUsedTrial"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."hasUsedTrial" IS 'Set to true once a user starts a trial to prevent multiple trials';

--
-- Name: COLUMN "Users"."capiConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."capiConfig" IS 'Stores CAPI config: { pixelId, accessToken, testEventCode }';

--
-- Name: COLUMN "Users"."metaPageId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."metaPageId" IS 'Facebook Page ID linked to WhatsApp Business Account';

--
-- Name: COLUMN "Users"."mediaStorageUsed"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."mediaStorageUsed" IS 'Storage used (bytes) by Online Store + vCard uploads only. Enforced against plan quota.';

--
-- Name: COLUMN "Users".status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users".status IS 'active = normal, suspended = admin blocked, deleted = account closed (soft delete)';

--
-- Name: COLUMN "Users"."deletedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."deletedAt" IS 'Timestamp when the account was soft-deleted';

--
-- Name: COLUMN "Users"."metaConversations24h"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."metaConversations24h" IS 'Number of unique business-initiated conversations opened in the last 24 hrs (from Meta analytics)';

--
-- Name: COLUMN "Users"."metaConversationsFetchedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."metaConversationsFetchedAt" IS 'When metaConversations24h was last fetched from Meta';

--
-- Name: COLUMN "Users"."billingProfile"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."billingProfile" IS 'User billing/GST details used for invoice generation. Snapshotted at purchase time.';

--
-- Name: COLUMN "Users"."extraTopupTeamMembers"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."extraTopupTeamMembers" IS 'Number of extra team member seats purchased via Store Top-ups';

--
-- Name: COLUMN "Users"."teamMemberTopupExpiry"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."teamMemberTopupExpiry" IS '1-year expiry from purchase date for extra team member seats; null = no topup purchased';

--
-- Name: COLUMN "Users"."lastInactiveReminderSent"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."lastInactiveReminderSent" IS 'Date the last inactive login reminder WA template was sent to this user';

--
-- Name: COLUMN "Users"."consentLog"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."consentLog" IS 'Immutable record of policy versions the user consented to at registration.';

--
-- Name: COLUMN "Users"."deletionScheduledFor"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."deletionScheduledFor" IS 'Owner asked to delete the workspace; it is purged at this time (30-day grace) unless cancelled';

--
-- Name: COLUMN "Users"."planId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Users"."planId" IS 'Plan-ids migration: id of the plan in `plan`; null = unpaid/expired (no Free plan)';

--
-- Name: VcardEnquiries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."VcardEnquiries" (
    id integer NOT NULL,
    "vcardId" uuid NOT NULL,
    "userId" uuid NOT NULL,
    type public."enum_VcardEnquiries_type" DEFAULT 'enquiry'::public."enum_VcardEnquiries_type",
    name character varying(255) NOT NULL,
    email character varying(255),
    phone character varying(255),
    message text,
    "appointmentDate" timestamp with time zone,
    status public."enum_VcardEnquiries_status" DEFAULT 'new'::public."enum_VcardEnquiries_status",
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: VcardEnquiries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."VcardEnquiries_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: VcardEnquiries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."VcardEnquiries_id_seq" OWNED BY public."VcardEnquiries".id;

--
-- Name: VcardViewLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."VcardViewLogs" (
    id bigint NOT NULL,
    "vcardId" uuid NOT NULL,
    "userId" uuid NOT NULL,
    "viewedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "VcardViewLogs"."userId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."VcardViewLogs"."userId" IS 'Owner of the vCard (for quick analytics queries)';

--
-- Name: VcardViewLogs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."VcardViewLogs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

--
-- Name: VcardViewLogs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."VcardViewLogs_id_seq" OWNED BY public."VcardViewLogs".id;

--
-- Name: Vcards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Vcards" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    slug character varying(255) NOT NULL,
    "themeId" character varying(255) DEFAULT 'modern-dark'::character varying,
    status public."enum_Vcards_status" DEFAULT 'active'::public."enum_Vcards_status",
    name character varying(255) NOT NULL,
    designation character varying(255),
    company character varying(255),
    bio text,
    "profileImage" character varying(255),
    "coverImage" character varying(255),
    "primaryColor" character varying(255) DEFAULT '#0ea5e9'::character varying,
    "fontFamily" character varying(255) DEFAULT 'Inter'::character varying,
    "customCss" text,
    email character varying(255),
    phone character varying(255),
    "alternatePhone" character varying(255),
    "whatsappNumber" character varying(255),
    website character varying(255),
    location character varying(255),
    "seoTitle" character varying(255),
    "seoDescription" text,
    "googleAnalyticsId" character varying(255),
    "facebookPixelId" character varying(255),
    "hideBranding" boolean DEFAULT false,
    password character varying(255),
    "socialLinks" json DEFAULT '[]'::json,
    services json DEFAULT '[]'::json,
    "servicesAutoplay" boolean DEFAULT false,
    products json DEFAULT '[]'::json,
    testimonials json DEFAULT '[]'::json,
    "businessHours" json DEFAULT '{}'::json,
    "heroMedia" json,
    gallery json DEFAULT '[]'::json,
    "galleryStyle" character varying(255) DEFAULT 'grid'::character varying,
    "galleryAutoplay" boolean DEFAULT false,
    "gallerySlidesPerView" integer DEFAULT 1,
    "testimonialsAutoplay" boolean DEFAULT false,
    "testimonialsPerView" integer DEFAULT 1,
    "contactButtons" json DEFAULT '[]'::json,
    "enquiryForm" json,
    booking json,
    "instagramPosts" json DEFAULT '[]'::json,
    "instagramDisplayStyle" character varying(255) DEFAULT 'slides'::character varying,
    "instagramSlidesPerView" integer DEFAULT 2,
    "instagramAutoplay" boolean DEFAULT true,
    views integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "Vcards".slug; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards".slug IS 'The URL path slug (e.g. domain.com/vcard/john-doe)';

--
-- Name: COLUMN "Vcards"."themeId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."themeId" IS 'Identifier for the frontend theme to render';

--
-- Name: COLUMN "Vcards".password; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards".password IS 'Optional password protection for the vCard';

--
-- Name: COLUMN "Vcards"."socialLinks"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."socialLinks" IS 'Array of { platform, url, label }';

--
-- Name: COLUMN "Vcards".services; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards".services IS 'Array of { title, description, price, iconType, iconClass, imageUrl, url }';

--
-- Name: COLUMN "Vcards"."servicesAutoplay"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."servicesAutoplay" IS 'Toggle for autoplaying the services carousel';

--
-- Name: COLUMN "Vcards".products; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards".products IS 'Array of { title, badge, price, description, imageUrl, url }';

--
-- Name: COLUMN "Vcards".testimonials; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards".testimonials IS 'Array of { name, company, review, rating, imageUrl }';

--
-- Name: COLUMN "Vcards"."businessHours"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."businessHours" IS 'Object map for days { monday: { enabled, open, close }, ... }';

--
-- Name: COLUMN "Vcards"."heroMedia"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."heroMedia" IS '{ type: "image"|"video", url, videoType: "url"|"youtube", youtubeId, overlay: true|false }';

--
-- Name: COLUMN "Vcards".gallery; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards".gallery IS 'Array of { url, caption }';

--
-- Name: COLUMN "Vcards"."galleryStyle"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."galleryStyle" IS 'Gallery layout: grid | slides';

--
-- Name: COLUMN "Vcards"."galleryAutoplay"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."galleryAutoplay" IS 'Toggle for autoplaying the gallery carousel';

--
-- Name: COLUMN "Vcards"."gallerySlidesPerView"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."gallerySlidesPerView" IS 'Number of images to show per view in slideshow';

--
-- Name: COLUMN "Vcards"."testimonialsAutoplay"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."testimonialsAutoplay" IS 'Autoplay testimonial slider';

--
-- Name: COLUMN "Vcards"."testimonialsPerView"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."testimonialsPerView" IS 'Number of testimonials per slide: 1 or 2';

--
-- Name: COLUMN "Vcards"."contactButtons"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."contactButtons" IS 'Array of { type: "whatsapp"|"call"|"email"|"sms"|"maps", value, label }';

--
-- Name: COLUMN "Vcards"."enquiryForm"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."enquiryForm" IS '{ enabled, heading, fields: [...], submitLabel, recipientEmail }';

--
-- Name: COLUMN "Vcards".booking; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards".booking IS '{ enabled, heading, url, buttonLabel, description }';

--
-- Name: COLUMN "Vcards"."instagramPosts"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."instagramPosts" IS 'Array of { postUrl, embedCode } - Instagram embed posts/reels';

--
-- Name: COLUMN "Vcards"."instagramDisplayStyle"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."instagramDisplayStyle" IS 'Instagram layout: grid | slides';

--
-- Name: COLUMN "Vcards"."instagramSlidesPerView"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."instagramSlidesPerView" IS 'Number of instagram posts to show per view in slideshow';

--
-- Name: COLUMN "Vcards"."instagramAutoplay"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."Vcards"."instagramAutoplay" IS 'Autoplay instagram slider';

--
-- Name: WaCategories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WaCategories" (
    id uuid NOT NULL,
    "storeId" uuid NOT NULL,
    "parentId" uuid,
    name character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    image text,
    description text,
    "metaTitle" character varying(255),
    "metaDesc" text,
    hidden boolean DEFAULT false,
    "position" integer DEFAULT 0,
    aliases json DEFAULT '[]'::json,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: COLUMN "WaCategories"."parentId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaCategories"."parentId" IS 'Set for a subcategory: the id of its parent category';

--
-- Name: COLUMN "WaCategories".slug; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaCategories".slug IS 'URL part, unique among siblings in the store; kept when the category is renamed';

--
-- Name: COLUMN "WaCategories".aliases; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaCategories".aliases IS 'Earlier names of this category, so old links and saved names still find it after a rename';

--
-- Name: WaOrders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WaOrders" (
    id uuid NOT NULL,
    "storeId" uuid NOT NULL,
    "orderNumber" character varying(255) NOT NULL,
    "customerName" character varying(255),
    "customerPhone" character varying(255),
    "customerEmail" character varying(255),
    "customerAddress" text,
    items json NOT NULL,
    subtotal numeric(10,2) NOT NULL,
    "originalTotal" numeric(10,2),
    "discountAmount" numeric(10,2) DEFAULT 0,
    "couponCode" character varying(255),
    currency character varying(255) DEFAULT 'USD'::character varying,
    status public."enum_WaOrders_status" DEFAULT 'pending'::public."enum_WaOrders_status",
    notes text,
    "customerNote" text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "taxAmount" numeric(10,2) DEFAULT 0,
    "taxRate" numeric(5,2) DEFAULT 0,
    "taxName" character varying(255),
    total numeric(10,2) DEFAULT 0,
    source public."enum_WaOrders_source" DEFAULT 'online'::public."enum_WaOrders_source",
    "trackingProvider" character varying(255),
    "trackingUrl" character varying(255),
    "abandonedReminderSent" boolean DEFAULT false,
    "storeCustomerId" uuid,
    "customerCompany" character varying(255),
    "customerGstin" character varying(255)
);

--
-- Name: COLUMN "WaOrders"."orderNumber"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders"."orderNumber" IS 'Human-readable order number e.g. ORD-1001';

--
-- Name: COLUMN "WaOrders".items; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders".items IS 'Array of { id, name, price, qty, imageUrls }';

--
-- Name: COLUMN "WaOrders".subtotal; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders".subtotal IS 'Final amount paid after any discount';

--
-- Name: COLUMN "WaOrders"."originalTotal"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders"."originalTotal" IS 'Cart total BEFORE coupon discount was applied';

--
-- Name: COLUMN "WaOrders"."discountAmount"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders"."discountAmount" IS 'Amount discounted via coupon';

--
-- Name: COLUMN "WaOrders"."couponCode"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders"."couponCode" IS 'The coupon code applied to this order';

--
-- Name: COLUMN "WaOrders".notes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders".notes IS 'Internal store owner notes';

--
-- Name: COLUMN "WaOrders"."customerNote"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders"."customerNote" IS 'Note from the customer';

--
-- Name: COLUMN "WaOrders"."abandonedReminderSent"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders"."abandonedReminderSent" IS 'Flag indicating if an abandoned checkout reminder was sent via WhatsApp';

--
-- Name: COLUMN "WaOrders"."storeCustomerId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders"."storeCustomerId" IS 'Set when a logged-in store customer places an order. NULL for guest checkouts.';

--
-- Name: COLUMN "WaOrders"."customerCompany"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders"."customerCompany" IS 'Business name for B2B orders (for GST invoice)';

--
-- Name: COLUMN "WaOrders"."customerGstin"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaOrders"."customerGstin" IS 'Buyer GSTIN for B2B orders — enables Input Tax Credit (ITC) on invoice';

--
-- Name: WaProducts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WaProducts" (
    id uuid NOT NULL,
    "storeId" uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    price numeric(10,2) DEFAULT 0 NOT NULL,
    "compareAtPrice" numeric(10,2),
    "imageUrls" json DEFAULT '[]'::json,
    category character varying(255),
    "inStock" boolean DEFAULT true,
    options json DEFAULT '[]'::json,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "wholesalePrice" numeric(10,2),
    "minWholesaleQty" integer,
    sku character varying(255),
    "trackQuantity" boolean DEFAULT false,
    "stockQuantity" integer DEFAULT 0,
    "lowStockThreshold" integer DEFAULT 5,
    "taxRate" numeric(10,2),
    variants json DEFAULT '[]'::json,
    slug character varying(255),
    "metaTitle" character varying(255),
    "metaDescription" text,
    "ogImage" character varying(255),
    "subCategories" json DEFAULT '[]'::json,
    "isTrending" boolean DEFAULT false,
    "categoryId" uuid,
    "subCategoryIds" json DEFAULT '[]'::json
);

--
-- Name: COLUMN "WaProducts"."compareAtPrice"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."compareAtPrice" IS 'Used for showing discounts';

--
-- Name: COLUMN "WaProducts"."imageUrls"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."imageUrls" IS 'Array of image URLs';

--
-- Name: COLUMN "WaProducts".options; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts".options IS 'Array of { name: "Size", values: ["S", "M", "L"] }';

--
-- Name: COLUMN "WaProducts"."wholesalePrice"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."wholesalePrice" IS 'Special B2B wholesale price';

--
-- Name: COLUMN "WaProducts"."minWholesaleQty"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."minWholesaleQty" IS 'Minimum quantity to qualify for wholesale price';

--
-- Name: COLUMN "WaProducts".sku; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts".sku IS 'Stock Keeping Unit';

--
-- Name: COLUMN "WaProducts"."trackQuantity"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."trackQuantity" IS 'Enable precise quantity tracking for this product';

--
-- Name: COLUMN "WaProducts"."stockQuantity"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."stockQuantity" IS 'Current stock quantity';

--
-- Name: COLUMN "WaProducts"."lowStockThreshold"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."lowStockThreshold" IS 'Threshold for low stock warning';

--
-- Name: COLUMN "WaProducts"."taxRate"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."taxRate" IS 'Specific GST/Tax percentage for this product. Overrides global rate.';

--
-- Name: COLUMN "WaProducts".variants; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts".variants IS 'Per-combination overrides: [{ combo: {Size:"L"}, price: 599, stock: 10 }]. Only combos that differ from base price/stock need an entry.';

--
-- Name: COLUMN "WaProducts".slug; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts".slug IS 'SEO friendly URL slug';

--
-- Name: COLUMN "WaProducts"."ogImage"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."ogImage" IS 'Social sharing image URL';

--
-- Name: COLUMN "WaProducts"."categoryId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."categoryId" IS 'WaCategory id for category (kept in step with the name by services/storeCategories.js)';

--
-- Name: COLUMN "WaProducts"."subCategoryIds"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaProducts"."subCategoryIds" IS 'WaCategory ids for subCategories, same order';

--
-- Name: WaQuotations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WaQuotations" (
    id uuid NOT NULL,
    "storeId" uuid NOT NULL,
    "createdBy" uuid,
    seq integer NOT NULL,
    number character varying(40) NOT NULL,
    status character varying(20) DEFAULT 'draft'::character varying NOT NULL,
    "storeCustomerId" uuid,
    customer json DEFAULT '{}'::json,
    items json DEFAULT '[]'::json,
    "supplyType" character varying(10) DEFAULT 'intra'::character varying NOT NULL,
    "pricesIncludeTax" boolean DEFAULT false,
    "applyRoundOff" boolean DEFAULT true,
    currency character varying(8) DEFAULT 'INR'::character varying,
    subtotal numeric(14,2) DEFAULT 0,
    "discountTotal" numeric(14,2) DEFAULT 0,
    "taxTotal" numeric(14,2) DEFAULT 0,
    "taxBreakup" json DEFAULT '[]'::json,
    "roundOff" numeric(14,2) DEFAULT 0,
    "grandTotal" numeric(14,2) DEFAULT 0,
    "issueDate" date NOT NULL,
    "validUntil" date,
    notes text,
    terms text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "deletedAt" timestamp with time zone
);

--
-- Name: COLUMN "WaQuotations"."createdBy"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaQuotations"."createdBy" IS 'The user (owner or team member) who created it';

--
-- Name: COLUMN "WaQuotations".seq; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaQuotations".seq IS 'Per-store running number; never reused, deleted quotes included';

--
-- Name: COLUMN "WaQuotations".number; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaQuotations".number IS 'Display number, e.g. QT-0001';

--
-- Name: COLUMN "WaQuotations".status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaQuotations".status IS 'draft | sent | accepted | rejected | expired | converted';

--
-- Name: COLUMN "WaQuotations"."storeCustomerId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaQuotations"."storeCustomerId" IS 'Optional link to one of this store''s StoreCustomers; the customer block below is a saved copy';

--
-- Name: COLUMN "WaQuotations".customer; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaQuotations".customer IS '{ name, phone, email, address, state, gstin } as it was when the quote was saved';

--
-- Name: COLUMN "WaQuotations".items; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaQuotations".items IS 'Line items: { productId, name, sku, hsn, qty, unit, rate, discountPct, gstRate, taxableRate, discountAmount, amount }';

--
-- Name: COLUMN "WaQuotations"."supplyType"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaQuotations"."supplyType" IS 'intra = CGST + SGST, inter = IGST';

--
-- Name: COLUMN "WaQuotations"."taxBreakup"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaQuotations"."taxBreakup" IS '[{ type: CGST|SGST|IGST, rate, gstRate, taxable, amount }]';

--
-- Name: WaStoreCoupons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WaStoreCoupons" (
    id uuid NOT NULL,
    "storeId" uuid NOT NULL,
    code character varying(255) NOT NULL,
    "discountType" public."enum_WaStoreCoupons_discountType" DEFAULT 'percentage'::public."enum_WaStoreCoupons_discountType" NOT NULL,
    "discountValue" numeric(10,2) NOT NULL,
    "minOrderValue" numeric(10,2) DEFAULT 0,
    "isActive" boolean DEFAULT true,
    "expiresAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "startsAt" timestamp with time zone,
    "usageLimit" integer,
    "timesUsed" integer DEFAULT 0 NOT NULL,
    "usageLimitPerUser" integer
);

--
-- Name: WaStores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WaStores" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    slug character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    logo character varying(255),
    "coverImage" character varying(255),
    "heroSlides" json DEFAULT '[]'::json,
    "whatsappNumber" character varying(255) NOT NULL,
    phone character varying(255),
    email character varying(255),
    address character varying(255),
    city character varying(255),
    state character varying(255),
    country character varying(255),
    currency character varying(255) DEFAULT 'USD'::character varying,
    "themeId" character varying(255) DEFAULT 'vogue'::character varying,
    "themeCustomizations" json DEFAULT '{}'::json,
    "gridColumns" json DEFAULT '{"desktop":4,"mobile":2}'::json,
    categories json DEFAULT '[]'::json,
    "categoryImages" json DEFAULT '{}'::json,
    "termsConditions" text,
    "privacyPolicy" text,
    "returnPolicy" text,
    "customDomain" character varying(255),
    "seoConfig" json DEFAULT '{}'::json,
    "isActive" boolean DEFAULT true,
    views integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "checkoutMode" public."enum_WaStores_checkoutMode" DEFAULT 'whatsapp'::public."enum_WaStores_checkoutMode",
    "paymentProvider" character varying(255),
    "paymentConfig" json DEFAULT '{}'::json,
    "taxConfig" json DEFAULT '{"enabled":false,"type":"gst","rate":0,"autoGenerateBill":false,"autoSendWhatsApp":false}'::json,
    "shippingConfig" json DEFAULT '{"enabled":false,"provider":null}'::json,
    "notificationTemplates" json DEFAULT '{}'::json,
    "showCrossSells" boolean DEFAULT true,
    "hiddenCategories" json DEFAULT '[]'::json,
    "categoryDetails" json DEFAULT '{}'::json,
    "megaMenu" json DEFAULT '[]'::json,
    "checkoutConfig" json DEFAULT '{"minOrderValue":0,"flatShippingRate":0,"freeShippingThreshold":0}'::json,
    "inventoryConfig" json DEFAULT '{"autoOutOfStock":false,"showLowStock":false,"preventCartAdd":false}'::json,
    "invoiceConfig" json DEFAULT '{"prefixOnline":"ORD-","prefixPos":"POS-","startingNumber":1001}'::json,
    "mobileBottomMenu" json DEFAULT '[{"id":"home","enabled":true},{"id":"search","enabled":true},{"id":"cart","enabled":true},{"id":"whatsapp","enabled":true},{"id":"categories","enabled":false},{"id":"policies","enabled":false},{"id":"profile","enabled":false}]'::json,
    "customerAuthConfig" json DEFAULT '{"enabled":false,"methods":["email_password"],"allowGuestCheckout":true,"requireLoginForCheckout":false}'::json,
    "topBarConfig" json DEFAULT '{"enabled":false,"messages":[{"id":"1","text":"🚀 Free shipping on orders above ₹999!"}],"bgColor":"#1e1b4b","textColor":"#ffffff","marquee":false,"fontSize":"sm","padding":"sm"}'::json,
    "paginationConfig" json DEFAULT '{"mode":"none"}'::json,
    "categoryAutoplay" boolean DEFAULT false,
    "categoryDisplayConfig" json DEFAULT '{"mobileLayout":3,"shape":"round"}'::json,
    "domainStatus" public."enum_WaStores_domainStatus",
    "domainVerifiedAt" timestamp with time zone,
    "customFooterText" character varying(255),
    "abandonedCartConfig" json DEFAULT '{"enabled":false,"delayHours":2,"templateName":null,"useTemplate":false}'::json,
    "customPages" json DEFAULT '[]'::json,
    "shippingPolicy" text,
    "aboutUs" text,
    "shortId" character varying(12),
    subcategories json DEFAULT '{}'::json,
    "shoppableVideosAutoSlide" boolean DEFAULT false,
    "shoppableVideos" json DEFAULT '[]'::json,
    "showTrendingNow" boolean DEFAULT true,
    "homepageSections" json DEFAULT '[{"id":"topbar","visible":true},{"id":"hero","visible":true},{"id":"categories","visible":true},{"id":"collections","visible":true},{"id":"videos","visible":true},{"id":"trending","visible":true},{"id":"products","visible":true}]'::json,
    "featuredCategories" json DEFAULT '[]'::json,
    "homepageCollections" json DEFAULT '[]'::json,
    "collectionProducts" json DEFAULT '{}'::json,
    "lastViewedOrdersAt" timestamp with time zone,
    "lastViewedCustomersAt" timestamp with time zone,
    "lastViewedAbandonedCartsAt" timestamp with time zone,
    pincode character varying(255) DEFAULT NULL::character varying,
    "quotationConfig" json DEFAULT '{}'::json,
    "categoryIdsSyncedAt" timestamp with time zone
);

--
-- Name: COLUMN "WaStores".slug; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores".slug IS 'The URL path slug (e.g. domain.com/store/john-shoes)';

--
-- Name: COLUMN "WaStores"."heroSlides"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."heroSlides" IS 'Array of { imageUrl, title, subtitle, ctaText } for the hero slider';

--
-- Name: COLUMN "WaStores"."whatsappNumber"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."whatsappNumber" IS 'Formatted with country code. Used for checkout';

--
-- Name: COLUMN "WaStores".phone; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores".phone IS 'General contact phone number';

--
-- Name: COLUMN "WaStores".email; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores".email IS 'Store contact email';

--
-- Name: COLUMN "WaStores".address; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores".address IS 'Street address';

--
-- Name: COLUMN "WaStores"."themeId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."themeId" IS 'vogue, cyber, glow, luxe, crave, nordic, fresh, pulse, professional';

--
-- Name: COLUMN "WaStores"."themeCustomizations"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."themeCustomizations" IS 'Overrides for colors, fonts, etc.';

--
-- Name: COLUMN "WaStores"."gridColumns"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."gridColumns" IS 'Number of product columns: { desktop: 2-6, mobile: 1-3 }';

--
-- Name: COLUMN "WaStores".categories; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores".categories IS 'Array of category name strings managed by the store owner';

--
-- Name: COLUMN "WaStores"."categoryImages"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."categoryImages" IS 'Map of category names to image URLs';

--
-- Name: COLUMN "WaStores"."customDomain"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."customDomain" IS 'Optional custom domain mapping (e.g. shop.mystore.com)';

--
-- Name: COLUMN "WaStores"."seoConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."seoConfig" IS 'Stores meta title, description, keywords, GA/Pixel IDs';

--
-- Name: COLUMN "WaStores"."checkoutMode"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."checkoutMode" IS 'Determines if checkout redirects to WhatsApp or uses Direct Payment Gateway';

--
-- Name: COLUMN "WaStores"."paymentProvider"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."paymentProvider" IS 'e.g. razorpay, phonepe';

--
-- Name: COLUMN "WaStores"."paymentConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."paymentConfig" IS 'Stores API keys/secrets securely';

--
-- Name: COLUMN "WaStores"."taxConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."taxConfig" IS 'Stores global tax / GST configuration';

--
-- Name: COLUMN "WaStores"."shippingConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."shippingConfig" IS 'Stores Shiprocket / Delhivery config';

--
-- Name: COLUMN "WaStores"."notificationTemplates"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."notificationTemplates" IS 'Per-trigger notification config: { order_placed: { enabled, mode, templateId, customMessage }, ... }';

--
-- Name: COLUMN "WaStores"."showCrossSells"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."showCrossSells" IS 'Show cross-sell / you-may-also-like products from same category on single product page';

--
-- Name: COLUMN "WaStores"."hiddenCategories"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."hiddenCategories" IS 'Array of category names hidden from the landing page category list';

--
-- Name: COLUMN "WaStores"."categoryDetails"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."categoryDetails" IS 'Map of category names to detail objects { description, metaTitle, metaDesc }';

--
-- Name: COLUMN "WaStores"."megaMenu"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."megaMenu" IS 'Configuration for the frontend navigation Mega Menu';

--
-- Name: COLUMN "WaStores"."checkoutConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."checkoutConfig" IS 'Stores checkout configuration like min order value, shipping rates';

--
-- Name: COLUMN "WaStores"."inventoryConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."inventoryConfig" IS 'Store-level inventory management preferences';

--
-- Name: COLUMN "WaStores"."invoiceConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."invoiceConfig" IS 'Store-level invoice numbering preferences';

--
-- Name: COLUMN "WaStores"."mobileBottomMenu"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."mobileBottomMenu" IS 'Configuration for the mobile bottom navigation bar';

--
-- Name: COLUMN "WaStores"."customerAuthConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."customerAuthConfig" IS 'Per-store customer account settings: enable/disable, auth methods, etc.';

--
-- Name: COLUMN "WaStores"."topBarConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."topBarConfig" IS 'Announcement bar config: enabled, messages, colors, marquee, sizing';

--
-- Name: COLUMN "WaStores"."paginationConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."paginationConfig" IS 'Store product listing pagination mode: none, pagination, load_more';

--
-- Name: COLUMN "WaStores"."categoryAutoplay"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."categoryAutoplay" IS 'Auto-scroll categories on mobile';

--
-- Name: COLUMN "WaStores"."categoryDisplayConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."categoryDisplayConfig" IS 'Settings for category display: mobileLayout (2, 3, 4), shape (round, circle)';

--
-- Name: COLUMN "WaStores"."customFooterText"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."customFooterText" IS 'Custom text to display in the footer, e.g. Lillyput a brand of Bitslab technologies';

--
-- Name: COLUMN "WaStores"."abandonedCartConfig"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."abandonedCartConfig" IS 'Abandoned cart recovery settings: enabled, delayHours, WhatsApp template';

--
-- Name: COLUMN "WaStores"."customPages"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."customPages" IS 'Array of custom pages: { id, title, slug, content }';

--
-- Name: COLUMN "WaStores"."shortId"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."shortId" IS 'Short unique ID for public URLs and storage paths';

--
-- Name: COLUMN "WaStores"."shoppableVideos"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."shoppableVideos" IS 'Array of { id, title, videoUrl, thumbnail, views, productId } for the vertical shoppable video slider';

--
-- Name: COLUMN "WaStores"."showTrendingNow"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."showTrendingNow" IS 'Toggle to show or hide the Trending Now section on the storefront';

--
-- Name: COLUMN "WaStores"."homepageSections"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."homepageSections" IS 'Ordered array of homepage section visibility config for the Visual Store Editor';

--
-- Name: COLUMN "WaStores"."featuredCategories"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."featuredCategories" IS 'Ordered array of category names to pin in the homepage Category Bar. Empty = show all.';

--
-- Name: COLUMN "WaStores"."homepageCollections"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."homepageCollections" IS 'Ordered array of category names to show as Collection rows on the homepage (each shows 8 products + View All card)';

--
-- Name: COLUMN "WaStores"."collectionProducts"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."collectionProducts" IS 'Map of collection name (category) to ordered array of product IDs';

--
-- Name: COLUMN "WaStores"."lastViewedOrdersAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."lastViewedOrdersAt" IS 'Timestamp when store owner last viewed the Orders page';

--
-- Name: COLUMN "WaStores"."lastViewedCustomersAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."lastViewedCustomersAt" IS 'Timestamp when store owner last viewed the Customers page';

--
-- Name: COLUMN "WaStores"."lastViewedAbandonedCartsAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."lastViewedAbandonedCartsAt" IS 'Timestamp when store owner last viewed the Abandoned Carts page';

--
-- Name: COLUMN "WaStores"."categoryIdsSyncedAt"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public."WaStores"."categoryIdsSyncedAt" IS 'Set once commands/migrateCategoryIds.js has converted this store; saves then keep WaCategory rows in step';

--
-- Name: WaUsageDailies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WaUsageDailies" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    date date NOT NULL,
    "pricingCategory" character varying(40) DEFAULT ''::character varying NOT NULL,
    "pricingType" character varying(40) DEFAULT ''::character varying NOT NULL,
    country character varying(8) DEFAULT ''::character varying NOT NULL,
    volume integer DEFAULT 0 NOT NULL,
    cost numeric(14,4) DEFAULT 0 NOT NULL,
    currency character varying(8),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "wabaId" character varying(40) DEFAULT ''::character varying NOT NULL,
    "phoneNumberId" character varying(40) DEFAULT ''::character varying NOT NULL,
    "periodStart" timestamp with time zone
);

--
-- Name: Webhooks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Webhooks" (
    id uuid NOT NULL,
    "userId" uuid NOT NULL,
    url character varying(255) NOT NULL,
    events json DEFAULT '["message.received"]'::json NOT NULL,
    secret character varying(255) NOT NULL,
    "isActive" boolean DEFAULT true,
    "lastFailedAt" timestamp with time zone,
    "failureCount" integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: blogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blogs (
    id uuid NOT NULL,
    title character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    content text,
    excerpt text,
    "coverImage" character varying(255),
    "metaTitle" character varying(255),
    "metaDescription" character varying(255),
    keywords json DEFAULT '[]'::json,
    "isPublished" boolean DEFAULT false,
    "authorId" uuid,
    views integer DEFAULT 0,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);

--
-- Name: AiTokenLogs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiTokenLogs" ALTER COLUMN id SET DEFAULT nextval('public."AiTokenLogs_id_seq"'::regclass);

--
-- Name: SystemConfigs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SystemConfigs" ALTER COLUMN id SET DEFAULT nextval('public."SystemConfigs_id_seq"'::regclass);

--
-- Name: VcardEnquiries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."VcardEnquiries" ALTER COLUMN id SET DEFAULT nextval('public."VcardEnquiries_id_seq"'::regclass);

--
-- Name: VcardViewLogs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."VcardViewLogs" ALTER COLUMN id SET DEFAULT nextval('public."VcardViewLogs_id_seq"'::regclass);

--
-- Name: ActivityLogs ActivityLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ActivityLogs"
    ADD CONSTRAINT "ActivityLogs_pkey" PRIMARY KEY (id);

--
-- Name: Addons Addons_module_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Addons"
    ADD CONSTRAINT "Addons_module_key_key" UNIQUE (module_key);

--
-- Name: Addons Addons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Addons"
    ADD CONSTRAINT "Addons_pkey" PRIMARY KEY (id);

--
-- Name: Addons Addons_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Addons"
    ADD CONSTRAINT "Addons_slug_key" UNIQUE (slug);

--
-- Name: AdminNotifications AdminNotifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AdminNotifications"
    ADD CONSTRAINT "AdminNotifications_pkey" PRIMARY KEY (id);

--
-- Name: AiTokenLogs AiTokenLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiTokenLogs"
    ADD CONSTRAINT "AiTokenLogs_pkey" PRIMARY KEY (id);

--
-- Name: ApiKeys ApiKeys_keyHash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApiKeys"
    ADD CONSTRAINT "ApiKeys_keyHash_key" UNIQUE ("keyHash");

--
-- Name: ApiKeys ApiKeys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApiKeys"
    ADD CONSTRAINT "ApiKeys_pkey" PRIMARY KEY (id);

--
-- Name: ApiUsageLogs ApiUsageLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApiUsageLogs"
    ADD CONSTRAINT "ApiUsageLogs_pkey" PRIMARY KEY (id);

--
-- Name: AppVersions AppVersions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AppVersions"
    ADD CONSTRAINT "AppVersions_pkey" PRIMARY KEY (id);

--
-- Name: Articles Articles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Articles"
    ADD CONSTRAINT "Articles_pkey" PRIMARY KEY (id);

--
-- Name: AutoTagRules AutoTagRules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AutoTagRules"
    ADD CONSTRAINT "AutoTagRules_pkey" PRIMARY KEY (id);

--
-- Name: Calls Calls_metaCallId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Calls"
    ADD CONSTRAINT "Calls_metaCallId_key" UNIQUE ("metaCallId");

--
-- Name: Calls Calls_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Calls"
    ADD CONSTRAINT "Calls_pkey" PRIMARY KEY (id);

--
-- Name: ChatMessages ChatMessages_messageId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatMessages"
    ADD CONSTRAINT "ChatMessages_messageId_key" UNIQUE ("messageId");

--
-- Name: ChatMessages ChatMessages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatMessages"
    ADD CONSTRAINT "ChatMessages_pkey" PRIMARY KEY (id);

--
-- Name: ContactFlowStates ContactFlowStates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactFlowStates"
    ADD CONSTRAINT "ContactFlowStates_pkey" PRIMARY KEY (id);

--
-- Name: ContactMessages ContactMessages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactMessages"
    ADD CONSTRAINT "ContactMessages_pkey" PRIMARY KEY (id);

--
-- Name: Contacts Contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Contacts"
    ADD CONSTRAINT "Contacts_pkey" PRIMARY KEY (id);

--
-- Name: Conversations Conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Conversations"
    ADD CONSTRAINT "Conversations_pkey" PRIMARY KEY (id);

--
-- Name: Coupons Coupons_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Coupons"
    ADD CONSTRAINT "Coupons_code_key" UNIQUE (code);

--
-- Name: Coupons Coupons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Coupons"
    ADD CONSTRAINT "Coupons_pkey" PRIMARY KEY (id);

--
-- Name: DeviceTokens DeviceTokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DeviceTokens"
    ADD CONSTRAINT "DeviceTokens_pkey" PRIMARY KEY (id);

--
-- Name: DeviceTokens DeviceTokens_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DeviceTokens"
    ADD CONSTRAINT "DeviceTokens_token_key" UNIQUE (token);

--
-- Name: FlowExecutionLogs FlowExecutionLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FlowExecutionLogs"
    ADD CONSTRAINT "FlowExecutionLogs_pkey" PRIMARY KEY (id);

--
-- Name: Flows Flows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Flows"
    ADD CONSTRAINT "Flows_pkey" PRIMARY KEY (id);

--
-- Name: FormResponses FormResponses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FormResponses"
    ADD CONSTRAINT "FormResponses_pkey" PRIMARY KEY (id);

--
-- Name: Forms Forms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Forms"
    ADD CONSTRAINT "Forms_pkey" PRIMARY KEY (id);

--
-- Name: Groups Groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Groups"
    ADD CONSTRAINT "Groups_pkey" PRIMARY KEY (id);

--
-- Name: Invoices Invoices_invoiceNumber_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Invoices"
    ADD CONSTRAINT "Invoices_invoiceNumber_key" UNIQUE ("invoiceNumber");

--
-- Name: Invoices Invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Invoices"
    ADD CONSTRAINT "Invoices_pkey" PRIMARY KEY (id);

--
-- Name: Invoices Invoices_transactionId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Invoices"
    ADD CONSTRAINT "Invoices_transactionId_key" UNIQUE ("transactionId");

--
-- Name: KBCategories KBCategories_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."KBCategories"
    ADD CONSTRAINT "KBCategories_name_key" UNIQUE (name);

--
-- Name: KBCategories KBCategories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."KBCategories"
    ADD CONSTRAINT "KBCategories_pkey" PRIMARY KEY (id);

--
-- Name: Labels Labels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Labels"
    ADD CONSTRAINT "Labels_pkey" PRIMARY KEY (id);

--
-- Name: LandingPages LandingPages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LandingPages"
    ADD CONSTRAINT "LandingPages_pkey" PRIMARY KEY (id);

--
-- Name: MediaFiles MediaFiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MediaFiles"
    ADD CONSTRAINT "MediaFiles_pkey" PRIMARY KEY (id);

--
-- Name: MessageBillings MessageBillings_messageId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MessageBillings"
    ADD CONSTRAINT "MessageBillings_messageId_key" UNIQUE ("messageId");

--
-- Name: MessageBillings MessageBillings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MessageBillings"
    ADD CONSTRAINT "MessageBillings_pkey" PRIMARY KEY (id);

--
-- Name: MessageLogs MessageLogs_messageId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MessageLogs"
    ADD CONSTRAINT "MessageLogs_messageId_key" UNIQUE ("messageId");

--
-- Name: MessageLogs MessageLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MessageLogs"
    ADD CONSTRAINT "MessageLogs_pkey" PRIMARY KEY (id);

--
-- Name: Messages Messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Messages"
    ADD CONSTRAINT "Messages_pkey" PRIMARY KEY (id);

--
-- Name: MetaAdCampaigns MetaAdCampaigns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MetaAdCampaigns"
    ADD CONSTRAINT "MetaAdCampaigns_pkey" PRIMARY KEY (id);

--
-- Name: NfcCards NfcCards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NfcCards"
    ADD CONSTRAINT "NfcCards_pkey" PRIMARY KEY (id);

--
-- Name: NfcCards NfcCards_shortCode_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NfcCards"
    ADD CONSTRAINT "NfcCards_shortCode_key" UNIQUE ("shortCode");

--
-- Name: NfcOrders NfcOrders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NfcOrders"
    ADD CONSTRAINT "NfcOrders_pkey" PRIMARY KEY (id);

--
-- Name: OutboundMessages OutboundMessages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundMessages"
    ADD CONSTRAINT "OutboundMessages_pkey" PRIMARY KEY (id);

--
-- Name: OutboundMessages OutboundMessages_wamid_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundMessages"
    ADD CONSTRAINT "OutboundMessages_wamid_key" UNIQUE (wamid);

--
-- Name: OutboundUsages OutboundUsages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundUsages"
    ADD CONSTRAINT "OutboundUsages_pkey" PRIMARY KEY (id);

--
-- Name: PaymentSessions PaymentSessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PaymentSessions"
    ADD CONSTRAINT "PaymentSessions_pkey" PRIMARY KEY (id);

--
-- Name: PaymentSessions PaymentSessions_transactionId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PaymentSessions"
    ADD CONSTRAINT "PaymentSessions_transactionId_key" UNIQUE ("transactionId");

--
-- Name: Plans Plans_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Plans"
    ADD CONSTRAINT "Plans_name_key" UNIQUE (name);

--
-- Name: Plans Plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Plans"
    ADD CONSTRAINT "Plans_pkey" PRIMARY KEY (id);

--
-- Name: PolicyVersions PolicyVersions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PolicyVersions"
    ADD CONSTRAINT "PolicyVersions_pkey" PRIMARY KEY (id);

--
-- Name: QuickReplies QuickReplies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."QuickReplies"
    ADD CONSTRAINT "QuickReplies_pkey" PRIMARY KEY (id);

--
-- Name: ReferralRewards ReferralRewards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ReferralRewards"
    ADD CONSTRAINT "ReferralRewards_pkey" PRIMARY KEY (id);

--
-- Name: RoadmapItems RoadmapItems_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RoadmapItems"
    ADD CONSTRAINT "RoadmapItems_pkey" PRIMARY KEY (id);

--
-- Name: Settings Settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Settings"
    ADD CONSTRAINT "Settings_pkey" PRIMARY KEY (id);

--
-- Name: StoreCustomers StoreCustomers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StoreCustomers"
    ADD CONSTRAINT "StoreCustomers_pkey" PRIMARY KEY (id);

--
-- Name: StoreItems StoreItems_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StoreItems"
    ADD CONSTRAINT "StoreItems_pkey" PRIMARY KEY (id);

--
-- Name: SystemConfigs SystemConfigs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SystemConfigs"
    ADD CONSTRAINT "SystemConfigs_pkey" PRIMARY KEY (id);

--
-- Name: SystemNotifications SystemNotifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SystemNotifications"
    ADD CONSTRAINT "SystemNotifications_pkey" PRIMARY KEY (id);

--
-- Name: TechPartnerEarnings TechPartnerEarnings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TechPartnerEarnings"
    ADD CONSTRAINT "TechPartnerEarnings_pkey" PRIMARY KEY (id);

--
-- Name: TechPartnerPayouts TechPartnerPayouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TechPartnerPayouts"
    ADD CONSTRAINT "TechPartnerPayouts_pkey" PRIMARY KEY (id);

--
-- Name: TechPartners TechPartners_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TechPartners"
    ADD CONSTRAINT "TechPartners_code_key" UNIQUE (code);

--
-- Name: TechPartners TechPartners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TechPartners"
    ADD CONSTRAINT "TechPartners_pkey" PRIMARY KEY (id);

--
-- Name: Templates Templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Templates"
    ADD CONSTRAINT "Templates_pkey" PRIMARY KEY (id);

--
-- Name: Tickets Tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "Tickets_pkey" PRIMARY KEY (id);

--
-- Name: Transactions Transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Transactions"
    ADD CONSTRAINT "Transactions_pkey" PRIMARY KEY (id);

--
-- Name: Transactions Transactions_shortId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Transactions"
    ADD CONSTRAINT "Transactions_shortId_key" UNIQUE ("shortId");

--
-- Name: UserAddons UserAddons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserAddons"
    ADD CONSTRAINT "UserAddons_pkey" PRIMARY KEY (id);

--
-- Name: Users Users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Users"
    ADD CONSTRAINT "Users_email_key" UNIQUE (email);

--
-- Name: Users Users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Users"
    ADD CONSTRAINT "Users_pkey" PRIMARY KEY (id);

--
-- Name: Users Users_referralCode_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Users"
    ADD CONSTRAINT "Users_referralCode_key" UNIQUE ("referralCode");

--
-- Name: VcardEnquiries VcardEnquiries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."VcardEnquiries"
    ADD CONSTRAINT "VcardEnquiries_pkey" PRIMARY KEY (id);

--
-- Name: VcardViewLogs VcardViewLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."VcardViewLogs"
    ADD CONSTRAINT "VcardViewLogs_pkey" PRIMARY KEY (id);

--
-- Name: Vcards Vcards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Vcards"
    ADD CONSTRAINT "Vcards_pkey" PRIMARY KEY (id);

--
-- Name: Vcards Vcards_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Vcards"
    ADD CONSTRAINT "Vcards_slug_key" UNIQUE (slug);

--
-- Name: WaCategories WaCategories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaCategories"
    ADD CONSTRAINT "WaCategories_pkey" PRIMARY KEY (id);

--
-- Name: WaOrders WaOrders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaOrders"
    ADD CONSTRAINT "WaOrders_pkey" PRIMARY KEY (id);

--
-- Name: WaProducts WaProducts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaProducts"
    ADD CONSTRAINT "WaProducts_pkey" PRIMARY KEY (id);

--
-- Name: WaQuotations WaQuotations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaQuotations"
    ADD CONSTRAINT "WaQuotations_pkey" PRIMARY KEY (id);

--
-- Name: WaStoreCoupons WaStoreCoupons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaStoreCoupons"
    ADD CONSTRAINT "WaStoreCoupons_pkey" PRIMARY KEY (id);

--
-- Name: WaStores WaStores_customDomain_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaStores"
    ADD CONSTRAINT "WaStores_customDomain_key" UNIQUE ("customDomain");

--
-- Name: WaStores WaStores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaStores"
    ADD CONSTRAINT "WaStores_pkey" PRIMARY KEY (id);

--
-- Name: WaStores WaStores_shortId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaStores"
    ADD CONSTRAINT "WaStores_shortId_key" UNIQUE ("shortId");

--
-- Name: WaStores WaStores_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaStores"
    ADD CONSTRAINT "WaStores_slug_key" UNIQUE (slug);

--
-- Name: WaUsageDailies WaUsageDailies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaUsageDailies"
    ADD CONSTRAINT "WaUsageDailies_pkey" PRIMARY KEY (id);

--
-- Name: Webhooks Webhooks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Webhooks"
    ADD CONSTRAINT "Webhooks_pkey" PRIMARY KEY (id);

--
-- Name: blogs blogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blogs
    ADD CONSTRAINT blogs_pkey PRIMARY KEY (id);

--
-- Name: blogs blogs_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blogs
    ADD CONSTRAINT blogs_slug_key UNIQUE (slug);

--
-- Name: WaOrders unique_store_ordernumber; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaOrders"
    ADD CONSTRAINT unique_store_ordernumber UNIQUE ("storeId", "orderNumber");

--
-- Name: api_usage_logs_api_key_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_usage_logs_api_key_id ON public."ApiUsageLogs" USING btree ("apiKeyId");

--
-- Name: api_usage_logs_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_usage_logs_created_at ON public."ApiUsageLogs" USING btree ("createdAt");

--
-- Name: api_usage_logs_status_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_usage_logs_status_code ON public."ApiUsageLogs" USING btree ("statusCode");

--
-- Name: api_usage_logs_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_usage_logs_user_id ON public."ApiUsageLogs" USING btree ("userId");

--
-- Name: auto_tag_rules_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auto_tag_rules_user_id ON public."AutoTagRules" USING btree ("userId");

--
-- Name: auto_tag_rules_user_id_is_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auto_tag_rules_user_id_is_active ON public."AutoTagRules" USING btree ("userId", "isActive");

--
-- Name: calls_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX calls_status ON public."Calls" USING btree (status);

--
-- Name: calls_user_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX calls_user_id_created_at ON public."Calls" USING btree ("userId", "createdAt");

--
-- Name: chat_messages_conversation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_messages_conversation_id ON public."ChatMessages" USING btree ("conversationId");

--
-- Name: chat_messages_message_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_messages_message_id ON public."ChatMessages" USING btree ("messageId");

--
-- Name: contacts_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_user_id ON public."Contacts" USING btree ("userId");

--
-- Name: contacts_user_id_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_user_id_phone ON public."Contacts" USING btree ("userId", phone);

--
-- Name: conversations_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX conversations_updated_at ON public."Conversations" USING btree ("updatedAt");

--
-- Name: conversations_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX conversations_user_id ON public."Conversations" USING btree ("userId");

--
-- Name: coupons_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX coupons_code ON public."Coupons" USING btree (code);

--
-- Name: device_tokens_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX device_tokens_user_id ON public."DeviceTokens" USING btree ("userId");

--
-- Name: groups_name_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX groups_name_user_id ON public."Groups" USING btree (name, "userId");

--
-- Name: media_files_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_files_user_id ON public."MediaFiles" USING btree ("userId");

--
-- Name: media_files_user_id_media_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_files_user_id_media_type ON public."MediaFiles" USING btree ("userId", "mediaType");

--
-- Name: media_files_user_id_source; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_files_user_id_source ON public."MediaFiles" USING btree ("userId", source);

--
-- Name: message_billings_user_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_billings_user_id_created_at ON public."MessageBillings" USING btree ("userId", "createdAt");

--
-- Name: message_billings_user_id_source; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_billings_user_id_source ON public."MessageBillings" USING btree ("userId", source);

--
-- Name: message_logs_campaign_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_logs_campaign_id ON public."MessageLogs" USING btree ("campaignId");

--
-- Name: message_logs_campaign_id_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX message_logs_campaign_id_updated_at ON public."MessageLogs" USING btree ("campaignId", "updatedAt");

--
-- Name: message_logs_message_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX message_logs_message_id ON public."MessageLogs" USING btree ("messageId");

--
-- Name: messages_campaign_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_campaign_name ON public."Messages" USING btree ("campaignName");

--
-- Name: messages_user_id_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_user_id_status ON public."Messages" USING btree ("userId", status);

--
-- Name: outbound_messages_campaign_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_messages_campaign_id ON public."OutboundMessages" USING btree ("campaignId");

--
-- Name: outbound_messages_campaign_id_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_messages_campaign_id_updated_at ON public."OutboundMessages" USING btree ("campaignId", "updatedAt");

--
-- Name: outbound_messages_owner_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_messages_owner_id_created_at ON public."OutboundMessages" USING btree ("ownerId", "createdAt");

--
-- Name: outbound_messages_owner_id_period_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_messages_owner_id_period_key ON public."OutboundMessages" USING btree ("ownerId", "periodKey");

--
-- Name: outbound_messages_owner_id_to_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_messages_owner_id_to_phone ON public."OutboundMessages" USING btree ("ownerId", "toPhone");

--
-- Name: outbound_messages_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_messages_status ON public."OutboundMessages" USING btree (status);

--
-- Name: outbound_usages_owner_id_period; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX outbound_usages_owner_id_period ON public."OutboundUsages" USING btree ("ownerId", period);

--
-- Name: policy_versions_policy_key_published_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX policy_versions_policy_key_published_at ON public."PolicyVersions" USING btree ("policyKey", "publishedAt");

--
-- Name: policy_versions_policy_key_version; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX policy_versions_policy_key_version ON public."PolicyVersions" USING btree ("policyKey", version);

--
-- Name: quick_replies_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quick_replies_user_id ON public."QuickReplies" USING btree ("userId");

--
-- Name: quick_replies_user_id_shortcut; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quick_replies_user_id_shortcut ON public."QuickReplies" USING btree ("userId", shortcut);

--
-- Name: store_customer_store_email_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX store_customer_store_email_unique ON public."StoreCustomers" USING btree ("storeId", email) WHERE (email IS NOT NULL);

--
-- Name: store_customer_store_phone_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX store_customer_store_phone_unique ON public."StoreCustomers" USING btree ("storeId", phone) WHERE (phone IS NOT NULL);

--
-- Name: vcard_view_logs_user_id_viewed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vcard_view_logs_user_id_viewed_at ON public."VcardViewLogs" USING btree ("userId", "viewedAt");

--
-- Name: vcard_view_logs_vcard_id_viewed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX vcard_view_logs_vcard_id_viewed_at ON public."VcardViewLogs" USING btree ("vcardId", "viewedAt");

--
-- Name: wa_categories_parent_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wa_categories_parent_id ON public."WaCategories" USING btree ("parentId");

--
-- Name: wa_categories_store_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wa_categories_store_id ON public."WaCategories" USING btree ("storeId");

--
-- Name: wa_quotations_store_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wa_quotations_store_id_created_at ON public."WaQuotations" USING btree ("storeId", "createdAt");

--
-- Name: wa_quotations_store_id_seq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX wa_quotations_store_id_seq ON public."WaQuotations" USING btree ("storeId", seq);

--
-- Name: wa_quotations_store_id_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wa_quotations_store_id_status ON public."WaQuotations" USING btree ("storeId", status);

--
-- Name: wa_store_coupons_store_id_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX wa_store_coupons_store_id_code ON public."WaStoreCoupons" USING btree ("storeId", code);

--
-- Name: wa_usage_dailies_user_id_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wa_usage_dailies_user_id_date ON public."WaUsageDailies" USING btree ("userId", date);

--
-- Name: wa_usage_daily_account_day_uniq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX wa_usage_daily_account_day_uniq ON public."WaUsageDailies" USING btree ("userId", "wabaId", "phoneNumberId", date, "pricingCategory", "pricingType", country);

--
-- Name: ActivityLogs ActivityLogs_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ActivityLogs"
    ADD CONSTRAINT "ActivityLogs_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: AiTokenLogs AiTokenLogs_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiTokenLogs"
    ADD CONSTRAINT "AiTokenLogs_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: ApiKeys ApiKeys_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApiKeys"
    ADD CONSTRAINT "ApiKeys_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: ChatMessages ChatMessages_conversationId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatMessages"
    ADD CONSTRAINT "ChatMessages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES public."Conversations"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: ContactFlowStates ContactFlowStates_contactId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactFlowStates"
    ADD CONSTRAINT "ContactFlowStates_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES public."Contacts"(id) ON UPDATE CASCADE;

--
-- Name: ContactFlowStates ContactFlowStates_flowId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactFlowStates"
    ADD CONSTRAINT "ContactFlowStates_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES public."Flows"(id) ON UPDATE CASCADE;

--
-- Name: FlowExecutionLogs FlowExecutionLogs_contactId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FlowExecutionLogs"
    ADD CONSTRAINT "FlowExecutionLogs_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES public."Contacts"(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: FlowExecutionLogs FlowExecutionLogs_flowId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FlowExecutionLogs"
    ADD CONSTRAINT "FlowExecutionLogs_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES public."Flows"(id) ON UPDATE CASCADE;

--
-- Name: FlowExecutionLogs FlowExecutionLogs_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FlowExecutionLogs"
    ADD CONSTRAINT "FlowExecutionLogs_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE;

--
-- Name: Flows Flows_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Flows"
    ADD CONSTRAINT "Flows_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE;

--
-- Name: FormResponses FormResponses_formId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FormResponses"
    ADD CONSTRAINT "FormResponses_formId_fkey" FOREIGN KEY ("formId") REFERENCES public."Forms"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: Forms Forms_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Forms"
    ADD CONSTRAINT "Forms_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: MessageLogs MessageLogs_campaignId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MessageLogs"
    ADD CONSTRAINT "MessageLogs_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES public."Messages"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: Messages Messages_templateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Messages"
    ADD CONSTRAINT "Messages_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES public."Templates"(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: MetaAdCampaigns MetaAdCampaigns_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MetaAdCampaigns"
    ADD CONSTRAINT "MetaAdCampaigns_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: NfcCards NfcCards_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NfcCards"
    ADD CONSTRAINT "NfcCards_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: NfcCards NfcCards_vcardId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NfcCards"
    ADD CONSTRAINT "NfcCards_vcardId_fkey" FOREIGN KEY ("vcardId") REFERENCES public."Vcards"(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: NfcOrders NfcOrders_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NfcOrders"
    ADD CONSTRAINT "NfcOrders_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE;

--
-- Name: PaymentSessions PaymentSessions_formId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PaymentSessions"
    ADD CONSTRAINT "PaymentSessions_formId_fkey" FOREIGN KEY ("formId") REFERENCES public."Forms"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: ReferralRewards ReferralRewards_referredUserId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ReferralRewards"
    ADD CONSTRAINT "ReferralRewards_referredUserId_fkey" FOREIGN KEY ("referredUserId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: ReferralRewards ReferralRewards_referrerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ReferralRewards"
    ADD CONSTRAINT "ReferralRewards_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: StoreCustomers StoreCustomers_storeId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StoreCustomers"
    ADD CONSTRAINT "StoreCustomers_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public."WaStores"(id) ON UPDATE CASCADE;

--
-- Name: TechPartners TechPartners_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TechPartners"
    ADD CONSTRAINT "TechPartners_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
-- Name: UserAddons UserAddons_addonId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserAddons"
    ADD CONSTRAINT "UserAddons_addonId_fkey" FOREIGN KEY ("addonId") REFERENCES public."Addons"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: UserAddons UserAddons_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserAddons"
    ADD CONSTRAINT "UserAddons_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: VcardViewLogs VcardViewLogs_vcardId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."VcardViewLogs"
    ADD CONSTRAINT "VcardViewLogs_vcardId_fkey" FOREIGN KEY ("vcardId") REFERENCES public."Vcards"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: Vcards Vcards_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Vcards"
    ADD CONSTRAINT "Vcards_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: WaOrders WaOrders_storeId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaOrders"
    ADD CONSTRAINT "WaOrders_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public."WaStores"(id);

--
-- Name: WaProducts WaProducts_storeId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaProducts"
    ADD CONSTRAINT "WaProducts_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public."WaStores"(id);

--
-- Name: WaQuotations WaQuotations_storeId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaQuotations"
    ADD CONSTRAINT "WaQuotations_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public."WaStores"(id);

--
-- Name: WaStoreCoupons WaStoreCoupons_storeId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaStoreCoupons"
    ADD CONSTRAINT "WaStoreCoupons_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES public."WaStores"(id);

--
-- Name: WaStores WaStores_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WaStores"
    ADD CONSTRAINT "WaStores_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id);

--
-- Name: Webhooks Webhooks_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Webhooks"
    ADD CONSTRAINT "Webhooks_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;

--
-- Name: blogs blogs_authorId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blogs
    ADD CONSTRAINT "blogs_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;

--
