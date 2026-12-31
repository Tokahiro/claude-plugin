---
name: ci-watch
description: Push, wait for CI with one background command, and report or merge, without polling CI in the main session. Use when the user says "push and watch CI", "merge when green", "ship it", or after committing work that must pass CI.
---

# CI watch

A background wait costs nothing and returns one line. Polling (`sleep` loops, Monitor, a runner per PR) re-reads the whole context on each wake: never poll. A capped `send_later` check-in is not polling.

Wait in the session that owns the PR, not in a coordinating lead.

## In a Claude Project or another cloud session with PR subscriptions

The PR subscription wakes the thread on each failed check, review and merge, but on green only once per head commit and only if no run on it failed or still runs: too early (before CI starts) or never (an older failed run stays on it). So add a background wait and one `send_later` check:

1. Push only if the user asked to. If the PR does not exist yet and the task asks for one, open it.
2. Call `subscribe_pr_activity` (via ToolSearch). If `gh run list --limit 1` works, also start the background wait from "Elsewhere", step 2. Schedule one `send_later` check at the repo's CI time plus 5 minutes (the sweep's pace line, else 15), as the machine can stop under the wait with no wake. End the turn.
   On a wake, read the head commit's check runs. A failed run that a later run of the same check passed is not red. Only the `send_later` wake reschedules, and only once: if the gating run (the one that blocks merge) is missing, queued or running, check again after 50 minutes; then report what it waits for and stop. On a merged or closed PR, or a green already handled, end silently. After a push, cancel the open check (`delete_trigger` with `own_check_in: true`) and go back to step 2.
3. On red: read only the failed job's log tail: `gh api repos/<owner>/<repo>/actions/jobs/<check run id>/logs | tail -n 60` (`gh run view --log-failed` refuses while another job of the run still runs), or without `gh` `get_job_logs` with `failed_only` and small `tail_lines`. Quote the lines that explain it, and act as the subscription's rules say (on a PR this session opened: fix and push).
4. On green: merge only as the step 3 rule below allows. Report green; once nothing else needs the PR, call `unsubscribe_pr_activity` and cancel the open check: each later event re-reads the context.

## Elsewhere (a local or Desktop session)

1. Push only if the user asked to.
2. Start ONE Bash call with `run_in_background: true` and `timeout: 7200000` (the default stops it after 30 minutes, time in the queue included). It finds the head SHA's run with a short retry, then waits silently:

   ```bash
   sha=$(git rev-parse HEAD); id=
   for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
     id=$(gh run list --commit "$sha" --limit 1 --json databaseId -q '.[0].databaseId')
     [ -n "$id" ] && break; sleep 10
   done
   [ -z "$id" ] && { echo "ci=none sha=$sha"; exit 0; }
   gh run watch "$id" --exit-status --interval 30 >/dev/null 2>&1; echo "ci=$? run=$id"
   ```

   With several workflows per commit, add `--workflow <name>` for the gating one. Then end the turn.
3. On `ci=0`: merge only when a standing rule allows it or the user asked to merge, with the project's usual method. Otherwise report green.
4. On a non-zero `ci=`: quote the lines that explain it from `gh run view <id> --log-failed | tail -n 60`.
5. On `ci=none`: no run within two minutes. No `ci=` line: the wait was stopped. Say so; do not loop unasked.

Reply in at most 3 lines: green or red, and the run or PR link. On red, include the failure excerpt and propose the next step. Elsewhere: do not fix it unasked.
