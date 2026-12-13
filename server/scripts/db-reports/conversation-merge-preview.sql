-- Preview of the duplicate-conversation merge (migration 0004, DB_OPTIMIZATION_PLAN.md Phase 0).
--
-- READ-ONLY. Runs inside a READ ONLY transaction that is rolled back at the end, so nothing can be
-- changed. Output is ids, dates and counts only: no names, phone numbers, notes or message text.
--
-- How to run: Coolify -> production Postgres -> Terminal:
--   psql -U bluetick_user -d whatsapp_saas
-- then paste this whole file and copy all the output back.
--
-- A duplicate = two or more live conversations (deletedAt IS NULL) of one account with exactly the same
-- phoneNumber. The unique index conversations_user_id_phone_number_unique cannot be built until each set
-- is down to one row. Every row of every set is listed, with what would have to move to the kept row.

BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '60s';

\echo
\echo '1. How many duplicate sets (exact phoneNumber, live rows only)'
SELECT count(*) AS "sets", COALESCE(sum(n - 1), 0) AS "extra rows"
FROM (SELECT count(*) AS n FROM "Conversations" WHERE "deletedAt" IS NULL
      GROUP BY "userId", "phoneNumber" HAVING count(*) > 1) d;

\echo
\echo '2. Every row in a duplicate set. "keep" = the row the merge would keep (most messages, then oldest).'
WITH dup AS (
    SELECT c.*, dense_rank() OVER (ORDER BY c."userId", c."phoneNumber") AS "set"
    FROM "Conversations" c
    WHERE c."deletedAt" IS NULL
      AND (c."userId", c."phoneNumber") IN (
          SELECT "userId", "phoneNumber" FROM "Conversations" WHERE "deletedAt" IS NULL
          GROUP BY "userId", "phoneNumber" HAVING count(*) > 1)
), counted AS (
    SELECT d.*,
        (SELECT count(*) FROM "ChatMessages" m WHERE m."conversationId" = d.id)     AS msgs,
        (SELECT count(*) FROM "Calls" k WHERE k."conversationId" = d.id)            AS calls,
        (SELECT count(*) FROM "OutboundMessages" o WHERE o."conversationId" = d.id) AS sends
    FROM dup d
), ranked AS (
    SELECT counted.*, row_number() OVER (PARTITION BY "set" ORDER BY msgs DESC, "createdAt", id) AS r FROM counted
)
SELECT "set",
    CASE WHEN r = 1 THEN 'keep' ELSE 'merge in' END AS "plan",
    id,
    left("userId"::text, 8) AS "account",
    EXISTS (SELECT 1 FROM "Users" u WHERE u.id = ranked."userId") AS "account exists",
    "createdAt"::date AS "created",
    "lastMessageAt"::timestamp(0) AS "last message",
    msgs, calls, sends,
    "unreadCount" AS "unread",
    CASE WHEN json_typeof("labels") = 'array' THEN json_array_length("labels") ELSE 0 END AS "labels",
    ("notes" IS NOT NULL AND "notes" <> '') AS "has notes",
    ("assignedTo" IS NOT NULL) AS "assigned",
    "botStatus" AS "bot",
    ("clearedAt" IS NOT NULL) AS "cleared",
    ("contactName" IS NOT NULL AND "contactName" <> '') AS "has name"
FROM ranked
ORDER BY "set", r;

\echo
\echo '3. For information: sets that differ only in phone format (e.g. +91 vs 91). Not blocking the index.'
SELECT count(*) AS "sets", COALESCE(sum(n - 1), 0) AS "extra rows"
FROM (SELECT count(*) AS n FROM "Conversations" WHERE "deletedAt" IS NULL
      GROUP BY "userId", regexp_replace("phoneNumber", '\D', '', 'g')
      HAVING count(DISTINCT "phoneNumber") > 1) d;

\echo
\echo '4. Is the unique index there yet? (expected: no rows until the merge is done)'
SELECT indexname, (SELECT indisvalid FROM pg_index WHERE indexrelid = to_regclass(indexname)) AS "valid"
FROM pg_indexes WHERE tablename = 'Conversations' AND indexname = 'conversations_user_id_phone_number_unique';

ROLLBACK;
