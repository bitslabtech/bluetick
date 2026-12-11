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
