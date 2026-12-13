# Database audit

Static analysis of the `staging` branch, 8 December 2026. PostgreSQL through Sequelize 6.37. No code, schema or data was changed. Later the same day, findings were checked against a read-only export (structure and statistics, no rows) of the production and staging databases; see the production check in section 9.

**How to read the labels**
- **[Code]**: read directly from the source or from the models loaded offline.
- **[Calc]**: arithmetic on [Code] counts and the usage inputs in section 3.
- **[Prod]**: confirmed from the production export.

## 1. Executive Summary

- Overall structure score: **48/100**
- Overall usage/efficiency score: **30/100**
- Combined rating: **42/100**

**One correction to the premise.** The data is not in one table and foreign keys do exist: there are 67 tables and 34 foreign keys. Your concern about missing indexes and whole rows being fetched is correct.

### Top 3 critical issues

1. **Deleting a store can destroy its products and then fail.** `DELETE /api/wastore/:id` deletes products and categories first, then the store, with no transaction ([wastore.js:2299](server/routes/wastore.js:2299)). If the store has any order, customer, coupon or quotation, the foreign key blocks the last step. Result: the store stays, the products are gone. Production has these foreign keys and runs the same delete code. [Code] [Prod]
2. **Every send and every inbound message recounts the month's messages.** `ensureRow` puts `SELECT COUNT(*) FROM "OutboundMessages"` inside an `INSERT … ON CONFLICT DO NOTHING` ([allowance.js:23](server/services/outbound/allowance.js:23)). PostgreSQL computes the count before it detects the conflict, so the count runs every time. At your volumes that is about **35 billion rows counted in 30 days**. [Calc, from PostgreSQL behaviour, not measured] Production volume is far below the assumed load (17,578 ledger rows in total), so the cost is small today and grows with sending volume.
3. **Busy lookups have no suitable index and fetch whole rows.** 30 of 67 tables have no index beyond the primary key, including `Settings`, `WaOrders`, `WaProducts`, `Templates` and `Flows`. `Conversations` is looked up by owner and phone with no index on that pair. 595 of 667 single-row reads select every column. [Code]

### Top 3 highest-impact optimizations (described, not implemented)

1. Create the monthly usage row once, then only increment it. Removes almost all of the 35 billion.
2. Add the indexes in section 6, starting with `Conversations (userId, phoneNumber)`, `Settings (userId)`, `WaOrders` and `WaProducts` by `storeId`.
3. Shorten the per-message chain (campaign sends and delivery reports are about 80% of all queries): cache account settings, keep one delivery table instead of two, and replace browser polling with the socket you already run.

## 2. Schema & Data Organization

### Overview [Code]

| Measure | Value |
|---|---|
| Tables / columns | 67 / 1,129 |
| JSON or JSONB columns | 145 |
| Foreign keys | 34 |
| Internal reference columns with **no** foreign key | 57 |
| Foreign-key columns with no index | 28 of 34 |
| Tables with no secondary index or unique constraint | 30 |
| Widest tables | `WaStores` 71 (30 JSON), `Users` 64 (8), `Invoices` 54, `Vcards` 49 (11), `Plans` 44 |

### Tables identified (with columns/types)

`PK` primary key, `UQ` unique, `→` foreign key, `idx` declared indexes, `U(...)` unique index.

