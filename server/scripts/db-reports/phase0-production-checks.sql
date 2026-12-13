-- Phase 0 production checks (DB_OPTIMIZATION_PLAN.md section 9, Phase 0 step 5).
--
-- READ-ONLY. Everything runs inside a READ ONLY transaction that is rolled back at the end, so nothing
-- can be changed. Output is counts only: no names, phones, emails or message text.
--
-- How to run: open psql on the production database (Coolify -> Postgres resource -> Terminal:
--   psql -U bluetick_user -d whatsapp_saas ), paste this whole file, then copy all the output
-- into a text file and share it. Takes a few seconds at today's size.

BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '60s';
\pset pager off

-- 1. Duplicates that block the planned unique indexes (plan section 6, marked *).
--    "groups" = how many sets of duplicates; "extra rows" = rows that would have to be merged away.
SELECT 'Conversations: same userId + phoneNumber (live)' AS "check", count(*) AS "groups", COALESCE(sum(n - 1), 0) AS "extra rows"
FROM (SELECT count(*) AS n FROM "Conversations" WHERE "deletedAt" IS NULL GROUP BY "userId", "phoneNumber" HAVING count(*) > 1) d
UNION ALL
SELECT 'Conversations: same userId + phone digits (live)', count(*), COALESCE(sum(n - 1), 0)
FROM (SELECT count(*) AS n FROM "Conversations" WHERE "deletedAt" IS NULL GROUP BY "userId", regexp_replace("phoneNumber", '\D', '', 'g') HAVING count(*) > 1) d
UNION ALL
SELECT 'Conversations: same userId + phoneNumber (incl. deleted)', count(*), COALESCE(sum(n - 1), 0)
FROM (SELECT count(*) AS n FROM "Conversations" GROUP BY "userId", "phoneNumber" HAVING count(*) > 1) d
UNION ALL
SELECT 'Contacts: same userId + phone', count(*), COALESCE(sum(n - 1), 0)
FROM (SELECT count(*) AS n FROM "Contacts" GROUP BY "userId", phone HAVING count(*) > 1) d
UNION ALL
SELECT 'Contacts: same userId + phone digits', count(*), COALESCE(sum(n - 1), 0)
FROM (SELECT count(*) AS n FROM "Contacts" GROUP BY "userId", regexp_replace(phone, '\D', '', 'g') HAVING count(*) > 1) d
UNION ALL
SELECT 'Settings: more than one row per userId', count(*), COALESCE(sum(n - 1), 0)
FROM (SELECT count(*) AS n FROM "Settings" WHERE "userId" IS NOT NULL GROUP BY "userId" HAVING count(*) > 1) d
UNION ALL
SELECT 'Settings: rows with no userId', count(*), count(*) FROM "Settings" WHERE "userId" IS NULL
UNION ALL
SELECT 'UserAddons: same userId + addonId', count(*), COALESCE(sum(n - 1), 0)
FROM (SELECT count(*) AS n FROM "UserAddons" GROUP BY "userId", "addonId" HAVING count(*) > 1) d
UNION ALL
SELECT 'UserAddons: same userId + addonId, both active', count(*), COALESCE(sum(n - 1), 0)
FROM (SELECT count(*) AS n FROM "UserAddons" WHERE status = 'active' GROUP BY "userId", "addonId" HAVING count(*) > 1) d
UNION ALL
SELECT 'WaOrders: same storeId + orderNumber', count(*), COALESCE(sum(n - 1), 0)
FROM (SELECT count(*) AS n FROM "WaOrders" GROUP BY "storeId", "orderNumber" HAVING count(*) > 1) d;

