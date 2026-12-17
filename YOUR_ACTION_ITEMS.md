# Your action items — things only you can do

This is the single running list of everything the audit fixes need **from your side**
(env vars, config, deploy, the mobile app). Code changes are already done on the
`staging` branch; nothing here is done automatically. Updated as work progresses.

---

## 1. Deploy the staging changes
All fixes so far live in the working tree on `staging` (not committed yet). They take
effect only once deployed.
- On the first deploy, the new **`sessionsRevokedAt`** column is added to the Users table
  automatically by the existing schema sync. No manual migration needed.

## 2. First-time setup is now locked (#5) — usually nothing to do
- Setup auto-locks because an admin already exists in your database.
- **Only** if you ever re-install on a brand-new empty database: set an env var
  `SETUP_TOKEN=<a long random string>` and send it as the `x-setup-token` header while
  running the setup wizard. If `SETUP_TOKEN` is unset, the setup endpoints stay disabled
  (the safe default for your live server). Leave it unset in normal operation.

## 3. Mobile login — short token + refresh (#7)  ⚠️ needs a mobile app release first
The server now issues a 60-day **refresh token** at mobile login and can mint short
access tokens. The exposure-capping (30-minute access token) is **wired but OFF by default**
so already-installed apps don't break.
- **Step A (mobile app team):** update the app to (1) store the `refreshToken` returned by
  `/api/auth/mobile-login`, and (2) on any `401`, call `POST /api/auth/mobile-refresh`
  with `{ "refreshToken": "..." }` (or the `x-refresh-token` header) to get a new access
  token, then retry. The app repo is separate from this one.
- **Step B (you, after Step A ships):** set env `MOBILE_ACCESS_TTL=30m`
  (optionally `MOBILE_REFRESH_TTL=60d`).
- ❌ Do **not** set `MOBILE_ACCESS_TTL=30m` before Step A ships — installed apps would get
  logged out whenever they're opened after 30+ minutes.
- Note: suspend/delete/password-change already take effect within one request **today**,
  regardless of token length — that part needs no app change.

## 4. SVG uploads are now blocked (#13) — quick check
- SVG image uploads are rejected (they can carry scripts). If any store logo / page image
  currently uses an uploaded `.svg`, re-upload it as PNG or WebP. Most setups have none.

## 5. Team permissions (#3) — no env/config, but check your editors' workflows
The server now enforces roles: **owner + admin** can manage billing, settings, integrations,
API keys and the team; **account deletion is owner-only**; **editor/viewer/custom** are blocked
from all of those (they keep content/chat/read access). No env var needed.
- ⚠️ **One thing to confirm after deploy:** per your approved rule, *editors can no longer
  save Settings* (`PUT /api/settings`). If any editor-facing screen saves through the
  settings endpoint (e.g. a GrowthHub CTWA auto-reply template), tell me and I'll switch
  that specific field to be editor-allowed. Most setups won't hit this.
- Optional (UX only): the front-end can read `user.capabilities` from `/api/auth/me` to
  grey out buttons a role can't use — the server already blocks the actions regardless.

## 6. Live inbox privacy (#4) — no action, one thing to know
The real-time inbox feed now obeys the same privacy rules as the inbox page: members with
"see only assigned chats" no longer receive other people's chats live, and phone numbers are
masked for members whose policy says so.
- Minor: a member's privacy policy is read when their socket connects. If you change a
  member's policy while they're actively connected, it takes effect the next time their app
  reconnects or the page reloads (seconds, in practice). No action needed.

## 7. Store payment security (#66 / #67) — no action, FYI
Store owners can no longer self-mark a custom domain "verified" (it's set only by the real
DNS check), and per-store payment secrets are no longer sent to the browser — the store
settings screen now shows a masked placeholder (••••••), and saving the store keeps the
stored secret instead of wiping it. Your live Razorpay keys live in global Settings, which
already masked them. No action needed.
- Note: existing per-store secrets are still stored un-encrypted in the database; encrypting
  them at rest is tracked under #29 (secret-encryption unification), a later item.

## 8. Meta Ads webhook fixed (#8) — one thing to check after deploy
The Meta Ads webhook was silently broken: the CSRF exclusion listed the wrong path
(`/api/meta-ads/webhooks`) while the route is actually at `/api/meta-ads-webhook`, so
Meta's POST deliveries were being rejected with a 403. Fixed the path **and** added proper
signature checking (it now verifies Meta's `X-Hub-Signature-256` HMAC and rejects any
unsigned/forged POST).
- Uses your existing `FB_CLIENT_SECRET` (same app secret the WhatsApp webhook already uses)
  and `WEBHOOK_VERIFY_TOKEN` — **no new env var**. If `FB_CLIENT_SECRET` is set (it is, since
  WhatsApp works), nothing to configure.
- ⚠️ **After deploy, if you use Meta Ads lead/delivery notifications:** confirm in the Meta
  App dashboard that the webhook subscription (fields like `ad_campaign_delivery` /
  `ad_delivery`) is still active — deliveries that failed while it was broken are not resent
  by Meta, so only new events flow. If you don't use Meta Ads webhooks, ignore this.

## 9. Secret encryption unified (#29) — ⚠️ ONE IMPORTANT ACTION: set a key
All stored secrets now use a single strong scheme (AES-256-GCM): WhatsApp/Meta tokens, the Meta
Ads token, the payment-gateway secrets (Razorpay/Stripe/PhonePe/Cashfree), the SMTP password,
the CAPI access token, and per-store payment secrets. The old insecure fallback key
(`default-insecure-fallback-key-32!`) and the unauthenticated AES-CBC scheme are gone.
**This only actually encrypts anything once you set `TOKEN_ENCRYPTION_KEY`.** Deploying the code
without it changes nothing (secrets stay exactly as they are today — safe to deploy first).

- **Step A — generate a strong key and set it as an env var (permanent):**
  ```
  TOKEN_ENCRYPTION_KEY=<32+ random chars, e.g. `openssl rand -base64 48`>
  ```
  Keep it **separate from `JWT_SECRET`** and **never lose or change it** once secrets are encrypted
  (if you must rotate it, decrypt first — see Step C). Store it somewhere safe (password manager).
- **Step B — redeploy.** On the next start the server automatically encrypts every existing
  plain-text / legacy secret in place (idempotent, safe to run every boot). Nothing else to do.
- (Optional) **See what will change before deploying:** run, on a host with the same env,
  `node server/scripts/migrateSecrets.js --report` — it prints counts of plain vs. encrypted
  secrets per field and never prints the secret values. `--encrypt` runs the migration manually.
- **Step C — only if you ever need to rotate/remove the key:**
  `node server/scripts/migrateSecrets.js --decrypt --yes` (writes secrets back to plain text),
  change the key, then redeploy to re-encrypt.
