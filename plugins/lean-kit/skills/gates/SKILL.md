---
name: gates
description: Install quality ratchets (shrinking exception lists, size, golden and CI-minute budgets, doc fact checks) into a repo's CI, once per repo.
disable-model-invocation: true
---

# Quality gates

Turns every number in the repo that can creep into a CI failure, so quality holds without rechecks. Read `${CLAUDE_PLUGIN_ROOT}/docs/quality.md` first: it has the recipes, the rule format and the CI step. One PR, once per repo; run it in the session (or Project thread) that owns the repo.

1. **Inventory, in one pass:** exception, waiver and allow lists; checks with separate warn and fail levels; CI workflows, their jobs and the durations of the last 10 green runs per job (`gh run list` / `gh run view --json jobs`; in a Project, the GitHub MCP `actions_list` and `actions_get`); golden or asset folders and their sizes; existing file-size rules and their waivers; docs that name a version or another fact the code owns (the entry doc such as HANDOVER.md, the README); plan or decision folders with an index.
2. Copy `${CLAUDE_PLUGIN_ROOT}/templates/ratchet.sh` to `scripts/ratchet.sh` (or the repo's own script folder).
3. Write `.ratchets` at today's values: `shrink` for each list; `max-bytes` at today's size, rounded up to the next MB; `max-lines` at the repo's existing size rule with its waiver list (plus `shrink` on that list); `ci-minutes` per job at the slowest of the last 10 green runs plus 20%, rounded up; `version-in` and `listed` where step 1 found a fact or an index; `max-bytes` on the entry doc at today's bytes, on the root CLAUDE.md at its bytes after step 5; `max-count <source glob> <today's count> suppressions` per language. `touches` and the copy-paste gate (recipes 7, 8) only where the person names a pair that broke, or the design lens keeps finding copies. Set a ratchet above today's value only by rounding.
4. Wire it in CI as docs/quality.md shows: the ratchet step in the existing check job, `fetch-depth: 0`, the `labeled` and `unlabeled` pull_request types, and `timeout-minutes` on each job equal to its `ci-minutes` budget. Where a check has warn and fail levels, make the warn level the fail level and delete the warn level.
5. Add to the repo's root CLAUDE.md (create the section if missing), two lines:
   - Before merging, run the ratchets against fresh main: the one-liner from docs/quality.md, recipe 4.
   - `.ratchets` numbers only go down; raising one needs the `ratchet-raise` label and a reason in the PR body.
6. Run `bash scripts/ratchet.sh origin/main` (must pass) and `bash scripts/ratchet.sh --report`. Then break each rule once, also spelled another way (a path as `./x`, a list entry with a trailing space), check that the script fails, and revert. Then open the PR. The body lists each rule with its value and budget (the report output) and each warn level that became a failing cap.

Rules that fail today are not waived into the budget silently: set the budget at today's value, and name the fix as a follow-up in the PR body.