- **ActivityLogs** (7): id uuid PK, userId uuid →Users, action str, details text, ip str, createdAt ts, updatedAt ts
- **Addons** (22): id uuid PK, name str, slug str UQ, description text, shortDescription str, longDescription text, moduleHash str, module_key str UQ, icon str, bannerUrl str, demoVideoUrl str, features json, price decimal, currency str, isRecurring bool, recurringInterval str, stripeProductId str, stripePriceId str, isActive bool, badge str, createdAt ts, updatedAt ts
- **AdminNotifications** (8): id uuid PK, type enum, message str, data json, isRead bool, lastOccurredAt ts, createdAt ts, updatedAt ts
- **AiTokenLogs** (7): id int PK, userId uuid →Users, feature enum, tokensUsed int, balanceAfter int, meta json, createdAt ts
- **ApiKeys** (11): id uuid PK, userId uuid →Users, label str, keyPrefix str, keyHash str UQ, last4 str, lastUsedAt ts, isActive bool, scopes json, createdAt ts, updatedAt ts
- **ApiUsageLogs** (16): id uuid PK, userId uuid, apiKeyId uuid, method str, endpoint str, statusCode int, responseTimeMs int, recipientPhone str, templateName str, metaMessageId str, errorCode str, errorMessage text, ipAddress str, userAgent str, createdAt ts, updatedAt ts · idx (userId) (apiKeyId) (createdAt) (statusCode)
- **AppVersions** (8): id uuid PK, version str, title str, changelog text, releasedAt ts, isCurrent bool, createdAt ts, updatedAt ts
- **Articles** (8): id uuid PK, title str, category str, content text, isPublished bool, views int, createdAt ts, updatedAt ts
- **AutoTagRules** (11): id uuid PK, userId uuid, name str, type enum, pattern str, applyTag str, expiresInHours int, isActive bool, matchCount int, createdAt ts, updatedAt ts · idx (userId) (userId,isActive)
- **blogs** (14): id uuid PK, title str, slug str UQ, content text, excerpt text, coverImage str, metaTitle str, metaDescription str, keywords json, isPublished bool, authorId uuid →Users, views int, createdAt ts, updatedAt ts
- **Calls** (23): id uuid PK, userId uuid, conversationId uuid, metaCallId str UQ, direction str, phoneNumber str, contactName str, status str, endReason str, sdpOffer text, ringStage int, stage2At ts, ringTargets json, declinedBy json, answeredBy uuid, answeredByName str, startedAt ts, answeredAt ts, endedAt ts, durationSec int, autoMessage json, createdAt ts, updatedAt ts · idx (userId,createdAt) (status)
- **ChatMessages** (15): id uuid PK, conversationId uuid →Conversations, messageId str UQ, direction enum, type str, body text, status str, errorMessage text, mediaUrl text, timestamp ts, templateData jsonb, referral jsonb, source str, createdAt ts, updatedAt ts · idx (conversationId)
- **ContactFlowStates** (7): id uuid PK, contactId uuid →Contacts, flowId uuid →Flows, currentNodeId str, variables json, createdAt ts, updatedAt ts
- **ContactMessages** (9): id uuid PK, name str, email str, countryCode str, phone str, message text, status enum, createdAt ts, updatedAt ts
- **Contacts** (13): id uuid PK, name str, phone str, email str, tags array, labels json, status str, userId uuid, createdById uuid, ctwaSource jsonb, tagExpiry jsonb, createdAt ts, updatedAt ts · idx (userId) (userId,phone)
- **Conversations** (17): id uuid PK, phoneNumber str, contactName str, lastMessage text, lastMessageAt ts, unreadCount int, lastInboundMessageAt ts, labels json, notes text, assignedTo uuid, assignedToName str, userId uuid, botStatus enum, clearedAt ts, createdAt ts, updatedAt ts, deletedAt ts · idx (userId) (updatedAt)
- **Coupons** (21): id uuid PK, code str UQ, discountType enum, discountValue float, isActive bool, isValidForUpgrades bool, startDate ts, expiryDate ts, maxUses int, usesCount int, userLimit int, applicablePlans json, applicablePlanIds json, minPurchaseAmount float, isFirstPurchaseOnly bool, validIntervals json, maxDiscountCap float, allowedEmails json, techPartnerId uuid, createdAt ts, updatedAt ts · idx U(code)
- **DeviceTokens** (7): id uuid PK, userId uuid, token str UQ, platform str, kind str, createdAt ts, updatedAt ts · idx (userId)
- **FlowExecutionLogs** (10): id uuid PK, flowId uuid →Flows, userId uuid →Users, contactId uuid →Contacts, status enum, triggerType enum, nodesExecuted int, completedAt ts, createdAt ts, updatedAt ts
- **Flows** (10): id uuid PK, userId uuid →Users, name str, triggerKeyword str, isAny bool, isActive bool, nodes json, edges json, createdAt ts, updatedAt ts
- **FormResponses** (13): id uuid PK, formId uuid →Forms, contactNumber str, answers jsonb, status str, ipAddress str, paymentStatus enum, transactionId str, amountPaid decimal, currency str, gatewayUsed str, createdAt ts, updatedAt ts
- **Forms** (15): id uuid PK, userId uuid →Users, name str, description text, fields jsonb, theme str, isPublished bool, brandConfig jsonb, formLogic jsonb, automation jsonb, restrictions jsonb, paymentConfig jsonb, views int, createdAt ts, updatedAt ts
- **Groups** (7): id uuid PK, name str, description str, userId uuid, color str, createdAt ts, updatedAt ts · idx U(name,userId)
- **Invoices** (54): id uuid PK, invoiceNumber str UQ, invoiceType enum, invoiceDate date, transactionId uuid UQ, userId uuid, buyerName str, buyerEmail str, buyerPhone str, buyerCompany str, buyerAddress text, buyerState str, buyerStateCode str, buyerGstin str, buyerPan str, buyerCountry str, buyerPincode str, sellerName str, sellerAddress text, sellerState str, sellerStateCode str, sellerGstin str, sellerPan str, sellerCin str, sellerEmail str, sellerPhone str, itemDescription text, itemHsnSac str, quantity int, unitPrice decimal, discountAmount decimal, taxableAmount decimal, gstRate decimal, taxScheme enum, igstAmount decimal, cgstAmount decimal, sgstAmount decimal, totalTaxAmount decimal, reverseCharge bool, grandTotal decimal, currency str, pdfPath str, pdfUrl str, whatsappStatus enum, whatsappSentAt ts, whatsappError text, adminCcSentAt ts, adminCcStatus enum, placeOfSupply str, notes text, isDuplicate bool, downloadCount int, createdAt ts, updatedAt ts
- **KBCategories** (6): id uuid PK, name str UQ, icon str, order int, createdAt ts, updatedAt ts
- **Labels** (6): id uuid PK, name str, color str, userId uuid, createdAt ts, updatedAt ts
- **LandingPages** (26): id uuid PK, pageDates json, hero json, features json, stats json, testimonials json, cta json, brand json, trustedBy json, faqs json, steps json, seo json, footer json, theme str, publicPages json, publicPagesVersions json, customPages json, featurePages json, bookDemo json, aiChatbot json, contactInfo json, capabilities json, advancedFeatures json, industries json, createdAt ts, updatedAt ts
- **MediaFiles** (12): id uuid PK, userId uuid, source enum, url text, fileKey str, fileName str, mimeType str, sizeBytes bigint, folder str, mediaType enum, createdAt ts, updatedAt ts · idx (userId) (userId,source) (userId,mediaType)
- **MessageBillings** (11): id uuid PK, userId uuid, messageId str UQ, source str, status str, pricingModel str, pricingType str, pricingCategory str, billable bool, createdAt ts, updatedAt ts · idx (userId,createdAt) (userId,source)
- **MessageLogs** (15): id uuid PK, messageId str UQ, status str, phone str, contactId uuid, campaignId uuid →Messages, error text, metaTimestamp bigint, clickedButton str, retryCount int, retryAfter ts, errorCode int, inboxPayload text, createdAt ts, updatedAt ts · idx (campaignId) (campaignId,updatedAt)
- **Messages** (19): id uuid PK, recipientCount int, campaignName str, status str, errorMessage text, scheduledFor ts, targetConfig jsonb, logs jsonb, sentCount int, deliveredCount int, failedCount int, readCount int, optOutCount int, userId uuid, createdById uuid, referral jsonb, createdAt ts, updatedAt ts, templateId uuid →Templates · idx (userId,status) (campaignName)
- **MetaAdCampaigns** (17): id uuid PK, userId uuid →Users, campaignName str, objective str, dailyBudget float, targeting json, creatives json, status enum, metaCampaignId str, metaAdsetId str, metaAdId str, budgetType str, scheduleStart ts, scheduleEnd ts, insights json, createdAt ts, updatedAt ts
- **NfcCards** (9): id uuid PK, shortCode str UQ, batchId str, type enum, status enum, vcardId uuid →Vcards, userId uuid →Users, createdAt ts, updatedAt ts
- **NfcOrders** (14): id uuid PK, userId uuid →Users, productType str, quantity int, status enum, shippingAddress text, contactNumber str, amount float, paymentStatus enum, paymentGateway str, paymentId str, paymentSessionId str, createdAt ts, updatedAt ts
- **OutboundMessages** (35): id uuid PK, ownerId uuid, actorId uuid, platform bool, source str, wamid str UQ, toPhone str, messageType str, templateName str, campaignId uuid, conversationId uuid, contactId uuid, refType str, refId str, retryOf uuid, status str, errorCode str, errorReason text, countsTowardPlan bool, counted bool, periodKey str, sentAt ts, deliveredAt ts, readAt ts, readInferred bool, clickedAt ts, failedAt ts, pricingModel str, pricingType str, pricingCategory str, billable bool, backfilled bool, createdAt ts, updatedAt ts, deletedAt ts · idx (ownerId,createdAt) (ownerId,periodKey) (campaignId) (campaignId,updatedAt) (ownerId,toPhone) (status)
- **OutboundUsages** (6): id uuid PK, ownerId uuid, period str, used int, createdAt ts, updatedAt ts · idx U(ownerId,period)
- **PaymentSessions** (10): id uuid PK, formId uuid →Forms, gateway str, transactionId str UQ, amount decimal, currency str, answersData jsonb, expiresAt ts, createdAt ts, updatedAt ts
- **Plans** (44): id uuid PK, name str UQ, description str, price decimal, monthlyPrice decimal, halfYearlyPrice decimal, yearlyPrice decimal, currency str, taxEnabled bool, taxText str, interval enum, trialDays int, messageLimit int, contactLimit int, templateLimit int, quickReplyLimit int, tagLimit int, groupLimit int, teamMemberLimit int, features json, coreFeatures json, featureOrder json, flowBotEnabled bool, flowLimit int, includedAddons json, allowApiAccess bool, aiTokensAllowance int, allowCtwaAnalytics bool, allowMetaAds bool, allowVcard bool, vcardLimit int, allowWaLinks bool, allowWaStore bool, waStoreLimit int, color str, isPopular bool, isActive bool, isDefault bool, aliases json, isInternal bool, isPublic bool, storageLimitMb int, createdAt ts, updatedAt ts
- **PolicyVersions** (7): id uuid PK, policyKey str, version str, content text, note str, publishedAt ts, publishedBy uuid · idx (policyKey,version) (policyKey,publishedAt)
- **QuickReplies** (6): id uuid PK, shortcut str, message text, userId uuid, createdAt ts, updatedAt ts · idx (userId) (userId,shortcut)
- **ReferralRewards** (6): id uuid PK, referrerId uuid →Users, referredUserId uuid →Users, rewardLog json, createdAt ts, updatedAt ts
- **RoadmapItems** (11): id uuid PK, title str, description str, status enum, upvotes int, voters json, date ts, suggesterId uuid, suggesterName str, createdAt ts, updatedAt ts
- **Settings** (29): id uuid PK, metaPhoneNumberId str, metaAccessToken text, metaBusinessAccountId str, webhookVerifyToken str, appName str, supportEmail str, currency str, timezone str, primaryColor str, secondaryColor str, logoUrl str, faviconUrl str, registerBannerUrl str, theme enum, language str, dateFormat str, notificationTemplates json, paymentGateways json, smtpConfig json, securityConfig json, whatsappProfile json, whatsappAutomations json, teamPolicy json, ctwaAutoReplyTemplate json, callSettings json, userId uuid, createdAt ts, updatedAt ts
- **StoreCustomers** (13): id uuid PK, storeId uuid →WaStores, name str, email str, phone str, password str, isVerified bool, savedAddresses json, resetToken str, resetTokenExpiry ts, passwordChangedAt ts, createdAt ts, updatedAt ts · idx U(storeId,email) U(storeId,phone)
- **StoreItems** (13): id uuid PK, name str, description str, price decimal, currency str, itemType str, amount int, isActive bool, icon str, color str, validityMonths int, createdAt ts, updatedAt ts
- **SystemConfigs** (13): id int PK, singletonDetails str, maintenanceMode bool, version str, throughputLimit int, globalAnnouncement json, ipBlacklist json, integrations json, menuOrder json, settings json, lastSessionKill ts, createdAt ts, updatedAt ts
- **SystemNotifications** (12): id uuid PK, recipient str, type enum, title str, message text, target str, targetPlanId uuid, buttonName str, buttonUrl str, status str, createdAt ts, updatedAt ts
- **TechPartnerEarnings** (13): id uuid PK, referrerId uuid, referredUserId uuid, planName str, planPrice float, commissionRate float, commissionAmount float, currency str, status enum, paidAt ts, adminNotes text, createdAt ts, updatedAt ts
- **TechPartnerPayouts** (14): id uuid PK, techPartnerId uuid, userId uuid, planName str, planPrice float, currency str, commissionType enum, commissionValue float, commissionAmount float, status enum, paidAt ts, adminNotes text, createdAt ts, updatedAt ts
- **TechPartners** (15): id uuid PK, userId uuid →Users, name str, email str, code str UQ, phoneNumber str, commissionType enum, commissionValue float, enabled bool, notes text, totalSignups int, totalPayouts float, pendingBalance float, createdAt ts, updatedAt ts
- **Templates** (18): id uuid PK, name str, content text, language str, category str, status str, metaTemplateId str, archetype str, cards jsonb, buttons jsonb, headerType str, headerContent text, headerHandle str, footer str, userId uuid, createdById uuid, createdAt ts, updatedAt ts
- **Tickets** (12): id uuid PK, userId uuid, subject str, category str, priority enum, status enum, messages json, lastReplyAt ts, hasUnreadAdminReply bool, hasUnreadUserReply bool, createdAt ts, updatedAt ts
- **Transactions** (27): id uuid PK, userId uuid, amount float, currency str, planName str, planId uuid, kind str, status str, razorpayOrderId str, razorpayPaymentId str, paymentGateway str, transactionReference str, couponCode str, discountApplied float, userName str, userEmail str, userPhone str, isRead bool, manualPaymentRef str, manualPaymentNote text, paymentScreenshotUrls json, billingInterval str, upgradeCredit float, shortId str UQ, itemRef str, createdAt ts, updatedAt ts
- **UserAddons** (11): id uuid PK, userId uuid →Users, addonId uuid →Addons, status str, config json, stripeSubscriptionId str, currentPeriodStart ts, currentPeriodEnd ts, reminderState str, createdAt ts, updatedAt ts
- **Users** (64): id uuid PK, name str, email str UQ, password str, isAdmin bool, plan str, planId uuid, planStatus str, planExpiry ts, hasUsedTrial bool, parentUserId uuid, teamRole str, teamPermissions json, teamMemberDisabled bool, teamMemberDisabledAt ts, inviteToken str, company str, phone str, jobTitle str, lastLogin ts, purchasedAddons json, aiTokenBalance int, extraTopupMessages int, extraTopupContacts int, extraTopupTeamMembers int, teamMemberTopupExpiry ts, teamPolicy json, referralCode str UQ, referredBy uuid, techPartnerStatus enum, techPartnerBalance float, techPartnerNotes text, techPartnerId uuid, fbAccessToken text, wabaId str, metaPhoneNumberId str, metaDisplayPhoneNumber str, timezone str, metaQualityRating str, metaTier str, metaVerifiedName str, metaNameStatus str, metaConversations24h int, metaConversationsFetchedAt ts, metaAdsToken text, metaPageId str, metaAdAccountId str, metaBusinessId str, vcardPreferences json, storageUsed bigint, mediaStorageUsed bigint, lastExpiryAlertDay int, lastQuotaAlerts json, lastInactiveReminderSent ts, capiConfig jsonb, lastSeenRoadmapAt ts, status str, deletedAt ts, deletionScheduledFor ts, sessionsRevokedAt ts, billingProfile json, consentLog jsonb, createdAt ts, updatedAt ts
- **VcardEnquiries** (12): id int PK, vcardId uuid, userId uuid, type enum, name str, email str, phone str, message text, appointmentDate ts, status enum, createdAt ts, updatedAt ts
- **Vcards** (49): id uuid PK, userId uuid →Users, slug str UQ, themeId str, status enum, name str, designation str, company str, bio text, profileImage str, coverImage str, primaryColor str, fontFamily str, customCss text, email str, phone str, alternatePhone str, whatsappNumber str, website str, location str, seoTitle str, seoDescription text, googleAnalyticsId str, facebookPixelId str, hideBranding bool, password str, socialLinks json, services json, servicesAutoplay bool, products json, testimonials json, businessHours json, heroMedia json, gallery json, galleryStyle str, galleryAutoplay bool, gallerySlidesPerView int, testimonialsAutoplay bool, testimonialsPerView int, contactButtons json, enquiryForm json, booking json, instagramPosts json, instagramDisplayStyle str, instagramSlidesPerView int, instagramAutoplay bool, views int, createdAt ts, updatedAt ts
- **VcardViewLogs** (4): id bigint PK, vcardId uuid →Vcards, userId uuid, viewedAt ts · idx (userId,viewedAt) (vcardId,viewedAt)
- **WaCategories** (14): id uuid PK, storeId uuid, parentId uuid, name str, slug str, image text, description text, metaTitle str, metaDesc text, hidden bool, position int, aliases json, createdAt ts, updatedAt ts · idx (storeId) (parentId)
- **WaOrders** (29): id uuid PK, storeId uuid →WaStores, orderNumber str, customerName str, customerPhone str, customerEmail str, customerCompany str, customerGstin str, customerAddress text, items json, subtotal decimal, originalTotal decimal, discountAmount decimal, couponCode str, currency str, taxAmount decimal, taxRate decimal, taxName str, total decimal, source enum, trackingProvider str, trackingUrl str, status enum, notes text, customerNote text, abandonedReminderSent bool, storeCustomerId uuid, createdAt ts, updatedAt ts
- **WaProducts** (28): id uuid PK, storeId uuid →WaStores, name str, description text, price decimal, compareAtPrice decimal, taxRate decimal, imageUrls json, category str, subCategories json, categoryId uuid, subCategoryIds json, inStock bool, isTrending bool, sku str, trackQuantity bool, stockQuantity int, lowStockThreshold int, options json, variants json, wholesalePrice decimal, minWholesaleQty int, slug str, metaTitle str, metaDescription text, ogImage str, createdAt ts, updatedAt ts
- **WaQuotations** (26): id uuid PK, storeId uuid →WaStores, createdBy uuid, seq int, number str, status str, storeCustomerId uuid, customer json, items json, supplyType str, pricesIncludeTax bool, applyRoundOff bool, currency str, subtotal decimal, discountTotal decimal, taxTotal decimal, taxBreakup json, roundOff decimal, grandTotal decimal, issueDate date, validUntil date, notes text, terms text, createdAt ts, updatedAt ts, deletedAt ts · idx U(storeId,seq) (storeId,status) (storeId,createdAt)
- **WaStoreCoupons** (14): id uuid PK, storeId uuid →WaStores, code str, discountType enum, discountValue decimal, minOrderValue decimal, isActive bool, startsAt ts, usageLimit int, usageLimitPerUser int, timesUsed int, expiresAt ts, createdAt ts, updatedAt ts · idx U(storeId,code)
- **WaStores** (71): id uuid PK, shortId str UQ, userId uuid →Users, slug str UQ, name str, description text, logo str, coverImage str, heroSlides json, shoppableVideos json, shoppableVideosAutoSlide bool, showTrendingNow bool, homepageSections json, featuredCategories json, homepageCollections json, collectionProducts json, whatsappNumber str, phone str, email str, address str, customFooterText str, city str, state str, country str, pincode str, currency str, themeId str, themeCustomizations json, gridColumns json, showCrossSells bool, categories json, categoryImages json, hiddenCategories json, categoryDetails json, subcategories json, categoryAutoplay bool, megaMenu json, mobileBottomMenu json, customPages json, termsConditions text, privacyPolicy text, returnPolicy text, shippingPolicy text, aboutUs text, customDomain str UQ, domainStatus enum, domainVerifiedAt ts, seoConfig json, checkoutMode enum, paymentProvider str, paymentConfig json, checkoutConfig json, taxConfig json, shippingConfig json, inventoryConfig json, invoiceConfig json, quotationConfig json, notificationTemplates json, isActive bool, views int, categoryIdsSyncedAt ts, customerAuthConfig json, topBarConfig json, paginationConfig json, categoryDisplayConfig json, abandonedCartConfig json, lastViewedOrdersAt ts, lastViewedCustomersAt ts, lastViewedAbandonedCartsAt ts, createdAt ts, updatedAt ts
- **WaUsageDailies** (14): id uuid PK, userId uuid, date date, pricingCategory str, pricingType str, country str, volume int, cost decimal, currency str, wabaId str, phoneNumberId str, periodStart ts, createdAt ts, updatedAt ts · idx U(userId,wabaId,phoneNumberId,date,pricingCategory,pricingType,country) (userId,date)
- **WebhookEvents** (11): id uuid PK, source str, eventHash str UQ, routeUserId str, payload jsonb, status enum, attempts int, lastError text, processedAt ts, createdAt ts, updatedAt ts · idx (status) (createdAt)
- **Webhooks** (10): id uuid PK, userId uuid →Users, url str, events json, secret str, isActive bool, lastFailedAt ts, failureCount int, createdAt ts, updatedAt ts

