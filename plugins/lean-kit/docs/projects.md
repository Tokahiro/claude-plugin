# lean-kit and Claude Code Projects

A Claude Code project is one coordinator conversation that starts a thread per task. This page says where
lean-kit fits and what is documented. Facts below were last read from the official docs on
2026-12-29: [Projects](https://code.claude.com/docs/en/claude-projects) and
[cloud environments](https://code.claude.com/docs/en/cloud-environments). Anything not found there is marked
**unverified**.

## What the docs say

| Topic | Documented behaviour |
|---|---|
| Status | Public beta on Pro, Max, Ultra, Team and Enterprise. On Pro, Max and Ultra it may not be on for your account yet; on Team and Enterprise an Owner turns it on (on Team it can be on by default) |
| Where | claude.ai/code, the desktop app and the mobile app; not the terminal CLI or the IDE extensions. The docs name no API for projects |
| Threads | Usually cloud sessions, each on its own branch from the default branch. A thread can instead run on your own computer through Remote Control (Claude Code v2.1.302+ there) |
| Cloud machine | Ubuntu 24.04 VM, 4 vCPUs, 16 GB RAM, 30 GB disk |
| Command time | Bash defaults apply: 2 minutes per foreground command, up to 10 on request; a timed-out command can move to the background, by default for up to 30 more minutes. `BASH_DEFAULT_TIMEOUT_MS` and `BASH_MAX_TIMEOUT_MS` in the environment raise them |
| Idle | The sandbox pauses between turns; if it cannot resume, the thread continues from a fresh clone and uncommitted work can be lost. The docs advise committing and pushing work in progress |
| Plugins | Enable them for your claude.ai account at claude.ai/customize/plugins, and the cloud threads that Claude starts load them. Plugins installed only on your own machine do not load. Tested 2026-11-23: `claude plugin list` in a thread shows them as "Synced from claude.ai" |
| Repo `.claude/` | The root `CLAUDE.md`, `.claude/CLAUDE.md` and `.claude/rules/` load in every cloud thread. Skills, agents and commands under `.claude/` load too. Hooks, permission rules and `env` in `.claude/settings.json`, and `.mcp.json`, never load. Exceptions, where skills, agents and commands do not load: a self-hosted environment, a thread started before 2026-10-01, and one started before 2026-12-08 with a repo whose name starts with a dot (other than `.github` and `.permissions`) |
| Environment | **Project settings > Environment** selects the cloud environment. That environment holds the setup script, env vars and network secrets |
| Instructions | Project instructions up to 16,000 characters, sent to every new thread and to the coordinator; changes reach new threads only |
| Models | Thread model and effort, and the coordinator's model, in **Project settings > General** |
| Scheduled tasks | Claude creates them on request (`create_trigger`, no model choice; which model runs them is unverified); they run as threads of the project and show on **Overview > Scheduled tasks**. Project settings has no section for them |
| Concurrency | The docs name no maximum number of threads at once; a limit you state is a preference, not a cap |
| Usage | Same plan limits as other sessions, used faster. A follow-up to a thread idle past the cache lifetime (an hour within plan usage, 5 minutes on [usage credits](https://code.claude.com/docs/en/prompt-caching#which-ttl-each-request-gets)) re-reads its whole conversation |

## Where lean-kit fits

| Work | Fits a project thread? | Why |
|---|---|---|
| Docs, ADRs, design-system text, small code changes in one repo | Yes, optional | Needs only the repo, git and a short check |
| Builds with a long full check | Poorly | 4 vCPUs and the 2-10 minute command default; raise the timeouts in the environment or keep it local |
| Anything on your own computer or devices, such as Windows-only suites | No, as a cloud thread | A cloud thread cannot reach them. A Remote Control thread on your computer is documented but not tried with lean-kit (**unverified** in practice) |
| review-verify, build-wave | Not by default | A thread already costs a full session, so ask for them when you want them. run-steps and review-verify ran in a thread without errors; build-wave is untested there |

lean-kit does not need Projects: everything it does works without them.

## Getting lean-kit into threads

1. **Enable it for your claude.ai account** ([steps](../../../README.md#on-your-claudeai-account)). It brings the agents, skills,
   workflows and hooks. Settings reach new threads only, so start a fresh thread after adding or updating it, and
   restart the coordinator (**Project settings > Advanced > Restart Claude**) for it to pick the change up (whether a
   restart reloads plugins is **unverified**).
2. **lean-ultra by default.** Set `LEAN_ULTRA=1` in the variables of the project's cloud environment, not in a repo's
   `.claude/settings.json` (not loaded in threads). Or type `/lean-kit:ultra on` in the main chat to switch the
   whole project; typed in a thread it switches only that thread.
3. **No repo copy.** Do not use `scripts/sync-to.sh` for Projects. Threads started since 2026-10-01 load a repo's
   `.claude/` skills, agents and commands, so a copy could load next to the account plugin
   (**unverified**). Delete an old `.claude/skills/lean-kit/` copy from repos used only in
   Projects.

Remote Control threads run on your own computer and use its installed plugins, hooks and settings instead.

## How to run threads

- Paste [templates/project-instructions.md](../templates/project-instructions.md) into **Project settings >
  General > Project instructions**, fill in the `<angle brackets>`, and set the settings table at its end once
  (models, Plugins, Environment, connectors). The template also holds the thread model, the number of threads at once
  and when to start a fresh thread.
- A thread merges its own PR when CI is green and the review has nothing open, once the person says "merge"
  (lead rules in `hooks/rules.ts`) or the standing permissions in the instructions template allow it. CI and branch
  settings stay with the person. review-verify and build-wave run when lean-ultra or ultracode is on, or the task asks.