-- 2. Rows that point to something that no longer exists (link columns with no foreign key).
--    Foreign keys can only be added once these are 0 (plan section 8).
SELECT * FROM (
SELECT 'ApiUsageLogs.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "ApiUsageLogs" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'AutoTagRules.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "AutoTagRules" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Calls.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Calls" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Calls.answeredBy -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Calls" x WHERE x."answeredBy" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."answeredBy")
UNION ALL
SELECT 'Contacts.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Contacts" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Contacts.createdById -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Contacts" x WHERE x."createdById" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."createdById")
UNION ALL
SELECT 'Conversations.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Conversations" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Conversations.assignedTo -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Conversations" x WHERE x."assignedTo" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."assignedTo")
UNION ALL
SELECT 'DeviceTokens.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "DeviceTokens" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Groups.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Groups" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Invoices.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Invoices" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Labels.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Labels" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'MediaFiles.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "MediaFiles" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'MessageBillings.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "MessageBillings" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Messages.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Messages" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Messages.createdById -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Messages" x WHERE x."createdById" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."createdById")
UNION ALL
SELECT 'OutboundMessages.ownerId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "OutboundMessages" x WHERE x."ownerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."ownerId")
UNION ALL
SELECT 'OutboundMessages.actorId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "OutboundMessages" x WHERE x."actorId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."actorId")
UNION ALL
SELECT 'OutboundUsages.ownerId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "OutboundUsages" x WHERE x."ownerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."ownerId")
UNION ALL
SELECT 'PolicyVersions.publishedBy -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "PolicyVersions" x WHERE x."publishedBy" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."publishedBy")
UNION ALL
SELECT 'QuickReplies.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "QuickReplies" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'RoadmapItems.suggesterId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "RoadmapItems" x WHERE x."suggesterId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."suggesterId")
UNION ALL
SELECT 'Settings.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Settings" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'TechPartnerEarnings.referrerId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "TechPartnerEarnings" x WHERE x."referrerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."referrerId")
UNION ALL
SELECT 'TechPartnerEarnings.referredUserId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "TechPartnerEarnings" x WHERE x."referredUserId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."referredUserId")
UNION ALL
SELECT 'TechPartnerPayouts.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "TechPartnerPayouts" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Templates.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Templates" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Templates.createdById -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Templates" x WHERE x."createdById" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."createdById")
UNION ALL
SELECT 'Tickets.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Tickets" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Transactions.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Transactions" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'Users.parentUserId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Users" x WHERE x."parentUserId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."parentUserId")
UNION ALL
SELECT 'Users.referredBy -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "Users" x WHERE x."referredBy" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."referredBy")
UNION ALL
SELECT 'VcardEnquiries.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "VcardEnquiries" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'VcardViewLogs.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "VcardViewLogs" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'WaQuotations.createdBy -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "WaQuotations" x WHERE x."createdBy" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."createdBy")
UNION ALL
SELECT 'WaUsageDailies.userId -> Users' AS "link", count(*) AS "rows pointing to nothing"
FROM "WaUsageDailies" x WHERE x."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Users" y WHERE y.id = x."userId")
UNION ALL
SELECT 'ApiUsageLogs.apiKeyId -> ApiKeys' AS "link", count(*) AS "rows pointing to nothing"
FROM "ApiUsageLogs" x WHERE x."apiKeyId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ApiKeys" y WHERE y.id = x."apiKeyId")
UNION ALL
SELECT 'Calls.conversationId -> Conversations' AS "link", count(*) AS "rows pointing to nothing"
FROM "Calls" x WHERE x."conversationId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Conversations" y WHERE y.id = x."conversationId")
UNION ALL
SELECT 'Coupons.techPartnerId -> TechPartners' AS "link", count(*) AS "rows pointing to nothing"
FROM "Coupons" x WHERE x."techPartnerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "TechPartners" y WHERE y.id = x."techPartnerId")
UNION ALL
SELECT 'Invoices.transactionId -> Transactions' AS "link", count(*) AS "rows pointing to nothing"
FROM "Invoices" x WHERE x."transactionId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Transactions" y WHERE y.id = x."transactionId")
UNION ALL
SELECT 'MessageLogs.contactId -> Contacts' AS "link", count(*) AS "rows pointing to nothing"
FROM "MessageLogs" x WHERE x."contactId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Contacts" y WHERE y.id = x."contactId")
UNION ALL
SELECT 'OutboundMessages.campaignId -> Messages' AS "link", count(*) AS "rows pointing to nothing"
FROM "OutboundMessages" x WHERE x."campaignId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Messages" y WHERE y.id = x."campaignId")
UNION ALL
SELECT 'OutboundMessages.conversationId -> Conversations' AS "link", count(*) AS "rows pointing to nothing"
FROM "OutboundMessages" x WHERE x."conversationId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Conversations" y WHERE y.id = x."conversationId")
UNION ALL
SELECT 'OutboundMessages.contactId -> Contacts' AS "link", count(*) AS "rows pointing to nothing"
FROM "OutboundMessages" x WHERE x."contactId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Contacts" y WHERE y.id = x."contactId")
UNION ALL
SELECT 'OutboundMessages.retryOf -> OutboundMessages' AS "link", count(*) AS "rows pointing to nothing"
FROM "OutboundMessages" x WHERE x."retryOf" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "OutboundMessages" y WHERE y.id = x."retryOf")
UNION ALL
SELECT 'SystemNotifications.targetPlanId -> Plans' AS "link", count(*) AS "rows pointing to nothing"
FROM "SystemNotifications" x WHERE x."targetPlanId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Plans" y WHERE y.id = x."targetPlanId")
UNION ALL
SELECT 'TechPartnerPayouts.techPartnerId -> TechPartners' AS "link", count(*) AS "rows pointing to nothing"
FROM "TechPartnerPayouts" x WHERE x."techPartnerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "TechPartners" y WHERE y.id = x."techPartnerId")
UNION ALL
SELECT 'Transactions.planId -> Plans' AS "link", count(*) AS "rows pointing to nothing"
FROM "Transactions" x WHERE x."planId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Plans" y WHERE y.id = x."planId")
UNION ALL
SELECT 'Users.planId -> Plans' AS "link", count(*) AS "rows pointing to nothing"
FROM "Users" x WHERE x."planId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Plans" y WHERE y.id = x."planId")
UNION ALL
SELECT 'Users.techPartnerId -> TechPartners' AS "link", count(*) AS "rows pointing to nothing"
FROM "Users" x WHERE x."techPartnerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "TechPartners" y WHERE y.id = x."techPartnerId")
UNION ALL
SELECT 'VcardEnquiries.vcardId -> Vcards' AS "link", count(*) AS "rows pointing to nothing"
FROM "VcardEnquiries" x WHERE x."vcardId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Vcards" y WHERE y.id = x."vcardId")
UNION ALL
SELECT 'WaCategories.storeId -> WaStores' AS "link", count(*) AS "rows pointing to nothing"
FROM "WaCategories" x WHERE x."storeId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "WaStores" y WHERE y.id = x."storeId")
UNION ALL
SELECT 'WaCategories.parentId -> WaCategories' AS "link", count(*) AS "rows pointing to nothing"
FROM "WaCategories" x WHERE x."parentId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "WaCategories" y WHERE y.id = x."parentId")
UNION ALL
SELECT 'WaOrders.storeCustomerId -> StoreCustomers' AS "link", count(*) AS "rows pointing to nothing"
FROM "WaOrders" x WHERE x."storeCustomerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "StoreCustomers" y WHERE y.id = x."storeCustomerId")
UNION ALL
SELECT 'WaProducts.categoryId -> WaCategories' AS "link", count(*) AS "rows pointing to nothing"
FROM "WaProducts" x WHERE x."categoryId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "WaCategories" y WHERE y.id = x."categoryId")
UNION ALL
SELECT 'WaQuotations.storeCustomerId -> StoreCustomers' AS "link", count(*) AS "rows pointing to nothing"
FROM "WaQuotations" x WHERE x."storeCustomerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "StoreCustomers" y WHERE y.id = x."storeCustomerId")
) o ORDER BY 2 DESC, 1;

-- 3. Pending store orders the abandoned-cart job keeps re-reading (plan bug 5.19).
SELECT
    CASE WHEN COALESCE((s."abandonedCartConfig"->>'enabled')::boolean, false) THEN 'store reminders ON' ELSE 'store reminders OFF' END AS "store setting",
    count(*) AS "pending, unreminded, older than 1 hour",
    COALESCE(round(EXTRACT(EPOCH FROM now() - min(o."createdAt")) / 86400), 0) AS "oldest (days)"
FROM "WaOrders" o JOIN "WaStores" s ON s.id = o."storeId"
WHERE o.status = 'pending' AND o."abandonedReminderSent" IS NOT TRUE AND o."createdAt" < now() - interval '1 hour'
GROUP BY 1 ORDER BY 1;

ROLLBACK;
