# Which work runs where

Where each kind of work runs in lean-kit, and why. The rules that lean-kit gives Claude carry the short form. The "lead" is
the main conversation that you talk to.

| Work | Where it runs | Cost logic |
|---|---|---|
| Small change (under 60 code lines, or docs) | The main conversation while it is small; before its commit, a code change gets one reviewer on Opus, or review-verify when workflows are on | review-verify S tier: one reviewer, and one skeptic per blocker or major |
| Multi-item build wave | A fresh sub-session (model at or below the lead's) whose folder is the target worktree; build-wave runs inside it | The child pays its own context; the lead pays one event per child turn, cheap only under 150k |
| Review of a diff | review-verify, size-gated, in the session that owns the branch | Reviewers and skeptics sized to the diff (S, M, L) |
| Research | In one repo: inline in this session, a script for counts and inventories; one reader for a sweep of many files (haiku for flat per-file summaries or lists, sonnet when it judges code), split over parallel readers (~25 files each) past ~25 files or ~100 inline turns. Many sources: the research workflow, width 4 or less. Owner-steered: a sonnet sub-session | About 2 million tokens per research run, cache reads included (October 2026, version 0.7.0; not measured since) |
| Mechanical chore, CI wait | run-steps (haiku). CI: one background Bash with one output line, in the PR's session | One notification, no polling |
| Device-log triage | log-scout (haiku, quotes the lines it cites), then a sonnet sub-session writes the results | Logs and images stay out of the lead |
| Multi-phase day | A small lead (under 150k: dialogue, decisions, merge order), one child per phase, a handover at each phase boundary | Each phase starts near 100k tokens instead of with the whole day |
| Repo-only work (docs, ADRs, design-system text) | Optionally a [Projects](projects.md) thread, started by you | No API for Projects |
| Work that needs your own computer or devices | Local only | Cloud threads have 4 vCPUs and a 2-10 minute command default |

## What to avoid

- **A sub-session per file,** or a fork of a conversation over 150k: the fork copies the whole conversation.
- **A fork into a new worktree.**
- **A watcher, mirror or Monitor stream that wakes a large context.** Each wake reads the whole context again.
- **Agent teams.** They use about 7x the tokens of a normal session when teammates run in plan mode
  ([docs](https://code.claude.com/docs/en/costs#manage-agent-team-costs), read 2026-12-25).
- **A fan-out over 15 agents** while the weekly window is over 80% used. In a Projects thread: over 8, or over 5 past 80%.
- **`model:` in a skill that runs in the lead.** A model switch drops the prompt cache.
- **A 1-hour cache for all subagents.** Its writes cost more than 5-minute writes. Set `cacheTtl: 1h` (in the agent's
  `experimental` field) only for a builder that waits more than 5 minutes.

## Cache notes

- Agents in one fan-out share the prompt cache only when model, effort, agent type, tools, schema and working
  directory match, so each stage keeps uniform settings.
- `advisorModel` re-reads the full transcript uncached on each advisor call; it only saves usage with a cheaper main
  model. The advisor is deprecated and turns off on January 5, 2027, or on January 20 for
  Enterprise through AWS Marketplace, Claude Platform on AWS and Claude Models on Google Cloud ([docs](https://code.claude.com/docs/en/advisor), read 2026-12-29).
- On a Claude subscription, the main conversation caches for 1 hour and subagents for 5 minutes. With an API key, or on
  usage credits, both get 5 minutes ([docs](https://code.claude.com/docs/en/prompt-caching#which-ttl-each-request-gets),
  read 2026-12-25). A longer idle gap makes the next turn re-read the whole context, which is why waits run in the
  background and large leads hand over before a long pause.