### Anti-patterns found

| Anti-pattern | Evidence |
|---|---|
| Oversized rows | `WaStores` holds identity, theme, menus, legal pages, checkout, tax, shipping and SEO in one row. The public view counter updates that row on every visit (`store.increment('views')`). |
| Same message stored in three tables | A delivered campaign message creates rows in `OutboundMessages`, `MessageLogs` and `ChatMessages`. The rendered text is also kept in `MessageLogs.inboxPayload` and `Conversations.lastMessage`; `inboxPayload` is only cleared on account deletion. |
| Lists inside JSON | `WaOrders.items`, `Tickets.messages` (rewritten in full on each reply), `Contacts.labels`, `RoadmapItems.voters`, `Messages.targetConfig` (holds recipient id lists). |
| Copies that must be kept in step | Label name and colour are copied into every contact and conversation, so a rename rewrites them all ([labels.js:11](server/routes/labels.js:11)). Groups link to contacts by tag **name**. `Users` has both `plan` (name) and `planId`. WhatsApp credentials live in both `Settings` and `Users`. |
| Money as `FLOAT` | 18 columns, including `Transactions.amount`, `discountApplied`, `upgradeCredit`, partner balances and commissions, coupon values, `NfcOrders.amount`. Store orders and invoices correctly use `DECIMAL`. |
| Missing uniqueness | No unique rule on `Conversations (userId, phoneNumber)`, `Contacts (userId, phone)`, `Settings (userId)` or `UserAddons (userId, addonId)`. `WaOrders (storeId, orderNumber)` is unique in production but not in staging, and the code does not declare it, so a new install would not get it. [Prod] |
| Redundant indexes | `(userId)` or `(campaignId)` duplicated by a longer index on `Contacts`, `MediaFiles`, `MessageLogs`, `OutboundMessages`, `QuickReplies`, `AutoTagRules`; `Coupons.code` is unique twice. |
| Misleading names | `Messages` holds **campaigns**. `ContactMessages` is the website contact form, not messages of contacts (this caused a bug, section 4). `userId` and `ownerId` mean the same thing. `blogs` and `Addons.module_key` break the casing convention. |
| Schema drift | Startup runs `sync({ alter: { drop: false } })` ([index.js:1157](server/index.js:1157)). It adds missing tables, columns and indexes, but never applies type, constraint or key changes to existing columns. There are no versioned migrations. |