- Note: your **live Razorpay keys keep working throughout** — the app decrypts them automatically
  when charging. The customer-facing store/settings screens still show masked secrets (#67).
- ❌ Do **not** lose `TOKEN_ENCRYPTION_KEY` after Step B: encrypted secrets become unreadable
  (WhatsApp/payments would fail) until it's restored.

## 10. Inbound webhook durability (#10) — no action, FYI
Incoming WhatsApp events (messages, delivery/read receipts, template updates) are now written to a
durable inbox **before** we acknowledge Meta, then processed. If the server crashes or restarts
mid-processing, a sweeper reprocesses anything unfinished within ~60s, so inbound messages are no
longer silently lost on a restart. Reprocessing is safe (messages are de-duplicated, so nothing is
doubled). A new `WebhookEvents` table is created automatically on deploy (no migration needed).
- Privacy: that table briefly holds the raw event (phone/message text) only until it's processed —
  the payload is cleared the moment it's done, and rows self-prune (done after 3 days, failed after 30).
- No env var, nothing to configure. Just deploy.

## 11. Database connection hardened (#30) — ⚠️ confirm DB_PASS is set
The DB connection no longer falls back to the well-known password `password`, now honours a custom
`DB_PORT`, supports optional TLS, and has a bounded connection pool.
- ⚠️ **In production the server now refuses to start if `DB_PASS` is unset** (instead of silently
  trying `password`). This is safe for you — a real database already rejects `password`, so if the
  app connects today then `DB_PASS` is already set and nothing changes. Just double-check it's
  present in your Coolify env before deploying.
- **Optional, only if your setup needs them:**
  - `DB_PORT` — set if your Postgres isn't on 5432 (previously this was ignored).
  - `DB_SSL=true` — turn on TLS to the database (leave unset for an internal/private network like
    Coolify's internal link; defaults to off so nothing changes). For a managed Postgres with a
    self-signed cert, also set `DB_SSL_REJECT_UNAUTHORIZED=false`.
  - `DB_POOL_MAX` (default 10), `DB_POOL_MIN`, `DB_POOL_ACQUIRE`, `DB_POOL_IDLE` — pool tuning.

## 12. Log retention = 180 days (#28) — no action, optional tuning
A daily job now trims old operational/usage logs so the database doesn't grow forever. Default
window is **180 days** (as you decided). Runs ~1 min after start, then every 24h.
- **Pruned by default** (pure activity/usage/analytics logs, safe to drop): activity logs, API usage
  logs, flow execution logs, vCard view logs.
- **Never touched** (accounting/billing ledgers): AI token logs, outbound usage, transactions/invoices.
- **MessageLogs (WhatsApp delivery records)** — your biggest-growing table — is **opt-in**, because
  it's billing-relevant and has a ~180-day legal retention expectation. To also prune it, set
  `LOG_RETENTION_PRUNE_MESSAGELOGS=true` (its window is floored at 180 days even if you lower the
  global one). Consider enabling this once you're comfortable, since it's where most growth is.
- Optional env: `LOG_RETENTION_DAYS` (default 180), `LOG_RETENTION_BATCH` (default 5000).

---

## 13c. Platform settings are now consistent (#40) — no action, FYI
Platform-wide config (login OTP settings, payment gateways, SMTP, branding, security policy) was read
from "an admin" chosen inconsistently, so with more than one admin account it could be pulled from
different admins in different places. Everything now resolves to one deterministic account (your oldest
admin), so the platform behaves consistently regardless of how many admins exist. Just deploy.

## 13b. Limit races closed (#45) — no action, FYI
Coupons can no longer be over-redeemed by two people checking out at the same instant (both platform
and store coupons now claim a use atomically), admin AI-token top-ups use an atomic increment (two
quick top-ups can't cancel each other out), and two people accepting a team invite at the same time
can no longer both slip past the seat limit. Nothing to configure — just deploy.
- Note: bulk contact import stays intentionally lenient (your "overflow batch" grace). Template/group
  count limits weren't tightened in this pass — tell me if you want those made strict too.

## 13. Login session length fixed (#39) — no action, FYI
The login cookie used to expire after 24h even though your session token lasts 7 days, so users were
logged out daily for no reason. The cookie now lives exactly as long as the token it carries (7 days
for regular users, 2h for admins). Nothing to configure — just deploy.

## 14. Removed custom domains stop redirecting promptly (#36) — no action, FYI
When a store has a verified custom domain, visitors to the platform URL (`/store/<slug>`) are
301-redirected to that domain. The redirect was cached in memory for **5 minutes** with no way to
clear it, so if a merchant changed or removed their custom domain it kept redirecting to the old
domain for up to 5 minutes (plus the browser's own cached redirect). Now: the cache is cleared the
instant a domain is added, changed, verified, or removed (and when a store's slug changes), and the
remaining cache/redirect lifetime is cut from 5 minutes to **60 seconds** so anything we don't
explicitly clear self-heals fast. Nothing to configure — just deploy. (Optional: set
`SLUG_DOMAIN_CACHE_TTL_MS` to tune the 60s window.) Note: this is per-server memory — the instant
clear only affects the instance that handled the change; the short TTL covers the rest. That only
matters once you run more than one server instance.

## 15. First-time setup can no longer corrupt the database (#15) — no action, FYI
The first-time install screen (`POST /api/setup/complete`) kept its own outdated copy of the Users
table and ran it with Sequelize's `alter` mode. If it ever ran against a database that already had a
Users table (e.g. a restore, or a half-migrated DB with no admin yet), `alter` would rewrite the real
columns to match that stale copy and could corrupt column types. It now only *creates* the table if it
is missing and never touches an existing one — the real schema (owned by `models/User.js`) is completed
by the normal server restart that setup already asks for. Setup is also locked once any admin exists
(#5), so in practice this only runs on a truly empty database now. Nothing to configure — just deploy.

## 16. Weak column types & duplicate indexes fixed (#31) — no action, FYI
Three small schema correctness fixes, all applied automatically on the next deploy (they run as
idempotent migrations just before the normal startup DB sync, the same mechanism the app already uses):
- **Chat media URLs no longer get cut off.** `ChatMessage.mediaUrl` was limited to 255 characters, so
  long signed WhatsApp/CDN links were silently truncated and could break. It's now unlimited text.
- **The WhatsApp event timestamp is stored as a proper number** (`MessageLog.metaTimestamp`) instead of
  text. Any old non-numeric values are converted to empty safely — no data loss, nothing can fail.
- **Two duplicate database indexes removed** (one each on `ChatMessages` and `MessageLogs`), which only
  wasted disk and slowed writes slightly. The real unique index is kept.

Nothing to configure — just deploy. Note: the duplicate-index cleanup targets the default index names; if
your database named them differently the cleanup is simply skipped (harmless) and the duplicate index
stays — tell me and I'll give you a one-line command to drop it. The model change stops them ever being
recreated regardless.

## 17. Custom-domain store pages can't be cache-poisoned (#53) — no action, FYI
When a shopper visits a store on its own custom domain, the server builds the page's canonical URL and
SEO tags. It used to take the domain from a request header (`X-Forwarded-Host`) that any client can set,
and dropped it into the page unescaped — so a crafted direct request could, with CDN caching, poison a
cached page with the wrong (or malicious) address. The page now always uses the store's **own registered
domain** (which the server already looked up) and escapes it. Nothing to configure — just deploy. On your
single-server + Cloudflare setup this was latent, but it's now closed as a safeguard.

## 18. Rate limiting + brute-force protection hardened (#37)
Two things:
- **Rate limiting now actually uses Redis when configured.** A startup-timing bug meant the limiter always
  fell back to per-server memory even when `REDIS_URL` was set, so limits were never shared across servers.
  Fixed (and each limiter now has its own Redis key namespace so they can't clash). No effect today (you
  don't run Redis / multiple servers yet) — it just means scaling out later will Just Work.
- **New per-account login lockout.** The old limit was per-IP only, so someone spraying one account's
  password from many IPs (or hitting the password-only mobile login) wasn't stopped. Now, after too many
  failed attempts for a given account, that account's logins are refused for a cooldown — regardless of IP.
  It's fail-open (if the tracking store ever errors, logins are never wrongly blocked).

  **One thing to know:** defaults are **10 failed attempts within 15 min → 15-min lockout**. This is
  deliberately lenient so a troublemaker can't easily lock a real user out; the web login is also still
  Turnstile-protected. Tune with the env vars below if you want it stricter/looser. No action required to
  deploy — the defaults are sensible.

## 19. Dead login-token code removed from media screens (#59) — no action, FYI
Since the switch to secure HttpOnly cookie sessions, nothing stores a login token in the browser's
`localStorage` any more — but a few screens still tried to read it and attach it as an `Authorization`
header, which was always empty and did nothing (the request already carries the cookie). Cleaned this
dead code out of the Media Gallery and Media Picker. No behaviour change — uploads and media browsing
work exactly as before, just without the misleading dead header. The separate concern of "the cached
user is trusted on first paint" is already handled: the app always re-checks the session with the
server on load and waits for that before showing protected pages. Nothing to configure — just deploy.

*(Developer note: the same harmless dead-token pattern still exists in ~8 other screens — Reports,
Dashboard, StoreAnalytics, AdminLandingPage, AdminPlans, WhatsAppInbox, FlowBot AIGenerate/Configurator.
They work fine today; they'll be swept up when #58 introduces the single shared API client.)*

## 20. One page crashing no longer blanks the whole app (#63) — no action, FYI
There was a single error boundary wrapping the entire app, so if any one screen hit a rendering error,
the user got a full-screen "Something went wrong" and lost the whole interface. Added a second,
per-page boundary around the dashboard content area: now if one page errors, the sidebar and navigation
stay fully usable, the user sees a compact "This page hit a snag — Try again" card in the content area,
and simply moving to another page clears it automatically (no reload needed). The existing app-wide
boundary and the auto-reload-on-new-deploy behaviour are untouched. Nothing to configure — just deploy.

*(The audit also noted broader code-quality cleanup under this item — scattered `eslint-disable`s, empty
`catch {}` blocks, leftover `console.log`s. Those are low-priority housekeeping, not addressed in this
pass; tell me if you want a dedicated cleanup sweep.)*

## 21. Store pages can't leak secrets or run injected scripts (#1 / #2) — no action, FYI
Hardening of the server-rendered store pages (the HTML the server can build for a storefront):
- **No private data in the page source (#1).** The server-rendered path embedded the *entire* store
  record into the page, including payment secret keys and the seller's PAN / GSTIN / legal name /
  address. It now embeds only the same public, stripped data the storefront API already returns. I
  also made the API and the server-rendered path share one projection function, so they can never
  drift apart again.
- **No script injection via store name (#2).** A store's name, description and image URL were put into
  the page's title/meta tags without escaping, so a tenant could have injected script into their own
  public store page. These are now escaped everywhere they're output.

Important context: on your current hosting (nginx serves the storefront HTML; the API container ships
no `public/dist`) these server-rendered code paths **don't run today**, so this was a latent risk — but
it's now closed as a proper safeguard in case hosting ever changes. Nothing to configure — just deploy.

## 22. Tests now actually run, locally and on GitHub (#54) — small optional action
`npm test` used to just print an error, so the server's 27 test files never ran. Now:
- **`npm test`** (inside `server/`) runs the whole suite: **27 files, 244 tests, all passing**. It needs
  no database, no network and no `.env` — I verified it in a clean copy with an empty environment.
- **Automatic CI** — new file `.github/workflows/ci.yml`. On every push to `master`/`staging` and every
  pull request, GitHub runs the server tests and checks that the web app still builds. A red ✗ on a
  commit means something broke before it reaches your server.

Running the suite turned up three broken test files, now fixed:
- Two were broken by **my own earlier fixes** in this audit (#29 secret encryption and #10 webhook
  inbox): the code was right, but one test's stub and one test's list of known message sources needed
  updating. Exactly the kind of thing CI will now catch immediately.
- One (`metaAds.test.js`) had **never** been able to run: it was written against names that don't exist
  in the code (upper-case `DRAFT`/`ACTIVE` states, a `publishCampaign` function). Corrected to the real
  names. No app code changed for this.

Lint is **not** a CI gate yet, because the web app has older lint errors (part of #63 cleanup).

**Your action (optional):**
1. Nothing is needed for CI to start: it runs on its own once these changes are pushed to GitHub.
   It uses your GitHub Actions minutes (private repos get a free monthly allowance; each run is a few minutes).
2. Optional, recommended once you've seen a few green runs: in GitHub → repo **Settings → Branches →
   branch protection** for `master`, tick **"Require status checks to pass"** and select
   *Server tests* and *Client build*, so nothing can be merged into `master` while they fail.

## 23. Meta Ads & Click-to-WhatsApp are now owner-controlled per team member (#3 follow-up) — one thing to know
The Meta Ads Maker and Click-to-WhatsApp (CTWA) screens let a team member spend real money from your
connected ad account and run the Conversions API. Until now the server let **any** signed-in team member
call those endpoints directly, even if you'd hidden the menu from them — the menu toggle was only a
client-side "hide", not a real lock.

Per your decision, this is now **controlled by you, per member, using the toggles that already exist** in
**Team → edit a member → permissions**: *"Meta Ads Manager"* and *"Click To WhatsApp Ads"*. The server now
actually enforces them:
- **You (owner), platform admins, and members with the "Admin" role**: full access, nothing changes.
- **Any other member**: can use Meta Ads / CTWA **only if you've ticked that feature** for them. If not,
  the API refuses it (not just a hidden menu).

**One thing to check:** if you have **older team members still on the legacy "Editor" or "Viewer" role**
(rather than the newer "Custom" role) who currently use Meta Ads or CTWA, and that feature isn't ticked in
their permissions, they'll now be blocked. The fix is simply to **open that member in Team, tick "Meta Ads
Manager" and/or "Click To WhatsApp Ads", and save** (editing a member moves them to the Custom role, where
the toggles live). New members created through the current invite flow already use these toggles, so this
only affects members set up a long time ago. Nothing to configure otherwise — just deploy.

## 24. The app's UI now follows the server's permission rules (#62) — no action, FYI
The browser used to decide what a team member could do by re-checking their role in its own code. That can
drift from what the server actually enforces. The server already sends an exact capability list on login
(`/api/auth/me`); the app now **reads that list** instead of guessing:
- New `client/src/utils/capabilities.js` with a `can(user, capability)` helper, exposed as `can()` on the
  auth context, reading the server-sent map. If the server's role→permission rules ever change, the UI
  follows automatically — no second copy of the rules to keep in sync.
- Applied so far: the **Team** menu item, and the **API-key / webhook** create & revoke actions on the
  Integrations screen. A team member who can *see* those screens but isn't allowed to manage them now gets
  the buttons disabled (with a "ask the account owner" tooltip) instead of a button that only fails when
  clicked. The server still enforces everything regardless.

Nothing changes for you (owner) or for admins — they keep full access. This is internal consistency work;
just deploy. Remaining buttons (other Settings sub-sections, Add-ons purchases, billing actions) can be
switched to the same `can()` helper incrementally — tracked as #62 follow-up, not blocking.

## 25. Container / deployment hardening (#55) — one optional action (volume for logs)
Tightened how the app runs in Docker/Coolify:
- **No longer runs as root.** The API container (both `server/Dockerfile` and the combined root
  `Dockerfile`) now drops to the built-in unprivileged `node` user. If something is ever exploited in
  the app, it isn't running as root inside the container.
- **Health checks added.** The API container now has a `HEALTHCHECK` hitting the lightweight `/health`
  route; the web (nginx) container checks its own static root. Coolify/Docker can now see when a
  container is actually unhealthy and restart it, instead of assuming "process up = fine" (ties in with
  #11).
- **Dev tool out of production.** `nodemon` (a live-reload tool only used for local development) was
  listed as a normal dependency, so it shipped into the production image. Moved it to devDependencies;
  production installs (`--omit=dev`) no longer include it. *(I also updated `server/package-lock.json`
  to match — deploy both together.)*
- **The API-docs page no longer trusts a floating CDN library.** The `/swagger` page loaded Swagger UI
  from `…swagger-ui-dist@5` (any v5 build jsDelivr serves). Pinned it to the exact version `5.17.14` and
  added integrity (SRI) hashes + `crossorigin`, so the browser refuses the file if it doesn't match —
  a tampered/compromised CDN build can't inject code.
- **Logs can go to a volume.** Logs were written inside the container's working folder, so they're lost
  on every redeploy and grow the container layer. The log location is now configurable (see `LOG_DIR`
  below); the default is unchanged.

**Your action (optional but recommended):**
1. In Coolify, mount a **persistent volume** for the API service and set **`LOG_DIR`** to its path (e.g.
   `/data/logs`). Make sure that volume is writable by **user id 1000** (the `node` user) — otherwise the
   app, now non-root, can't write logs there. If you don't set `LOG_DIR`, logging still works exactly as
   before (inside the container).
2. If you also keep **uploads** on disk rather than S3/R2, mount that volume writable by uid 1000 too.
   (Not needed if uploads already go to object storage.)
3. The nginx (web) container still runs as root to bind port 80 — that's standard; no action needed.

## 26. One consistent "is the plan usable" rule (#32) — one behaviour change to know
The decision of whether an account's plan lets it do something was made in several places that didn't
agree. The clearest symptom: the **developer API** correctly refused trial accounts (API is for paying
customers — your locked decision), but the **in-app "Integrations & API" screen** let a trial user
*create* API keys that the API would then reject on use. Now a single shared rule
(`server/services/planAccess.js`) decides API access, and both the API and the in-app key/webhook screen
use it. The `/api/auth/me` "send me to checkout" flag was also moved to the same shared module.

**Behaviour change to be aware of:** a user on a **trial** (or an expired/pending account) can no longer
create or manage **API keys / webhooks** in the app — they get a clear "not included / renew" message,
the same as the API already gives. Paid, active accounts are unaffected. This matches your decision that
the developer API is paid-only. Trials are still free to use the rest of the app as before.

*Note:* the Integrations menu may still be visible to a trial user (menu visibility is based on whether
the plan lists API access, not on trial status); they'll now get the clear message if they try to manage
keys. Hiding the menu entirely for trials is a small client follow-up, not done in this pass. No
configuration needed — just deploy.

## 27. Long chats and background jobs no longer load everything at once (#48) — test once after deploy
- **Inbox:** opening a chat now loads the last 30 days (or the latest 100 messages for a quiet chat),
  with a **"Load earlier messages"** button for the rest. Before, it loaded the whole history.
- Fixed on the way: the paged loading the mobile app uses showed messages you had removed with
  "Clear chat", and in very busy chats returned the oldest messages instead of the newest.
- The hourly expired-tag cleanup and the startup media-type fix now work in batches of 500.

**Your action:** deploy the web app and API together, then open a long chat, press "Load earlier
messages" and check you stay at the same spot. (I could only build it, not click through it.)

**Not covered:** other lists (contacts-based reports, store products, transactions, admin users) still
load in full. Paging those changes their screens too, so each needs its own pass.

## 28. Fast clicking no longer shows stale data (#61) — quick check after deploy
A slow reply for an old chat, filter or page could arrive late and overwrite the new one. Fixed in the
WhatsApp inbox (chat list, messages, contact tags), Contacts, Dashboard, store Orders and Customers,
Quotations and the ads Leads list.

**Your action:** nothing to configure. After deploy, click quickly between a few chats and filters and
check what's shown matches what's selected. (Tested the guard itself and the build, not in a browser.)

Other screens (e.g. Reports, analytics pages) can use the same guard later.

## 29. Lighter pages (#64) — quick check after deploy
| Page | Before | Now |
|---|---|---|
| Store → Basic Details | 8.7 MB | 0.7 MB (city list loads when a state is chosen) |
| Contacts | 1.07 MB | 0.14 MB (Excel tool loads on template download / .xlsx import) |
| Store → Products | 0.52 MB | 0.09 MB (Excel tool loads on export / import) |

Also removed four unused libraries (`package.json` and `package-lock.json` changed together).

**Your action:** after deploy, try once: pick a state and see the city list; download the contacts Excel
template and import an .xlsx; export products.

## 30. Broken features found and fixed while finishing the partly-done items — test after deploy
These were failing before the audit work (undefined variables), found by a new lint check:
- **Meta ad publish** errored after creating the campaign on Meta, so it was never saved in the app.
  Check your Meta Ads account for campaigns that don't appear in the app: they may still be running.
- **Flow bot AI step** always errored.
- **Store customer "forgot password"** always failed.
- **AI bot settings** page and a forms builder upload used a missing login variable.
- **Product edit** crashed when the product had a social preview image.
- Contact import, custom domain check and the FAQ item also had undefined names.

**Your action:** try each of the first five once on staging. CI now fails if an unknown name is added.
Also done: one shared platform-domain check (#52), dead store page code removed (#41), dead login
token code removed (#59). Plan IDs (#20) are finished in another session and need a staging test.

---

## 31. Large accounts no longer load everything at once (#48) — quick check after deploy
- Contacts → groups, the Groups page and campaign audience step: tag/group counts match what you saw before.
- Campaign wizard: a template using name/email/tags still shows the "X contacts are missing this" warning.
- Rename and delete a label: it changes on the contacts and chats that had it.
- Superadmin → Dashboard: revenue and AI token graphs look the same.
- Superadmin → Support Inquiries: search, the unread/read tabs, "N New", and "Load older messages" (shown past 100).

Left as full lists on purpose (screens search/export them, and their size follows the account): store products, a user's own invoices, superadmin Users, import duplicate check, campaign recipients.

## 32. WhatsApp display names apply automatically — one switch in Meta needed
- In the Meta App Dashboard → WhatsApp → Configuration → Webhook fields, subscribe
  **`phone_number_name_update`**. Without it the automatic re-register never runs.
- Also subscribe **`account_alerts`**: Meta's messaging limit / green tick / profile photo
  alerts then show in the bell and as a box in Settings → WhatsApp.
- Approvals that happened before this: the customer opens Settings → WhatsApp and presses
  **Re-register number**.

## 33. Database optimisation — your steps, in order (Phase 0 and Phase 1 complete on production 13 Dec)
Two documents in the repo root:
- **`DATABASE_AUDIT.md`** (8 Dec): what's wrong, checked against your production export.
- **`DB_OPTIMIZATION_PLAN.md`** (11 Dec): every menu, 22 bugs, about 45 indexes, the table splits, phases 0–6, change size and risk.

The plan replaces the audit's sections 4, 6 and 7. The audit's line numbers have moved since; use the plan's.

**Agreed approach (12 Dec):**
- Work through the phases as fast as possible, one at a time: staging → check → production.
- No week of waiting for "before" numbers: export them just before the first optimisation deploy to production (E below).
- No production data on staging. Staging proves things work; call counts prove the gains.
- The Phase 5 table splits are rehearsed on a spare database restored from a production backup. That restore also counts as the backup test (A4).

**Status:** query statistics on (12 Dec). Phase 0 report run on production; orphan rows cleaned up and duplicate contacts merged by hand (12 Dec, C below). Versioned migrations written (F below, not deployed). No structure change in the database yet.

### A. Before any database work (blocking, in this order)
1. **Finish or commit the open work** in the tree. Phase 0 starts from a clean tree.
2. **Promote `staging` to `master`** and let it run in production for a few days. Staging was 34 commits ahead on 11 Dec, and both databases must start from the same structure.
3. **Backups.** In Coolify, confirm production Postgres has automatic backups: how often, how long they're kept, and that they're stored off the database server.
4. **Restore test.** [Skipped for now by your decision, 13 Dec: under 10 beta users; it happens anyway if Phase 5 is done, which rehearses on a restored backup.] Restore last night's backup into a spare database and open the app against it once. Also learn how to take a manual backup on demand, and how long it takes.
5. ✅ **Database access** (12 Dec): `psql` on production works; the Phase 0 report was run there.
6. ✅ **Query statistics on** (12 Dec) in staging (`stagingdb`) and production (`whatsapp_saas`), through Coolify → Postgres → Custom PostgreSQL Configuration. Leave them on. **Don't run `pg_stat_statements_reset()`** until the "before" numbers are exported (E), except straight after promoting staging to master if that happens first.
7. **Redis.** Confirm `REDIS_URL` is set in production and the app connects to it. Item 18 above was written when there was no Redis; you've since said it runs.
8. **Connections.** Run `SHOW max_connections;`. It must be above 10 per API process, plus a few for the migration runner.
9. *(Optional)* Bring both databases to the same Postgres version (staging 16.16, production 16.14).
10. **Safety net for forgotten `psql` windows** (after the 13 Dec outage). [Production: added 13 Dec in Coolify → database → General. Check it took effect: in psql run `SHOW idle_in_transaction_session_timeout;`, expect `30min`. Staging: not yet.] In Coolify → production Postgres → Custom PostgreSQL Configuration, add `idle_in_transaction_session_timeout = '30min'`, then restart Postgres at a quiet time. Postgres then closes any session that leaves a transaction unfinished and idle for 30 minutes; its unsaved changes are undone. Normal app queries are not affected. Do the same on staging.
    - The health page also has a new check, **Database sessions**. It warns you after 15 minutes about an unfinished transaction, and names the session when queries wait over 30 seconds for a locked table, with the command to end it.

### B. Decisions needed from you
- **Does anything besides the web app call the API?** For example the mobile app, customers' API keys or integrations. The plan keeps response shapes either way, but this sets how carefully each switch is tested.
- **How many API processes after launch.** One process: caches stay in memory. More than one: they move to Redis.
- **How long to keep old columns** after each table split before removing them. Suggested: one release, about a week.
- **Freeze new database columns** while the table splits run (Phase 5), so the two don't clash.
- **Does any customer use their own branding** (app name, colours, logo in their settings)? The plan moves these to one platform-wide setting (plan section 8).
- ✅ **How to merge duplicates** (decided 12 Dec, see C).

### C. Phase 0 report on production — ✅ run 12 Dec
- File: `server/scripts/db-reports/phase0-production-checks.sql` (read-only, counts only). Run it again before each unique index goes in, to confirm no new duplicates.

**Results (production, 12 Dec)**
- **Duplicates:**
  - Contacts with the same user and phone: **416 groups, 465 extra rows** (the same when only the digits are compared). Almost all belonged to the deleted accounts below; after that clean-up only 2 were left.
  - Live conversations with the same phone: **1** (2 when only the digits are compared).
  - Settings, add-ons and store order numbers: **none**.
- **Orphans** (rows pointing to something that no longer exists):
  - Contacts of deleted accounts 1,645; Settings 9; Groups 2; Labels 1; `Contacts.createdById` 2.
  - Message history pointing to deleted contacts: `MessageLogs` 1,036 and `OutboundMessages` 1,174. **These stay**: they are delivery history. When the foreign keys go in, the contact link becomes empty (SET NULL) rather than deleting the history.
  - Everything else: 0.
- **Pending unreminded store orders:** 28, all in stores with cart reminders off, the oldest 189 days. This confirms plan bug 5.19.

**Cleaned up by hand on production (12 Dec, after a fresh Coolify backup)**
- Deleted the 1,645 contacts of two accounts that no longer exist, the 9 orphan Settings rows (none had WhatsApp connected), 2 Groups and 1 Label. No message history pointed to them. Re-checked afterwards: 0 orphan contacts.
- **Duplicate contacts merged** (12 Dec, as decided below): the 2 left after the orphan clean-up, both in one account, were merged into the oldest row. Tags and labels were combined; no message logs needed repointing; the 2 extra rows were deleted. The check now finds **0** duplicate contacts.
- Still open: the 2 contacts whose `createdById` points to a deleted team member. Clearing that link is part of the foreign-key step.
- **Until account deletion is fixed (plan bug 5.2, Phase 1), deleting an account still leaves rows behind**, so new orphans can appear. Re-run the report before the foreign keys go in.

**Your decisions (12 Dec)**
- **Duplicate contacts:** keep the oldest row; merge the tags and labels from the others into it; point their message logs at the kept row; then delete the extras. ✅ Done 12 Dec.
- **Duplicate conversations:** move the messages into the older conversation, then remove the newer one. ✅ Done 13 Dec by migration `0004` (F step 5). Preview run on production 13 Dec: 1 set, same live account: the June conversation (2 messages) is kept, the September one (1 message, 1 sent record) is merged into it. Neither has labels, notes, unread messages or an agent. The one pair that differs only in phone format (+91 vs 91) is left alone: it doesn't block the index.
- **Unique indexes that go ahead now** (no duplicates left): `Contacts (userId, phone)`, `Settings (userId)`, `UserAddons (userId, addonId)` and store order numbers (already in migration `0002`). Written as migration `0003` (F below).
- The unique index on conversations is in `0003` too, but it skips itself on production until the merge has run there. The merge migration then creates it.
- **Staging was not cleaned** (12 Dec): its test data may still have duplicates. Every unique index therefore checks first and skips itself if duplicates exist, so staging can't fail at start-up.

### D. For every production release
- **Phases 1–4:** normal deploys with no downtime. Run the check list below after each one.
- **Phase 5:** eight table splits, each in a **10–20 minute maintenance window**. For each window:
  - pick a low-traffic time and tell beta users in advance;
  - check no campaign is scheduled during the window;
  - take a manual backup just before;
  - after the switch, run the check list, then reopen;
  - the old columns are removed one release later; don't skip that step.
- **Check list:**
  - log in as the owner and as a team member;
  - send a message, and receive one;
  - send a small campaign;
  - place a store order with a test payment;
  - open a store page on its custom domain.
- **Rollback:** know how to redeploy the previous version in Coolify, and how long it takes.

### E. "Before" numbers — ✅ baseline taken 13 Dec 03:13 UTC (before promoting `e45a2da`)
- File: `server/scripts/db-reports/before-stats.sql`. Paste it into `psql` on production and save all the output to a text file. Same read-only rules as C; query texts have every value replaced by `$1`.
- **Baseline saved:** `server/scripts/db-reports/results/before-stats-2026-12-13-baseline.txt`, about 21 hours of counting. Database 108 MB; 649 distinct queries, 126,227 calls, 58.4 s in total.
  - Slowest: the usage-report summary queries (3 versions, 129 runs each, 28–65 ms each, about 20 s in total) → Phase 3.
  - Most rows read by whole-table scans: `MessageLogs` 403M, `Contacts` 341M, `ChatMessages` 256M, `Conversations` 163M → Phase 2 indexes.
  - Most frequent: call polling 19,112 calls; `Users` read by whole-table scan 1.56M times.
  - About 330 of the calls per start-up are `sequelize.sync` reading the structure; they stop once production runs `DB_SCHEMA_MODE=migrations`.
  - `ChatMessages` has only 18,863 rows, so the column change in `0002` takes about a second on production.
- **Run it again after each phase** and paste the output into the session [Database stats tracker: compare each phase](#local_d274409c-0645-4e71-b212-c532cc07acdf), which compares it with the baseline. Don't run `pg_stat_statements_reset()` in between.

### F. Versioned migrations (Phase 0 step 1) — on staging (`e45a2da`), not yet in production
**What changed in the code**
- Database structure changes are now numbered files in `server/migrations`, run in order at start-up and recorded in a `SchemaMigrations` table. Only one server process runs them at a time.
- **Where things are:**
  - `server/migrations/`: the migration files, plus `expected-schema.txt`, the structure they build.
  - `server/scripts/`: the tools you run: `migrate.js` (`npm run db:migrate`), `schemaSnapshot.js` (`npm run db:check-schema`), and `db-reports/` with the SQL for C and E.
  - `server/utils/migrator.js`: runs the migrations at start-up. `server/utils/legacySchemaPatches.js` holds the old start-up patches.
- `server/scripts/` was ignored by git until now, so `migrateSecrets.js` (item 9) was never in the repo or on the server. It's included from this change on.
- `0000-baseline`: the production structure from your 8 Dec export. On an existing database it changes nothing; it's only recorded as done. On an empty database it creates everything.
- `0001-changes-since-production`: the things staging has that production doesn't yet: the `WebhookEvents` table, four `Users` columns, longer media links, the numeric event time, two duplicate indexes removed. Staging already has all of these, so nothing happens there.
- `0002-align-with-models`: **production, staging and a new install had each drifted apart**, because automatic sync never fixes an existing column. This migration brings both databases in line with the code:
  - longer limits for push tokens, WhatsApp ids and the Meta Ads token;
  - current default values;
  - one order number per store (skipped, not failed, if duplicates exist);
  - two unused leftover enum types removed.

  No rows are rewritten except a quick length check on chat message sources. Tested on copies of both structures: it takes under a tenth of a second.
- `0003-unique-indexes`: one Settings row per user, one purchase per user and add-on, one contact per user and phone, one live conversation per user and phone. Each index is built without locking the table, and **only if the table has no duplicates for it**. Otherwise the log shows `[MIGRATIONS] NOTICE: … not created: N duplicate group(s)` and start-up carries on. Expected on production: three created, the conversations one skipped (1 duplicate, merge not run yet).
- With `0003`, the app no longer fails when two requests create the same contact, conversation, Settings row or add-on at the same moment: the second one now uses the row the first one made. Before, that made a duplicate.
- **Nothing else changes yet.** `DB_SCHEMA_MODE` defaults to `sync`, so after the migrations the old start-up patches and automatic sync still run, exactly as today.

**Your steps**
1. ✅ (12 Dec) Deploy to staging as usual. The API log should show `[MIGRATIONS] Running 4: …`, then `0000-baseline: existing database, recorded without changes`, possibly some `NOTICE: … not created` lines (see 2), then `Done`, then `Database synced.`.
2. ✅ (12 Dec) **MATCH** (1518 items): all four unique indexes were created on staging too. In the staging API container's terminal, run `npm run db:check-schema`. It should print **MATCH**. If it prints DIFFERENT, send me the output.
   - **A unique index listed as missing** (`contacts_user_id_phone_unique`, `conversations_user_id_phone_number_unique`, `settings_user_id_unique` or `user_addons_user_id_addon_id_unique`) means staging's test data has duplicates for it. That's expected, since staging wasn't cleaned, and isn't a problem with the deploy. If it's the only difference, treat it as MATCH and go on to step 3.
   - A skipped index won't retry by itself. It's created later, by a migration that runs after the duplicates are gone (on staging: after a clean-up, if you want one).
3. ✅ (13 Dec) Once it says MATCH: set `DB_SCHEMA_MODE=migrations` on staging and redeploy. The log then says `sequelize.sync() skipped`. Use the app for a day.
4. **Restore point before promoting:** production Coolify backup **13 Dec 2026, 03:21 UTC** (7.84 MB, compressed; finished in 7 s), taken after the stats baseline and before `e45a2da` reached production. If anything breaks after the promotion, restore this one. Data written after 03:21 UTC would be lost by a restore, so first try redeploying the previous version.
   ✅ **Promoted 13 Dec** (`ee0b08e`). The first deploy hung in `0002` because a `psql` window from the 12 Dec clean-up had been `idle in transaction` for 15 hours and held `Contacts`. Login was down from about 03:48 to 04:07 UTC. Ending that session and the stuck migration fixed it; the migrations then ran in about 1 second. Production `db:check-schema`: only `conversations_user_id_phone_number_unique` is missing, as expected. ✅ **`DB_SCHEMA_MODE=migrations` on production and staging** (13 Dec, 05:39 UTC start-up: `Up to date`, `sync() skipped`). Start-up now takes about 1 second instead of about 8.
   **Rule:** in `psql` on production, always end `BEGIN` with `COMMIT;` or `ROLLBACK;`, then close the window.
   Production: promoting staging to master runs the same four migrations there (still in `sync` mode). Expect one `NOTICE` line, for the conversations index, until the conversation merge has run. Take a Coolify backup first. Then run `npm run db:check-schema` in the production API container, and set `DB_SCHEMA_MODE=migrations` once it says MATCH.
5. ✅ **Conversation merge, migration `0004`** (promoted 13 Dec, `ac9ff94`; production `db:check-schema` **MATCH**, 1518 items: **Phase 0 complete**). Read-only preview: `server/scripts/db-reports/conversation-merge-preview.sql` (production result in C). For each set of live conversations with the same account and exactly the same phone, it keeps the oldest, moves the newer ones' messages, calls and sent records into it, takes over the latest last message, unread count, labels, notes, name and agent, then deletes the newer rows. All of it happens in one locked transaction, so a message arriving at that moment is moved too, not lost. Then it creates `conversations_user_id_phone_number_unique`. Tested on scratch Postgres, including a message written while it ran. It can't be undone by a migration, only by the backup.
   - Staging deploy: the log shows `[MIGRATIONS] Running 1: 0004-merge-duplicate-conversations.js`, then `0004: merged N duplicate conversation set(s)…`, then `Done`. Then `npm run db:check-schema` should say MATCH.
   - ✅ Staging (13 Dec): `db:check-schema` **MATCH** (1518 items) after 0004.
   - **Restore point for 0004:** production Coolify backup **13 Dec 2026, 09:30 UTC** (7.85 MB, 4 s), taken just before promoting `0004`. If the merge must be reversed, restore this one; data written after 09:30 UTC would be lost by a restore.
   - Production: take a Coolify backup first. Expected log line: `0004: merged 1 duplicate conversation set(s), removed 1 row(s); moved 1 message(s), 0 call(s), 1 sent record(s).` Then `npm run db:check-schema` should say **MATCH** (1518 items), which completes Phase 0.
- From then on, every database change ships as a migration file (my job). `npm run db:migrate -- status` lists what has run.

### H. Phase 1: bug fixes (plan section 5), one at a time
1. **5.1 Deleting a store** (13 Dec, not deployed). It used to delete the products and categories, then fail on the first order or store customer, leaving a store with no products. Now the store goes with everything in it, in one step: orders, quotations, store customers, coupons, products and categories. If anything fails, nothing is deleted. Store Settings → Danger Zone now lists what will be deleted (for example "12 products, 3 orders, 0 quotations, 5 customers, 1 coupon") and, if there are orders, suggests downloading them first. Your decision (13 Dec): delete everything, rather than refusing while orders exist. Images stay in the Media Manager, as before.
2. **5.2 Deleting an account** (13 Dec, not deployed). A query against a column that doesn't exist (`ContactMessages.contactId`) failed inside one shared try block, so the chatbot flow states were never deleted. Those then blocked deleting the account's contacts and flows, and its stores could not go either (store customers and quotations were never deleted). Every error was swallowed, which is how 1,645 contacts were left on production. Now:
   - stores go with everything in them (same code as 5.1);
   - flow states are deleted by contact or by flow, before the contacts and flows;
   - every step runs on its own, and one that fails is logged by name (`[ACCOUNT DELETE] … not deleted: …`), plus a summary line, instead of being hidden.
   - Checked on real Postgres: an account with contacts, a chatbot flow state, chats, forms, templates and two stores (orders, quotations, customers, coupons) is deleted with nothing left behind. The old code left 2 contacts, the flow, both stores, the quotations, the customers and the flow state.
   - **Your check after deploying:** when an account is deleted (superadmin "Delete now", or a 90-day deletion), the API log should have no `[ACCOUNT DELETE] … not deleted` line. If one appears, send it to me.
   - **Noticed, not changed (needs your decision later):** sent-message records (`OutboundMessages`, with recipient numbers) of deleted accounts are kept for ever. Delivery logs (`MessageLogs`) are already removed 180 days after deletion; the same rule could cover these.
   - ✅ Checked live on staging (13 Dec, in Chrome): a test store with 1 product, 1 order, 1 quotation and 1 coupon. The warning showed those counts, and the delete removed it all. The test also found the page went to a missing `/wastore` page afterwards; it now returns to the store list (`66ec573`).
3. **5.7 Public form view** (13 Dec, not deployed). Every view of a public form looked up the platform owner by a `Users.role` column that doesn't exist. The error was hidden, and the form showed "App" instead of your app name. It now uses the platform owner's settings like the rest of the app.
4. **5.22 Platform templates** (13 Dec, not deployed). `GET /api/templates/system` (your CRM account's WhatsApp templates) and `POST /api/templates/system-sync` (which updates them from Meta) were open to every signed-in user. Both are now superadmin-only, and the Settings page no longer asks for them for ordinary users. Nothing changes for superadmins.
5. **5.19 Cart reminders** (13 Dec, not deployed). The reminder job read every unpaid order ever on each run, then skipped most of them (production: 28 orders, the oldest 189 days). It now asks the database only for orders that can still get a reminder: stores with reminders on and a template chosen, orders placed between 1 hour and 7 days ago. The longest delay you can pick is 72 hours. One change in behaviour: if an owner switches reminders on later, carts older than 7 days are not messaged. Checked on real Postgres with 10 kinds of order: only the one due order is read.
6. **5.8 Click-to-WhatsApp welcome and first-message tags** (13 Dec, not deployed). The webhook checked `contact.isNewRecord`, which Sequelize sets to false as soon as the contact is saved, so the welcome template for someone who comes from an ad, and auto-tag rules for a first message, **never ran**. It now uses the result of the create. **Heads-up:** accounts that switched on the Click-to-WhatsApp auto-reply will start sending it once this is live: one template message per new contact from an ad, counted like any other message.
7. **5.6 Inbound limit check** (13 Dec, not deployed). When a message came in, the "has this account hit its monthly limit" check added the purchased top-up messages twice, so bot replies kept running past the real limit. It now counts them once, like everywhere else.
8. **5.4 Template sync** (13 Dec, not deployed). Sync read only the first 100 templates from Meta, then deleted every local template that wasn't among them. Accounts with more than 100 lost the rest on one sync and got them back on the next. It now reads every page (`utils/metaTemplateList.js`). If any page fails, the sync stops with an error and deletes nothing. The superadmin "system templates" sync had the same gap at 200 and uses the same helper.
9. **5.20 Delivery status updates** (13 Dec, not deployed). If saving a delivered, read or failed status hit a database error, it was only logged, and the webhook event was marked done, so the status was lost. Now the rest of the event still runs, then the event is marked for a retry. The webhook inbox already retries an event up to 6 times. Retrying is safe because statuses only move forward and incoming messages are de-duplicated. If an event still fails, the health page's webhook check shows it.
10. **5.11 Cart reminders and tag expiry** (13 Dec, not deployed). Both ran inside the 10-minute expiry and quota job, after two checks: is a linked CRM admin set, and is an alert template on? Where either was missing (most setups), abandoned-cart reminders were never sent and expired auto-tags were never removed. They now have their own 10-minute job, "Cart reminders & tag expiry", which shows on the health page. **Heads-up:** after deploy, stores with cart reminders on will start sending them, but only for carts from the last 7 days (5.19). Contacts whose auto-tags have expired will lose those tags on the first run.
11. **5.5 Taking over a chat** (13 Dec, not deployed). Pausing the bot in the inbox was meant to stop the contact's flow, but it deleted flow state by two columns that don't exist, so the flow carried on. It now clears it by contact.
12. **5.9 Flow statistics** (13 Dec, not deployed). A flow run that paused (waiting for a button or reply) started again with no log when it resumed, so it stayed "triggered" for ever and never counted as completed. A resumed run now carries on its open log, and the step count adds up across pauses. Old stuck runs stay as they are.
13. **5.10 Flow handoff note** (13 Dec, not deployed). The handoff step tried to save its note into the campaigns table. That always failed, so a handoff with a note stopped part-way: the note was lost, the flow wasn't cleared and the run never finished. (No bad rows were written.) The note now goes into the conversation's notes in the inbox side panel, as "Bot handoff: …".
14. **5.21 Group rename** (13 Dec, not deployed). A contact is in a group by carrying the group's name as a tag. Renaming a group left its contacts on the old name, so they dropped out. Renaming now moves the contacts and any tag expiry in the same step; if that fails, the rename is undone. Contacts that already dropped out of a renamed group are not fixed automatically.
15. **5.3 Product saves** (13 Dec, not deployed). Saving a product without its subcategories, which inventory "Save all" does, wiped them. On stores with tax on, the same inventory save failed with "Please select a Tax Slab". A save now keeps any field it doesn't send. Subcategories already wiped this way are not restored.
16. **5.12 Usage breakdown** (13 Dec, not deployed). In Billing → View Usage, delivered and failed per broadcast always showed 0: they were read from campaign columns nothing updates. They now come from the outbound ledger, like Broadcast History.
17. **5.13 Media storage limit** (13 Dec, not deployed). The upload limit and the storage alert used a counter that went up on every upload and never came down on delete, so accounts got "Storage limit reached" after deleting files. Both now use the live total of store and vCard files, the same number the Media page shows (`utils/mediaQuota.js`). The old `Users.mediaStorageUsed` column is still written but no longer read; it can be dropped in a later clean-up.
18. **5.14 Incoming call** (13 Dec, not deployed). Creating the inbox conversation for a call passed a `status` field that doesn't exist (it was silently ignored). Removed; nothing changes for users.
19. **5.15 Contacts stat cards** (13 Dec, not deployed). "Not on WhatsApp" and "Opted Out" counted only the 50 contacts on the current page. They now show the account's real totals. "Total Contacts" now shows the account total even while a filter is on.
20. **5.16 NFC card tap** (13 Dec, not deployed). An assigned NFC card sent people to `/vcard/…`, a page that doesn't exist, so every tap opened the 404 page. It now opens `/vecards/…`. **Your check after deploy:** tap an assigned card (or open `https://staging-api.onedash.cloud/n/<card code>`) and confirm the vCard opens.
21. **5.17 Flow "Jump" step** (13 Dec, not deployed). The list of flows to jump to was always empty because the page read the API answer wrongly. It now lists the account's flows.
22. **5.18 Referrals page** (13 Dec, not deployed). The partner status check read a field that isn't there, so it always failed quietly. Fixed; the page now picks up a status change (e.g. partner application approved) without signing in again.

**Phase 1 is on production: all 22 fixes** (master `1562136`, 13 Dec ~12:50 UTC). You chose not to wait for the "after Phase 0" stats run (under 10 beta users, low risk). No migrations, code only.
- **After this deploy, expect:** cart reminders start for carts from the last 7 days; Click-to-WhatsApp welcome goes to new contacts from ads (where switched on); expired auto-tags are removed on the first run.
- **Your check:** tap an assigned NFC card (or open `https://api.onedash.cloud/n/<card code>`) and confirm the vCard opens (5.16).

### I. Phase 2: indexes (plan section 6) — staging MATCH 1558 (cf8690b); production MATCH 1558 (master `ffaa3c4`, 13 Dec ~13:13 UTC) ✅ PHASE 2 COMPLETE; restore point 13:09:57 UTC (7.86 MB)
Migrations 0005 (43 indexes), 0006 (4 search indexes) and 0007 (drop 7 redundant ones) run by themselves when the API starts, like 0003/0004. Each index is built without locking its table; on today's small tables each takes about a second.
1. **Staging:** after the deploy, run `npm run db:check-schema` in the staging API container. Expect **MATCH (1558 lines)**.
2. **Production:** take a Coolify backup first, then promote. After the deploy, run `npm run db:check-schema` in the production API container. Expect **MATCH (1558 lines)**.
   - If it says the 4 `*_trgm` indexes are missing: the database user wasn't allowed to switch on `pg_trgm`. Nothing is broken (searches just stay unindexed). To fix, in psql as the database owner/superuser: `CREATE EXTENSION IF NOT EXISTS pg_trgm;`, then tell me and I'll add a migration that builds them.
   - If it says `contacts_user_id` / `contacts_user_id_phone` are extra: 0007 kept them because the unique contacts index is missing; tell me.
3. **Undo, if ever needed:** `npm run db:migrate -- down --yes` three times. It only drops or rebuilds indexes; no data changes.

### G. One browser check
- **NFC tap link (plan bug 5.16):** the server redirects to `/vcard/…`, but the page lives at `/vecards/…`. Tap a real card that's linked to a vCard, or open its `/n/<code>` link on the API domain, and tell me whether the vCard opens.

### Env vars introduced so far (all optional / safe defaults)
| Env var | Default | When to set |
|---|---|---|
| `SETUP_TOKEN` | unset (setup disabled) | only to re-run first-time setup on a fresh DB |
| `MOBILE_ACCESS_TTL` | `365d` | set to `30m` only after the mobile app supports refresh |
| `MOBILE_REFRESH_TTL` | `60d` | optional; tune refresh-token lifetime |
| `TOKEN_ENCRYPTION_KEY` | unset (secrets stored as plain text) | **set this** (32+ random chars, permanent) to turn on encryption at rest for all secrets (#29) |
| `DB_PASS` | **required in production** (was `password`) | must be set — server refuses to start without it in prod (#30) |
| `DB_PORT` | `5432` | set only if Postgres uses a non-default port (#30) |
| `DB_SSL` | `false` | set `true` to require TLS to the DB; `DB_SSL_REJECT_UNAUTHORIZED=false` for self-signed (#30) |
| `DB_POOL_MAX` / `DB_POOL_MIN` / `DB_POOL_ACQUIRE` / `DB_POOL_IDLE` | `10` / `0` / `30000` / `10000` | optional pool tuning (#30) |
| `LOG_RETENTION_DAYS` | `180` | how long operational/usage logs are kept before the daily cleanup (#28) |
| `LOG_RETENTION_PRUNE_MESSAGELOGS` | `false` | set `true` to also prune WhatsApp delivery logs (floored at 180 days) (#28) |
| `LOG_RETENTION_BATCH` | `5000` | rows deleted per batch by the cleanup (#28) |
| `SLUG_DOMAIN_CACHE_TTL_MS` | `60000` | how long (ms) the store slug→custom-domain redirect is cached before self-healing (#36) |
| `LOGIN_LOCKOUT_MAX_ATTEMPTS` | `10` | failed logins per account within the window before it locks (#37) |
| `LOGIN_LOCKOUT_WINDOW_MIN` | `15` | minutes the failed-login counter accumulates over (#37) |
| `LOGIN_LOCKOUT_MINUTES` | `15` | minutes an account stays locked once tripped (#37) |
| `LOG_DIR` | unset (`<server>/logs` inside the container) | point at a mounted volume (writable by uid 1000) so logs survive redeploys (#55) |
| `DB_SCHEMA_MODE` | (removed 17 Dec 2026) | no longer read: start-up always runs migrations only, never `sequelize.sync()`. You can delete it from Coolify. |
