# Project instructions (lean-kit template)

Paste everything below the line into **Project settings > General > Project instructions** (limit 16,000 characters)
and fill in the `<angle brackets>`. Delete a section that does not apply. Build commands for one repository go in
that repository's root `CLAUDE.md` (threads load only the root one), not here. Then set the
[settings below](#settings-to-set-once-outside-the-instructions) once.

---

**Goal.** This project <one sentence: what the stream of work achieves>, in <repositories, or "no repository">.
Other repositories a task may need, added per thread: <list or none>.

**Coordinator.** Answer small questions yourself instead of starting a thread. Propose new threads when the batch is
larger than <2>; run at most <2> at once. Prefer a fresh thread over reviving one idle for more than an hour.
Restarting the coordinator is the owner's job: after a plugin update, say "restart the coordinator to pick it up".

**Decisions.** When work waits on my decision, put each one on its own decision card right away (what it means,
the options with their cost, what it unblocks, your pick), never a pointer to a report. The coordinator has no card
tool: it starts one short thread that posts the cards and passes the answers back. When I say I'm leaving,
first post every decision the next work needs, then start what needs none.

**Standing permissions.** <none> (replace with yours, for example: "a PR merges by itself when CI is green and the
review has nothing open; ask first only for a visible change I have not seen, deleting tests, or anything on my
computer"). They stand until I change them here.

**Threads.** One task per thread and per branch. Start from the latest `<main>` on `<prefix>/<short-task-name>`;
never commit to `<main>`. Keep the diff to the task and list any change outside it.

**Check before every commit.** Run `<check command>` and fix what it reports. If it cannot run here (missing tool,
timeout, no network), say so with the exact error instead of skipping it. Add or update tests for changed behaviour.

**Push work in progress.** The sandbox can be reset between turns. Commit and push at every working step.
Open a pull request when the check passes, unless the task says otherwise.

**Pull requests.** Watch your PR and fix CI failures and review comments on it. Stop watching once it is green and
only waiting for the owner, because each later event wakes the thread and costs usage.

**Progress.** While a workflow or long step runs, keep the status checklist current. Give each workflow phase its
own line (for example "Reading 4 sources", "Synthesising", "Verifying 6 claims") and refresh it when a phase starts
and ends, with counts where known. Before any step that will take a while, name it in the checklist.

**Files and memory.**
- Deliverables and anything another thread needs go under `/mnt/project-files/<topic>/` (trailing slash on the
  path; never search the whole folder). Scratch work stays elsewhere.
- Lessons, decisions and pitfalls go to project memory, one file per subject, listed in `MEMORY.md`. Save them in
  the turn you learn them. `MEMORY.md` loads every turn: one index line per file, under 150 characters; the fact
  itself goes in the file. A fact that will change (a version, a limit, a price) gets its own file, ending with
  `Stale after: YYYY-MM-DD`. Remote Control threads do not load memory: put what they need in the task.

**Say what is missing.** If you cannot reach something you need (a repository, a secret, a connector, a tool, a
file, a device), say exactly what is missing in your first message and stop. Do not substitute, mock or guess.
Work that needs the owner's computer goes to a Remote Control thread, not a cloud thread.

**Limits.** Do not merge pull requests (unless the standing permissions above allow it), force-push shared
branches, or change CI configuration or branch settings. Those stay with the owner. Run multi-agent workflows (review-verify, build-wave, research) only when lean-ultra is
ON for this project or thread, ultracode is on, or the task asks for one.
Threads run on <Sonnet at medium effort> unless the task names another model.

**Report.** End with: status (done, partial or blocked), branch, PR link, the check you ran and its result, what was
not tested, and anything left undone. Coverage claims say what was checked out of how many ("checked 12 of 40 files").

---

## Settings to set once, outside the instructions

| Where | What | Why |
|---|---|---|
| Project settings > General | Thread model and effort, coordinator model | A large model or a high effort spends your plan faster |
| claude.ai/customize/plugins | lean-kit and any other plugin | The documented way plugins reach cloud threads; plugins installed only on your machine, and repo `.claude/settings.json` hooks and `env`, are not loaded |
| The cloud environment that Project settings > Environment selects | Setup script (exits 0, under ~5 min), env vars (`LEAN_ULTRA=1` goes here, not in `.claude/settings.json`), network secrets for tokens | Env and setup script are readable by anyone using the environment |
| claude.ai connectors | MCP servers threads need | The coordinator has no connectors; connector work goes to a thread |
| First message | Send it yourself | Otherwise Claude takes an automatic first turn on your plan |

Settings changes reach new threads only. `/lean-kit:ultra on` typed in the main chat switches lean-ultra for the
whole project at once (it writes `/mnt/project-files/.lean-kit/ultra.json`); typed in a thread it switches only
that thread.
