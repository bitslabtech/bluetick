# Database optimisation and restructuring plan

Read-only analysis of the `staging` working tree (including uncommitted changes) on 11 December 2026. No code, schema or data was changed. This plan builds on [DATABASE_AUDIT.md](DATABASE_AUDIT.md) and replaces its sections 6 and 7 as the working plan.

**Labels**
- **[Code]** seen in the code. Everything in sections 2 to 6 is [Code] unless marked otherwise.
- **[Prod]** seen in the production export of 8 December 2026 (structure and statistics, no rows).
- **[Calc]** arithmetic on the usage figures you gave: 10 users, 250 inbound and 2,500 campaign messages per user per day, app open 4 hours a day, one store with 500 visits a day.
- **[Est]** judgement.

**Your decisions behind this plan**
- One API process for now, possibly more later. Caches sit behind one switch: in memory now, Redis when you run more than one process.
- Redis already runs in production.
- A short planned maintenance window is acceptable.
- Schema changes move from start-up auto-sync to versioned migration files.

---

## 1. Summary

**What is wrong, in five lines**
1. **Every request loads the whole account row.** The login check reads all 65 user columns (twice for team members), and five background timers (every 30 to 60 seconds) keep calling the server while any tab is open, even when it is hidden.
2. **Each message sets off long chains of repeated reads.** One inbound message runs 25 to 40 statements, reading the same settings row up to four times. Every send recounts the month's messages, and the queries the senders depend on have no index.
3. **Screens load far more than they show.** Every storefront page loads every product. The inbox side panel loads up to 5,000 messages to show one number. Lists come back with every column and no paging, and many totals are added up in code instead of in the database.
4. **Data sits in the wrong shape.** Some rows hold many unrelated things: the store row has 71 columns, the user row 65. Growing lists are kept inside JSON (ticket threads, votes, labels). The same message is stored three times, and WhatsApp credentials are kept in two tables.
5. **Background jobs work when nothing has changed.** The call sweep runs every 4 seconds. Abandoned carts are re-read forever. The quota job runs 8 counts per user every 10 minutes, and add-on expiry loads 100 KB configs every minute.

**Expected result** [Calc, from the audit, still valid]: reads fall by about 86% and writes by about 28% for the same usage. Storefront product rows per page drop from the whole catalogue to at most 24. Section 12 has the detail.

**Recommended order:** safety net → bug fixes → indexes → query fixes → API and screen fixes → table splits → scale-out (section 9).

**How much the app changes** [Est]: phases 1 to 4 change no table shapes and few screens. The table splits in phase 5 are mostly server work if API responses keep their current shape (section 10).

**Risk** [Est]: low for phases 0 to 3, medium for phase 4, medium-high for the table splits. Production is small today (about 103 MB [Prod]), so every data move takes seconds. **Restructuring before launch is much safer than after** (section 11).

---

## 2. Findings by menu

Each row: what the screen does → when it calls the server → what the database does → what the screen actually uses → the fix. "Auth" means the per-request login check in section 3.1.

### 2.1 Dashboard (`client/src/pages/Dashboard.jsx`)

| Action | Call and timing | Database work | Uses | Fix |
|---|---|---|---|---|
| Open, change date range | `GET /api/dashboard/stats` on mount and every range change (`Dashboard.jsx:279`) | About 15 to 20 statements (`server/routes/dashboard.js:38`): `Contact.count` and `Template.count`, full User again, plan, full Settings, flow or add-on check, two scans of OutboundMessages (summary and hourly), monthly count (`ensureRow` COUNT, section 3.4), last 5 campaigns with full Template and the `targetConfig` recipient list | About 25 numbers; `hourlyDistribution` is never used | Return only the KPIs. Fold summary and hourly into one scan. Select only list columns for recent campaigns. Use the auth row instead of reloading the user. |
| Auto status sync | `GET /api/whatsapp/status`, then stats again, when the last sync is over 24 hours old | Users, Settings, Meta calls, `user.save` (a write on a GET) | — | Run the sync in the background; don't reload stats. |
| Chart | `GET /api/dashboard/chart` on mount and range change (`dashboard.js:182`) | Grouped SQL on OutboundMessages | — | Fine. |
| Usage breakdown modal | `GET /api/billing/usage-breakdown` (`server/routes/billing.js:677`) | Month's campaigns, MessageLogs grouped, and two separate `ChatMessages JOIN Conversations` scans with no `createdAt` index. It reads the stale `deliveredCount`/`failedCount` (bug 5.12). | Totals | Read from the OutboundMessages ledger; one query with `FILTER`. |
| Store tab | `GET /api/wastore` (all stores, all 71 columns), then analytics, orders and abandoned carts | Analytics loads up to 5,000 full orders and adds them up in code (`server/routes/wastore.js:3462`) | Totals and charts | SQL totals (`GROUP BY`); the store's id and name only. |

### 2.2 WhatsApp › Live Chat (`client/src/pages/WhatsAppInbox.jsx`)

| Action | Call and timing | Database work | Fix |
|---|---|---|---|
| Open | Conversations list **twice** (on mount and again from the search debounce, `WhatsAppInbox.jsx:510`), quick replies, groups, and the whole `GET /api/dashboard/stats` **just to read two flags** (`:229`) | Stats as in 2.1 | A small flags endpoint, or put the flags on `/auth/me`. Skip the debounce run on mount. |
| Conversation list | Every search or filter change after 500 ms; after **every send** (`:922`, `:1011`, `:771`); on a socket message from an unknown chat | `server/routes/chat.js:58`: up to 300 rows, every column (notes, label JSON, last message text), `ILIKE '%…%'` search, then Contacts and ContactFlowStates (no index) just to work out "in a flow" | Update the list locally from the socket event or the send reply; page with a cursor; choose columns; work out "in a flow" with one join. |
| Open a chat | Messages (last 30 days, up to 100), contact details, mark read | `services/chatHistory.js` without an index on `(conversationId, timestamp)` | Add the index. |
| Contact side panel (`client/src/components/ContactInfoPanel.jsx`) | **Loads up to 5,000 full messages to show the count** (`:74`); contact details again (already loaded by the header); labels twice | `chatHistory.js:28` (no paging, up to 5,000 rows) | Return a count, or reuse the loaded messages. Load the contact once. |
| Label toggle | `PATCH labels` and `PUT /api/contacts/:id`: two writes, each read-then-save | Label JSON copied into both Conversation and Contact | Link table (section 8). |
| Manage labels | Rename or delete a label (`server/routes/labels.js:11`) | Walks every contact and conversation in batches, then **updates them one at a time** | A single UPDATE per table now; a link table later. |
| Send text or media | — | About 15 statements (`chat.js:311`): plan limit checked **twice**, monthly COUNT, conversation, settings, **a full scan of Users with `regexp_replace`** on every send (`server/utils/apiNumberGuard.js`), OutboundMessages create and update, ChatMessage create, conversation save | Check the limit once; store a normalised number with an index; batch writes. |
| Template send | Same, plus template lookup; copies the template into `ChatMessage.templateData` | — | Keep a reference plus the variables. |
| Template picker | `GET /api/templates` (all, every column) plus `GET /api/billing` (about 8 queries) **for one number** | — | Small endpoints. |
| Assign | `GET /api/team/for-assign` (`server/routes/team.js:449`); `parentUserId` has no index | — | Add the index. |
| Bot toggle | `chat.js:809` deletes ContactFlowStates by `userId, contactWaId`, **columns that don't exist** (bug 5.5) | — | Fix. |
| Delete chat | One UPDATE that blanks every message of the chat, plus a soft delete | — | Fine for now. |
| AI draft and AI enhance | Uncached system config, full User, last 15 messages, token decrement, log | — | Cached config. |

### 2.3 WhatsApp › Voice Calls (`client/src/pages/Calls.jsx`)

| Action | Database work | Fix |
|---|---|---|
| Every calls request | `requireVoice` runs the add-on check (3 to 5 queries) on every route (`server/routes/calls.js:31`) | Cache entitlement per account for 60 seconds. |
| Status | Full Settings, User, up to 2 templates, add-on check, possible reconcile (`server/services/CallService.js:48`) | Choose columns; cache. |
| History | `Call.findAll` with all columns, **including the large SDP offer text** (`calls.js:190`) | Leave out `sdpOffer`. |
| Background sweep | **Every 4 seconds**, all ringing calls with every column, plus a full Settings row per call (`CallService.js:591`, `:612`): about 21,600 queries a day even with no calls [Calc]. Production shows 494,716 index uses on a 4-row table [Prod]. | Start a timer when a call starts ringing, or sweep only while calls are ringing. |
| Incoming call | `Conversation.create` with a `status` column that doesn't exist (`CallService.js:449`); device tokens read twice | Fix; read once. |
| Hourly reconcile | `Settings.findAll` for every connected account, all columns and secrets (`CallService.js:122`) | Choose columns; filter in SQL. |

### 2.4 WhatsApp › Bulk Broadcast (`client/src/pages/Campaigns.jsx`, `client/src/components/CampaignStep*.jsx`)

| Action | Database work | Fix |
|---|---|---|
| Open | Whole stats endpoint for one flag | Flags endpoint. |
| Step 1 | Settings (reads `metaQualityRating`, which lives on Users, so it is probably always blank), audience summary, billing; pasted numbers are added **one request at a time** (`CampaignStep1.jsx:196`) | Send pasted numbers through import. |
| Step 2 | `POST /api/templates/sync` (Meta sync with per-row writes), then templates and billing | Sync on demand, not on every visit. |
| Step 3 | Audience summary again on every recipient change (`server/routes/contacts.js:175`: 3 counts, an unnest over all contacts, groups); field coverage on every change | Cache for the length of the wizard. |
| Send (`server/routes/messages.js:20`) | Group targets load **every contact** and filter in code (`:43`); the campaign row stores every contact id in `targetConfig` | Filter in SQL (`tags && ARRAY[...]`); a recipients table (section 8). |
| Processing (`server/utils/campaignProcessor.js`) | **About 11 statements per recipient:** Users regex scan, monthly COUNT that grows with each send (quadratic over a campaign), OutboundMessages create and update, MessageLogs create, Contact update, conversation find (no index) and save, then **reads back the log it just created to update it** (`:567`) | Count once; one insert carrying everything; batch per 100 recipients. |

### 2.5 WhatsApp › Broadcast History (`CampaignList.jsx`, `CampaignDetails.jsx`)

| Action | Database work | Fix |
|---|---|---|
| List | **Up to 1,000 campaigns** with full template and recipient lists, plus an unused COUNT (`server/routes/messages.js:313`). Reloads every 15 seconds while one is sending, otherwise every 120 seconds; can load twice on open. | Page it, choose columns, drop the count, rely on `/stats` and socket updates. |
| Details | Campaign, up to 1,000 logs **with the full rendered message in each** (`inboxPayload`), contacts, and **every** delivered, read or failed event row for the chart (`messages.js:233`) | Choose log columns; do the chart buckets in SQL. |
| Live updates | `/:id/live` every 10 seconds while sending (`messages.js:169`): logs again without choosing columns | Choose columns. |

### 2.6 WhatsApp › Contacts (`client/src/pages/Contacts.jsx`)

| Action | Database work | Fix |
|---|---|---|
| Any page, search or filter change | Reloads contacts **and** groups, labels and billing (`Contacts.jsx:429`); loads twice on open | Load groups, labels and billing once. |
| List (`server/routes/contacts.js:321`) | `ILIKE '%…%'` on three columns; label filter casts JSON to text and uses `LIKE`; COUNT on every page | Trigram index or prefix search; label link table. |
| Add one contact | **Loads every phone number the account owns** (`contacts.js:530`) | One indexed lookup on the phone variants. |
| Import preview | `GET /existing-phones` returns every phone (`contacts.js:147`) | Check duplicates on the server during import. |
| Bulk tag | Loads full rows, then updates **one at a time** (`contacts.js:678`) | One UPDATE with `array_cat`. |
| Stat cards | Count only the current 50-row page (bug 5.15) | Server totals. |
| Groups | Rename doesn't update contacts (`server/routes/groups.js:73`); every groups GET recounts tags across all contacts | Group link table by id. |

### 2.7 WhatsApp › Templates (`client/src/pages/Templates.jsx`)

| Action | Database work | Fix |
|---|---|---|
| Open | **Meta sync on every visit** (`server/routes/templates.js:927`): full Settings, one lookup per template, then a save each; the Meta fetch has `limit=100` with **no paging**, and templates not returned are deleted (bug 5.4). Then templates, billing (8 queries for one number) and settings (for 3 flags). Call status for 2 ids. An extra socket. | Sync on demand or at most every few minutes, with paging; bulk upsert; small flags endpoint. |
| Create, edit, delete | About 8 statements; settings re-read on each open; all 3 lists reloaded afterwards | Reload templates only. |
| Uploads | Full Settings row to read one token (`templates.js:215`, `:279`, `:377`, `:422`) | Read the token from the WhatsApp account (cached). |
| AI | Uncached config; balance read before the decrement, so the reported balance is stale | Cached config; `UPDATE … RETURNING`. |
| `GET /api/templates/system` | Any signed-in user can call it; the Settings page calls it for everyone | Admin only. |

### 2.8 WhatsApp › WhatsApp Settings and Settings › WhatsApp Gateway

| Action | Database work | Fix |
|---|---|---|
| Open | Full Settings (9 JSON columns and secrets) for 2 fields | Small endpoint. |
| Gateway tab | **`GET /api/whatsapp/status` runs on every keystroke in the token and WABA fields** (`client/src/pages/Settings.jsx:197`): full User, Settings, Meta calls, `user.save` | Run it on tab open and after saving only. |
| Save | Rewrites every JSON column; calls Meta's profile and subscription endpoints on every save; number-owner check on unindexed columns | Save only the changed section. |
| Profile sync | A GET that writes (`server/routes/settings.js:633`), also fired automatically when the picture fails to load | Make it a POST; don't trigger it from image errors. |
| Connect, disconnect, repair (`server/routes/whatsappAuth.js`) | Writes credentials to **both** Users and Settings | One WhatsApp account table (section 8). |
| Account alert dismiss (new, uncommitted) | Full User read and save to clear one JSON column (`whatsappAuth.js:681`) | Single UPDATE. |
| Quality insights | The same rows read twice | Read once. |

### 2.9 WhatsApp › Team (`client/src/pages/Team.jsx`)

| Action | Database work | Fix |
|---|---|---|
| Open | The effect depends on the whole user object, so **every `/auth/me` refresh** re-runs `/auth/me`, the team list, the store items list and a new socket | Depend on `user.id`; drop the extra `/me`. |
| List (`server/routes/team.js:61`) | `parentUserId OR id`; no index | Index `parentUserId`. |
| Member stats (`team.js:226`) | Counts on `createdById` (no index); last 10 campaigns with full template | Index; choose columns. |
| Permissions or status | Full user read and save | Single UPDATE. |

### 2.10 WhatsApp › Usage & Spend (`client/src/pages/WhatsAppUsage.jsx`)

| Action | Database work | Fix |
|---|---|---|
| Open, change range | `server/utils/waUsage.js:275`: credentials, in-memory freshness check, then on a miss a Meta sync that deletes and re-inserts the range; two overlapping `WaUsageDaily` reads; uncached rate card | Merge the two reads; cached config. |
| By-feature counts | `COALESCE(deliveredAt, createdAt)` defeats the index | Filter on `createdAt` with a margin, or add an expression index. |

### 2.11 Growth Hub › Ads Command Center (`client/src/pages/GrowthHub/GrowthHub.jsx`, `MetaAdsManager/*`)

| Action | Database work | Fix |
|---|---|---|
| Open | CTWA status (full User, maybe Settings, Meta); ad campaigns with **every column, including ad images stored as base64 text** (`server/routes/meta-ads.js:41`, written at `:388`); dashboard grouping over all leads, re-run on every date change though it doesn't use the date | Store images in file storage; choose columns; separate the date-free part. |
| Sync insights, Reports › Ads | **One UPDATE per campaign on every view**, plus two full reads (`meta-ads.js:410`) | Cache insights for a set time; bulk write only when stale. |
| Campaign details | Writes all-time numbers over the 30-day cache on every open | Keep date ranges separate. |
| Wizard | Full User on every location or interest keystroke (300 ms debounce); full flows and all templates on step 3 | Read the token from a small connection row; small lists. |
| Leads | COUNT plus `ILIKE`; the `window_status` filter is ignored by the server | Trigram index; implement or remove the filter. |
| Campaigns tab | New socket on every open | Reuse the app socket. |

### 2.12 Growth Hub › CTWA Connect (`client/src/pages/CTWAAnalytics.jsx`)

CTWA status is called **twice** on load, and the CAPI config reads the whole user row for one JSON column: 4 full user reads per open. Fix: one status call; a separate Meta-ads connection table (section 8).

### 2.13 Digital veCard (`client/src/pages/VcardManager/*`, `server/routes/vcards.js`, `nfc.js`)

| Action | Database work | Fix |
|---|---|---|
| Layout (every page) | Enquiries loaded just to count unread | Counts endpoint. |
| Dashboard | vCards with all columns, enquiries **again**, NFC cards to count them; analytics fetches one row per view and counts in code (`vcards.js:277`) | `GROUP BY` day in SQL; counts endpoint. |
| Enquiries and bookings | Both load all of both types, no limit, and filter in the browser (`vcards.js:332`) | Filter by type and page on the server. |
| Preferences | Full user read; whole JSON rewritten | Own table, or a single UPDATE. |
| **Public vCard view** (`vcards.js:67`) | **6 statements per view, no caching:** vCard with owner, **every plan** (section 3.6), view counter UPDATE, view-log INSERT, the admin's full user row and full Settings row **to read the app name** | Cache the app name and plan; count views from the log (or batch the counter); choose columns. |
| NFC tap (`server/routes/publicNfc.js:11`) | Loads the whole vCard to read its slug, then redirects to `/vcard/<slug>` while the page route is `/vecards/:slug` (bug 5.16) | Choose the slug only; fix the path. |

### 2.14 Online Store: owner pages (`client/src/pages/WaStoreManager/*`)

| Page | Database work | Fix |
|---|---|---|
| Every page | Sidebar **and** store layout both poll unread counts every 60 seconds (`client/src/components/Sidebar.jsx:282`, `WaStoreLayout.jsx:130`): login check twice, every store with all columns, 3 counts per store with no index (`wastore.js:1691`) | One grouped count with chosen columns; socket push; one poller. |
| 26 routes | **The login check runs twice**: once for the whole router (`wastore.js:1545`) and again on the route | Remove the per-route `auth`. |
| Ownership check | Loads the full 71-column store row to confirm one id | `attributes: ['id']`. |
| About 11 pages (basic details, products, categories, notifications, SEO, themes, policies, mobile menu, videos, settings, store tab) | `GET /api/wastore` for **all stores, all columns**, to find the one the layout already has | Use the layout's store. |
| Products (`wastore.js:2747`) | All products, all columns, no paging; **everything reloaded after each save, delete, bulk action or import**; the trending toggle sends the whole product | Server paging; patch the list locally; small PATCH. |
| Product create, update, delete (`:2765`, `:2833`, `:2908`) | Slug check in a loop (no `(storeId, slug)` index); **category re-sync after every save** (transaction, store lock, reads all products) | Sync only when categories change. |
| Inventory "Save all" | One PUT per product in parallel, each locking the same store row; **resets each product's subcategories** (`wastore.js:2855`, bug 5.3) | Bulk inventory endpoint; fix the reset. |
| Import (`:2644`) | One slug query per row | Load the slug set once. |
| Categories (`server/services/storeCategoryEdits.js:361`) | Loads all products to count them; reorder and delete update **one row per position** | Grouped count; one `CASE` update. |
| Orders (`wastore.js:3111`) | Up to 200 orders with all columns, the store again, and a **write of "last viewed"** through the full store update, repeated on **every status-filter click**; stats and search done in the browser | Count and search on the server; a small last-viewed endpoint, once per visit. |
| Order actions | Bulk status saves and notifies one order at a time, each reading the full User (`wastore.js:3167`) | One UPDATE; read owner and credentials once. |
| Customers (`wastore.js:1878`) | Page of 25 plus 2 extra counts; a last-viewed write | Drop the duplicate count. |
| Analytics (`wastore.js:3435`) | Up to 5,000 full orders added up in code (`:3462`) | SQL totals. |
| POS (`wastore.js:1168`) | Order number from `COUNT(*)`; one read and save per item with no transaction | Store counter; one transaction. |
| Abandoned cart, coupons, SEO | Several counts; templates; readiness check reads the store twice and 500 products | Choose columns; cache. |
| Quotations (`server/routes/wastoreQuotations.js`) | **An UPDATE (expire overdue) on every list and detail read** (`:225`) | Run expiry on a timer or with a date filter. |
| Visual editor | `/public/:slug` (all products) 3 to 4 times; each preview frame also runs the server page query; save sends the whole store (triggers a sync) | Load products once; send changed fields only. |
| Delete store (`wastore.js:2308`) | Deletes products, then the store fails on orders, customers, coupons and quotations (bug 5.1) | Transaction with a clear rule. |

### 2.15 Online Store: public storefront

**Every storefront page loads the whole store and every product, every column, with caching turned off.**
- `GET /api/wastore/public/:slug` (`wastore.js:242`) sends `no-store`, and pages add `?t=<time>`.
- Each call runs about 7 statements: the full store row, the owner, **every plan**, products with a COUNT and **no limit**, trending, categories.
- `WaProducts` has no `storeId` index, so the database reads **every store's products** each time. Production shows 28,747 full scans of `WaProducts` [Prod].