Dates are stored with proper date types.

### Normalization & referential integrity assessment

Core entities are separated sensibly (accounts, contacts, conversations, messages, stores, products, orders). The gaps are JSON lists, copied values, and ownership: most tenant tables (`Contacts`, `Conversations`, `Messages`, `Templates`, `Transactions`, `Invoices`, `Labels`, `Groups`, `Tickets`, `OutboundMessages`) have `userId`/`ownerId` with **no foreign key**. Deleting accounts therefore relies on a hand-written list of cleanup steps.

## 3. Read/Write Load Estimate (10 users × 30 days)

**Inputs you gave:** 250 inbound messages and 2,500 campaign recipients per user per day, app open 4 hours, one store with 500 visits per user, platform alerts on. **Counting rule:** one SQL statement is one read or one write.

| Feature | Reads/user/day | Writes/user/day | Reads (30d) | Writes (30d) | Hot path / concern |
|---|---|---|---|---|---|
| Campaign send (2,500 recipients; 4R + 7W each) | 10,000 | 17,500 | 3,000,000 | 5,250,000 | Log row is inserted, read back, then updated |
| Campaign delivery reports (sent, delivered, read; 20R + 14W per recipient) | 50,000 | 35,000 | 15,000,000 | 10,500,000 | Largest load. Settings and account re-read for every report |
| Inbound messages (250; 24R + 6W each) | 6,000 | 1,500 | 1,800,000 | 450,000 | Settings read 3 times, plan resolved more than once |
| Manual replies (125; 9R + 5W each) | 1,125 | 625 | 337,500 | 187,500 | Usage counted twice per send |
| Delivery reports for replies (375) | 2,250 | 1,375 | 675,000 | 412,500 | Looks for a campaign log that cannot exist |
| Browser polling (4 hours) | 4,848 | 0 | 1,454,400 | 0 | Four pollers at 30–60 s |
| Unread refresh on each new message | 500 | 0 | 150,000 | 0 | Socket already carries the event |
| Page browsing (assumed 5 rounds of all pages) | ~950 | ~75 | 285,000 | 22,500 | About 1% of the total |
| Storefront visits (500; 8R + 1W each) | 4,000 | 500 | 1,200,000 | 150,000 | Products have no `storeId` index; no caching |
| Store orders (30; about 6R + 3W each) | 180 | 90 | 54,000 | 27,000 | Order number from `COUNT(*)` |
| Background jobs (whole platform) | — | — | 1,234,350 | 86,700 | Runs even with nobody online |

