---
name: handover
description: Write a compact handover file so work can continue in a fresh, cheap session. Use when a session gets long (many turns, after a compaction, over ~200k context), when switching phases (plan to build, build to test), or when the user says "handover", "fresh session" or "wrap up".
---

# Handover

Long sessions re-send their whole history on every turn. A fresh session that reads a short handover file is much cheaper and usually sharper.

In a Claude Project (`CLAUDE_CODE_PROJECTS_SESSION=1`): the file goes to `/mnt/project-files/handover/<task>.md` (the folder every thread of the project shares; `<task>` a short kebab-case name), and the next session is a fresh thread that only the coordinator can start (step 8).

1. Pick a stable path that the next session can read: the project's existing handover file if it has one (its CLAUDE.md or README usually names it), otherwise `HANDOVER.md` in the repo, or the out-of-repo work folder the project names (for example its logs or notes folder). Never the session scratchpad: it is per session and the next one cannot find it.
2. Move anything the next session needs out of the scratchpad (digests, findings, logs, scripts) to that stable location, and refer to the new paths.
3. Write the file with at most ~150 lines:
   - **Goal**: what we are building right now, in 2-3 sentences
   - **Kept on request**: only with `/lean-kit:handover keep <X>`. What `<X>` names, with errors, commands, paths and numbers in their exact wording. Never cut it to meet the line limit; cut other sections first. If this session does not have what `<X>` names, say so in one line; do not guess. Never copy secrets into it.
   - **State**: branch, last commit, build number, CI status, what works
   - **Decisions**: made this session, with a one-line reason each
   - **Tried and ruled out**: approaches that failed or were dropped, each with the reason, so the next session does not try them again
   - **Next steps**: ordered, concrete, each one startable without this conversation, and ending with `Verify: <command>`, the command that must exit 0 before the step counts as done (`Verify: none`, with the reason, when no command can check it). In a Claude Project, the first line is `Post these cards again:` with the question and options of each open decision card that moves with the work
   - **Open risks / unknowns**
   - **Commands**: exact commands to build, test, run and ship
   - **Pointers**: files and headings to read for detail (do not copy their content), and the recall line from step 4
   - **Next session**: a paste-ready prompt (5 lines or fewer: read this file, then do step 1, run its Verify command before you report it done, what done looks like), and for each follow-on session one row: title, model, worktree yes/no, the allow rules it needs.
4. Save a recall copy, a text-only copy of this session's transcript: `node "${CLAUDE_PLUGIN_ROOT}/scripts/recall.mjs" <task>`. It prints the path (in a Project `/mnt/project-files/handover/<task>-recall.txt`, else `~/.claude/lean-kit/recall/<task>.txt` with `<task>` = `<repo>-<topic>`; never the repo, it holds everything the session saw; known secret forms are masked, others stay readable; only a local copy is private (0600)) and deletes recall copies older than 14 days there. Add under Pointers: `Recall: <path>. Grep it only for an exact error, path, command or number that this file left out. Never read it whole.` If the script fails, put its one-line error there instead.
5. Check that every path the file names exists (`ls` or `Test-Path` each one, in one command). Fix or drop any that do not.
6. If the repo has its own entry doc other than this file (HANDOVER.md, plan/HANDOVER.md, or the one CLAUDE.md or the README names), check the versions, paths, branches and status it states against the repo now, and fix the stale lines in place on the current branch or open PR. Small edits, not a rewrite; skip it when nothing is stale.
7. Save durable lessons as memories, not in the handover, and only a fact that no diff, ADR, PR or issue holds: each in its own file, with one short pointer line in `MEMORY.md`. A memory about a fact that will change (a version, a tool or platform limit, a price, a pending decision) ends with a line `Stale after: YYYY-MM-DD`, the day it needs a recheck; `/lean-kit:sweep` lists the ones past that day.
8. In a Claude Project, ask the coordinator (`message_coordinator`) to start a fresh thread with the paste-ready prompt and to tell you when it runs; attach the person's message that asked for the work. Tell the person in one line where the file is and that a fresh thread was requested. No `/lean-kit:spawn` and no session card there. When only a part moves (a split-off), go on here. When all of this thread's work moves, close this thread once the fresh one runs:
   - End your PR subscriptions (`unsubscribe_pr_activity`): a PR's events go to one thread only.
   - Tell the fresh thread (`message_thread`) to subscribe to those PRs now, and give it each answer a card here got after you wrote the file.
   - Withdraw your open cards (`close_decision` without `chose`) and cancel your own wakes (`delete_trigger` with `own_check_in: true`).
   - Resolve this thread (`set_thread_resolved`), unless a "**You:**" line here still waits.
9. Elsewhere, tell the user, in at most three lines: where the file is, the paste-ready prompt, and an offer: start the next piece with `/lean-kit:spawn`, or clear this session and paste the prompt into a fresh one. When lean-kit's size line prompted the handover, do not offer: propose the fresh session as an `own_initiative` card right away (`/lean-kit:spawn`, "The size handover"), so the owner only clicks it.