| Page | Shows | Loads |
|---|---|---|
| Home (`client/src/pages/PublicWaStore.jsx:481`) | Trending (8), collections (8 each), a paged grid | Everything, **and again after 1.5 s** when the server already embedded data (`:523`) |
| Product (`PublicWaProduct.jsx:222`) | 1 product and suggestions | Everything, then finds the product in the browser |
| Category, categories | One category | Everything, filtered in the browser |
| Policy pages (`PublicWaStorePage.jsx:136`) | Text | Everything, then **throws the products away** |
| Order success, login and account pages (`client/src/App.jsx:239`) | Header | Everything |
| Header search (`client/src/components/WaStoreHeader.jsx:87`) | Results | Searches the full list in the browser (the reason every page loads it) |
| Custom domain (`App.jsx:279`, `wastore.js:368`) | — | Everything, **to read only the slug**, then the page loads everything again |

**Other public paths**
- **Custom-domain first visit:** 3 full store reads, 3 product queries (2 unbounded), 2 reads of every plan, plus the view counter.
- **View counter** (`wastore.js:354`): rewrites the 71-column store row.
- **Placing an order** (`wastore.js:441`):
  - Order number from a COUNT of all the store's orders inside a SERIALIZABLE transaction (`:524`). Concurrent orders can fail.
  - Each product is locked, then read again.
  - The coupon is read twice, and credentials up to three times.
- **Customer order history** (`server/routes/storeCustomerAuth.js:709`): no limit, no index.
- **SEO and feeds** (`public-seo`, sitemap, `llms.txt`, product feed): full rows, one query set per store, and a product lookup by `cast(id as text) LIKE` that can't use an index (`server/utils/storeSeoMeta.js:80`).

**Target storefront API** (section 7.3) [Est]:
- a cached store-header endpoint;
- a paged product list with only card columns;
- one product by slug;
- one category;
- server-side search;
- homepage sections that return only what they show;
- a custom-domain lookup that returns only the slug.

### 2.16 Media Manager (`client/src/pages/MediaGallery.jsx`, `server/routes/media.js`)

| Action | Database work | Fix |
|---|---|---|
| Open, tab, search | Usage (every plan read plus 2 separate SUMs) and the list (COUNT plus SELECT with `ILIKE` on URLs) | One SUM with `FILTER`; a stored media type. |
| Upload (up to 30 at once) | Per file: quota (user plus plan), 2 counter increments, insert, then read back to set the type | Set the type on insert. |
| **Delete one file** | `getFileUsages` loads **every store, product and vCard of the account with all columns** (`media.js:220`), then delete runs the **same full load again** to clean up | One query for all URLs; run it once per batch. |
| Bulk delete of N files | 3N full loads from the client checks plus 3N on the server | Same. |
| Quota | Upload uses a counter that never goes down; the bar uses the real SUM (bug 5.13) | Use one source. |

### 2.17 Automation › FlowBot Builder and the flow engine

| Action | Database work | Fix |
|---|---|---|
| List (`server/routes/flows.js:251`) | Every flow with its full node and edge JSON; full User and plan | Choose columns. |
| Configurator (`client/src/pages/FlowBot/FlowConfigurator.jsx:31`) | Loads labels, groups, templates, flows or team **each time a node is selected**, with no cache; the jump node expects an array but gets an object (bug 5.17) | Load once per builder session. |
| Delete flow (`flows.js:366`) | Blocked by flow states and logs (foreign keys) | Clear children in a transaction. |
| Stats (`flows.js:42`) | All flows in full, plus **every run log in the range with all columns**, counted in code | `GROUP BY flowId, status` in SQL. |
| **Each inbound message** (`server/routes/webhook.js:1054` onward) | Settings again; keyword flow found with `LOWER()` and no index, **twice**; auto-tag rules on every message with one UPDATE per match; flow state by contact (no index) | Load once per event; cache active keyword flows per account. |
| Each flow step (`server/services/FlowRunner.js:951`) | Flow state plus contact read **for every node**; state saved with find-or-create; whole variables JSON rewritten | Keep state in memory during a run; save once when it pauses or ends. |
| **AI reply** (`FlowRunner.js:485`) | **The whole conversation history, every column, on every AI reply**, sent to the AI in full; uncached config (`:472`); no AI token charge found on this path [Code, needs confirmation] | Last N messages, text only; cached config. |
| Handoff (`FlowRunner.js:396`) | Writes a row into the campaigns table (bug 5.10) | Fix. |
| Resumed runs | Never marked finished, so stats are wrong (bug 5.9) | Keep the log id in the flow state. |

### 2.18 Refer & Earn (`client/src/pages/Referrals.jsx`, `server/routes/referrals.js`, `partner.js`)

- The page re-runs on every `/auth/me` refresh, and calls `/auth/me` again, reading a field that isn't in the response (bug 5.18).
- `/stats` writes a referral code on a GET, lists referred users with no index on `referredBy`, loads every reward with its JSON log, and matches them in code.
- `/partner/dashboard` can write on a GET.
- **Fix:** depend on `user.id`; index `referredBy` and `referrerId`; totals in SQL; create the referral code at sign-up.

### 2.19 Add-ons Market (`client/src/pages/Marketplace.jsx`, `AddonDetail.jsx`, `addons/*`)

| Action | Database work | Fix |
|---|---|---|
| Open | `/addons` and `/addons/my` one after the other, twice across the two pages | Run in parallel and share. |
| `/addons/my` | Loads **every add-on config (AI knowledge base, up to 100 KB)**, then throws it away (`server/routes/addons.js:72`) | Leave out `config`. |
| Every add-on check (`server/utils/addonAccess.js:51`) | 3 to 5 queries including the config blob; runs on every forms request, call status and dashboard stats | Cache entitlement for 60 seconds; leave out `config`. |
| Forms builder | Settings for one check; each form's responses loaded **twice**; **save sends the responses back**; duplicate check loads every answer (`server/routes/forms.js:167`) | Page responses; strip them from saves; check duplicates in SQL. |
| Public form view (`forms.js:42`) | Queries `Users.role`, which doesn't exist (bug 5.7); view counter by read-and-save (`:64`) | Fix; use `increment`. |
| AI token history (`dashboard.js:241`) | **Ignores the range** and loads up to 365 days, every column; no index | Use the range; totals in SQL; index `(userId, createdAt)`. |

### 2.20 Reports (`client/src/pages/Reports.jsx`)

| Action | Database work | Fix |
|---|---|---|
| Open | **Up to 1,000 campaigns with templates, plus a ledger grouping, just to fill a dropdown** | id-and-name endpoint. |
| Range change | Stats (about 14 queries, most of them only needed by Dashboard), chart, campaign reports (no limit, full template) | Reports-only KPI endpoint; choose columns. |
| Each tab switch | AI, ads or flow stats fetched again with no cache; ads insights **write one row per campaign** | Cache per tab and range; see 2.11 and 2.17. |

### 2.21 Support (`client/src/pages/Support.jsx`, `server/routes/support.js`)

| Action | Database work | Fix |
|---|---|---|
| Open | Every published article with full text, categories, the roadmap with **every voter id**, and every ticket **with its full message thread** | List columns only; full text on open. |
| Unread count | Polled every 60 seconds by **both** the Sidebar and the Support page | One source; socket push. |
| Open ticket | **Polled every 15 seconds, even when the tab is hidden** | Socket push for replies. |
| Reply | Locks the row and rewrites the whole message array (`support.js:208`); then reloads every ticket | `ticket_messages` table. |
| Upvote (`support.js:582`) | Reads, edits and saves the voters array without a lock, so votes can be lost | `roadmap_votes` table with a unique key. |
| Mark read, mark seen | Full row read and save | Single UPDATE. |

### 2.22 Settings (every tab) and Billing

| Area | Database work | Fix |
|---|---|---|
| Open, any tab (`Settings.jsx:231`) | Landing content and system templates **for every user**; settings **again** (already loaded by the UI context) | Load per tab; reuse the context. |
| Save button | Sends and rewrites **every** section, secrets included, then reloads settings | Save per section. |
| Profile | Password change reads the admin's user and Settings rows for the minimum length; profile save reads the user twice | Cached policy; `RETURNING`. |
| Billing profile | Full user read, whole JSON rewritten | Own table (section 8). |
| Billing tab and page | `GET /api/billing` is about 8 queries (`billing.js:573`); invoices load **every transaction and every invoice** and match them in code (`billing.js:768`) | Join and page. |
| Invoice PDF | 2 to 3 writes per download | Fine; low volume. |
| Integrations (`server/routes/integrations.js`) | Plan check on every route; usage runs 3 separate counts over the month plus the monthly COUNT | One query with `FILTER`. |
| Admin-only tabs | Each tab reloads the whole system config; template sync on every open of the notifications panel | Cache; sync on demand. |
| `invoices.js` | `GET /my` defined twice (`:75`, `:348`) | Remove the second. |

---

## 3. What every page pays for

### 3.1 The login check (`server/middleware/auth.js:21`, `:55`)
- **Full 65-column user row on every API request**, including 9 JSON columns. A second full row for team members.
- Uses about 15 columns.
- **Fix [Est]:** choose those columns, cache per user for 5 to 10 seconds, and clear the cache when status, plan, team or session changes.
  - Cache in memory now; in Redis when you run more than one process.
  - This is the single largest saving per request.

### 3.2 Background timers in the browser

| Source | Every | Queries per call |
|---|---|---|
| Notifications (`client/src/context/NotificationContext.jsx:80`) | 30 s | 4 to 6: full user again, plan, an OR query on a table with no index (`server/routes/notifications.js:16`) |
| Chat unread (`Sidebar.jsx`) | 30 s, plus once per inbound message per open tab | 2 |
| Store unread (`Sidebar.jsx`, `WaStoreLayout.jsx`) | 60 s (twice on store pages) | 6 or more |
| Support unread (`Sidebar.jsx`, `Support.jsx`) | 60 s (twice on the Support page) | 2 |
| `/auth/me` (`client/src/context/AuthContext.jsx`) | 15 min and **every time the tab is focused** | 3 to 5 |

- None of these pause while the tab is hidden.
- **Fix:** one "badges" payload pushed over the socket you already run; fetch once on connect; a slow fallback poll only while visible.

### 3.3 The `/auth/me` cascade
- `AuthContext.jsx:235` always sets a new user object.
- Every effect that depends on `user` runs again: settings, versioning, Sidebar pollers, Team, Referrals and Support.
- **Fix:** replace the object only when something changed, and depend on `user.id`.

### 3.4 Monthly usage recount (`server/services/outbound/allowance.js:23`)
- `ensureRow` counts the month's messages **on every send, every inbound message and every usage read**, even when the counter row already exists.
- At your volume that is about 35 billion rows counted in 30 days [Calc].
- **Fix:** read or increment first; seed with the count only when the row is missing.

### 3.5 GET requests that write
These GETs write to the database:
- `/api/settings` (auto-heal)
- `/settings/sync-whatsapp-profile`
- `/whatsapp/status`
- `/referrals/stats`
- `/partner/dashboard`
- `/meta-ads/insights`
- quotation list and detail

**Fix:** move the writes to POST or to background jobs.

### 3.6 Plans read in full on public pages
- `server/services/accountPlan.js:82` reads **every plan** when the user object has no `planId`.
- These callers don't load `planId`: public vCard, public store (slug and domain), media usage, store SEO.
- **Fix:** select `planId`; keep plans in memory (there are 6 [Prod]) and clear on admin edit.

### 3.7 Uncached system config
- `SystemConfig.getConfig()` is used on every AI call, in `/api/system/status`, the flow engine, add-on orders and admin saves.
- **Fix:** use `getCachedConfig` everywhere except admin writes.

---

## 4. Background jobs (`server/utils/scheduler.js` and services)

| Job | Today | Fix |
|---|---|---|
| Call sweep | Every 4 s, about 21,600 queries a day (section 2.3) | Timer per ringing call. |
| Webhook inbox | Every 60 s: pending events plus 2 DELETEs; `processedAt` has no index | Index. |
| Scheduled campaigns and add-on expiry | Every 60 s; add-on expiry loads **every matching add-on with its 100 KB config**, and re-reads the "ends soon" set every minute | Hourly; leave out `config`; filter reminders in SQL; index `(status, currentPeriodEnd)`. |
| Add-on order reconcile | Every 10 min; the same failed orders checked up to 288 times | Back off; stop after a few tries. |
| **Expiry and quota job** | Every 10 min: every expired user saved one at a time; **every active user in full**, plus **8 counts per user** (`scheduler.js:272`, `:402`) | Grouped counts across all users in one query per table; hourly; bulk UPDATE for expiry. |
| Abandoned carts | Every 10 min, **every pending unreminded order on the platform**, all columns, plus one store read per order; orders from stores with the feature off are re-read forever | Filter to stores with it on; date window; cache stores per run. |
| Tag expiry and cart reminders | Only run when a CRM account is linked and an alert template is on (`scheduler.js:261`) | Move them out of that block (bug 5.11). |
| Hourly calling reconcile | Every connected Settings row in full | Choose columns; filter in SQL. |
| Usage snapshot | Every 6 h; grouping that doesn't match the index order | Fine at this size; check after the indexes. |
| Log retention (`server/services/logRetention.js`) | Batched deletes; no `createdAt` index on activity and flow logs | Index `createdAt`. |
| Template sync | Every Templates visit; first 100 only | On demand, paged. |

---

## 5. Bugs found while scanning (fix first)

Each was confirmed by reading the code.

| # | Bug | Where | Effect |
|---|---|---|---|
| 5.1 | [Fixed 13 Dec: `services/StoreDeletion.js`, all or nothing; owner chose to delete orders with the store] Deleting a store removes products, then fails on orders, customers, coupons or quotations | `server/routes/wastore.js:2308` | Store stays, products gone [Prod: the same keys exist] |
| 5.2 | [Fixed 13 Dec: each step on its own and logged; stores via StoreDeletion; flow states by contact or flow] [Prod: confirmed 12 Dec, 1,645 contacts and 9 Settings rows of 2 deleted accounts were left; cleaned by hand] Account deletion still deletes from `ContactMessages` by a `contactId` column it doesn't have; the shared try block swallows the error, so flow-state cleanup never runs. Store customers and quotations are never deleted. | `server/services/AccountDeletion.js:97` | Personal data left behind; the store delete then fails |
| 5.3 | [Fixed 13 Dec: partial saves keep subcategories and tax slab] Product update resets subcategories when the request doesn't send them; inventory "Save all" never sends them | `wastore.js:2855` | Subcategories wiped |
| 5.4 | [Fixed 13 Dec: `utils/metaTemplateList.js` reads every page; throws on a failed page] Template sync fetches only the first 100 from Meta and deletes the rest | `server/routes/templates.js:937`, `:1102` | Templates vanish and come back |
| 5.5 | [Fixed 13 Dec: by contactId] Bot toggle deletes flow state by columns that don't exist | `server/routes/chat.js:825` | Flow never resets |
| 5.6 | [Fixed 13 Dec] Inbound limit check adds top-up messages twice | `server/routes/webhook.js:909` | Limit too generous |
| 5.7 | [Fixed 13 Dec: platform owner settings] Public form view queries a `Users.role` column that doesn't exist | `server/routes/forms.js:64` | An error on every view (swallowed) |
| 5.8 | [Fixed 13 Dec: uses `contactCreated`] `contact.isNewRecord` is never true after create | `webhook.js:1119` | Click-to-WhatsApp welcome message and first-message tags never run |
| 5.9 | [Fixed 13 Dec: resume carries on the open log] Resumed flow runs never finish their log | `server/services/FlowRunner.js:1111` | Flow stats wrong |
| 5.10 | [Fixed 13 Dec: note goes to Conversations.notes; the insert always failed, so no bad rows] Flow handoff writes to the campaigns table | `FlowRunner.js:396` | Bad rows in campaigns |
| 5.11 | [Fixed 13 Dec: own job storeCartAndTags] Tag expiry and cart reminders sit behind the CRM and alert check | `server/utils/scheduler.js:261` | They don't run for most setups |
| 5.12 | [Fixed 13 Dec: from the outbound ledger] Usage breakdown reads campaign counters that are never updated | `server/routes/billing.js:677` | Wrong numbers |
| 5.13 | [Fixed 13 Dec: utils/mediaQuota.js live sum] Media quota counter only goes up | `server/routes/media.js:507` | Quota fills up wrongly |
| 5.14 | [Fixed 13 Dec] Call conversation is created with a column that doesn't exist | `server/services/CallService.js:449` | Ignored field; fragile |
| 5.15 | [Fixed 13 Dec: statusCounts from the API] Contacts stat cards count one page | `client/src/pages/Contacts.jsx` | Wrong totals |
| 5.16 | [Fixed 13 Dec; tap check after deploy] NFC redirect goes to `/vcard/`, but the page lives at `/vecards/` | `server/routes/publicNfc.js:11` | Broken tap link [needs a check in the browser] |
| 5.17 | [Fixed 13 Dec] Jump node expects an array of flows | `client/src/pages/FlowBot/FlowConfigurator.jsx` | Jump list empty |
| 5.18 | [Fixed 13 Dec] Referrals reads `meRes.data.user`, which isn't returned | `client/src/pages/Referrals.jsx` | Wasted call; partner status not read |
| 5.19 | [Fixed 13 Dec: `utils/abandonedCartQuery.js`, enabled stores with a template, 1 h to 7 days] Orders from stores with cart reminders off are re-read forever | `scheduler.js:521` | Growing load [Prod: 28 such orders, oldest 189 days] |
| 5.20 | [Fixed 13 Dec: event retried by the webhook inbox] Webhook delivery-status database errors are logged, and the event is still marked done | `webhook.js:448` | Lost status updates |
| 5.21 | [Fixed 13 Dec: contacts and tag expiry move in the same transaction] Group rename doesn't update contacts | `server/routes/groups.js:73` | Contacts drop out of the group |
| 5.22 | [Fixed 13 Dec: superadmin-only, `system-sync` too] `GET /api/templates/system` is open to every signed-in user | `templates.js:55` | Admin templates visible to any user |

---

## 6. Indexes

All are created with `CREATE INDEX CONCURRENTLY` in migration files, so tables stay usable while they build. Production tables are small [Prod], so each takes seconds.

**Hot paths (create first)**

| Table | Index | Used by |
|---|---|---|
| Settings | `(metaPhoneNumberId)`, `(metaBusinessAccountId)`, unique `(userId)`* | Every webhook; 85 places by user |
| Conversations | unique `(userId, phoneNumber)` for rows not deleted*; `(userId, lastMessageAt DESC)` | Every send, report and inbound message; inbox list |
| ChatMessages | `(conversationId, timestamp)`, replacing `(conversationId)` | History |
| WaProducts | `(storeId, createdAt DESC)`, `(storeId, slug)` | Storefront [Prod: 28,747 full scans] |
| WaOrders | `(storeId, status, createdAt)`, `(storeCustomerId)`, `(status, abandonedReminderSent, createdAt)` | Unread counts, lists, cart job |
| ContactFlowStates | `(contactId)`, `(flowId)` | Every inbound message |
| Users | `(parentUserId)`, `(referredBy)`, `(planStatus, planExpiry)`, stored normalised display number | Team, referrals, jobs, send guard |
| Flows | `(userId)`, `(userId, lower(triggerKeyword))` | Every inbound message |
| Templates | `(userId, name, language)`, `(userId, metaTemplateId)` | Sends, sync |

**Lists and jobs**
- `WaStores (userId)`, `Vcards (userId)`, `VcardEnquiries (userId, type)`, `MetaAdCampaigns (userId)`, `NfcCards (userId)`, `NfcOrders (userId)`, `Forms (userId)`, `FormResponses (formId)`, `Webhooks (userId)`
- `UserAddons` unique `(userId, addonId)`* and `(status, currentPeriodEnd)`
- `AiTokenLogs (userId, createdAt)`, `ActivityLogs (createdAt)`, `FlowExecutionLogs (userId, createdAt)`, `WebhookEvents (processedAt)`
- `SystemNotifications (status, createdAt)`, `Tickets (userId)`, `ReferralRewards (referrerId)`, `TechPartnerEarnings (referrerId)`
- `Messages (userId, createdAt)`, `(status, scheduledFor)`, `(createdById)`
- `Transactions (userId, status)`, `(transactionReference)`; `Labels (userId)`; `MediaFiles (userId, mediaType)` after storing the type
- Searches: trigram indexes (`pg_trgm`) for contact name, phone and email search and lead search; `Contacts ((ctwaSource->>'source_id'))`

\* **Needs duplicates removed first.** Production report, 12 Dec:
- `Contacts (userId, phone)`, `Settings (userId)`, `UserAddons (userId, addonId)` and `WaOrders (storeId, orderNumber)`: no duplicates; **go ahead now**. The order-number constraint is already in migration `0002`. Contacts had 416 groups; most were in deleted accounts (removed 12 Dec) and the last 2 were merged by hand on 12 Dec (oldest row kept, tags and labels combined).
- `Conversations (userId, phoneNumber)`: 1 live duplicate (2 by digits). **Decided:** move the messages into the older conversation, remove the newer one, after a read-only preview is approved. Its unique index follows.

**Drop (redundant)** [Prod]
- `chat_messages_message_id` and `message_logs_message_id`: the unique constraints already index these columns.
- `coupons_code`.
- Indexes covered by a longer one: `contacts_user_id` (covered by `(userId, phone)`) and `message_logs_campaign_id` (covered by `(campaignId, updatedAt)`).
- Drop only after `pg_stat_statements` and index statistics confirm nothing depends on them.

---

## 7. Fixes that need no table changes

### 7.1 Patterns (apply everywhere they occur)

