# Using lean-kit

What to type or say for each task. All parts and their models: [What's inside](parts.md).

You can use your own words. Workflows start only when you ask for one, or when
[lean-ultra](ultra.md) or Claude Code's ultracode is on.

| When | Type or say |
|---|---|
| Before you merge | `/lean-kit:review-verify`. You get the confirmed, unverified and rejected findings. When Claude wrote the change, it then fixes the confirmed blockers and majors and lists the minors. For another change, add `fix: true` to have the confirmed findings fixed |
| A planned stage with several items | "Run /lean-kit:build-wave for stage2: docs plan/stage2.md, items A, B, C, worth "search works offline, about 2 h", fastCheck `npm test`, fullCheck `npm run ci`". If it stops on plan gaps, settle them in the plan and run it again |
| A question across several repos or sources | "Run /lean-kit:research: question ..., topics X, Y, repos URL1, URL2". A question about one repo needs no workflow |
| A chore over ~10 minutes or with several stages | "Run /lean-kit:run-steps: phase Build `make`, phase Test `make test`". Resume the run to redo only the failed phase |
| Waiting for CI | `/lean-kit:ci-watch`, in the session that owns the PR |
| A new branch-sized unit or phase | `/lean-kit:spawn` (Desktop app only) |
| A long session | `/lean-kit:handover`, then start fresh |
| Where the tokens went | `/lean-kit:usage` |
| Quality that must not drift | `/lean-kit:gates` once per repo, then `/lean-kit:weekly owner/name` for the weekly checks (made for Projects, **unverified** elsewhere; [quality checks](quality.md)) |
| Instruction text that grew | `/lean-kit:audit` |
| A README or docs folder to review | `/lean-kit:audit README.md` for one page, `/lean-kit:audit docs` for the whole set |

In `build-wave`, `worth` is the result you want and the estimated cost, `fastCheck` is the quick check for each item, and
`fullCheck` the complete one at the end.

## Requirements

The [README](../README.md#installation) names the versions that every part needs. Some commands need more:

- `gh` for `ci-watch`, `gates` and the weekly sweep on your computer.
- Node.js for `usage` and for the transcript copy of `handover`.
