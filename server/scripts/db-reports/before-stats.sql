-- "Before" numbers for the database optimisation (DB_OPTIMIZATION_PLAN.md section 12).
-- Run on production right BEFORE the first optimisation deploy, and again after each phase.
--
-- READ-ONLY (a READ ONLY transaction, rolled back). Query texts come from pg_stat_statements, which
-- replaces every value with $1, $2...; role and password statements are left out.
-- How to run: psql on the production database, paste this file, save all output to a text file.

BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '60s';
\pset pager off

-- When counting started (pg_stat_statements was turned on 2026-12-12)
SELECT now() AS "taken at", (SELECT stats_reset FROM pg_stat_statements_info) AS "query stats since",
       (SELECT stats_reset FROM pg_stat_database WHERE datname = current_database()) AS "table stats since",
       pg_size_pretty(pg_database_size(current_database())) AS "database size";

-- Totals
SELECT count(*) AS "distinct queries", sum(calls) AS "calls", round(sum(total_exec_time)) AS "total ms",
       sum(rows) AS "rows returned", sum(shared_blks_hit + shared_blks_read) AS "blocks touched"
FROM pg_stat_statements WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database());

-- Top 40 by total time
SELECT calls, round(total_exec_time) AS "total ms", round(mean_exec_time::numeric, 2) AS "mean ms", rows,
       left(regexp_replace(query, '\s+', ' ', 'g'), 220) AS query
FROM pg_stat_statements
WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
  AND query !~* '^\s*(alter|create)\s+(role|user)'
ORDER BY total_exec_time DESC LIMIT 40;

-- Top 40 by number of calls
SELECT calls, round(total_exec_time) AS "total ms", rows,
       left(regexp_replace(query, '\s+', ' ', 'g'), 220) AS query
FROM pg_stat_statements
WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
  AND query !~* '^\s*(alter|create)\s+(role|user)'
ORDER BY calls DESC LIMIT 40;

-- Tables: whole-table scans vs index use, and writes
SELECT relname AS "table", n_live_tup AS "rows", pg_size_pretty(pg_total_relation_size(relid)) AS "size",
       seq_scan, seq_tup_read, idx_scan, n_tup_ins AS inserts, n_tup_upd AS updates, n_tup_del AS deletes
FROM pg_stat_user_tables ORDER BY seq_tup_read DESC;

ROLLBACK;
