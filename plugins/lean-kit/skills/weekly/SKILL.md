---
name: weekly
description: Create or update this project's two weekly tasks (quality sweep, Claude docs check) for a repo; safe to run again. Argument owner/name.
disable-model-invocation: true
---

# Weekly tasks

Sets up the two weekly scheduled tasks for a repo, once, and brings them up to date on a later run. Argument: `owner/name` (required; ask for it once if missing). `<name>` below is the repo name without the owner.

The prompts are one line each and call the skills, so a plugin update reaches the tasks without a new prompt:
- **Weekly quality sweep <name>**, bound to the coordinator: `Start one thread titled "Weekly quality sweep" that runs /lean-kit:sweep <owner/name> itself, inline. No helper agent for the measuring; the auditor agent that the sweep skill names is allowed. Do not post in the project chat unless a number got worse.`
- **Weekly Claude docs check**, a fresh session per run, one per project: `Run /lean-kit:docs-check <owner/name>.` It names every repo set up in this project, with spaces between them.

1. `list_triggers`. Find each task by its name, or by its prompt: one that runs `/lean-kit:sweep <owner/name>` is the sweep, one that runs `/lean-kit:docs-check` or checks the Claude Code changelog is the docs check. Rename such a task; never create a second one.
2. Missing: `create_trigger` with `initiation: "human_request"`. The sweep: `persistent_session_id` = the coordinator's session (in a thread, `get_session` with no session id gives it as `parent_session_id`; the coordinator itself omits it). The docs check: `create_new_session_on_fire: true`. `create_trigger` has no model choice: do not promise one.
3. Present with another prompt or name: `update_trigger` with the name and prompt above, nothing else. A docs check that names other repos keeps them; add this one. A task bound to the coordinator refuses a prompt change from a thread; when the refusal offers `ask_owner: true`, call again with it, and the owner gets a card. Same prompt and name: leave it.
4. Times, for a new task only: Monday, in the person's time zone (`CRON_TZ=<zone>`), on a jittered minute (not :00 or :30), at least 30 minutes from every other Monday task that `list_triggers` shows. Keep the time of a task that exists.
5. First setup (no `docs-check-state` memory file, or no reader line in it): ask once for the reader line (who uses this project: surfaces such as CLI, desktop, cloud, Projects; and the plugins they build or use), and write it to `docs-check-state` (the path and format: `/lean-kit:docs-check`).
6. Reply in one short list: each task, created, updated or unchanged, with its day and time in the person's zone. In a Project the tasks show on **Overview > Scheduled tasks**; Project settings has no page for them.

Outside a Claude Project: `/schedule`, or `create_trigger` where it exists, with the same names and prompts. This path is unverified there: say so in the reply.
