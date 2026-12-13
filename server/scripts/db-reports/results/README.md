# Production database stats — phase-by-phase log

One line per pasted result. Compare per-hour / per-call figures, not raw totals.
Ignore one-offs: COPY (backups), Phase 0 report queries, start-up ALTER/CREATE TABLE.

| Date (UTC) | File | Window | Headline |
|---|---|---|---|
| 2026-12-13 03:13 | before-stats-2026-12-13-baseline.txt | ~21 h | DB 108 MB; 126,227 calls (~6,000/h), 58.4 s total (~2.8 s/h); usage report 3 queries ~65/65/28 ms mean (≈20 s of 58 s); unread-sum 3.1 ms; MessageLog count 3.4 ms; seq_tup_read: MessageLogs 403 M, Contacts 341 M, ChatMessages 256 M, Conversations 163 M (~19 M/h, ~16 M/h, ~12 M/h, ~8 M/h) |