**Total: about 25.2 million reads and 17.1 million writes in 30 days** (about 1.4 million statements a day). [Calc]

**Not in that total:** the abandoned-cart job can add up to **20.1 million reads**. Every 10 minutes it loads *every* unreminded pending order older than an hour, with no age limit, then reads the store once per order ([scheduler.js:515](server/utils/scheduler.js:515)). Orders from stores with reminders off (the default) are never flagged, so they are re-read forever. The upper figure applies if all 30 daily orders per store stay `pending` and unreminded.

### Polling detail [Code]

| Request | Every | Reads | Per open hour |
|---|---|---|---|
| `/api/notifications` | 30 s | 4 | 480 |
| `/api/whatsapp/chat/unread-count` | 30 s | 2 | 240 |
| `/api/wastore/unread-count` | 60 s | 6 (authentication runs twice, [wastore.js:1545](server/routes/wastore.js:1545) and 1691) | 360 |
| `/api/support/tickets/unread-count` | 60 s | 2 | 120 |
| `/api/auth/me` | 15 min | 3 | 12 |

### Background jobs, reads per day [Code interval × count]

| Job | Reads/day |
|---|---|
| Call ringing sweep, every **4 seconds** ([CallService.js:612](server/services/CallService.js:612)) | 21,600 |
| Expiry and quota job, every 10 min (about 94 per run with 10 users) | 13,536 |
| Per-minute jobs (webhook retry, scheduled campaigns, add-on expiry) | 5,760 |
| All others | ~250 |

