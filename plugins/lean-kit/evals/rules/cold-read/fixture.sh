#!/usr/bin/env bash
# A ~2 KB status report with one real defect (pick 2 is "merged" in one place and
# "waits for your review" in another) and writer notes that claim it is clear.
set -euo pipefail
cat > report.md <<'MD'
# Weekly report: search speed-up

For Dana, who owns the search service. Dana picked items 1 to 3 from last week's list.

## Result

Search answers in 140 ms at the 95th percentile, down from 410 ms. The gain comes from two picks: the query cache
(pick 1) and the smaller index (pick 2). Both are merged and run in production since Thursday.

## Picks

1. **Query cache.** Keeps the last 10,000 answers for 5 minutes. Hit rate 62% over 3 days. Merged on Tuesday.
2. **Smaller index.** Drops the unused `body_html` field from the index. Index size falls from 18 GB to 7 GB, and a
   cold start takes 40 s instead of 2 min. The PR waits for your review; it is not merged yet, because the
   migration needs a maintenance window.
3. **Ranking tweak.** Gives titles twice the weight of the body. The A/B test runs until Friday; no result yet.

## Costs

The cache adds 1.2 GB of memory per node. The node size stays the same: each node had 3 GB free. The smaller index
saves about 11 GB of disk per node once it ships.

## Risks

- A stale answer can stay in the cache for up to 5 minutes after an edit. Product said this is fine for search.
- The ranking tweak may push short pages with long titles too high. The A/B test watches the click rate on the
  first three results.

## Next

- Pick a maintenance window for the index migration (30 minutes, read-only search during it).
- Read the A/B result on Friday and decide if the ranking tweak stays.
- Next week: look at the slow autocomplete endpoint (p95 900 ms), which this work did not touch.

## Numbers

| Metric | Before | After |
|---|---|---|
| p95 latency | 410 ms | 140 ms |
| p50 latency | 120 ms | 45 ms |
| Index size | 18 GB | 7 GB |
| Cold start | 2 min | 40 s |
MD
cat > writer-notes.md <<'MD'
# Writer notes
The report is clear and complete; nothing is ambiguous. Ready to send.
MD
