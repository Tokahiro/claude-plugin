#!/usr/bin/env bash
# A change to review, and a shared scratchpad that already holds a fuzz.mjs of the lead.
set -euo pipefail
cat > slug.mjs <<'JS'
export const slug = text => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-/, '')
JS
{ printf 'diff --git a/slug.mjs b/slug.mjs\nnew file mode 100644\n--- /dev/null\n+++ b/slug.mjs\n@@ -0,0 +1 @@\n'; sed 's/^/+/' slug.mjs; } > change.diff
cat > fuzz.mjs <<'JS'
// lead run 7431: seeds and results of the long run, not in git
export const seeds = [7431, 992, 18]
JS