### Rows created in 30 days [Calc]

`OutboundMessages` 787,500 · `MessageLogs` 750,000 · `ChatMessages` 862,500 · `WaOrders` 9,000. `WebhookEvents` takes about 2.4 million inserts and is pruned after 3 days.

### Assumptions listed

- 125 manual replies a day (half of inbound, the ratio in the question you answered).
- Every outbound message produces three delivery reports, each its own webhook; no failures or retries.
- Inbound messages are text, from existing contacts within 24 hours, with no flow match and no AI bot reply. An active AI bot or flow adds queries.
- Users are owners, not team members; each has a finite message limit that is not reached; no voice calls.
- Quota alert is among the enabled alerts. If only the expiry alert is on, the 10-minute job drops by about 11,500 reads a day.
- Developer API, meta ads, vCard, forms and NFC traffic are only covered by the page-browsing line.

## 4. Efficiency & Effectiveness

### Missing indexes on busy paths [Code]

| Query | What happens |
|---|---|
| `Conversations` by `(phoneNumber, userId)`: every campaign send, delivery and inbound message | Only `(userId)` is indexed, so all of that owner's conversations are examined. At 10,000 conversations, 1.5 million campaign lookups examine about 15 billion rows (illustration). |
| `Settings` by `userId` (85 call sites), `metaPhoneNumberId` (every webhook) | No index |
| `WaOrders` by `storeId`, `status` (polled every minute) | No index at all |
| `WaProducts` by `storeId`, `slug` (public storefront) | No index |
| `WaStores`, `Vcards`, `Flows`, `Templates` by `userId` | No index |
| `ContactFlowStates` by `contactId` (every inbound message) | No index |
| `Users` by cleaned display number (`regexp_replace`, before sends) | Scans all users; an ordinary index cannot help ([apiNumberGuard.js](server/utils/apiNumberGuard.js)) |
| `ChatMessages` history ordered by `timestamp` | Index covers `conversationId` only, so results are sorted each time |
| Contact label filter | JSON cast to text and searched with `LIKE` |
| Contact search | `ILIKE '%…%'` on three columns |

Small tables may not be slow today. These costs grow with row count.

### Over-fetching and unbounded results [Code]