| Pattern | Rule | Main places |
|---|---|---|
| Choose columns | Lists and checks name their columns; never load JSON or text columns a screen doesn't show | Login check, ownership checks, store list, campaign list, templates, flows, call history, add-ons |
| Page on the server | Every list that grows gets a limit and a cursor | Products, conversations, campaigns, enquiries, tickets, invoices, form responses, store customer orders |
| Totals in SQL | `COUNT`/`SUM`/`GROUP BY` with `FILTER`, never "load rows, add up in code" | Store analytics, flow stats, AI history, vCard analytics, campaign charts, quota job, integrations usage |
| One statement instead of a loop | Bulk UPDATE / upsert / `CASE` | Labels, bulk tag, bulk order status, category reorder, import slugs, insights, template sync, scheduler expiry |
| Load once, pass along | One context object per request or webhook event | Webhook (Settings ×4, User ×3, MessageLog ×3), send path (limit ×2), order placement |
| Cache with clearing | Short-lived caches cleared on change; memory now, Redis later | Login user, plans, add-on access, system config, store header, keyword flows, app name |
| Push, don't poll | Socket events for counts, ticket replies and campaign progress | Section 3.2 |
| Small endpoints | One endpoint per screen need | Flags (inbox, campaigns), settings summary, campaign names, enquiry counts, store unread |
| No write on GET | Writes move to POST or jobs | Section 3.5 |
| Update locally | After an action, patch the list with the returned row instead of reloading everything | Inbox sends, products, templates, tickets, coupons |

### 7.2 Message pipeline [Est: largest share of the saving]
1. Fix `ensureRow` (section 3.4).
2. Normalised number column for the "is this an API number" guard.
3. Campaign sends: one MessageLogs insert carrying the rendered payload; Contact and Conversation updates batched per 100.
4. Webhook: load the WhatsApp account, user, plan and settings once per event; one MessageLogs lookup per status.
5. Conversation lookup on the new `(userId, phoneNumber)` index.
6. Delivery-status database errors leave the event for retry instead of marking it done (bug 5.20).

### 7.3 Storefront API

| Endpoint | Returns | Cache |
|---|---|---|
| `GET /public/:slug/header` | Store public fields only (no policies, no products) | Redis or memory, cleared on store save; CDN 60 s |
| `GET /public/:slug/products?cursor&category&sort` | 24 cards, card columns only | Short |
| `GET /public/:slug/product/:slugOrShortId` | One product with details, plus up to 8 suggestions | Short |
| `GET /public/:slug/home` | Trending and collection sections, each with its own limit | Short |
| `GET /public/:slug/search?q` | Server-side search, 20 results | None |
| `GET /public/domain/:host` | Slug only | Memory (already in `server/utils/slugDomainCache.js`) |
| `GET /public/:slug/page/:key` | One policy or custom page | Cleared on save |

- Remove `no-store` and `?t=`.
- Skip the 1.5-second refetch when the server embedded the data.
- Keep the old endpoint for one release so cached pages still work.
- The view counter moves to `store_stats` or a Redis counter flushed every minute.

---

## 8. Target data structure: splitting the data into areas

**Principles** (industry practice for PostgreSQL SaaS apps)
1. **Split by how data is used, not "normalise everything".** A table should hold what is read and written together.
2. **JSON is fine for a document** that is always read and saved whole: theme, homepage layout, vCard sections, an order snapshot. It is not fine for lists that are searched, counted or keep growing.
3. **Hot counters and "last seen" markers live apart** from wide rows, so a view or click doesn't rewrite 71 columns.
4. **Secrets live in their own tables**, encrypted, and are never sent to the browser.
5. **Every owned row has a foreign key** with a delete rule. Cleanup is done by the database, not by hand-written lists.
6. **One fact, one place.** No copies kept in step by code.

**Grouping into areas.** Each area becomes one data module in the server (for example `server/data/identity`, `messaging`, `store`). Only that module touches its tables. Postgres schemas per area are an optional later step; table names stay in `public` now to keep the risk low.

### 8.1 Identity and account: `Users` (65 columns) becomes

| Table | Columns moved | Why |
|---|---|---|
| `users` | id, email, password, name, phone, company, jobTitle, status, isAdmin, timezone, lastLogin, sessionsRevokedAt, deletedAt, deletionScheduledFor, referralCode, referredBy | The only part the login check needs |
| `team_members` | parentUserId → ownerId, teamRole, teamPermissions, teamPolicy, teamMemberDisabled(At), inviteToken | Team logic in one place |
| `subscriptions` (one per owner) | plan → planId only, planStatus, planExpiry, hasUsedTrial, extraTopup*, teamMemberTopupExpiry, aiTokenBalance, purchasedAddons (retire) | Plan checks, expiry jobs |
| `whatsapp_accounts` | wabaId, metaPhoneNumberId (unique), display number plus a normalised digits column, fbAccessToken (encrypted), verified name, name status, quality, tier, conversations24h, metaAccountAlert; **plus** the WhatsApp fields now in Settings | Removes the copy kept in two tables; indexed webhook lookup |
| `meta_ads_connections` | metaAdsToken, metaAdAccountId, metaPageId, metaBusinessId, capiConfig | Ads screens only |
| `partner_profiles` | techPartnerStatus, techPartnerBalance (NUMERIC), techPartnerNotes (as JSON), techPartnerId | Partner screens only |
| `account_alert_state` | lastExpiryAlertDay, lastQuotaAlerts, lastInactiveReminderSent, lastSeenRoadmapAt | Job bookkeeping off the hot row |
| `billing_profiles` | billingProfile fields as columns | Invoices |
| `consents` | One row per consent (from `consentLog`) | Append-only legal record |
| `user_preferences` | vcardPreferences and similar | Rarely read |
| storage usage | storageUsed, mediaStorageUsed → computed from `MediaFiles` (cached) | Removes drifting counters |

### 8.2 Workspace settings: `Settings` (29 columns) becomes