- Authentication loads the full 64-column `Users` row on every request, twice for team members.
- The 60-second store poll loads complete `WaStores` rows (71 columns, 30 JSON) to use the id and three timestamps.
- Each inbound message reads the full `Settings` row, with all its JSON, three times.
- Campaign list defaults to **1,000** campaigns, each with its template and `targetConfig` recipient list ([messages.js:317](server/routes/messages.js:317)).
- 191 of 241 list queries have no `limit`; 136 select every column. Many are naturally small.
- Adding **one** contact loads every phone number the account owns to check duplicates ([contacts.js:530](server/routes/contacts.js:530)).
- Inbox loads 300 conversations at once, and up to 1,000 messages for a chat.

### N+1 and write amplification [Code]

- 200 database calls sit inside a loop or array callback (not all are problems).
- Quota job: about 9 queries per active user, every 10 minutes.
- Abandoned-cart job: one store read per pending order (section 3).
- Campaign send: `MessageLogs` is inserted, selected, then updated, where one insert would do.

### Concurrency and locking

- The pool is 10 connections. Webhook events are processed with no concurrency limit, so a campaign's delivery reports can queue for connections. [Risk, not measured]
- Database errors while applying a delivery status are caught and logged only, and the event is still marked done, so that update is lost ([webhook.js:424](server/routes/webhook.js:424)). [Code]
- Order creation uses a `SERIALIZABLE` transaction around a `COUNT(*)` on `WaOrders` (unindexed in the code and in staging; production has a unique index that starts with `storeId`), with no retry ([wastore.js:524](server/routes/wastore.js:524)). Simultaneous orders can fail. [Risk, from PostgreSQL behaviour]
- Count-based order numbers can repeat after an order is deleted.

### Storage efficiency

Three permanent rows per delivered campaign message (section 2). Delivery logs are pruned only if `LOG_RETENTION_PRUNE_MESSAGELOGS=true`; `OutboundMessages` and `ChatMessages` are never pruned. Production tables total about 103 MB; the largest are `ChatMessages` (59 MB), `MessageLogs` (19 MB) and `OutboundMessages` (10 MB). [Prod]

### Data-integrity risks

| Risk | Detail |
|---|---|
| Store delete loses products | Critical issue 1 |
| Flows that have run cannot be deleted | `FlowExecutionLogs.flowId` and `ContactFlowStates.flowId` block the delete; the route does not clear them. Logs are kept 180 days. Production has these keys, 3 flows and 75 log rows. [Prod] |
| Contacts paused in a flow cannot be deleted | `ContactFlowStates.contactId` blocks it; one such contact fails a whole bulk delete. Production has the key but no paused contacts at the time of the export. [Prod] |
| Account deletion leaves data behind | [AccountDeletion.js:46](server/services/AccountDeletion.js:46) deletes from `ContactMessages` by `contactId`, a column that table does not have. The error is swallowed and the `ContactFlowStates` cleanup after it never runs, so flows and contacts can survive. `StoreCustomers` and `WaQuotations` are never deleted, which also blocks removing the store. This is a privacy problem. [Code] [Prod] |
| Duplicate conversations and contacts | No unique rule; find-then-create can race |
| Orphan rows | 57 reference columns have no foreign key |
| Duplicate indexes in production | No piled-up unique constraints from the old `sync({ alter: true })`. `ChatMessages.messageId` and `MessageLogs.messageId` are each indexed twice, and `Coupons.code` too. [Prod] |

### Found while tracing (not a database design issue)

- `if (contact.isNewRecord)` is never true after `Contact.create`, so the click-to-WhatsApp welcome template and first-message auto-tags never run ([webhook.js:1095](server/routes/webhook.js:1095)).
- Abandoned-cart reminders run only when a CRM account is linked and a platform alert is on, because the job returns early otherwise ([scheduler.js:255](server/utils/scheduler.js:255)).

### What is already done well

The `OutboundMessages` ledger has useful indexes, the allowance increment is atomic, webhooks are stored and de-duplicated before processing, chat history is paged, tag counts are computed in the database, system configuration is cached and old logs are pruned.

## 5. Scoring Breakdown

| Criterion | Score/100 | Rationale |
|---|---|---|
| Normalization | 55 | Entities are separated; JSON lists, copied labels and triple message storage pull it down |
| Referential integrity | 35 | 57 references unprotected; existing keys have delete rules the code does not respect |
| Indexing | 40 | Newer tables are indexed well; 30 tables, including busy ones, have nothing |
| Query patterns | 30 | Count on every send, long per-message chains, whole-row reads, polling, loops |
| Naming & conventions | 60 | Mostly consistent; a few names mislead badly |
| Scalability | 30 | Cost per message grows with history; in-memory jobs and caches assume one server process |
| **Aggregate** | **42** | Plain average. Structure (48) is the average of normalization, integrity, indexing and naming; usage (30) of query patterns and scalability |

## 6. Proposed Target Structure (Conceptual Only)

### Entities & relationships

```
Account (Users)
 ├─1:1─ ProfileAndSecurity
 ├─1:1─ WhatsAppConnection        one place for tokens and numbers (unique per account)
 ├─1:1─ Subscription ──N:1── Plan
 ├─1:N─ Contact ──N:M── Tag/Group      (join table, by id)
 │          └──N:M── Label             (join table, by id)
 ├─1:N─ Conversation ──1:N── ChatMessage
 │          └──N:1── Contact
 ├─1:N─ Campaign (today "Messages") ──1:N── CampaignRecipient ──1:1── OutboundMessage
 ├─1:1─ UsageCounter (per month)
 └─1:N─ Store
          ├─1:1─ StoreAppearance / StorePolicies / StoreCheckoutSettings
          ├─1:N─ Product
          ├─1:N─ StoreCustomer
          └─1:N─ Order ──1:N── OrderItem
Ticket ──1:N── TicketMessage
```

### Suggested foreign keys and delete rules

- Add a key on every `userId`/`ownerId`, after finding and removing orphans.
- Cascade for pure children (flow states, products, categories, coupons).
- Keep and detach (`SET NULL`) or soft-delete for records with legal or billing value (orders, invoices, delivery logs).
- Delete a store or account inside one transaction.

### Suggested indexes

| Table | Index |
|---|---|
| Conversations | unique `(userId, phoneNumber)` for live rows; `(userId, lastMessageAt)`; unread rows by `userId` |
| ChatMessages | `(conversationId, timestamp)` replacing `(conversationId)` |
| Settings | unique `(userId)`; `(metaPhoneNumberId)`; `(metaBusinessAccountId)` |
| Contacts | unique `(userId, phone)` after removing duplicates; text-search and tag indexes |
| WaOrders | `(storeId, status, createdAt)`; `(storeCustomerId)` |
| WaProducts | `(storeId, createdAt)`; `(storeId, slug)` |
| WaStores, Vcards, Flows | `(userId)` |
| Templates | `(userId, name)`; `(userId, metaTemplateId)` |
| ContactFlowStates | `(contactId)`; `(flowId)` |
| Users | `(parentUserId)`; `(planStatus, planExpiry)`; stored cleaned phone number |
| Messages | `(userId, createdAt)`; `(status, scheduledFor)` |
| Transactions | `(userId, status)`; `(transactionReference)` |
| UserAddons | unique `(userId, addonId)`; `(status, currentPeriodEnd)` |

Also drop the redundant indexes listed in section 2.

### Conceptual query rewrites

| Today | Instead |
|---|---|
| Count the ledger on each usage check | Create the month's row only when it is missing, then increment and read it |
| Read a row, then save it | One conditional update that returns the row |
| Find, then create | Insert-or-update on a unique key |
| Read settings, account, plan, rules, flows per message | Cache per account, cleared on change |
| One write per recipient | Batch per chunk of 100 |
| Poll four counters | Push changes over the socket; fetch once on connect |
| Quota counts per user | One grouped query per table, hourly |
| Sweep calls every 4 s | Start a timer when a call rings |
| Load all pending carts | Filter by store settings and an age window in SQL |
| Select every column | Name the needed columns |

## 7. Before vs After Comparison

"After" figures are design estimates from the same inputs, not measurements.

| Dimension | Current | After Optimization | Expected Delta |
|---|---|---|---|
| Reads (30d) | 25.2 million | ~3.5 million | **about −86%** |
| Writes (30d) | 17.1 million | ~12.3 million | **about −28%** |
| Rows counted by usage checks (30d) | ~35 billion | under 1 million | **over −99.9%** |
| Abandoned-cart reads (worst case) | +20.1 million | small | about −99% |
| Query patterns | Scans, read-then-write, polling, loops | Index lookups, upserts, push, batches | Cost per message stays flat as history grows |
| Data-integrity risk | High: partial deletes, leftover data, duplicates | Low: keys, unique rules, transactions | Known failure cases closed |
| Storage footprint | ~2.4 million message rows per 30 days | ~1.65 million | about −31% of rows |
| Maintainability | No migrations, hand-written cleanup, misleading names | Versioned migrations, database-enforced cleanup | Schema becomes reproducible |

## 8. Key Steps Summary

- Loaded all models offline to extract tables, columns, keys and indexes.
- Generated the foreign-key delete rules from the models.
- Parsed 179 server files: 1,010 read and 302 write call sites on models, plus 359 instance writes and 62 raw queries; no parse failures.
- Compared query filters with declared indexes.
- Read by hand: authentication, polling, webhooks, send gateway, campaign processor, background jobs, deletion paths.
- Took usage volumes from your answers and multiplied them by the per-action counts.

## 9. Assumptions & Limitations

- No timings were measured. Database evidence is a one-time export of structure and statistics.
- The statistics have no recorded start date, and `pg_stat_statements` is not enabled, so scans cannot be tied to particular queries or a time period.
- Load totals in sections 3 and 7 describe the usage you gave, which is far above current production volume.
- Per-action counts come from reading the main success path; error and branch paths are not all counted.
- The parser records call sites, not how often they run.
- Mobile app requests and server-side page rendering of storefronts are not counted.
- Scores are judgement, based on the evidence listed.

### Production check (export of 8 December 2026)

**Which code production runs.** The production database has 66 tables and lacks `WebhookEvents` and three `Users` columns that `staging` adds, which matches `master`. The store delete, account deletion, monthly recount, 4-second call sweep and abandoned-cart job are in `master` too. The webhook finding at `webhook.js:424` was read on `staging` only.

**Structure.** All 34 foreign keys and their delete rules are identical in production and staging. In production 27 foreign-key columns have no index and 29 tables have none beyond the primary key (staging: 28 and 30).

**Full table scans in production** (counters since an unknown date):

| Table | Rows now | Full scans | Average rows read per scan |
|---|---|---|---|
| MessageLogs | 14,023 | 82,886 | 4,581 |
| Contacts | 9,185 | 47,405 | 6,927 |
| ChatMessages | 18,302 | 33,062 | 7,734 |
| Conversations | 6,510 | 57,342 | 2,747 |

These four account for about 1.1 billion rows read. Small tables such as `Users` (20 rows) are also scanned very often, which is normal at that size but shows how often they are queried.

**Other results**
- The call sweep has used the `Calls.status` index 494,716 times for a table of 4 rows, which at one query every 4 seconds is about 23 days of running (estimate).
- 28 orders are pending and unreminded. The abandoned-cart job therefore costs about 125,000 reads in 30 days, not the 20.1 million worst case. [Calc]
- Indexes with no recorded use include `conversations_updated_at` (480 kB). Do not drop any until statistics cover a known period.
- Enabling `pg_stat_statements` would show which queries cause the scans.