| Table | Content |
|---|---|
| `whatsapp_accounts` | metaPhoneNumberId, metaAccessToken, metaBusinessAccountId, webhookVerifyToken (merged with 8.1) |
| `whatsapp_profiles` | whatsappProfile |
| `automation_settings` | whatsappAutomations, ctwaAutoReplyTemplate, callSettings |
| `notification_settings` | notificationTemplates |
| `payment_gateways` | paymentGateways (secrets, encrypted, server-only); the old `WaStore.paymentConfig` copy retired |
| `smtp_settings` | smtpConfig, securityConfig |
| Platform config | appName, colours, logo, favicon, banner, language, dateFormat (only the admin's row is used today) [Est: confirm no customer uses their own branding] |

### 8.3 Online store: `WaStores` (71 columns) becomes

| Table | Content |
|---|---|
| `stores` | id, shortId, userId, slug, name, description, logo, currency, isActive, customDomain, domainStatus, domainVerifiedAt, contact fields |
| `store_appearance` | theme, customisations, hero, videos, homepage sections, collections, menus, top bar, grid, pagination, category display |
| `store_pages` | **One row per page:** terms, privacy, returns, shipping, about, custom pages |
| `store_commerce` | checkout mode and config, tax, shipping, inventory, invoice, quotation, abandoned-cart and customer-login config |
| `store_seo` | seoConfig |
| `store_notification_templates` | notificationTemplates |
| `store_stats` | views (Redis counter flushed every minute) |
| `store_view_markers` | lastViewedOrders/Customers/AbandonedCarts per user |
| `store_counters` | next order number and quotation number per store (row lock, no COUNT) |
| Retire | categories, categoryImages, hiddenCategories, categoryDetails, subcategories names; `WaProducts.category`/`subCategories` names. The category-ID migration is done; these are the "old name fields stay until weeks after stage 3". `featuredCategories` is NOT in this list -- it is a list the owner picks (Visual Editor), with no WaCategory row of its own to read it back from, so it stays name-keyed like homepageCollections/collectionProducts/megaMenu. |

**Orders and customers**
- `order_items`: one row per line, for top-product reports and stock. Keep `WaOrders.items` JSON as the invoice snapshot.
- `customer_addresses`: replaces the `StoreCustomers.savedAddresses` list.

### 8.4 Messaging

| Today | Target |
|---|---|
| `Messages` (campaigns) with `targetConfig` holding every contact id, and `logs` | Renamed `campaigns`; recipients come from `campaign_recipients` or the ledger; `logs` retired |
| A delivered campaign message stored in `OutboundMessages`, `MessageLogs` and `ChatMessages` | **`OutboundMessages` is the one delivery record.** `MessageLogs` merges into it (campaignId, retry fields, clicked button). `inboxPayload` is dropped: the template is stored once per campaign, the variables per recipient. A chat message is created only when the recipient replies or the team opens the chat. [Est: about −31% message rows, from the audit] |
| Label `{id, name, colour}` copied into Contacts and Conversations | `contact_labels (contactId, labelId)`; conversations read labels through the contact |
| Groups stored as names in `Contacts.tags` | `contact_groups (contactId, groupId)`; rename becomes a one-row change |
| `tagExpiry` JSON | An `expiresAt` column on `contact_groups` |
| `Conversations.assignedToName` copy | Join to `users` |
| `ChatMessages.templateData` copy | Template id plus variables |

### 8.5 Other areas

| Today | Target |
|---|---|
| `Tickets.messages` JSON thread | `ticket_messages` rows |
| `RoadmapItems.voters` JSON | `roadmap_votes (itemId, userId)` unique; `upvotes` counted |
| `UserAddons.config` (up to 100 KB) | `addon_configs (userAddonId)`; entitlement rows stay small |
| `MetaAdCampaigns.creatives` base64 images | File storage URL; `insights` in `ad_insights (campaignId, range, fetchedAt)` |
| `Vcards.views` and a view-log row per view | Count from `VcardViewLogs` (indexed); drop the counter |
| `SystemConfig.settings` single JSON with an invoice-number counter inside | `invoice_counters` row; config sections split by owner (storage, referral, partner, invoice) |
| 18 money columns stored as FLOAT | `NUMERIC(12,2)` |
| 57 reference columns with no foreign key | Foreign keys, after a read-only orphan report and clean-up |

### 8.6 Foreign keys and delete rules
- **Cascade** for pure children: products, categories, coupons, flow states, form responses, link tables.
- **Detach or keep** (SET NULL or soft delete) for legal and billing records: orders, invoices, transactions, delivery logs. [Prod, 12 Dec: `MessageLogs.contactId` 1,036 and `OutboundMessages.contactId` 1,174 already point to deleted contacts; they are kept, and set to NULL when the foreign key is added.]
- Account and store deletion become one transaction that relies on these rules. `server/services/AccountDeletion.js` shrinks to the parts that keep records for legal reasons.

### 8.7 Growth tables
- Retention exists for activity, API, flow and vCard logs (`server/services/logRetention.js`).
- Add retention for `WebhookEvents` (already pruned) and decide one for `OutboundMessages` and `ChatMessages`.
- Monthly partitioning of `OutboundMessages`, `ChatMessages` and `WebhookEvents` only once a table passes about 10 million rows [Est]. At your stated load that is roughly a year out.

---

## 9. Phased plan

Each phase ships separately: staging first, then production. `cd server && npm test` passes before each deploy.

### Phase 0: Safety net (before any change) · Risk: low
**Progress (12 Dec):** step 2 done (query statistics on in both databases). Step 1 deployed on `staging` (`e45a2da`, 12 Dec; `db:check-schema` MATCH), not yet in production: Umzug runner (`server/utils/migrator.js`), migrations `0000-baseline`, `0001-changes-since-production`, `0002-align-with-models`, and `npm run db:check-schema`. Step 5 done: `server/scripts/db-reports/phase0-production-checks.sql` run on production 12 Dec (results below); `before-stats.sql` ready. Steps 3 and 4 changed: the backup restore becomes the Phase 5 rehearsal database, and staging gets no production data. **Found while building step 1:** production, staging and a new install each had a different structure: automatic sync never changes an existing column's length or default. Migration 0002 brings them in line. Your steps: `YOUR_ACTION_ITEMS.md` section 33.

**Phase 0 report, production, 12 Dec:**
- Duplicates: Contacts with the same user and phone 416 groups / 465 extra rows, almost all in the deleted accounts below; the 2 left were merged by hand on 12 Dec (now 0). Live Conversations 1 (2 by digits), merge approved; written as migration `0004-merge-duplicate-conversations` (13 Dec: keeps the oldest, moves messages, calls and sent records, then creates the conversations unique index). The format-only pair is left alone. Settings, UserAddons and WaOrders none.
- Orphans: Contacts of deleted accounts 1,645, Settings 9, Groups 2, Labels 1 (all deleted by hand on 12 Dec after a backup; re-checked at 0); `Contacts.createdById` 2 (open); `MessageLogs.contactId` 1,036 and `OutboundMessages.contactId` 1,174 (kept as history, see 8.6).
- Pending unreminded orders: 28, all in stores with reminders off, oldest 189 days (confirms 5.19).
- Merge decisions: section 6.

1. **Versioned migrations** with Umzug, which uses the Sequelize connection already in place.
   - Migration 0 is a baseline matching the production export.
   - Production stops running `sequelize.sync({ alter })` (`server/index.js:1158`); staging keeps it until the baseline matches.
2. **Turn on `pg_stat_statements`** in production (one restart) and record a week of "before" numbers.
3. **Backups:** test a full backup restore to a scratch database.
4. **Staging structure** brought to the production baseline: production lacks `WebhookEvents` and three user columns that `staging` adds [Prod].
5. **Read-only reports:** duplicates (for the unique indexes), orphans (for the foreign keys), and the count of unreminded pending orders.

### Phase 1: Bug fixes (section 5) · Risk: low to medium
- **Done: all 22 fixed, on production 13 Dec (master `1562136`).** Promoted without the after-Phase-0 stats run, at the owner's request.
- About 22 fixes in about 15 server files and 4 client files [Est].
- Store delete and account deletion get tests first.

### Phase 2: Indexes (section 6) · Risk: low
- **Done: on production 13 Dec (master `ffaa3c4`); check-schema MATCH 1558 on staging and production: migrations 0005, 0006, 0007.** 0005 adds 43 indexes (every section 6 index except the ones below); 0006 adds 4 trigram search indexes (Contacts name, phone, email; Conversations contactName), skipped with a notice if `pg_trgm` can't be enabled; 0007 drops 7 covered indexes (`coupons_code`, `contacts_user_id_phone`, `contacts_user_id`, `message_logs_campaign_id`, `chat_messages_conversation_id`, `conversations_user_id`, `media_files_user_id`), each only if its covering index is valid. Also added: `flow_execution_logs_open_run` for the 5.9 resume lookup. Not done: the stored normalised display number on Users (needs a new column; Phase 3/4), a separate `Flows (userId)` (covered by `(userId, lower(triggerKeyword))`), `MediaFiles (userId, mediaType)` (already there), lead search (no separate leads table). Checked on scratch Postgres: fresh build matches the new `expected-schema.txt` (1,558 lines); undo of all three returns exactly to the 1,518-line schema; redo gives the same result; the 0007 guard keeps indexes whose cover is missing.
- 3 to 4 migration files, about 45 indexes. Unique on Contacts, Settings and UserAddons can go now (no duplicates); Conversations after its approved merge.
- **Written (12 Dec, not deployed): `server/migrations/0003-unique-indexes.js`.** The four unique indexes: Settings `(userId)`, UserAddons `(userId, addonId)`, Contacts `(userId, phone)`, Conversations `(userId, phoneNumber) WHERE "deletedAt" IS NULL`. Each is built `CONCURRENTLY` and only if no duplicates exist; otherwise it logs a notice and skips, because staging was not cleaned. It also drops a half-built index left by a failed build. Not declared in the models, so `sync` never tries to create them on a database with duplicates. On production, the conversations index skips until the merge migration runs and creates it.
- **App side, done with it (12 Dec, not deployed):** every place that finds a row and creates one if none was found now uses `server/utils/findOrCreateRow.js`. If a simultaneous request created the row first, the helper returns that row instead of failing. Inside a transaction it uses a savepoint. That covers 20 places: conversations and contacts in the webhook, campaigns, retries, chat, calls, the API, system messages, sign-up CRM sync and the demo form; Settings in settings, uploads and WhatsApp sign-up; add-on grants and add-on settings. Manual "add contact" (app and API) answers "already exists" instead of a server error. `landing.js` already used Sequelize's `findOrCreate`, and the contact import uses `ignoreDuplicates`, so neither changed. Checked on real Postgres: 8 simultaneous calls for one new number give one row and no error, inside a transaction too. Bug 5.8 (`isNewRecord`) is left for Phase 1.
- **Rollback:** drop the index.

### Phase 3: Query fixes with no schema change (sections 3, 4, 7.1, 7.2) · Risk: low to medium
- About 40 to 60 server files; **no client changes**; API responses unchanged.
- Order:
  1. login check;
  2. `ensureRow`;
  3. webhook context;
  4. send guard;
  5. campaign processor;
  6. jobs;
  7. column selection;
  8. SQL totals;
  9. bulk writes.
- Every step has a test asserting the response shape is unchanged.
- **Batch 1 (staging `4efac9e` 13 Dec, checked: health ok, superadmin and view-as pages 200, counters read; production `6500af7` 13 Dec ~13:55 UTC, ready ok, signed-in pages 200):** steps 1 and 2.
  - Login check: 19 columns instead of 65, cached 5 s per user (`server/utils/authUserCache.js`), cleared by User model hooks (also after commit). `AUTH_USER_CACHE_MS=0` turns it off.
  - `ensureRow`: the counter row is incremented first; the month's ledger is counted only when the row is missing.
- **Batch 2 (staging `a356927`; production `4e2c38a` 13 Dec ~14:14 UTC; real message 14:15 UTC arrived in the inbox, reply went sent → read through the webhook):** steps 3 to 5, first part.
  - Send guard: connected API numbers kept in memory (`server/utils/apiNumberGuard.js`, reloaded every minute and on any User change) instead of a `regexp_replace` scan of Users per send.
  - Webhook: Settings, User and each MessageLog loaded once per event and shared; the inbound limit check uses the sender's 30 s limit cache.
  - Campaign sender: updates the log it created instead of reading it back.
  - Left for a later batch: batching campaign writes per 100 recipients, and the conversation update per send.
- **Batch 3 (staging `121e5d0` 13 Dec; jobs ran clean at 14:33 UTC: expiry & quota 144 ms, cart 56 ms, add-on expiry 12 runs; production `6f5e45c` 13 Dec ~14:52 UTC; health ok, jobs ran clean at 14:59 UTC: expiry & quota 295 ms, cart 222 ms, add-on expiry 11 runs):** step 6, jobs.
  - Expiry & quota job: usage for all accounts in one grouped query per table (`server/utils/quotaUsage.js`), plans looked up once per run, only the needed user columns. Still every 10 minutes.
  - Cart reminders: each store and owner read once per run.
  - Add-on expiry: only the columns it uses (no `config` JSON, no long descriptions).
  - Call sweep: reads the database every 30 s while nothing rings (was every 4 s); a new call wakes it; no `sdpOffer`; Settings once per account per sweep.
- **Batch 4 (staging `ca93a48` 13 Dec; checked in view-as on real staging data: campaign list/details/live, store analytics, flow and vCard stats; production `47c61c0` 13 Dec ~15:50 UTC, health ok, changed pages 200):** steps 7 and 8, first part.
  - Columns: call history without `sdpOffer`; my add-ons without `config`; campaign list without `targetConfig`, the old `logs` JSON and the template body (and no unused COUNT); campaign details and live logs without `inboxPayload`.
  - SQL totals: store analytics (KPIs, statuses, days; top products read only item lists), flow stats, vCard views per day. Checked against the old code on real Postgres: identical responses in 4 time zones.
  - Left for later: flows list (the page shows node counts), templates, store list, AI token history, campaign chart buckets.
- **Batch 5 (staging `bd91d1d` 13 Dec; checked on staging: bulk tag twice, label rename/delete on 2 contacts, no-change order status, category reorder swap and back; jobs ok; production `8ae71f6` 13 Dec ~16:52 UTC, health ok after one start-up pool wait, 14 jobs on schedule):** step 9, bulk writes as single statements.
  - Bulk tag (one UPDATE, contacts that already have the tag untouched); label rename/delete (one UPDATE per table instead of reading every contact and conversation); bulk order status (one UPDATE ... RETURNING, notifications only for orders that changed); category reorder and delete gap-closing (one CASE UPDATE, only moved rows); plan expiry (one guarded UPDATE; CRM tag follow-up only for accounts it flipped).
  - Checked against the old code on real Postgres: same rows and same replies in 11 cases; expiry leaves an account renewed meanwhile alone.
  - Left for later: campaign writes per 100 recipients, product import slugs, template sync.
- **Batch 6 (staging `b662ddf` 13 Dec; checked on staging: status, public settings, settings, plans, invoice config 200; product import of 2 same-name rows got distinct slugs, then deleted; template sync and campaigns not testable on staging (no WhatsApp connected); production `3a3376b` 13 Dec ~17:27 UTC, ready ok, public settings 200; signed-in check 17:3x UTC: commit 3a3376b, health ok, 14 jobs on schedule, no stuck campaigns, status/settings/plans (6)/templates/campaigns/contacts/store 200 in 113-171 ms):** sections 3.6, 3.7 and the rest of 7.1/7.2.
  - Plans in memory (`server/utils/planCache.js`): loaded once, kept 60 s, cleared by any Plan change; callers get their own copies. `PLAN_CACHE_MS=0` turns it off.
  - System config: 22 read-only readers (AI cost multipliers, `/api/system/status`, public settings, landing chat, Google import, rate card) use the cached copy; admin saves and the admin settings read still read fresh.
  - Template sync reads the account's templates once instead of one lookup per Meta template; product import checks slugs in memory instead of one query per try.
  - Campaigns: contact status changes (Active, Not on WhatsApp) written once per 100 recipients. Message logs stay immediate, because Meta's delivered/read callbacks need them within seconds.
  - Checked against the old code on real Postgres: template sync, product import, a 6-recipient campaign, plan lookups (by id, by name, unknown) and the status endpoint all identical; a plan edit and a config save are seen at once.
  - Left: section 3.5 (GET requests that write) moves to Phase 4, because the web app's calls change with it.

### Phase 4: API and screen traffic (sections 3.2, 3.3, 7.3) · Risk: medium
- **Storefront endpoints:** about 10 client files and 1 server file [Est]. The old endpoint stays one release.
- **Socket badges replace polling:** Sidebar, NotificationContext, Support, WaStoreLayout.
- **`/auth/me` stability and `user.id` dependencies:** AuthContext plus about 8 pages.
- **Small endpoints and local list updates:** inbox, contacts, products, templates, reports.
- Client and server deploy together; keep the old endpoints until the new client is live.
- **Batches (planned 13 Dec, after Phase 3 finished):** each batch goes staging → checked in the browser → production, like Phase 3. Client and server ship in the same push; a new endpoint is added before the client uses it, and an old one stays for one release.
  - **4.1 Hidden tabs and the `/auth/me` chain** (client only · low risk).
    - Every poller skips while the tab is hidden and refreshes once when it comes back: Sidebar (chat 30 s; store, admin counts and support 60 s), NotificationContext (30 s), WaStoreLayout and Support (60 s, duplicates of the Sidebar ones).
    - `fetchUser` replaces the user object only when the server's answer differs; effects depend on `user?.id` / `user?.isAdmin`, not `user` (Sidebar, NotificationContext and about 8 pages).
    - The tab-return `/auth/me` check runs at most once a minute.
    - Check: in the browser's network list, a hidden tab sends nothing; switching tabs sends one `/auth/me` and no burst of settings, versioning or counts.
    - **Staging `b6c17b4` 13 Dec (new web build index-DkqRjejb served 18:06 UTC); checked in Chrome: superadmin visible 74 s = notifications and stats every 30 s, minute counts once; hidden 71 s = no requests; on return one of each and one `/auth/me` with no settings reload (user object kept); a 3 s switch = no requests; member view (Lakshman) chat and notifications every 30 s, store and support every minute. Production `c586746` (web build index-Ic2GVLtn served 18:30 UTC): superadmin visible 35 s = notifications and stats every 30 s, counts once; hidden 40 s = no requests; dashboard renders.** `client/src/hooks/useVisibleInterval.js` (runs now, then every N ms while visible; on return runs once if due). Used by Sidebar (store, chat, admin counts, support), NotificationContext, WaStoreLayout, Support (counts and the open ticket), HealthDot, AdminHealth, AdminSystemControls, SuperAdminDashboard. `fetchUser` keeps the same object when `/auth/me` is unchanged; tab return re-checks at most once a minute. Build passes; lint adds no new problems.
  - **4.2 Badges over the socket** (server + client · medium risk).
    - New `GET /api/badges`: notifications, chat, store, support and admin counts in one reply.
    - The server sends `badges_changed` to the account's room where a count changes: inbound message (webhook), new store order, ticket reply, add-on order, contact form, purchase. The 11 places that already send `notification_update` are the starting list.
    - The client loads badges once on connect and on `badges_changed`; a 5-minute fallback poll only while visible. The 5 separate pollers and the page duplicates go.
    - Check: two tabs, a real inbound message and a test order update the badge without polling.
    - **Staging `46da107` 14 Dec (web build index-vr1NukyL 01:15 UTC, `/api/badges` 01:17 UTC); checked in Chrome: superadmin load = one `/api/badges`, no old count endpoints, bell not repeated at 30 s; a roadmap item add and delete each sent `badges_changed` {support} 1.0 s later and the page re-read at 1.3 s; as Test, a store viewed-time save sent {store} 1.1 s later, re-read at 1.4 s. Production `53b8801` 14 Dec (web build index-DGhXsYnx and `/api/badges` 01:36 UTC): superadmin load = one `/api/badges`, no old count endpoints, bell once in 40 s, dashboard stats every 30 s as before. Real inbound WhatsApp message 14 Dec (account Bitslab, on the dashboard): `badges_changed` {chat} arrived, the page re-read `/api/badges` 0.3 s later, chat unread 2 → 3; no other requests in the 57 s watched.** Counts in `server/services/badgeCounts.js` (the old 5 endpoints now call it, same replies); `GET /api/badges` (`server/routes/badges.js`); `server/utils/badgeEvents.js` adds model hooks at start-up (Conversation unread/assignee, WaOrder status/reminder/phone, StoreCustomer, WaStore viewed times, Ticket unread flags, RoadmapItem, ContactMessage, Transaction, AdminNotification, SystemNotification) plus one call in the raw bulk order-status SQL; events go after commit, grouped per room once a second, to `team_<owner>`, `role_admins` (joined in `socket.js`) or everyone (all-user notices). Client: `client/src/hooks/useBadges.js` shared by Sidebar, WaStoreLayout and Support; `SocketContext` forwards `badges_changed` and re-reads after a reconnect; the bell poll went from 30 s to a 5-minute fallback. Scratch Postgres: old vs new counts identical (21 replies: owner, see_all and see_assigned members, admin with and without roadmap seen); 19 hook cases right (none before commit or after rollback). `npm test` 560 passed; build passes; lint adds no new problems.
  - **4.3 GET requests that write** (server, some client · low to medium risk).
    - `GET /api/settings` auto-heal and `/settings/sync-whatsapp-profile`: the fix-up moves to sign-in or a POST the page calls once.
    - `/referrals/stats`, `/partner/dashboard`, `/meta-ads/insights`: writes move to POST or the scheduler; the GET only reads.
    - WhatsApp status and quotation list/detail: checked one by one; read-only where the write is a cache refresh.
    - **Staging `ca6711c` 14 Dec (web build index-CDmJd9ap 02:28 UTC); checked in Chrome: the POST profile sync answers (400 not configured, was 404); as Lakshman (no WhatsApp) the dashboard called `/whatsapp/status` once, then not on reload; Settings and Refer & Earn load, the referral code stays the same on a second visit. Production `f7b5dd2` 14 Dec (web build index-G_WrHLtl 02:42 UTC): as Bitslab, the POST profile sync (silent) pulled the real profile from Meta (200, picture link present); `/api/settings` 200 with the WhatsApp ids; ads insights 200 twice with the same reply, but the account has 0 ad campaigns, so the save-only-on-change path was checked only on the scratch Postgres.** `GET /api/settings` reads the user row only when a WhatsApp field is missing (3 columns); the repair stays. Profile sync is `POST` (GET kept one release for open tabs); the silent picture refresh adds no activity log; the Sync button now shows its message (it passed the click as `silent`). `/referrals/stats` fills a missing code only while empty (two first visits = one code). `/meta-ads/insights` saves a campaign only when Meta's numbers changed and builds the reply without a second read. Dashboard: an account without WhatsApp no longer calls `/whatsapp/status` on every load. Left as is, on purpose: `/whatsapp/status` (Sequelize skips the save when nothing changed; the cost is Meta calls, not the database), `/partner/dashboard` (writes only to repair a broken partner record), quotation list/detail (one UPDATE that touches only quotes past their date). Scratch Postgres, old vs new: same replies and saved rows; settings 2 → 1 query; ads second view 5 → 2 queries, 0 writes. `npm test` 567 passed; build passes; lint unchanged.
  - **4.4 Storefront endpoints** (server + client · medium risk, split in three).
    - 4.4a server: the section 7.3 endpoints (header, paged products, one product, home sections, search, one page), with a memory cache cleared on store save. Old `/public/:slug` unchanged.
      - **Staging `da3d6f9` 14 Dec (live 03:22 UTC); checked on Better Bee (494 products shown, Test account plan renewed to PRO for the test, active until 14 Jan 2027): old `/public/better-bee` reply identical on repeat (1.0 MB); new header 25 KB, 24-product page 39 KB and equal to the first 24 of the old list, home trending and collections equal, search equal, policy page 0.7 KB; a product price edit showed on the next request and so did the revert; home and product pages render in Chrome (71 product links, Add to cart).** **Production `f712af6` 14 Dec (live 04:06 UTC), tests 577 passed: the `nike` store (18 products) gives the same reply on repeat, the new 24-product page equals the old list, home trending and search equal, no secrets in replies; store and product pages render in Chrome (16 product links, Add to cart).** `server/services/storefrontCache.js` keeps each store's public data (store projection, products, trending) in memory, filled once and cleared at once by model hooks on WaStore, WaProduct, WaCategory, the owner's plan fields and Plan (also after commit), plus explicit clears after the two raw-SQL writes (category positions, store deletion); 60 s limit as a safety net (raw SQL elsewhere, other server instances), 100 stores, catalogues over 5,000 products not kept. Old `GET /public/:slug` and `/public/domain/:domain` now read from it with the same replies and headers. New `server/routes/storefrontPublic.js`: `/header` (no page texts, `hasPage` flags, category list), `/products` (page, limit ≤ 48, category, sub, the pages' sorts), `/product/:key` (slug, short id or id, plus same-category suggestions), `/home` (trending, collections), `/search` (20), `/page/:key`; `no-cache` + ETag. Fix on the way: the owner's `planId` is now loaded, so a plan is found by id (bug 3.6); before, an owner with an id but no plan name got 403. Scratch Postgres: old vs new identical with the cache off and on (14 replies); a repeat visit runs 0 SQL instead of 5-6; product, bulk, store, in-transaction and plan changes show at once; new endpoints match the pages' rules. `npm test` 577 passed. SSR store pages in `index.js` still read the database (4.4b).
    - 4.4b client: storefront pages switch to them; drop `no-store` and `?t=`; skip the 1.5 s refetch when the server embedded the data.
      - **Part 1 on staging `351c2ee` 14 Dec (server 04:41, web 04:42 UTC); checked in Chrome on Better Bee: product page sends only `/header` + `/product/:key` (8 "You may also like" cards, Add to cart on an in-stock product, an old id address moves to the product's slug; the 3 products set to track stock with 0 left show Out of stock as before); Terms → Privacy loads only `/page/privacy-policy`, no "not configured" flash; header search on a policy page finds co-ord sets (it found nothing there before); categories page: only `/header`, 7 categories with pictures; home (494 products) and category pages unchanged; `/public/better-bee` re-check with ETag = 304, 0 bytes. Found: the server-rendered `/store/:slug` and custom-domain handlers in `index.js` do not run on staging or production (the web app is served separately and the API has no web build, `/store/...` on the API is 404), so that change is correct but has no live effect; part 2 therefore needs no embedded data.** **Production `b6a6939` 14 Dec (server and web 04:49 UTC), tests 580 passed: nike product page sends only `/header` + `/product/nike-air-aqua` (Add to cart, 2 suggestions), categories page only `/header` (6 categories), home 18 products as before; the store has no policy text, so no policy links, same as the old data.** Server: the server-rendered store pages (`/store/:slug` and every custom-domain page) read the store and first 24 products from the storefront cache instead of 2 queries per view (scratch Postgres: 6 views 18 store/product statements → 0; HTML identical to the old code except `totalProducts`, which now leaves out hidden out-of-stock products like the API; a store whose owner's plan does not allow it gets the plain page and the page's own request shows the error, as before); `/public/:slug` and `/public/domain/:domain` send `no-cache` + ETag instead of `no-store` (an unchanged store re-checks with a 304, 0 bytes); `/header` adds `categoryCounts` and `categoryCovers`; `/domain/:domain/header`; `/search` takes `limit` (≤ 20). Client (`client/src/utils/storefrontApi.js`): product page = header + `/product/:key` (suggestions from the server); policy and custom pages = header + `/page/:key` (text kept by page key, so switching pages never flashes "not configured"); categories page = header counts and covers; order-success and the store sign-in pages = header; custom-domain check = `/domain/:host/header` (was the whole store, ~1 MB for Better Bee); header search asks the server (6 results, 250 ms after typing) on pages without a product list; header and footer read the policy-page flags; last `?t=` removed. `npm test` 580 passed; lint as before; build ok.
      - **Part 2 on staging `518cca9` 14 Dec (server 05:07, web 05:08 UTC); checked in Chrome on Better Bee: home sends only `/header`, `/home` and `/products` page 1 of 16 (151 KB raw / 19 KB gzip, was 1.0 MB / 63 KB); "Showing 494 products", 6 collections, trending, 7-category bar; Load more 16 → 32 → 48 (pages 2 and 3 only); price sort goes back to page 1 in price order; 6 videos, opening one shows its product (₹400); Co-ord Sets 31 products, Premium Co-ord Set 20 with "All (31)" kept.** **Production `8ba0d7f` 14 Dec (web 05:14, server 05:15 UTC), tests 583 passed: nike home sends only `/header`, `/home`, `/products` page 1 of 16; numbered pages: page 1 16 cards, page 2 2 cards (18 in all); category bar 6; no collections configured (none shown, as before); Air Max category 3 products from `/products?category=Air Max&all=1`.** Home page (normal visits): store header + `/home` (trending, collections with first 8 and total, the shoppable videos' products by id) + the grid one page at a time from `/products` (12 on a phone, 16 otherwise; "Load more" appends the next page; numbered pages fetch that page; the store's "show all" setting uses `all=1`); changing the sort goes back to page 1 (before, load-more kept the page count); "No products found" waits for the first page; header search asks the server; hero links to a product go to `/product/<id>` (the product page moves to its address); the 1.5 s refetch is gone. The visual editor preview keeps the full draft list and its old logic. Category page: header + `/products?category&sub&sort&all=1` (every product of the category, as before) with `subCounts` and `categoryTotal` for the whole category. Server: `/products` takes `all=1` and returns `subCounts`/`categoryTotal` with a category; `/home` returns `videoProducts`. Checked against the pages' old in-browser logic on Better Bee's real data (494 products): 861 comparisons (every sort × page size × page for load-more, numbered and show-all, 6 collections, 6 video products, every category × sub-category × sort with counts), 0 different. `npm test` 583 passed; lint as before; build ok.
    - **4.4 complete 14 Dec** (4.4a `f712af6`, 4.4b `b6a6939` + `8ba0d7f`, 4.4c `6e11cf1` on production).
    - **4.4b complete 14 Dec** (part 1 `b6a6939`, part 2 `8ba0d7f` on production). Still on the full `/public/:slug`: the visual editor (`WaStoreVisualEditor`, `SectionCollections`, `SectionCategories`, `CollectionEditorModal`, `WaStoreManager/PublicWaStore.jsx`).
    - 4.4c one release later: the old endpoint goes; the view counter batches once a minute.
      - **Staging `26aa354` 14 Dec (server and web 05:27 UTC); checked in Chrome as the Test account on Better Bee: the editor loads `/by-slug` + `/products?all=1` (preview: 12 cards at phone width, 6 collections); Category Bar and Collections panels load `/header` (6 rows, "Palazzo Pants" offered to add = the 7th category); Edit Products on Co-ord Sets loads `/products?all=1` and shows its 8 products (closed without saving); old `/public/better-bee` and `/public/domain/…` answer 410; a view at 05:28:44 showed in store analytics at 05:29:41 (15 → 16); the store's `updatedAt` stayed 03:52 UTC.** **Production `6e11cf1` 14 Dec (web 05:42, server 05:42 UTC), tests 586 passed: nike store home loads `/header`, `/home`, `/products` page 1 (18 products, 16 shown); old `/public/nike` and `/public/domain/…` 410; `/view` for nike 200 and for an unknown store 404. After sign-in, as Bitslab: the nike editor loads `/by-slug` + `/products?all=1` (preview 12 cards); a view at 05:45:35 showed in analytics by 05:46:19 (351 → 352); nike's `updatedAt` stayed 04:06 UTC (last changed by a view under the old code).** Visual editor moved off the old endpoint: preview products from `/products?all=1`, category lists from `/header` counts (the same categories as before), the collection editor's product picker from `/products?all=1`; the unused `client/src/pages/WaStoreManager/PublicWaStore.jsx` (imported nowhere) deleted. `GET /public/:slug` and `/public/domain/:domain` now answer 410 "This address has moved. Please reload the page." (nothing else calls them: no worker, script or server code). Store views (`server/services/storeViewCounter.js`): the view route finds the store in the storefront cache and counts in memory; one `UPDATE "WaStores" … FROM (VALUES …)` a minute for all stores, and on SIGTERM before exit (3 s limit); a failed write keeps the counts; `updatedAt` no longer changes on a view (the old `increment` changed it). Scratch Postgres: 4 views ran no store query, SIGTERM wrote views 0 → 4 in one statement with `updatedAt` unchanged, old GETs 410, unknown store's view 404, new endpoints 200. `npm test` 586 passed; lint as before; build ok.
    - Check: the betterbee demo store and a 500-product store load and search the same as before; crawler page text (SEO render) unchanged.
  - **4.5 Lists patched locally** (client · low risk): inbox, contacts, products, templates and reports update the one changed row instead of reloading the whole list after a save.
    - **Staging `f7fc26a` 14 Dec (web 06:20 UTC); checked in Chrome as the Test account on Better Bee (508 products): trending star off and on = 2 PUTs, no reload; bulk Out of Stock on one product = 1 PATCH 0.33 s, row shows Out of Stock without a reload, then back In Stock (0.48 s); edit form saved unchanged = 1 PUT 0.4 s; bulk subcategory reply carries `products` (new server code). The first bulk stock call took 20 s and did not change the product, most likely the server restarting for the deploy; repeated calls 0.1-0.5 s. Not checked in the browser: add, single delete, bulk delete, template delete (scratch Postgres covered the replies).** **Production `4d2de8a` 14 Dec (web 06:31 UTC), tests 586 passed; as Bitslab on nike (18 products): trending star on and off = 2 PUTs (0.28 s each), no reload, Nike Air Aqua back to not trending; bulk subcategory reply carries `products` with subcategories unchanged. = Phase 4 complete.** Products page (`WaProductList.jsx`): save, add, delete, trending star, bulk category, bulk stock and bulk delete change the list in place from the server's reply; before, each reloaded every product **and** `GET /api/wastore` (every store, all columns). The trending star sends only `{isTrending}` (was the whole product; the update route keeps fields a request leaves out). Server: product create and update re-read the product after the category sync before replying; bulk subcategory also returns the changed products. Import still reloads the list. Templates: delete takes the row out (was templates + billing + settings again). Left as they are: contacts (already paged per 25, with counts and filters a local change could get wrong), inbox (socket updates), reports (no edits). The dashboard's double `/api/settings` happens only on the first page after sign-in or switching accounts (the stored user differs from `/auth/me`); a normal reload loads it once, so nothing to fix. Scratch Postgres: create 201 with slug; trending reply equals the saved row, other fields unchanged; bulk append returns 3 products; edit keeps slug. `npm test` 586 passed; lint as before; build ok.
- **Open questions before 4.2 and 4.4:** whether a socket can reach every page (the store owner pages yes; the public storefront has no login); how long the storefront cache may lag after a save (plan: cleared at once on save, 60 s CDN).

### Phase 5: Table splits (section 8) · Risk: medium to high, one split at a time
Every split follows the same steps:
1. **Expand.** A migration adds the new table.
2. **Copy.** A script copies data inside the maintenance window. Production is small, so this takes seconds. A row-count and checksum report compares old and new.
3. **Switch.** The area's data module reads and writes the new table; API responses keep the same shape.
4. **Clean up.** After one stable release, a migration drops the old columns.

**Rollback before step 4:** switch the module back. The old columns are untouched until then.

| Order | Split | Why this order |
|---|---|---|
| 5a | `whatsapp_accounts` (from Users and Settings) | Hottest path (every webhook); removes a two-table copy |
| 5b | Store split and retiring category names | Storefront load; category migration already done |
| 5c | `users` / `team_members` / `subscriptions` and the smaller user tables | Smaller login check; depends on 5a |
| 5d | Settings split | Depends on 5a |
| 5e | Message ledger merge (MessageLogs into OutboundMessages; campaigns rename) | Biggest row saving; touches sends and webhooks, so it goes after the pipeline is stable |
| 5f | Label and group link tables | Contacts and inbox |
| 5g | Tickets, roadmap, add-on config, ad insights | Low traffic, low risk |
| 5h | Order items, customer addresses, money to NUMERIC, foreign keys | Data cleanup |

#### Phase 5 batch plan (14 Dec, after Phase 4; not started)
**What changed since this phase was written.** Phases 3 and 4 already took most of the speed the splits were for: the login check is one cached read of chosen columns (3.1), the webhook finds the account through an index (0005), the storefront is served from a cache with chosen fields (4.4), and store views no longer rewrite the store row (4.4c). What is left is mostly **correctness** (one fact in one place, money as exact numbers, foreign keys) and **row growth** in the message tables before launch traffic.

**Method: three releases per split, no maintenance window** (instead of the copy-in-a-window above):
1. **Expand, copy, write both.** A migration adds the table and copies the rows (runs at deploy, seconds at today's size). The code writes the old columns **and** the new table; reads stay on the old columns. A check script in `server/scripts/db-reports/` compares old and new and must show 0 differences on staging and production.
2. **Switch reads.** One module reads the new table; writes still go to both. Undo = redeploy release 1.
3. **Clean up**, at least a week later: stop writing the old columns; a migration drops them. Coolify backup first.

**Order (revised):**
| Batch | What | Why now | Size [Est] |
|---|---|---|---|
| 5a | `whatsapp_accounts`: one row per owner with the number, WABA id, token (encrypted, as today), source (manual keys or Facebook sign-up), display name, name status, quality, tier, account alert | Today the number and token live in **both** `Settings` (manual keys, win) and `Users` (Facebook sign-up, fallback); `services/outbound/credentials.js` picks, and the webhook looks in both (`routes/webhooks.js:41`). Two copies are where the display-name and re-register bugs came from | ~25 server files, 0 client |
| 5e | Message ledger: `MessageLogs` merged into `OutboundMessages`; campaign recipients from the ledger | Biggest row saving (about a third of message rows) before launch volume | `MessageLog` 15 files, `OutboundMessage` 10 |
| 5f | `contact_labels` and `contact_groups` link tables (replacing label copies in `Contacts`/`Conversations`, group names in `Contacts.tags`, `tagExpiry`) | Renaming a label or group becomes one row; counts by SQL | ~10 server, contacts and inbox pages read the same JSON |
| 5h | Money: 18 `FLOAT` columns in 8 models to `NUMERIC(12,2)` (in place, not a split); foreign keys after an orphan report | Exact amounts in billing, partner payouts, coupons. Sequelize returns `NUMERIC` as text, so every place that adds them needs `Number()`: checked file by file | 8 models plus their routes |
| 5b (small) | `store_counters` for POS order numbers (today `COUNT(*) + start`, `wastore.js:1046`, two sales at once can get the same number); retire the old category name fields | Real bug; category IDs have been live since 7 Dec | ~3 files |
| Later | 5c users / team / subscriptions split, 5d Settings split, rest of the store split, 5g tickets, roadmap, add-on config, ad insights | Low gain now that the login check and storefront are cached; revisit after launch | |

**Batch 5a.1 (release 1) in detail**
- Migration `0008`: `WhatsappAccounts` (id, `ownerId` → `Users` ON DELETE CASCADE, unique; `phoneNumberId` unique; `wabaId`; `accessToken` encrypted the same way as now; `source`; display number and a digits-only column; verified name and its status; quality; tier; account alert; timestamps). Copy rule = `resolveCredentials` today: manual keys in Settings win, otherwise the Facebook sign-up fields on Users.
- Before copying, a report lists owners whose two copies disagree (different number or WABA in Settings and Users) and numbers used by two owners. Those need a decision each; nothing is copied for them until decided.
- Every place that saves these fields also saves the new row (`services/whatsappAccounts.js`): Facebook sign-up (`routes/whatsappAuth.js`), manual keys (`routes/settings.js`), display name (`services/waDisplayName.js`), phone status (`utils/waPhoneStatus.js`), account alerts, disconnect, account deletion.
- Check script `server/scripts/db-reports/check-whatsapp-accounts.js`: row per configured owner, same number, WABA and token as the old columns.
- Tests: scratch Postgres copy and dual write; Jest for the module. On production after deploy: the check script shows 0 differences, then a real inbound and outbound message.
- 5a.2 switches `credentials.js`, the webhook lookup and the status screens to the new table; 5a.3 drops the old columns.
- **5a.2 is split by size:** the old columns are read in about 30 files (`settings.js` 34 reads, `whatsappAuth.js` 31, `templates.js` 20, `system.js` 14, `webhook.js` 10, `admin.js` 10, and about 25 files with 1-6). The old columns stay the source of truth until 5a.3, so a file still reading them is still correct; each part moves a group of readers.
  - **5a.2 part 1 on staging `268bce6` 14 Dec (health 200 through the deploy). Staging gets no webhooks and its one number is a real one, so messages are checked on production.** **Production `bbfea9c` 14 Dec (health 200 through the deploy), tests 594 passed; user checked a real inbound message (shown in the inbox) and an inbox reply (delivered to the phone).** Written 14 Dec: `services/outbound/credentials.js` (what the gateway, inbox, developer API, CTWA, store and usage sync send with) reads the owner's WhatsappAccounts row; the webhook (`routes/webhook.js`) and the legacy forwarder (`routes/webhooks.js`) find the owner of a number (or of a WABA with one number) there, number→owner kept a minute and cleared on every copy. If an owner has no row, both use the old columns as before, log `No WhatsappAccounts row for owner …` once and copy the row. Improvement: an owner with only a Facebook sign-up (no Settings row) is now routed by number too. Scratch Postgres: credentials from the table (manual and Facebook), number and WABA lookups, a number change is seen at once, a deleted row falls back and is copied again, no account = null. `npm test` 594 passed (new `phase5a2Credentials.test.js`; two tests now mock the new lookup).
  - **5a.2 part 2 on staging `c062191` 14 Dec (health 200 through the deploy). Checked as the staging account that has the number: dashboard connected (2K tier), template sync 200 (27 templates, 6 updated from Meta, 0 deleted), CTWA status 200; accounts without a number show not connected and sync 403 as before; 0 missing-row warnings and 0 errors in the log since the deploy. On production master `ba6bb04` 14 Dec 09:09 UTC (health 200 for 5 minutes through the deploy); user confirmed on production: incoming message, inbox reply, bulk broadcast and template sync all worked, no errors.** Written 14 Dec: every place that sends or calls Meta with the token now gets the number and token from the credentials helper (WhatsappAccounts, with the same fallback): campaigns and retries (`campaignProcessor.js`, `retryProcessor.js`), campaign send check (`messages.js`), form, checkout and landing-page automations, store customer OTP (`storeCustomerAuth.js`), template list, create, sync and delete (`templates.js`, 9 loads), platform and admin WhatsApp in `system.js` (6), admin alerts (`systemMessenger.js`, 2), health check of the platform number, ads (`meta-ads.js`, `metaAdsPublisher.js`), CTWA and dashboard connected checks; the webhook's media download, opt-out reply, FlowBot, CTWA welcome, auto-reply and AI-bot checks (one lookup per event); FlowRunner sends without its own copy (the gateway looks the owner up). 30 Settings loads changed in all; 7 now-unused `Settings` imports removed. **Still on the old columns (moved in 5a.3 with the writers):** voice calls (`CallService.js` passes its Settings row through about a dozen functions), account deletion, Settings and WhatsApp sign-up routes (`settings.js`, `whatsappAuth.js`), `admin.js`, number status (`waDisplayName`, `waPhoneStatus`, `waAccountAlerts`, display number guard, dashboard/CTWA/ads status fields on Users), the webhook's fallback lookup, and `waUsage.js`'s WABA-without-number fallback (no row for it). Checks: 331 relative requires in the 18 changed files resolve; scratch server: dashboard shows connected from the table for an owner with keys and not connected for one without; `npm test` 594 passed (`systemMessengerDirect.test.js` now mocks the helper).
  - **5a stopped after 5a.3 part 1 (user decision, 14 Dec).** Every reader uses the table; the old columns stay as write targets, kept in step by the save hooks (0 differences on production). The writer rewrite (`whatsappAuth.js` sign-up, `settings.js` manual keys) and the column drop are not done: sign-up cannot be tested end to end without a Facebook sign-in, and no production owner has used it yet. Revisit after launch, when real sign-ups exist. The three-part idea below is kept for then.
  - **5a reopened by the user 14 Dec ("complete it, step by step").** Steps: (1) rows without a number, (2) display name, phone status and alert writers, (3) `settings.js` manual keys, (4) `whatsappAuth.js` Facebook sign-up and disconnect, (5) what `/auth/me`, login and the Settings page send, (6) remaining readers (`waDisplayName`, `numberOwner`, admin clean-up, account deletion), (7) stop writing and drop the old columns, at least a week after step 6 is on production, Coolify backup first. Each step: staging, check, production, your confirmation.
  - **5a step 1 on staging `cb5dcc8` 14 Dec (1 of 24 health checks failed to connect at 10:24:09 UTC during the container swap, then OK; migration 0010 ran; start-up copy 1 owner same; 0 errors; as the staging account with the number: dashboard connected GREEN 2K, call status ready, template sync 200). On production master `8b6bfd1` 14 Dec 10:46 UTC (0 of 30 health checks failed); user confirmed dashboard and messages on production.** Written: migration `0010` lets `WhatsappAccounts.phoneNumberId` be empty (unique index kept; Postgres allows many empty); `accountFromSources` also makes a row for a token plus a WABA with no number (Facebook sign-up first, then manual keys); the start-up copy looks at those owners too; `credentials.js` treats a row without a number as not connected, so nothing sends from it. Checked on scratch Postgres (two partial sign-ups get two rows, the number added later updates the same row, down and up again) and by Jest (`phase5aWhatsappAccounts`, `phase5a2Credentials` extended); 611 server tests pass; expected schema updated.
  - **5a step 2 on staging `454b41d` 14 Dec (0 of 24 health checks failed; checked signed in as the staging WA owner "Bitslab Tech Products": status refresh 200 with GREEN, TIER_2K, name APPROVED; dashboard unchanged before and after; call status ready; template sync 200; the server log was not readable in that session, the first check as superadmin was blocked by an expired login). Quality, display-name and alert webhooks cannot be tried on staging; they are tried on production. On production master `f294813` 14 Dec 11:52 UTC (0 of 30 health checks failed); user confirmed dashboard and refresh status on production.** Written: `saveStatus(ownerId, patch)` in `services/whatsappAccounts.js` is the one function that writes a number's status (quality, limit, display name and its review state, alert, conversations). Only the status names in `STATUS_FIELDS` are accepted, never token or WABA. Today it writes the old User columns and the save hook copies the change to the table before it returns; step 7 changes only this function. Moved onto it: the quality-rating webhook (`routes/webhook.js`), the display-name webhook (`services/waDisplayName.js`), the account alerts (`services/waAccountAlerts.js`, which also reads the stored alert and limit from the table through `statusOf`), and the status refresh (`GET /whatsapp/status` in `routes/whatsappAuth.js`). `utils/waPhoneStatus.js` gets `phoneDetailsPatch(current, data)` (pure; `applyPhoneDetails(user, data)` stays for the Facebook sign-up flow, step 4) and `waAccountAlerts.js` gets `isAlertResolved(status)`. Checked on scratch Postgres (quality, display-name refresh, alert saved with its limit, closed by Meta, green tick clears a rejection, notifications, owner copy still in step) and by Jest (new `phase5a3SaveStatus`, alert, display-name and phone-status tests updated); 616 server tests pass. Not yet moved: the Facebook sign-up and disconnect (step 4), manual keys (step 3), the admin clean-up and account deletion (step 6).
  - **5a step 3 decision (user, 14 Dec): only complete manual keys are stored.** The table holds one complete account per owner, so a Settings save writes the manual keys when the number and token are both there, clears them when number, token and WABA are all empty (disconnect), and leaves them as they were for anything in between (accepted, no error, nothing could send from a part). Recorded because it changes what the Settings page shows after a partial save.
  - **5a step 3 on staging `0a2b041` 14 Dec (0 of 24 health checks failed; 0 errors in the server log since the deploy; as the staging WA owner "Bitslab Tech Products" via superadmin: Settings read, same keys saved with the masked token 200, keys unchanged, dashboard connected GREEN 2K, call status ready, template sync 200). Partial and empty saves were not sent to it (they would disconnect the only staging number); they are covered by the scratch-Postgres run of the real route and Jest. On production master `434e076` 14 Dec 16:33 UTC (0 of 30 health checks failed); user confirmed Settings save, dashboard and an outgoing message on production.** Written: `manualKeysPatch(current, keys)` in `services/whatsappAccounts.js` applies that rule; `POST /api/settings` uses it for the first save (create) and every later save instead of assigning the three columns itself (a masked token still means unchanged; first-save no longer stores a masked token). Same single `settings.save()`, so the other settings of the save are saved as before; at step 7 only this function changes to write the table. Checked by running the real route on scratch Postgres with Meta stubbed (complete keys, masked token with a new number, a part of the keys ignored while the other settings of that save are saved, disconnect clears keys and removes the table row, a token alone is not stored) and by Jest (`phase5a3ManualKeys`); 622 server tests pass. Still to do for the Settings code: the GET auto-heal that copies a Facebook sign-up into Settings (goes with step 5, when the page gets its WhatsApp fields from the table), and the readers in this file (profile photo, profile sync, subscribe WABA, test message) with step 6.
  - **5a step 4 on staging `9f838c8` 14 Dec (0 of 24 health checks failed; 0 errors in the server log since the deploy; as the staging WA owner via superadmin: Settings keys present, status refresh 200 GREEN TIER_2K APPROVED, dashboard connected, alert dismiss 200, call status ready, template sync 200; as Test (no number): dashboard not connected, status 400 'not fully connected' as before, alert dismiss 200, disconnect 200, still not connected). On production master `25243f1` 14 Dec 17:04 UTC (0 of 30 health checks failed); user confirmed dashboard, refresh status and an outgoing message on production. A real Embedded Signup was not tried.** Written: (a) a finding fixed on the way: a Facebook sign-up copies its token and number into Settings, so the table row used to say `source = 'settings'` and the sign-up's WABA was lost to `statusOf().signupWabaId` (it feeds the ads WhatsApp-link check). `accountFromSources` now keeps `source = 'user'` (and the sign-up WABA) when the Settings token and number equal the User's; no production owner has a sign-up, so nothing changes there. (b) `saveSignup`, `disconnect` and `clearManualKeys` in `services/whatsappAccounts.js` do the writes of `POST /whatsapp/exchange-token` and `DELETE /whatsapp/disconnect`; `POST /whatsapp/account-alert/dismiss` uses `saveStatus`. The sign-up route builds the number's status in a local object and saves it once at the end, so a refused number (409) or an error still saves nothing, as before. Checked by running the real routes on scratch Postgres with Meta stubbed, before and after the change: sign-up with hints, reconnect with another WABA (templates cleared; same WABA keeps them), a WABA with no number, a number used by another account (409, nothing saved), sign-up over manual keys, alert dismiss and disconnect: responses, User, Settings columns and the list of Meta calls are identical; the only difference is the table's `source` (`user` instead of `settings`). 627 server tests pass. Not tried against real Meta: the Embedded Signup needs the user.
  - **5a step 5 on staging `a4c1949` 14 Dec (0 of 24 health checks failed; 0 errors in the server log since the deploy; as the staging WA owner via superadmin: `/auth/me` number 732656509920133, GREEN, TIER_2K, APPROVED, sign-up WABA null; Settings keys number + WABA + masked token; status refresh 200 with the same values; `/auth/me` unchanged after it; dashboard connected GREEN 2K; call status ready; template sync 200; as Test: all fields null, no Settings keys, status 400 as before, dashboard not connected). On production master `d75def4` 14 Dec 17:27 UTC (0 of 30 health checks failed); user confirmed dashboard, Settings keys, refresh status and an outgoing message on production.** Written: what the API sends is built from the table, so it no longer depends on the old columns. `userFieldsOf(ownerId, user?)` (wabaId = the sign-up WABA, metaPhoneNumberId, display number, quality, limit, verified name, name status, alert, conversations) is added to `GET /auth/me` and the profile update; `settingsKeysOf(ownerId, mask)` replaces the three manual-key fields in `GET /settings` and `POST /settings` (the Facebook sign-up's too, token masked as before); the status-refresh reply and the sign-up reply are built from the same values. The Settings page auto-heal in `GET /settings` stays until the readers of Settings in `settings.js` move (step 6), because they still read the Settings columns. Only `Dashboard.jsx` (initial `isWhatsappConfigured` from `/auth/me`) and `Settings.jsx` / `Templates.jsx` (Settings keys, status reply) read these fields; `CampaignStep1.jsx` reads a quality field the Settings API never had. A manual-keys owner whose status was never refreshed now gets the number in `/auth/me` (was empty). Checked by running the real routes on scratch Postgres before and after for four owners (manual keys, Facebook sign-up, partial sign-up, no WhatsApp): `/auth/me`, `GET /settings`, the status refresh and the values after it are identical; 631 server tests pass.
  - **5a step 6 plan (14 Dec).** What still reads the old columns on the main path: (6a) the number-in-use guard (`utils/numberOwner.js`), the usage credentials fallback for a WABA without a number (`utils/waUsage.js`), the display-name webhook's account lookup (`services/waDisplayName.js`) and account deletion; (6b) the Settings readers in `routes/settings.js` (GET auto-heal, profile photo, profile sync, subscribe WABA, test message, the keys checked before a save) and in `routes/whatsappAuth.js` (status refresh credentials, heal-settings, register-phone, quality insights). What stays until step 7, because each is only a fallback or a bootstrap: the old-column fallbacks in `services/outbound/credentials.js`, `routes/webhook.js`, `routes/webhooks.js` and the apiNumberGuard, `routes/admin.js` fix-whatsapp-data (a one-shot cleanup of a past bug; to be removed with the columns), `routes/setup.js`, `utils/legacySchemaPatches.js`, the two models and `routes/auth.js` attribute exclusions.
  - **5a step 6a, written 14 Dec, not deployed:** `otherOwnerOfNumber` and `accountsOfWaba` in `services/whatsappAccounts.js`. The one-number-one-account guard now asks the table (a row exists only with a token and a number, which is what the old two-table check looked for). The usage credentials fall back to the table's row for a WABA with a token and no number (was Settings then User columns). The display-name webhook finds its account by WABA in the table and uses the row's number, token and display number. Account deletion now calls `disconnect` and `clearManualKeys`, which also clears the deleted user's WABA, number and status columns (before, only the token). Checked on scratch Postgres (number guard for sign-up and manual-keys owners, WABA lookup with decrypted token, usage credentials incl. a WABA without a number, deletion clears the row) and by Jest (`waDisplayName`, `waUsageCostFallback` updated); 631 server tests pass.
  - **5a step 6a on staging `2361418` (15 Dec).** Health 0 of 30 checks failed over 4 minutes. Checked in Chrome as superadmin impersonating the staging number owner "Bitslab Tech Products": `/auth/me` shows the number and quality rating, Settings shows the keys, templates list (27), the refresh status route answers, and the usage page answers with `connected`. As the Test user (no number), saving the owner's number is refused with 409 "already connected to another OneDash account" and the Test user's keys stay empty, so the number guard works from the table. Identity was confirmed on `/auth/me` before each step and impersonation was exited.
  - **5a step 6a on production, master `7ffdb6a` (15 Dec).** 631 tests passed first; production health 0 of 36 checks failed over about 5 minutes. User confirmed the dashboard, usage page and an outgoing message on production. Undo = redeploy master `d75def4`. Next: 6b.
  - **5a step 6b, written 15 Dec; on staging `11e158b`.** `keysOf(ownerId)` in `services/whatsappAccounts.js` (number, token, WABA from the account row). `routes/settings.js`: the keys on file for a save (validation against Meta, number-in-use check, `manualKeysPatch`) and for the profile update, WABA subscribe, profile photo, profile sync and test-message routes come from the table; the GET auto-heal (User columns copied into Settings) is removed, because the GET answer has come from the table since step 5. `routes/whatsappAuth.js`: status refresh, register-phone and quality-insights read the account row (its token, WABA, number and last status); `heal-settings` (the Settings page's repair button) now rebuilds the row with `syncOwner` and reports what was missing. One visible difference: for an owner whose number was found by the status refresh, heal-settings says \"already correctly configured\" instead of copying the number into the old Settings column. Checked on scratch Postgres by a before/after run of 10 routes for 5 owner kinds (manual keys, sign-up, partial sign-up, none, sign-up with empty Settings keys): every reply and every Meta call (method, path, token) identical, except that heal-settings message; 635 tests pass.
  - **5a step 6b checked on staging (15 Dec).** Health 0 of 30 checks failed over 4 minutes. In Chrome as superadmin impersonating \"Bitslab Tech Products\" (identity confirmed on `/auth/me`): GET Settings shows number, WABA and masked token; saving the same keys (masked token) answers 200 with the keys unchanged; status refresh 200 (GREEN, TIER_2K); quality-insights 200; profile sync 200; test message with masked keys 200 \"Credentials verified\"; heal-settings \"already correctly configured\". Subscribe-WABA answered 400 with Meta's own \"(#200) Permissions error\": the request carries the same token and WABA as before (the scratch comparison showed identical Meta calls), so this looks like the staging app lacking the subscribe permission on that WABA, not a change from 6b; it was not compared with the previous release. As the Test user (nothing connected): Settings keys empty, status refresh, subscribe-waba and heal-settings refuse with the \"not connected / not configured\" messages.
  - **5a step 6b on production, master `856364f` (15 Dec).** 635 tests passed first; production health 0 of 36 checks failed over about 5 minutes. User confirmed Settings, refresh status and an outgoing message on production. Undo = redeploy master `7ffdb6a`. 5a code is now done; step 7 (stop writing the old columns, remove the fallbacks, drop the columns) waits at least a week (earliest 22 Dec 2026) and needs a Coolify backup first.
  - **5a.3 split in three, written 14 Dec.** Part 1 (readers, below), part 2 (writers and the API shape), part 3 (drop the old columns, at least a week after part 2 is on production, Coolify backup first).
  - **5a.3 part 1 on staging `0928bdc` 14 Dec (health 200 through the deploy; checked as the staging manual-keys account with the number: dashboard connected, quality GREEN, tier 2K Limit, name APPROVED; call status `ready` with limit 2000; CTWA status 200 with the same flags as the old rule; template sync 200). On production master `8eef884` 14 Dec 09:39 UTC (4 of 30 health checks failed to connect, at 09:39:24-09:39:55 and 09:43:43 UTC, then OK to the end; the 5 minutes also covered the container swap); user confirmed on production: dashboard, Calls page and real messages all worked.** Written: the remaining internal readers use the table. New `statusOf(ownerId, user?)` in `services/whatsappAccounts.js` gives tier, quality, verified name, name status, display number, alert and 24-hour count in the User column names (`hasAccount`, `hasToken`, `signupWabaId` too), from the row, or from the User columns when the owner has no row. Switched: dashboard status fields, CTWA and ads checks (`ctwa.js`, `meta-ads.js`, `metaAdsPublisher.js`), the API-to-API number guard (`apiNumberGuard.js` reads `WhatsappAccounts.phoneDigits`, plus owners with no row yet), the whole call feature (`metaCalling.js` looks the number and token up by the owner on the Settings row it is given, call status and the add-on sweep read the table, auto-messages send through the gateway), account deletion's calling switch-off, call template creation. Tests: `phase5a3Readers.test.js` (new), `calls.test.js` and `phase3Batch2.test.js` mocks updated; 599 pass; checked on scratch Postgres (status for sign-up, manual-keys, partial sign-up and empty owners; guard query; call sweep query) and a scratch server (dashboard 200). **Left for part 2:** `settings.js` and `whatsappAuth.js` (read and write), `waDisplayName.js`, `waPhoneStatus.js`, `waAccountAlerts.js`, the quality-rating save in `webhook.js`, `numberOwner.js`, `admin.js` clean-up script, and the User fields `/auth/me` and the Settings page return to the client (Dashboard, Settings, Templates and CampaignStep1 pages read them).
  - **Decision for part 2:** a Facebook sign-up can stop half way with a token and a WABA but no number (`whatsappAuth.js` saves them first). The table needs a number today (`phoneNumberId NOT NULL`), so such an owner has no row and the old columns still hold that state. Part 2 makes `phoneNumberId` nullable (a new migration; a unique index allows many NULLs) so the row can hold it, then the User columns can go.
- **5a.1 on staging `0a9392e` 14 Dec (health 200 through the deploy); check script on staging: 1 owner with a number, 1 row (manual keys), 0 differences, 0 owners with two numbers, 0 shared numbers.** **Production `6d9ec73` 14 Dec (one failed health check at 07:22:59 during the restart, then ok), tests 591 passed; check script on production: 6 owners with a number, 6 rows, all from manual keys (Facebook sign-up also writes Settings, `whatsappAuth.js`), 0 differences, 0 owners with two numbers, 0 shared numbers. 5a.1 COMPLETE; next 5a.2 (switch readers).** Written 14 Dec: Migration `0008-whatsapp-accounts.js` (table, `ownerId` FK cascade + unique, `phoneNumberId` unique, `phoneDigits` index; `expected-schema.txt` updated, a fresh database differs only by this table); model `models/WhatsappAccount.js` (token encrypted like the old columns; added to `services/encryptStoredTokens.js`); `services/whatsappAccounts.js`: the copy rule (`accountFromSources`), `syncOwner`, `syncAll` at every start (also catches saves the old version made during a deploy), save hooks on User and Settings (instance saves, saves in a transaction after the commit, bulk updates, Settings deletes; user deletes cascade). A copy problem is logged and never fails the save. Changed from the plan: no copy inside the migration (the start-up copy does it with the same code as the hooks). Check: `node scripts/db-reports/check-whatsapp-accounts.js` (owner ids and counts only). Scratch Postgres with encryption on: manual keys only, Facebook only, both same number, both different numbers (manual wins, status not copied, listed by the check), none, number without token; then quality change, manual token cleared (falls back to Facebook), change inside a transaction, bulk update, Settings deleted, number already owned by another owner (logged, row missing, listed), token added later, disconnect, user deleted. `npm test` 591 passed (new `phase5aWhatsappAccounts.test.js`; token job test now counts 3 columns; the gateway source guard ignores `settings`/`user`).

**Batch 5e in detail (14 Dec)**
- **Today a campaign recipient is two rows.** The gateway writes an `OutboundMessages` ledger row (status, times, pricing, error code, `campaignId`, `contactId`, `wamid`) and `campaignProcessor.js` also writes a `MessageLogs` row (`messageId` = the same wamid, `phone`, upper-case status, `error`, `metaTimestamp`, `clickedButton`, `retryCount`, `retryAfter`, `errorCode`, `inboxPayload`, the rich inbox card, which is large). The webhook updates both. Counts, charts, the usage page and the plan limit already read the ledger; only the recipient list, retargeting, the retry queue and a few totals still read `MessageLogs`.
- **What moves onto `OutboundMessages`:** `inboxPayload` TEXT, `retryCount` INT default 0, `retryAfter`, `clickedButton`, `metaTimestamp` BIGINT. Everything else already exists there (`errorReason` for `error`, `toPhone` for `phone`, status in lower case).
- **Readers of `MessageLogs` (56 references, 15 files):** `messages.js` (retarget list, campaign detail logs, live updates, campaign delete), `webhook.js` (status update, cached card on first delivery, 131049 retry scheduling, button click), `retryProcessor.js` (the retry queue: status `RETRY_PENDING` and `retryAfter`), `scheduler.js`, `campaignProcessor.js` (resume list, creates), `billing.js:699`, `dashboard.js`, `quotaUsage.js`, `admin.js`, `webhooks.js`, `logRetention.js`, `AccountDeletion.js`, `backfill.js`.
- **5e.1 (expand and dual write):** migration `0009` adds the five columns; backfill copies them from `MessageLogs` onto the ledger row with the same wamid; every place that writes those fields on a `MessageLog` also writes them on the ledger row (found by the gateway's `outboundId` or by wamid); check script `scripts/db-reports/check-message-ledger.js` compares per campaign (recipient rows, status, retry fields) and lists campaign rows without a ledger row. Nothing reads the new columns yet.
- **5e.1 on staging `824e672` 14 Dec (health 200 through the deploy; migration 0009 ran; start-up copy: 3 rows in 2 campaigns; 0 errors in the log). On production master `8b6bfd1` 14 Dec 10:46 UTC (0 of 30 health checks failed); check-message-ledger.js on production: 14,650 MessageLogs rows (14,642 with a Meta message id), 0 recipients without a ledger row, 0 copied-field differences, recipient counts equal in every campaign; 3 campaigns differ by 1 to 14 recipients (delivered in MessageLogs, read in the ledger: the ledger marks a message read when the customer replies or taps a button, MessageLogs does not; failed and sent identical; the ledger also holds 68 to 289 `retried` rows per campaign, superseded attempts that the recipient list will hide). The check script now counts delivered, read and clicked as one bucket and prints the reply-inferred reads as information. User confirmed on production: dashboard, message in and message out worked. A small real broadcast (the live copy path in the campaign send) is still to be tried; do it and run check-message-ledger.js again before 5e.2 is promoted.** Written: migration `0009` (5 columns on `OutboundMessages`, expected schema updated), `services/outbound/recipientExtras.js` (`mirror()` writes the fields on the ledger row without touching `updatedAt`, never throws; `backfill()` copies from `MessageLogs` by wamid, one campaign at a time, run in the background at start-up), the ledger status update now stores Meta's timestamp, mirrors in `campaignProcessor.js` (Meta time, inbox card), `webhook.js` (retry scheduling, button click) and `retryProcessor.js` (the retry is a new ledger row; the retry fields are carried onto it in all 5 outcomes, plus the delivery-window deferral), the ledger model leaves the large `inboxPayload` out by default (`defaultScope`), `scripts/db-reports/check-message-ledger.js`. Checked on scratch Postgres (migration up/down/up, backfill and re-run, mirror by id and wamid, status timestamp, check script flags then clears) and a scratch server (start-up copy runs); `phase5eRecipientExtras.test.js` (new); 609 server tests pass.
- **5e.2 (switch readers):** the recipient list, live updates, retargeting, retry queue, cached card, billing and quota totals read the ledger; the API keeps the same fields (upper-case status, `phone`, `error`, ...), so no client change; a retried row shows once (the `retried` row is hidden).
- **5e.2 split in two (15 Dec).** 5e.2a = the screens and totals: recipient list, live feed, retarget list, resume list, billing and quota totals. 5e.2b = the processing paths that also write: webhook (cached inbox card, 131049 retry scheduling, button click) and the retry queue (`retryProcessor.js`).
- **5e.2a, written 15 Dec; on staging `eb9b727`.** New `services/outbound/recipients.js`: `toRecipient()` gives a ledger row the old MessageLog shape (upper-case `status`, `phone`, `messageId`, `error`, `metaTimestamp`, `clickedButton`, `retryCount`, `retryAfter`, numeric `errorCode`), `listPage`, `changedSince`, `forRetarget`, `sentPhones`, `countedByCampaign`. `routes/messages.js` (campaign detail list, live feed, retarget list) reads it; `routes/billing.js` (messages counted per campaign) and `utils/quotaUsage.js` (messages this month, ledger rows from source campaign and campaign_retry that did not fail) read the ledger; `campaignProcessor.js` resume list reads ledger phones (digits compared on both sides). Left out of lists: `retried` (superseded attempt) and `queued` (still being sent, as MessageLogs had no row yet). The live feed sends a retried row once with the status `RETRIED`, and `CampaignDetails.jsx` removes it (the one client change; an open old tab shows the stale row until it reloads). Visible differences, all chosen: a reply or button tap shows the message as read (the counters above the list already said so); the failure text is the ledger's one wording (the 24-hour-window reason now says so); a retried message keeps one row with a new id (ticked rows from a page opened before the release will not match for a retarget; open the page again). Checked on scratch Postgres with 11 recipients (sent, delivered, read, reply-inferred read, clicked with a button, two failures, retry pending, retried then delivered, a number without a contact, one queued): detail list, live feed and page 2 identical to the old routes apart from those differences; retarget for ALL, DELIVERED, FAILED, SENT, CLICKED, RETRY_PENDING, READ and for ticked rows, the resume list, the billing count and the quota count match the old MessageLogs queries (retarget DELIVERED and READ differ only by the reply-inferred read); 641 server tests pass.
- **5e.2a checked on staging (15 Dec).** Health 0 of 30 checks failed over 4 minutes. In Chrome as superadmin impersonating \"Bitslab Tech Products\" (identity confirmed on `/auth/me`): the 2 existing broadcasts (2 and 1 recipients, all `SENT`; staging gets no Meta status webhooks) return 200 for the detail list and the live feed, the log rows have exactly the old field set, the list sizes equal the counters (sent 2 and 1). Staging has no delivered, read, failed or retried recipients, so those cases are covered only by the scratch-Postgres comparison; the production check (a small real broadcast, then `check-message-ledger.js`) is what covers them live.
- **5e.2a on production, master `277c34d` (15 Dec).** 641 tests passed first; production health 0 of 36 checks failed over about 5 minutes; `check-message-ledger.js` before the release: 0 problems (24 reply-inferred reads shown as information). User checked on production: Broadcast History and the broadcast page open, live updates work, one real broadcast to 1 contact was delivered and then showed read when the person read it; the script after it: 14,652 MessageLogs rows (14,644 with a Meta id), 0 problems. The user saw \"1 delivered, 1 read\" on the History card and \"read 1, delivered/unread 0\" on the page for the same broadcast: that is the one shared breakdown (`client/src/utils/campaignCounts.js`): the card's Delivered includes read, the page's delivered/unread tab is delivered minus read. Not a change from 5e.2a. Undo = redeploy master `856364f`. Next: 5e.2b.
- **5e.2b, written 15 Dec, not deployed.** `routes/webhook.js`: the inbox card on first delivery and the 131049 retry count come from the ledger row (`findCampaignMessage`: wamid, campaign only; loads the cached card with `unscoped()`), not from MessageLogs; the status, 131049 and button-click updates of the old MessageLogs row stay as the dual write (`findLogByMessageId`), to be removed in 5e.3. `utils/retryProcessor.js`: the retry queue is the ledger rows with status `retry_pending`, `retryAfter` due, source campaign or campaign_retry (`retryJob()` gives each row the fields the old code used and an `update()` that writes the old MessageLogs row by wamid, best effort); a retry whose campaign or template is gone is set to `failed` in the ledger (`failRetry`) so it leaves the queue (before, such a row stayed pending in the ledger); the contact is marked Not on WhatsApp by phone variants, because the ledger keeps digits only. Visible differences: a deleted campaign's still-pending retry rows now end as failed instead of waiting forever; a delivery report arriving after the campaign was deleted now still creates the inbox card (the ledger row outlives the campaign). Checked on scratch Postgres by a before/after run of the real `processRetries` (two passes) and the real webhook handler with Meta stubbed: 7 queue rows (retry succeeds, 131049 again with 1 and with 3 retries done, 131026, 131047, not yet due, campaign gone) and 4 webhook events (delivered with a cached card, a message that is not a campaign message, 131049 scheduling, 131049 exhausted): every ledger row, MessageLog row, inbox message and send was identical except the two differences above (and a contact stored with '+', matched by phone variants in the new code; the old code matched the exact stored text, which is what the new variants also include); 643 server tests pass.
- **5e.3 (stop and drop):** campaign sends stop writing `MessageLogs`; the table is dropped at least a week later, with a Coolify backup first; retention and account deletion move to the ledger.
- **5e.3 part 1 (stop writing), written 15 Dec together with 5e.2b, not deployed.** Nothing writes `MessageLogs` any more: `campaignProcessor.js` no longer creates a log row per recipient (the Meta send time and the inbox card go on the gateway's ledger row through `mirror()`; the unused friendly-error table is gone), `routes/webhook.js` no longer updates a log row for a status, a 131049 retry or a button click (the clicked button is saved on the campaign message's ledger row; the opt-out count per campaign now finds the campaign through the ledger row, a reader the 5e.2 list had missed), `utils/retryProcessor.js` only changes ledger rows. The MessageLog model, the table and its historical rows stay: `routes/messages.js` still deletes a deleted campaign's old rows, account deletion and log retention still clean them, the start-up copy and the check script still read them. Unused imports of the model removed from `webhooks.js`, `dashboard.js`, `admin.js`. Checked on scratch Postgres by a whole campaign through `processCampaign` (5 contacts + 1 manual number; sent, failed by Meta code, failed by network), a resume pass, the list route, delivered/read/button-tap webhooks: old code (writes both) and new code give the same ledger rows, list, inbox messages and contact statuses; the only difference is the 6 MessageLogs rows no longer written. The retry/webhook scenario gives the same ledger, inbox and contact results as 5e.2b. 643 server tests pass. **Undo caution:** once this is on production and real campaigns have run, redeploying the code from before 5e.2b would make the retry queue read MessageLogs again, which has no rows for those campaigns, so retries waiting at that moment would be stranded; undo by fixing forward or by redeploying master after 5e.2a only if no retry is pending (check the `retry_pending` count first).
- **5e.2b + 5e.3 part 1 on staging, `e3fff17` (15 Dec).** Health 30 of 30 ok for four minutes after the push. Checked as the staging WhatsApp owner: campaign list and both campaign detail pages and the live feed answer 200 with the right counts (SENT 2 and 1). The server error log has no new errors (only the 5 old ones from 13 Dec). Staging gets no Meta webhooks, so the delivery card, button tap and 131049 retry are only proved on production, with a small real broadcast.
- **5e.2b + 5e.3 part 1 on production, master `8730ffc` (15 Dec): real broadcast checked.** Sent, delivered, read and the inbox card worked. Found: a tapped quick-reply showed under Clicked but without the button name (no per-button tab). Cause: `inferReadFromReply` sets the status to clicked and tells open pages at once; the button text was saved a moment later, so the page's refresh saw the click without the text (before 5e.3 the one MessageLogs update carried both). Fix (written, not deployed): the button text is saved in the same update as the clicked status (`clickedButton` option of `inferReadFromReply`), and a repeat tap on another button notifies the page again. Scratch check: at the moment the page is notified the ledger row already holds status clicked and the button text. The check script's one "copied fields differ" recipient (campaign `0e003371…`, 1 recipient) is expected after 5e.3: the old MessageLogs row no longer follows the ledger, so a click or read after 15 Dec makes the two differ; the script is retired in part 2.
- **Broadcast detail: button tabs (15 Dec, with the button-name fix).** The generic Clicked tab is replaced by one tab per pressed button ("👆 Yes", "👆 No") right after Read; clicks saved without a name get "👆 Other"; "All clicked" shows only when there are two or more of these tabs. Retarget on a button tab or Other sends exactly the people on it (or the ticked ones), and the new broadcast is named `[Retarget - Yes] …`. Client only (`CampaignDetails.jsx`, `Campaigns.jsx`); the build passes and lint shows the same 3 older errors as before.
- **Button-name fix + button tabs on staging, `a9bae08` (15 Dec).** Health 30 of 30 ok. Checked as the staging WhatsApp owner with test-only fake recipients injected into the page's response (nothing written anywhere): tabs read Read, All clicked 4, 👆 Yes 2, 👆 No 1, 👆 Other 1, Delivered unread, Awaiting, Failed; the Yes tab lists only the 2 Yes recipients and its button says "Retarget Yes (2)"; pressing it opens the new broadcast named `[Retarget - Yes] test` in custom-subset mode with 2 recipients (not sent). Real button taps (name saved in the same write as the click) can only be tried on production.
- **Button press history (15 Dec, after 5e), written, not deployed.** Until now a message kept one pressed button, so a customer who pressed Delhi, Goa and Kerala showed only the last. Migration `0011-ledger-click-history`: nullable JSONB `clicks` on `OutboundMessages` ([{b: button, at: time}] in press order; added without a table rewrite; the existing `clickedButton` of each row is copied in as its first entry). `recipientExtras.addClick()` appends in one SQL statement (so presses arriving together are all kept, capped at 100), sets `clickedButton` to the latest and bumps `updatedAt`; called by `inferReadFromReply` before the status changes and the page is told, so it replaces the webhook's old `mirror({clickedButton})`; only campaign messages keep presses. The recipient shape gains `clickedButtons` ([{button, at}]; old rows give just their latest). Broadcast detail: a button tab lists everyone who ever pressed it (each person once per button), the Details column lists all the buttons a person pressed with the last in bold, and a "Latest answer only" switch (off by default, shown only when someone pressed two or more different buttons) puts each person under their last answer only; retarget follows the view on screen. Account deletion now also clears the ledger's `inboxPayload`, `clickedButton` and `clicks` of the campaigns (it only cleared MessageLogs before; found while adding the column). Scratch check: Delhi, Goa, Kerala, Goa on one message gives presses Delhi/Goa/Kerala/Goa with Goa latest; Yes then No gives both; a pre-existing click is copied by the migration; a non-campaign message keeps none; three simultaneous presses keep all three; list route returns `clickedButtons`. 646 tests pass; `db:check-schema` MATCH 1589 after refreshing `expected-schema.txt`; client build passes. Undo: redeploy the previous master (the extra column does no harm).
- **Button press history on staging, `5994c94` (15 Dec).** Health 30 of 30 ok; migration 0011 ran (the detail and live routes answer 200 and return `clickedButtons`). Checked as the staging WhatsApp owner with test-only fake recipients injected into the page's response (nothing written): tabs Goa 2, Yes 1, No 1, Delhi 2, Kerala 1, Other 1, All clicked 5; the Goa tab lists the person who pressed Delhi, Goa, Kerala and the one who pressed only Goa, with the Details column "Delhi, Goa, Kerala"; "Retarget Goa (2)"; the "Latest answer only" box shows because someone pressed several buttons; turning it on gives Goa 1, No 1, Delhi 1, Kerala 1 and the Yes tab goes away; "Retarget Goa (1)". Real presses can only be tried on production.
- **Phase 5.1, POS and online order numbers (15 Dec; was "5b small"), written, not deployed.** New table `WaStoreCounters` (migration 0012: storeId + kind 'online'/'pos' → value, foreign key to the store with ON DELETE CASCADE). `services/storeCounters.js` `nextOrderNumber()` takes the next number in one statement inside the order's transaction: the counter row is created on first use at the store's current count of that kind (so numbering continues where it is), then raised by one; concurrent sales queue on the row, a failed sale uses no number. POS now saves number and order in one transaction (before: COUNT with no lock, two sales at once got the same number, and a deleted order's number came back); the online order keeps its SERIALIZABLE transaction and retries up to 3 times on a serialization failure (`retryOnSerializationFailure`). Scratch check: store with 3 POS and 1 online order continues at POS-1004 / ORD-1002; a new store starts at POS-1001; 8 sales at once gave POS-1005..1012 with no duplicate; a failed sale used no number; 3 serializable online orders gave ORD-1003..1005; the counter goes with its store. 652 tests pass; `db:check-schema` MATCH 1597 after refreshing `expected-schema.txt`. **Not done here:** retiring the old category name fields: the plan said "weeks after stage 3" (5 Dec), names are still written everywhere as a fallback, so it stays for later.
- **Phase 5.3, money columns to NUMERIC(12,2) (15 Dec; was "5h", money half), written, not deployed.** Migration `0013-money-columns-numeric`: 18 columns change from FLOAT to NUMERIC(12,2) in one transaction, each value rounded to two decimals, defaults kept: Coupons (discountValue, minPurchaseAmount, maxDiscountCap), MetaAdCampaigns.dailyBudget, NfcOrders.amount, TechPartnerEarnings (planPrice, commissionRate, commissionAmount), TechPartners (commissionValue, totalPayouts, pendingBalance), TechPartnerPayouts (planPrice, commissionValue, commissionAmount), Transactions (amount, discountApplied, upgradeCredit), Users.techPartnerBalance. Before changing anything the migration stops with the column named if a value is not a number or is 10 billion or more. `scripts/db-reports/check-money-columns.js` shows the same read-only (rows, values, cannot-convert, more-than-two-decimals; counts only) so it can run on production first. The 8 models use `models/moneyType.js` (DECIMAL(12,2) with a getter that returns a plain number), so no route, response or screen changes; checked there is no raw read, literal or SQL aggregate on these columns (`Transaction.sum('amount')` parses DECIMAL to a number). Scratch check: guard stops on a 1e11 value and changes nothing; the migration converts all 18 with the right defaults; `down` returns all 18 to double precision; models give numbers (799, 0.3, 19.99), `Transaction.sum` gives 799, writing 1000.456 stores 1000.46, balance + 5.55 = 15.56. 676 tests pass; `db:check-schema` MATCH 1597 after refreshing `expected-schema.txt`. **Before production: a Coolify backup (each ALTER rewrites its table) and the check script on production.** **Not done on purpose:** the 57 foreign keys (each needs a delete rule decision and a production orphan report) and Phase 5.2 labels/groups tables (renaming a group and group counts are already single SQL statements, so the benefit is already there; the rewrite would touch contacts, campaign targeting, flows and 6 client pages) both move to "later".
- **Phases 5.1 + 5.3 on staging with the press history, `e86a349` + NFC fix `38b67c5` (15 Dec).** Health 30 of 30 after the first push (and 1 of 24 failed during the container swap of the second); migrations 0012 and 0013 ran (server started, money endpoints answer). As superadmin: `/purchases/stats` totalRevenue 600 and `/purchases` rows give `amount`, `discountApplied`, `upgradeCredit` as numbers; coupons, tech partners and plans answer 200. Found and fixed on the way (older than this release, also on master): the admin NFC orders list answered 500 because it asked for `Users.phoneNumber`, the column is `Users.phone`; now 200 with 1 order and the reply keeps the name `phoneNumber`. The staging error log has only the two 500s from before the fix. A real POS sale was not made on staging (it would add an order and take stock from a store); the counter was proved on scratch Postgres. **Production waits on:** a Coolify backup, the money check script run on production (`node scripts/db-reports/check-money-columns.js`, "Cannot be converted: 0"), then one release of the press history, 5.1 and 5.3 together.
- **Press history, Phase 5.1 and Phase 5.3 on production, master `acc52b5` (15 Dec).** 677 tests passed first; Coolify backup taken 07:42 UTC the same day; the money check on production showed 0 values that cannot convert and 0 rounded (Coupons 2 rows, Transactions 10, Users 20, the rest empty); production health 0 of 40 checks failed over about 5 minutes; `npm run db:check-schema` on production: MATCH 1597 items. User confirmed: POS sale works, admin NFC orders list works, all worked. Undo = fix forward (the new column types are read fine by older code, but older code does not show press history or use the counters); last resort the backup.
- **5e.3 part 2 (drop MessageLogs), written 15 Dec 2026 (user chose to do it early; Coolify backup 09:19 UTC the same day, the week was a precaution, not a technical need).** Migration `0014-drop-message-logs.js` (`DROP TABLE IF EXISTS`; `down` rebuilds the empty table, checked to restore the old structure exactly). Removed: `models/MessageLog.js`, the delete in `routes/messages.js`, the MessageLogs steps in `AccountDeletion.js` (content strip now only on the ledger rows) and `logRetention.js` (and the `LOG_RETENTION_PRUNE_MESSAGELOGS` setting), the start-up copy in `index.js` and `recipientExtras.backfill`, section 1 of `services/outbound/backfill.js`, the `metaTimestamp` patch in `legacySchemaPatches.js`, `scripts/db-reports/check-message-ledger.js`, the MessageLogs line in `phase0-production-checks.sql`. `expected-schema.txt` regenerated on a fresh scratch database (1575 items, the only difference from before is the table). New test `phase5e3DropMessageLogs.test.js` (no app code names the table or requires the model); 85 suites, 680 tests pass; retention, deletion purge and ledger backfill run on a scratch database without the table.
- **5a step 7, part 1 (code stops using the old WhatsApp columns), written 15 Dec 2026 (user chose to do it early, backup 09:19 UTC).** `WhatsappAccounts` is now the only place the account is kept. `services/whatsappAccounts.js`: removed the copy rule (`accountFromSources`, `differences`, `syncOwner`, `syncAll`), the save hooks on User and Settings, the missing-row fallback and `reportMissingRow`; the writers write the table directly: `saveStatus` (webhooks, status refresh), new `saveManualKeys` (Settings page: number and token both present = saved as source `settings`, status kept for the same number and cleared for another; all empty = a manual account is removed but a Facebook sign-up is not; a part of the keys changes nothing), `saveSignup` (source `user`; a WABA, business or number it cannot find keeps the old one; the Meta business stays on `Users.metaBusinessId`), `disconnect` (account removed, business cleared; `clearManualKeys` gone). Number caches (webhook owner lookup, API-to-API guard) are cleared by hooks on the `WhatsappAccount` model. Other changes: `credentials.js` has no old-column fallback; webhook and legacy webhook no longer look the number up in Settings/Users; `apiNumberGuard` reads only `phoneDigits`; `heal-settings` only reports what is missing; removed the admin `fix-whatsapp-data` one-shot, `clearResolvedAlert`, the start-up copy in `index.js`, the two token columns from `secretBox`/`encryptStoredTokens`, `metaAccountAlert` patch, `check-whatsapp-accounts.js`. Models `User` (11 fields) and `Settings` (3 fields) no longer list the columns; **the columns stay in the database until part 2** (migration `0015`, a later release after a Coolify backup), so the previous version still starts and the deploy has no error window. Kept: `Settings.webhookVerifyToken`, `Users.metaBusinessId`. Tests: `phase5aAccountWriters.test.js` (new, replaces three copy-rule tests); 83 suites, 675 tests pass; writers run on a scratch Postgres (manual keys, status, number change, sign-up refused for another owner's number, sign-up, disconnect, token encrypted at rest). **Undo caution:** after this release the old columns are no longer updated, so do not redeploy an older version (its start-up copy would overwrite the table with the stale columns).
- **MessageLogs drop + 5a step 7 part 1 on production, master `48f603a` (15 Dec).** Check script on production before: 6 owners with a number, 6 rows (1 manual keys, 5 Facebook sign-ups), 0 differences, 0 owners with two numbers, 0 shared numbers. 675 tests passed on master; production health 0 of 38 checks failed over about 5 minutes. Staging checked signed in as the staging number owner via superadmin impersonation (identity confirmed): `/auth/me` number, GREEN, TIER_2K, APPROVED; Settings keys; saving the same keys with the masked token 200 and unchanged; status refresh, quality insights, payment method, 27 templates, dashboard status fields and the campaign page (2 recipients) all 200. Undo: do not redeploy an older master (the old columns are stale now); backup 09:19 UTC is the last resort. Next: user confirms real behaviour on production, then a fresh Coolify backup and migration 0015.
- **MessageLogs drop confirmed on production by the user (15 Dec): messaging and Settings all worked.** Coolify backup 11:45 UTC (6.61 MB, 6 s).
- **5a step 7 part 2 on production, master `514773e` (15 Dec).** 678 tests passed first; production health 0 of 38 checks failed over about 5 minutes. Migration 0015 ran at start-up. Production `npm run db:check-schema`: MATCH 1559 items. User confirmed Settings, status refresh, an outgoing message and quality insights all worked. **5e.3 part 2 and 5a COMPLETE.**
- **Retiring the old category name fields (started 15 Dec 2026, user: "one by one").** Production check (`scripts/db-reports/check-category-ids.js`, read-only, counts and store ids): 8 stores, 8 converted, 0 not converted; 0 of 125 products with a name but no id, 0 whose name differs from their row; 0 subcategory gaps; 0 stores whose name list differs from the rows. The user created no store after 1 Dec. Remaining work, one release each: (1) new stores start on ids, (2) readers move to the rows (product screens, spreadsheet import, storefront, product feed, sitemap and SEO pages), (3) stop writing the names, then drop the 5 `WaStores` columns and `WaProducts.category` / `subCategories` after a Coolify backup.
  - **Step 1, written 15 Dec, on staging:** the create-store route (`routes/wastore.js`) now calls `syncStoreQuietly(newStore.id, { force: true })` (new `force` option in `services/storeCategories.js`): the new store gets its `WaCategory` rows from any categories it was created with and `categoryIdsSyncedAt` set, then the response reloads the store. A failure is logged and leaves the store on names, as before. Tests in `storeCategories.test.js`; 84 suites, 680 tests pass; run on a scratch Postgres (empty store converted with 0 rows, store with 2 categories + 1 subcategory + a product gets 3 rows and the product its id, a product added later still gets its row through the normal hook).
  - **Step 2, written 15 Dec, on staging:** the three admin-dashboard reads that return category names (`GET /api/wastore`, `GET /api/wastore/by-slug/:slug`, `GET /api/wastore/:storeId/products`) now compute the name fields from the `WaCategory` rows at reply time (the existing `projectStoreCategories` / `projectProductCategories`, already used by the storefront, product feed, sitemap, SEO pages and llms.txt), instead of trusting the stored name columns. The storefront and the category editor already read from the rows; these were the remaining readers. Tests: 84 suites, 682 tests pass. Checked on a real scratch Postgres: renamed a category row directly, leaving the stored name columns stale on purpose, then called the three routes through a real Express app — all three returned the new name, proving they no longer depend on the stored names being kept in sync. **Promoted to production, master `fb273e3` (15 Dec):** 682 tests passed first; production health 0 of 38 checks failed over about 5 minutes. Checked live on staging as the Better Bee owner beforehand (store list, by-slug and product list all correct, 508 products).
  - **Step 3, part 1 (stop writing the names), written 15 Dec, on staging.** Every write path that used to put a name on a product or a store and let the whole-store sync notice it now resolves straight to the row's id instead, and never writes the retired name columns (`WaStores.categories/categoryImages/hiddenCategories/categoryDetails/subcategories`, `WaProducts.category/subCategories`) for a converted store:
    - New `resolveCategoryIds(storeId, { category?, categoryId?, subCategories? })` (`services/storeCategories.js`): finds or creates the category (and subcategory) rows for names given, under the store's own lock. `categoryId` (not a name) is for when only the subcategories changed -- the product's own id is already the right answer, no name is read.
    - Product create, product update, the bulk category/subcategory assignment, and the spreadsheet import's "write" step (`routes/wastore.js`) all use it now; a product update changing only subcategories resolves by the product's own `categoryId`, never by its (possibly never-written) category text. Deleting a product (one or in bulk) no longer re-syncs the whole store at all -- nothing about a delete depends on it.
    - `services/storeCategoryEdits.js` (the id-based category editor) stops writing the retired fields back to the store and to products; it still relinks `categoryId`/`subCategoryIds` when a category is dropped or merged, and still rewrites `homepageCollections`, `collectionProducts` and `megaMenu`, which are name-keyed by design and stay that way.
    - The general store-update route drops the retired fields from what it persists for a converted store. `commands/migrateCategoryIds.js --apply` now skips a store that is already converted (re-syncing it from the name fields is no longer safe), with a dry run still showing what they say.
    - A store not converted yet (there are none in production) is completely unaffected: every one of these keeps the old write-the-name-and-sync behaviour for it.
    - Tests: 84 suites, 693 pass, including unit tests for `resolveCategoryIds` and a rewrite of `storeCategoryEdits.test.js`'s assertions (the retired fields now stay at whatever they said before an edit; the old "the name-based sync finds nothing to change" safety net is gone because nothing calls that sync on a converted store any more). Checked on a real scratch Postgres end to end: created a product with a brand-new typed category (row created, categoryId set, the text columns stayed null); a second product reused it (no duplicate row); renamed the category by id; **an unrelated price-only save on the first product never touched the renamed row or its row count** (the exact danger this step has to avoid); changed a product to a different new category; bulk-assigned a category+subcategories to two products in one resolve; imported two new products sharing a new category and two subcategories (each row made once); deleted a product (no category rows touched). Checked live on staging as the Better Bee owner: created a product with a brand-new category (row created, text stayed null), a price-only update left it untouched, delete and cleanup both worked. **Promoted to production, master `f4f9a1b` (15 Dec):** 693 tests passed first; production health 0 of 38 checks failed over about 5 minutes.
    - **Two bugs this release caused, found auditing every remaining reader before Step 3 part 2 (drop) and fixed the same day, master `6c476fc` then a `featuredCategories` fix:** (1) the Media Manager's "find usages" / "replace everywhere" tool read/wrote `WaStores.categoryImages` directly; for a converted store that column had already stopped being kept in sync, so a category image set via the id-based editor was invisible to it. Fixed to read/clear the category row's own `image` field for a converted store. (2) `featuredCategories` (the Visual Editor's "featured categories" picker, `VisualEditor/SectionCategories.jsx`) was wrongly swept into this step's retirement -- it is a list the owner picks with no WaCategory row of its own to read back from, unlike the five fields that really are retired. The fix had the general store-update route silently drop it on every save to a converted store (every store), so no owner could change their featured-categories selection since the `f4f9a1b` deploy, and a renamed or deleted category would never be cleaned out of it. Reverted to rewriting it exactly like `homepageCollections` (`services/storeCategoryEdits.js`). Checked on real Postgres through the real routes: a converted store saves `featuredCategories` normally, and it follows a rename. Checked live on staging: Better Bee's real 7-entry `featuredCategories` list round-trips through a save unchanged (it would have come back empty before this fix). **Promoted to production, master `0a80f71` (15 Dec):** 693 tests passed first; production health 0 of 38 checks failed over about 5 minutes.
  - **Step 3, part 2 (drop the 7 old columns), written 15 Dec, on staging.** Migration `0016-drop-old-category-name-columns.js` drops `WaStores.categories/categoryImages/hiddenCategories/categoryDetails/subcategories` and `WaProducts.category/subCategories` in one transaction (catalog change, no table rewrite). Kept on purpose: `WaStores.featuredCategories` (not one of the retired fields -- see the bug above). `down` adds all 7 back empty, with their old defaults.
    - Models no longer define the 7 columns. `services/storeCategories.js`'s `STORE_FIELDS` and `syncStore`'s own `WaProduct.findAll` no longer select them (the only store this machinery still runs for, a brand-new one, never had them anyway). `services/storeCategoryEdits.js`'s `STORE_ATTRS`/`PRODUCT_ATTRS` trimmed the same way. `routes/sitemap.js` and `routes/productFeed.js`'s explicit `WaProduct` attribute lists no longer name `category`/`subCategories`. `commands/migrateCategoryIds.js` now skips an already-converted store on a dry run too, not just `--apply` (there is nothing left to show). `scripts/db-reports/check-category-ids.js` is marked obsolete in its header (its whole job was comparing these columns against the rows).
    - Tests: 84 suites, 693 pass. `storeCategoryEdits.test.js`'s fixture no longer builds itself by running the name-based `syncStore` (that capability is gone); it seeds its WaCategory rows directly, as the real one-time conversion would have left them. `storeCategories.test.js`'s `syncStore` tests on a store with legacy-looking name data now expect an empty conversion (nothing is read any more), not a real one.
    - Checked by actually running migration 0016 on a fresh scratch Postgres (not just against the trimmed attribute lists with the columns still physically there): `db:check-schema` MATCH after regenerating `expected-schema.txt` (only the 7 columns gone, nothing else); a full product/category flow through the real routes (create with a new category, reuse, rename by id, an unrelated price save leaving the rename untouched, a category change, a subcategory-only change resolving by the product's own `categoryId`, bulk assignment, import, delete) all passed with the columns physically absent; the Media Manager and `featuredCategories` fixes re-checked the same way; `commands/migrateCategoryIds.js` dry run and `--apply` both skip an already-converted store cleanly against the migrated schema; a store's GET reply still recomputes `categories` etc. fresh from the rows (same names, no column behind them).
    - **Promoted to production, master `4e1e8a6` (17 Dec),** after a Coolify backup taken 16 Dec 03:28 UTC (after both bug fixes; the restore point). 693 tests passed (one unreproduced one-off failure in a first run, nine clean reruns). Production health stayed 200. Production `npm run db:check-schema`: MATCH 1552 items. User opened a live store's category page: working. **Category-ids retirement COMPLETE.**
- **`DB_SCHEMA_MODE` removed (17 Dec, user: migrations as the only mode).** `index.js` start-up now only runs migrations; the `sequelize.sync()` branch and `utils/legacySchemaPatches.js` are deleted (production and staging had run `migrations` since 13 Dec, so nothing changes for them). A new empty database is built by the baseline migration: checked by booting the server on a fresh scratch database with the variable unset (all 17 migrations ran, `/api/health/ready` 200, `db:check-schema` MATCH 1552); 693 tests pass. Every table or column change now needs a numbered migration. **Promoted to production, master `7b1f604` (17 Dec):** 693 tests passed first; production health stayed 200; user confirmed the Health page shows `7b1f604`. No backup (no database change). `DB_SCHEMA_MODE` can be deleted from Coolify.
- **5a step 7, part 2 (drop the old WhatsApp columns), written 15 Dec 2026.** Migration `0015-drop-old-whatsapp-columns.js` drops 11 columns on `Users` (`fbAccessToken`, `wabaId`, `metaPhoneNumberId`, `metaDisplayPhoneNumber`, `metaQualityRating`, `metaTier`, `metaVerifiedName`, `metaNameStatus`, `metaAccountAlert`, `metaConversations24h`, `metaConversationsFetchedAt`) and 3 on `Settings` (`metaPhoneNumberId`, `metaAccessToken`, `metaBusinessAccountId`) in one transaction (catalog change, no table rewrite); the two Settings indexes on them go with the columns. Kept: `Settings.webhookVerifyToken`, `Users.metaBusinessId`. No guard comparing the table with the old columns: after part 1 the columns are stale on purpose (a disconnect after part 1 leaves them filled), so the check is the one run on production before part 1 (0 differences). `down` adds the columns back empty. `expected-schema.txt` regenerated (1559 items); checked on a fresh scratch database: the only differences from before are the 14 columns and 2 indexes, `down` restores the old structure exactly, the account flows and retention run with the columns gone; `phase5a7DropColumns.test.js`; 84 suites, 678 tests pass. Production: release part 1 first, then this migration after a fresh Coolify backup (the values in these columns are not copied anywhere else).
- **Tests:** scratch Postgres for the migration, backfill and dual write; Jest for each writer; after each release on production a real small campaign (send, delivered and read, a button click, and a retry if one can be provoked).

#### Leftover plan (17 Dec 2026, after the category names and the sync removal)
**Where the splits stand.**
| Split | State |
|---|---|
| 5a `whatsapp_accounts` | Done on production (old columns dropped, 0015) |
| 5e message ledger (`MessageLogs` into `OutboundMessages`) | Done on production (table dropped, 0014) |
| 5.1 store order counters (was "5b small") | Done on production (0012) |
| 5.3 money to `NUMERIC(12,2)` (money half of "5h") | Done on production (0013) |
| Category names retired (rest of "5b") | Done on production (0016, 17 Dec) |
| 5.4 foreign keys (the other half of "5h") | **Pending**; the report script is written (below). Found 17 Dec: **50** uuid reference columns without a key now, not 57 (later migrations added some) |
| 5.2 label and group link tables ("5f") | Pending, optional: you chose to skip it for now; do it only if renaming a label/group or the counts become a real problem |
| 5g tickets, roadmap votes, add-on config, ad insights, invoice counter | Pending, low traffic. Two have a real bug and are worth doing first: the invoice-number counter kept inside the `SystemConfig` JSON (two payments at once can get the same number) and roadmap votes saved as a JSON array without a lock (votes can be lost) |
| 5c users/team/subscriptions, 5d Settings split, rest of the store split | Later: the login check and storefront are cached, so the gain is small; revisit after launch with measurements |

**Order of the leftover work**
| Batch | What | Method | Needs from you |
|---|---|---|---|
| L1 | 5.4 foreign keys, part 1: read-only orphan report | `node scripts/db-reports/check-fk-orphans.js` on staging and production (counts only). Shows per column: parent, can be empty, rows, orphans, proposed rule | Run it in the Coolify terminal on both and paste the output |
| L2 | 5.4 part 2: decide and clean up | Per column with orphans: clear the value or delete the row. A rule for the `DECIDE` columns (billing and legal records, team links). Migration cannot add a key while an orphan exists | Decisions; a Coolify backup before any clean-up |
| L3 | 5.4 part 3: add the keys | Migration 0017 (and 0018), in groups: pure children `CASCADE`, history links `SET NULL`, then the `DECIDE` group. Keys added `NOT VALID`, then validated, so no long lock. Then `AccountDeletion.js` and `StoreDeletion.js` lose the hand-written delete lists they no longer need | Backup, then approval for each production push, as always |
| L4 | 5g bug fixes: invoice counter table, roadmap votes table | Same three-release method as the earlier splits (copy and write both, switch reads, drop) | Approval per release |
| L5 | Live checks that were never done | Real Embedded Signup with a real number (since the account table), a real campaign with a button click and a retry, the staging webhooks (staging gets none; only production can be checked) | You, with a real phone number |
| L6 | 5.2, 5c, 5d, rest of 5g, Phase 6 | Only when a measurement or a bug asks for it | Decide later |

**5.2 labels and groups: what the code looks like (17 Dec, read before any change)**
- A contact belongs to a group by carrying the group's **name** in `Contacts.tags` (text array). Groups are rows in `Groups`, but many writers add tags without a group row (Facebook sign-up and plan tags, landing page, API v1, flow actions, demo form, billing and admin plan changes): about 20 write sites in 13 files. `tagExpiry` (JSON, tag name to date) is read by the nightly scheduler and written by `AutoTagger`.
- A contact's labels are a JSON copy `{id, name, color}` in `Contacts.labels`; a conversation has its own copy in `Conversations.labels`, **sent whole by the client** (`PATCH /conversations/:id/labels`). Renaming or deleting a label rewrites both tables with SQL (`rewriteLabels`); filtering contacts by label is a text match on the JSON (`LIKE '%"id":"..."%'`).
- Readers: group and label counts, campaign targeting, contact filters, flows, retry and campaign variables, inbox badges (6 client files read `labels` and `tags` as they are today).

**5.2 design (rechecked 17 Dec; labels first, groups need a decision)**
- **Recheck finding, groups:** the first design turned every tag without a group row into a group row. That would show "App User", "Plan: ...", "demo request" and the like on the Groups page and count them toward the plan's group limit (`getGroupCount` counts group rows), so it changes behaviour and could block an owner from creating groups. The two problems a group link table was meant to fix are already fixed: renaming a group moves its contacts in one SQL statement (5.21, `renameContactTag`) and member counts are one SQL count (`countTags`). **Recommendation: no group link table now;** keep `tags` (a Postgres text array) and `tagExpiry`. Revisit only if group filters get slow (then a GIN index on `tags`, not a split).
- **Labels:** link tables fit well: labels have real ids, and the JSON copies carry a name and colour that only `rewriteLabels` keeps in step.

| Table | Columns | Replaces |
|---|---|---|
| `ContactLabels` | contactId, labelId, position (place in the list), createdAt; primary key (contactId, labelId); both keys `ON DELETE CASCADE`; index on labelId | `Contacts.labels` |
| `ConversationLabels` | conversationId, labelId, position, createdAt; same | `Conversations.labels` |

- **Release 1, written 17 Dec (migration `0017-label-link-tables`), no behaviour change:** the two tables; a copy of every label entry that points to a real label of the same account (entries that do not, such as the flow fallback badge `{id: "<name>"}`, the old `{label, color}` shape or another account's label, are left out and counted); a trigger on `Contacts` and `Conversations` that mirrors `labels` into the links on insert and on any update that sets `labels` (an update of status or tags does not run it). Nothing reads the links yet. `db:check-schema` now also lists triggers (1576 items). Check script `scripts/db-reports/check-label-links.js`: counts only, `Differences: 0` expected. Tested on scratch Postgres: odd shapes, duplicates, Sequelize create/save/bulkCreate, raw SQL, `rewriteLabels` rename and delete, label/contact delete cascade, undo and redo of the migration. Soft-deleted conversations keep their links, as they keep their JSON.
- **Release 1 promoted to production, master `3bd5d63` (17 Dec),** after a Coolify backup 17 Dec 09:55 UTC (restore point). Staging checked first: `check-label-links.js` Differences 0 with a tag added in the inbox (1 conversation link), `db:check-schema` MATCH 1576. 693 tests passed. Production health 200 except one probe during the container switch. Production check: Contacts 2 rows / 2 links, Conversations 1 / 1, 0 left out, Differences 0, triggers 2/2; `db:check-schema` MATCH 1576 (user confirmed 17 Dec) = RELEASE 1 COMPLETE.
- **Release 2, written 17 Dec:** `services/labelLinks.js` (`labelsByOwner`, `withLabels`, `hasLabelWhere`) reads the links joined to `Labels`. Switched: inbox chat list (`GET /chat/conversations`), the conversation's contact (`GET /chat/conversations/:id/contact`), the tag save reply (`PATCH .../labels`, now returns only real labels), Contacts page list and its tag filter (`GET /contacts`, the JSON text match replaced by an indexed `EXISTS`; a value that is not a label id matches nothing), `GET /contacts/by-phone/:phone`, the contact save reply (`PUT /contacts/:id`), Click-to-WhatsApp leads, and the flow condition `{{contact.labels}}`. Reply shape unchanged. **Changed on purpose:** a flow "add tag" step for a tag that does not exist no longer adds a fallback badge (it would not show any more); it logs and skips. **Kept until release 3:** `rewriteLabels` (keeps the JSON copies in step, so the socket payloads that carry the conversation row and an undo to release 1 still show current names) and the trigger. Tested on scratch Postgres over HTTP (a renamed label shows its new name without the JSON rewrite, order kept, filter with search, bad and injected filter values give 0 rows); 693 Jest tests.
- **Release 2 staging check (17 Dec, user):** tag rename shows the new name after a reload; check script Differences 0. The open chat kept the old name until reload (this was already so before release 2: the screen holds its own copy). Fixed in the client, staging `bfe4be2`: when Manage Tags closes, the open chat and the chat list take the current names and colours and drop deleted tags (`client/src/utils/labelCatalog.js`).
- **Release 2 promoted to production, master `aa3c13a` (17 Dec),** with the inbox tag refresh fix, after the user's staging check (rename updates the open chat at once). No table change, so no backup; undo = redeploy master `3bd5d63`. 693 tests passed; production health 200 throughout. Production check by the user done (17 Dec): tag rename shows at once; check script Contacts 2/2, Conversations 1/1, Differences 0, triggers 2/2 = **RELEASE 2 COMPLETE**. **Release 3 earliest 24 Dec**, Coolify backup first.
- **Release 3, done early on the user's call (17 Dec, after Coolify backup 17:38 UTC, then 18:17 UTC before production):** every tag writer goes through `services/labelLinks.js` (`setLabels`, `addLabels`, `removeLabels`, `addContactLabelsByPhone`; only labels of the row's own account kept): contact edit, add (the tag picked in "Add contact" is now saved; it used to be dropped), import, chat tags, chat delete (clears its tags), demo form, flow add/remove tag steps. `rewriteLabels` removed: rename needs nothing, delete removes links by the foreign key cascade. Migration 0021 drops the 0017 triggers and functions and both `labels` JSON columns; `down` rebuilds them from the links. `check-label-links.js` now checks other-account links, same positions, and that the column and triggers are gone. Staging `5ec7118`: check Differences 0, MATCH 1640, contact tag add/rename/filter/remove/delete tried in the app (chat tags not tried live: no chats on the superadmin account). **Production master `07e6009` (with 5g release 2):** health 200 throughout; user's check Contacts 2/2, Conversations 1/1, Differences 0, MATCH 1640 = **RELEASE 3 COMPLETE, 5.2 labels COMPLETE**. Never redeploy a master older than `07e6009`; restore point = backup 18:17 UTC.
- **Release 3 (a week later, backup first):** the six label writers (`contacts.js` PUT, `chat.js` conversation labels, `contact.js` demo form, `FlowRunner` add/remove label, `labels.js`) write the links through one module; socket payloads get `labels` from the links; `rewriteLabels`, the trigger and both `labels` columns are dropped.

#### 5g: invoice counter and roadmap votes (design 17 Dec)

What the code does today:

| Item | Today | Real risk found |
|------|-------|-----------------|
| Invoice number | `utils/invoiceNumber.js` locks `SystemConfigs` row 1, reads `settings.invoiceConfig.currentInvoiceSequence`, saves +1. Two payments at once are already safe. | Every admin settings save puts the counter back. The invoice panel saves `invoiceConfig: {...form}` with the value from when the page loaded; about 8 other admin pages send the whole `settings` back, and 10 more server writers (NFC catalog, tech partner assets, plan rates, notification events, linked admin, manual payment) read, change and save the whole JSON with no lock. A payment in between, then a save, sets the counter back: the next invoice reuses a number, hits the unique `invoiceNumber` key, and that customer gets no invoice. Also: the number is taken in its own transaction before the PDF and the insert, so a failed insert leaves a gap in the series. |
| Roadmap upvote | `routes/support.js` POST `/roadmap/:id/upvote` reads `voters` (JSON array) and `upvotes`, changes them in memory, saves. No lock. | Two people voting on the same item at once: one vote is lost and the count is wrong. The admin page gets every voter id. |

Design (two releases, not three: the old copies are kept in step in release 1, so an undo to the old code stays safe, and reads can switch at once):

- **Migration 0018:** `InvoiceCounters` ("name" PK, "nextValue" INTEGER NOT NULL CHECK > 0, "updatedAt"), one row `invoice` copied from `currentInvoiceSequence` (else `invoiceStartNumber`, else 1). `RoadmapVotes` ("itemId" → RoadmapItems ON DELETE CASCADE, "userId" → Users ON DELETE CASCADE, "createdAt", PK (itemId, userId), index on userId), copied from each item's `voters` (only real users, duplicates once); each item's `upvotes` set to its vote count.
- **Invoice number (`utils/invoiceNumber.js`, `withNextInvoiceNumber`):** one transaction locks the counter row, skips any number already used, hands the number to the caller, which makes the PDF and inserts the invoice in that same transaction, then raises the counter. A failed insert rolls back: no gap, no duplicate. The value is also written into `settings.invoiceConfig.currentInvoiceSequence` with one `jsonb_set` (kept for an undo and for anything still reading it).
- **Settings saves:** `PUT /api/system/settings` drops any incoming `currentInvoiceSequence`. `GET /api/system` shows the counter table's value. The invoice panel's "next number" box saves through `PUT /api/invoices/counter` only when the admin changed it; that refuses a number already used.
- **Roadmap vote:** one transaction locks the item row, deletes the user's vote or adds it, then sets `upvotes` and the `voters` copy from the votes table. `hasVoted` comes from the table, for admins too (the admin page uses it).
- **Check:** `scripts/db-reports/check-5g.js` prints the counter vs the JSON copy, whether the next number is already used, and per item votes vs `voters` vs `upvotes`.
- **Release 2 (a week later, backup first):** stop writing `currentInvoiceSequence` and `voters`, drop the `voters` column, remove the key from the JSON.
- **Undo after release 1:** redeploy the previous master; the copies are current. Votes or invoices made by the old code after an undo are not in the new tables: before going forward again, rerun the copy (the check script shows it).
- **Release 1 written 17 Dec:** migration 0018; `utils/invoiceNumber.js` (`withNextInvoiceNumber`, `setNextInvoiceNumber`, `readInvoiceCounter`); `InvoiceService.generateAndDeliverInvoice` takes the number, makes the PDF and inserts the invoice in one transaction; `routes/system.js` drops the incoming counter and shows the table's value; `PUT /api/invoices/counter`; the invoice panel sends the next number only when changed (live preview shows it); `routes/support.js` votes through `RoadmapVotes` under the item lock, `hasVoted` for admins too (`AdminSupport.jsx` uses it). Scratch Postgres: odd voters (duplicates, a deleted user, text, null, an object) copied right; 15 invoices at once got 15 different numbers in a row; a used number skipped; a failed insert and a second call for the same payment used up no number; a stale settings save left the counter alone; next number 9 refused (used); 30 users voting at once = 30; one user clicking 5 times at once stays consistent; cascades on user and item delete; down/up. `expected-schema.txt` 1592 items. 693 tests passed.
- **Release 1 on staging `bc967a5` (17 Dec):** check script (user): counter 3, JSON copy 3, next `INV-2026-0003` not used, 2 invoices, no roadmap items, Differences 0. Checked in Chrome as superadmin (Settings → Taxation & Invoices): a notes-only save sent no counter request and the box stayed 3; next number 1 refused ("Invoice INV-2026-0001 already exists", 409); 5 saved and shown after a reload; set back to 3, notes restored. Roadmap: test item "5g vote test (delete me)" suggested; on Support → Roadmap a vote shows 1 with the mark filled after a reload, taking it back shows 0; on the admin roadmap the same, left at 1 vote for the check script. A direct hand-made settings request got 403 (CSRF), so the stale-counter save was tested only on scratch. Not tried: a real payment on staging.
- **Release 1 staging check by the user (17 Dec):** check script after the votes: test item votes 1, voters 1, upvotes 1, missing 0, extra 0; counter 3, Differences 0.
- **Release 1 promoted to production, master `b25db0d` (17 Dec),** after Coolify backup 14:47 UTC (restore point; the migration resets roadmap upvotes to the real vote count). 693 tests passed; production health 200 from 14:48 to 14:56 UTC. Production check by the user done (17 Dec): counter 4, JSON copy 4, next `BLTK/26-27/004` not used, 3 invoices, no roadmap items, Differences 0; Taxation & Invoices shows 4 = **RELEASE 1 COMPLETE**. Undo: redeploy master `aa3c13a` (the JSON copies are current). **Release 2 earliest 24 Dec**, backup first: stop writing `currentInvoiceSequence` and `voters`, drop `voters`, remove the JSON key.
- **Release 2, done early on the user's call (17 Dec):** `utils/invoiceNumber.js` no longer mirrors the counter into the settings; the vote count reads `RoadmapVotes` only; models lose `voters` and the `currentInvoiceSequence` default. Migration 0020 removes `settings.invoiceConfig.currentInvoiceSequence` and drops `RoadmapItems.voters` (`down` puts both back from the tables). Existing invoices untouched. `check-5g.js` rewritten. Staging `773fc8c` (check Differences 0); **production master `07e6009`** after Coolify backup 18:17 UTC: user's check counter 4, next `BLTK/26-27/004`, old copy gone, Differences 0, MATCH 1640 = **RELEASE 2 COMPLETE, 5g COMPLETE**. Never redeploy a master older than `07e6009`.

#### 5.4 foreign keys (17 Dec)

Orphan report (`scripts/db-reports/check-fk-orphans.js`, 50 columns) on staging and production 17 Dec: the only broken links were `OutboundMessages.contactId` (production 1208, staging 3: deleted contacts) and `Users.planId` (staging 1). The user asked for the best choice; decided from the code:

| Group | Rule |
|-------|------|
| Accounts are never removed from `Users` (account deletion marks the row 'deleted'), so a key to Users only stops mistakes | |
| Money and usage records: Invoices (user, payment), Transactions.userId, OutboundUsages, WaUsageDailies, MessageBillings, TechPartnerEarnings, TechPartnerPayouts (user, partner), ApiUsageLogs.userId; team owner `Users.parentUserId` | BLOCK (no automatic delete) |
| Account data (contacts, chats, calls, templates, media, labels, groups, settings, tickets, vCard logs, campaigns, device tokens, quick replies, auto-tag rules), store categories by store, notices by plan | CASCADE |
| Optional links: created-by, plan, partner, referred-by, store customer, product category, category parent, API key, roadmap suggester, vCard of an enquiry | SET NULL |
| `OutboundMessages` (contact, campaign, conversation, actor, owner) | No key: history. A deleted contact keeps its id, so a retarget skips that person instead of messaging the bare phone |

Choices that differ from the first proposal: category parent SET NULL, not CASCADE (the store category sync deletes old categories before re-pointing their children); vCard enquiries are leads kept after the vCard is deleted ("Unknown vCard"), so `vcardId` became nullable with SET NULL. Ambiguous parents from the code: Coupons, Users and TechPartnerPayouts `techPartnerId` → TechPartners; TechPartnerEarnings.referrerId → Users.

- **Written 17 Dec:** migration 0019 (45 keys, 10 indexes on child columns whose parents are really deleted; clears links to missing rows before a SET NULL key; any other broken link stops the migration with a clear error, and nothing is applied). Account deletion now keeps a buyer's partner payout rows (commission records, like payments) and switches off, instead of deleting, a partner profile that has payouts; the admin partner delete answers 409 "has payout records" (page shows the message). `check-fk-orphans.js` shows the final rule and whether the key exists. Scratch Postgres: the guard stopped on 21 test invoices without a payment (nothing applied), ran after cleanup; a user on a missing plan cleared; children of missing parents refused; hard delete of a user with invoices blocked; unused plan delete clears its users; vCard delete keeps the lead; parent category delete keeps the sub-category; conversation delete removes its calls; store delete removes its categories; partner with payouts blocked; a full account deletion with no failed part (partner switched off, payout kept, account data gone, user row 'deleted'); down/up. `expected-schema.txt` 1647 items. `storeDeletion.test.js` now allows a cascading table in the store list. 693 tests passed. Coolify backup 17 Dec 15:11 UTC taken before starting.
- **Staging `803d15d` (17 Dec, user):** check-fk-orphans every key present (`-` only on OutboundMessages), 0 columns with orphans (staging's user on a deleted plan cleared: 26 → 25 with a plan); check-schema MATCH 1647.
- **Promoted to production, master `a585e14` (17 Dec),** after Coolify backup 15:11 UTC (restore point). 693 tests passed; production health 200 from 16:48 to 16:56 UTC. Production check by the user done (17 Dec): every key present (`-` only on OutboundMessages; 1208 deleted-contact ids there as expected), 0 columns with orphans, check-schema MATCH 1647 = **5.4 COMPLETE**. Undo: `node scripts/migrate.js down --yes` once (drops the keys and indexes), then redeploy master `b25db0d`.

Rules that apply to every batch: staging first, then a check, then production; a fresh Coolify backup before anything that deletes data or columns; `npm test` before each production push; no `sequelize.sync()` any more, so each change is a numbered migration with `expected-schema.txt` regenerated.

Outside the database plan, with their own tracking: plan IDs (next: M6), the 67-fix audit items #6 and #26 (deferred to last), the SEO deferred items, the add-on marketplace AI pricing decision (H5).

### Phase 6: Scale-out (when needed) · Risk: low to medium
- Redis for shared caches, socket adapter, job locks (one process runs each job) and counters.
- Partitioning (section 8.7).
- A read replica only if reports start slowing down the main database [Est: not before about 100 active accounts].

---

## 10. How much the app has to change

**Where tables are used today** (server files that import the model, excluding tests):

| Model | Server files | Client files reading its fields directly |
|---|---|---|
| User | 65 | `parentUserId` 14, `planStatus` 6, `teamPermissions` 3, `metaPhoneNumberId` 3 |
| Settings | 42 | `metaAccessToken` 2 |
| Plan | 26 | — |
| Contact | 23 | — |
| WaStore | 16 | Every store page uses the store object (about 30 files) |
| ChatMessage | 15 | — |
| Conversation | 14 | — |
| Message / WaProduct | 11 each | — |
| MessageLog | 9 | — |

**How the change is contained:** each area gets one data module that hides its tables. Routes call the module, not the tables, and the API keeps its current response shape. A split then changes the module and the routes that bypass it, and the browser sees the same JSON.

| Phase | Server files | Client files | Share of codebase touched [Est] |
|---|---|---|---|
| 0 Safety net | ~5 (new migration setup, `index.js`) | 0 | <1% |
| 1 Bug fixes | ~15 | ~4 | ~3% |
| 2 Indexes | ~4 migrations, ~10 models (index declarations) | 0 | ~2% |
| 3 Query fixes | ~40–60 | 0 | ~10% of server |
| 4 Traffic | ~10 | ~25 | ~8% of client |
| 5 Splits | ~90 (User and Settings users move to modules) | ~5–10 (only where a field name changes) | ~20% of server |
| 6 Scale-out | ~10 | 0 | ~2% |

**Overall [Est]:** about a quarter of the server code is touched once, and under a tenth of the client. Most screens don't change, because the API shape is kept.

---

## 11. Production risk

| Phase | What could break | Who notices | Mitigation | Rollback |
|---|---|---|---|---|
| 0 | Migration baseline doesn't match production | Nobody (no change applied) | Compare with the production export; dry run on a copy | Revert config |
| 1 | A fix changes behaviour someone relies on (deletes, sync) | Store owners, admins | Tests per bug; staging run; release notes | Revert commit |
| 2 | Unique index fails because of duplicates; index build slows writes briefly | Nobody if the duplicates are merged first | `CONCURRENTLY`; duplicate report approved first | Drop index |
| 3 | A query returns fewer columns than a screen uses; cache shows stale plan or status for seconds | Any user | Response-shape tests; cache cleared on change; short time limits | Revert commit; turn caches off with one switch |
| 4 | Old cached storefront pages call removed endpoints; socket missing an event | Shoppers, dashboard users | Keep old endpoints one release; fallback poll | Redeploy previous client |
| 5 | Copy misses rows; a route still reads the old column; payment or webhook path breaks | Everyone on that area | Maintenance window; row and checksum report; module switch with old columns kept; test messages and a test payment before reopening | Switch the module back (before clean-up) |
| 6 | Redis outage | All (if caches depend on it) | Memory fallback; Redis only for shared state | Turn the Redis switch off |

**Why now is the right time** [Prod plus Est]
- Production is about 103 MB with tens of users, so each copy step takes seconds and a maintenance window can be a few minutes.
- After launch, at your stated volume, message tables grow by about 2.4 million rows a month [Calc]. Copies, unique-index clean-ups and foreign-key checks then get slower and riskier every month.

**Production-specific notes**
- Production runs `master`, which is behind `staging`. Promote `staging` first, so both databases start from the same baseline.
- The uncommitted changes in this tree (`metaAccountAlert` column, `server/services/waAccountAlerts.js`, Settings and WhatsApp changes) add a column via start-up SQL (`server/index.js`). That must become migration 1 once migrations exist.
- Order placement, payment callbacks and the webhook must be tested end to end after each split that touches them (5a, 5b, 5e).

---

## 12. Expected gains

| Measure | Now | After phases 1–5 | Source |
|---|---|---|---|
| Reads (30 days, your load) | 25.2 million | ~3.5 million (−86%) | [Calc] audit section 7 |
| Writes (30 days) | 17.1 million | ~12.3 million (−28%) | [Calc] audit section 7 |
| Rows counted by usage checks | ~35 billion | under 1 million | [Calc] |
| Message rows stored per month | ~2.4 million | ~1.65 million (−31%) | [Calc] |
| Storefront product rows per page view | Whole catalogue, every store's products scanned | 24 at most, one store's rows only | [Code] |
| Storefront queries per page view | ~7, uncached | 1–2, mostly cached | [Est] |
| Background queries per open hour per tab | ~1,300 (pollers) | Near 0 (socket push) | [Calc] from the intervals in 3.2 |
| Call sweep queries per day | 21,600 | Only while a call rings | [Calc] |
| Queries per inbound message | 25–40 | ~8–12 | [Est] |
| Queries per campaign recipient (send plus reports) | ~45 | ~12 | [Est] |

**How to measure the real effect:** record `pg_stat_statements` and the table statistics (`seq_scan`, `seq_tup_read`, `idx_scan`) for a week before phase 1. Run the same scripted workload on staging before and after each phase, and compare total calls, rows read and time per query.

---

## 13. Not covered, and assumptions

- Admin-only menus (superadmin pages) are covered only where they share code with user menus.
- Mobile app traffic is not counted.
- Files no scan read in full: `retryProcessor`, `services/outbound/reconcile.js`, `outbound/backfill.js`, billing `create-order` and `verify-payment` bodies, `waUsage.syncRange`, support image uploads, `processAndStoreBuffer`.
- Line numbers are from the working tree on 11 December 2026 and will move as code changes.
- [Est] items are design judgements, not measurements.

### Coverage checklist (sidebar → section)

| Sidebar entry (`client/src/components/Sidebar.jsx`) | Section |
|---|---|
| Dashboard | 2.1 |
| WhatsApp › Live Chat | 2.2 |
| WhatsApp › Voice Calls | 2.3 |
| WhatsApp › Bulk Broadcast | 2.4 |
| WhatsApp › Broadcast History | 2.5 |
| WhatsApp › Contacts | 2.6 |
| WhatsApp › Templates | 2.7 |
| WhatsApp › WhatsApp Settings | 2.8 |
| WhatsApp › Team | 2.9 |
| WhatsApp › Usage & Spend | 2.10 |
| Growth Hub › Ads Command Center | 2.11 |
| Growth Hub › CTWA Connect | 2.12 |
| Digital veCard | 2.13 |
| Online Store | 2.14, 2.15 |
| Media Manager | 2.16 |
| Automation › FlowBot Builder | 2.17 |
| Refer & Earn | 2.18 |
| Add-ons Market | 2.19 |
| Reports | 2.20 |
| Support | 2.21 |
| Settings (all tabs), Billing | 2.22, 2.8 |
| Every page (timers, login check, socket) | 3 |
| Background jobs | 4 |

### Items carried over from DATABASE_AUDIT.md

| Audit item | Here |
|---|---|
| Missing indexes (section 4) | 6 |
| Over-fetching and unbounded results | 2, 7.1 |
| N+1 and write amplification | 4, 7.1, 7.2 |
| Concurrency (pool, swallowed status errors, SERIALIZABLE order number) | 5.20, 7.2, 8.3 `store_counters` |
| Storage (three rows per message) | 8.4 |
| Data-integrity risks (deletes, duplicates, orphans) | 5.1, 5.2, 6, 8.6 |
| Target structure (section 6) | 8 (replaces it) |
| Query rewrites (section 6) | 7 |
| Before vs after (section 7) | 12 |
