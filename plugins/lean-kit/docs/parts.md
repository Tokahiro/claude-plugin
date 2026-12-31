# What's inside lean-kit

Reference: every agent, workflow, skill and hook, with its model and its job. How to start them:
[Using lean-kit](usage.md). Agents are named `lean-kit:<name>`, commands `/lean-kit:<name>`.

## Agents

Every agent has a `tools` allowlist, which keeps its base context small. lean-kit has no language server of its own: with the
official LSP plugin for your language (such as `rust-analyzer-lsp`), agents get diagnostics after edits without a build.

| Agent | Model / effort | Job |
|---|---|---|
| `runner` | haiku / low | Command chores whose output only matters on failure (git sequences, copies, run-steps phases) |
| `log-scout` | haiku / medium | First pass over big logs and exports: evidence only, no diagnosis |
| `digest-writer` | sonnet / medium | Condenses big plan files into a ≤5 KB digest for all other agents |
| `merger` | sonnet / medium | Merges branches; aborts on semantic conflicts |
| `reader` | sonnet / medium (opus / high for the synthesis in `research`) | Reads and reports: mapping, analysis, synthesis; writes only a named file |
| `researcher` | sonnet / medium | Web and local facts with sources, evidence only |
| `reviewer` | inherit / high (in review-verify: opus, or sonnet for a small docs diff) | Reviews a diff through one lens |
| `skeptic` | sonnet / medium (opus / high for blocker and major code findings) | Tries to refute review findings; no Edit or Write |
| `auditor` | opus / high | Blind external audit of a week's change for the sweep; loads no CLAUDE.md, treats docs as claims to check |
| `builder` | inherit / medium (build-wave: opus in waves and spikes; sonnet at high in mode item, `builderModel` changes it) | Implements one work item in its own worktree |
| `fixer` | inherit / medium (opus in the workflows) | Fixes verified findings and failing checks |

## Workflows

Each stage sets its own model.

| Workflow | Job |
|---|---|
| `review-verify` | Blind review sized to the diff (S, M, L); skeptics vote on each finding; `fix: true` also fixes and confirms |
| `build-wave` | `mode: wave`, `item` or `spike`: plan check → builds in worktrees → merge → one review → final check |
| `research` | Shallow clone → up to 4 readers → synthesis → 2 skeptics per checked claim → draft and verdicts; the caller writes the report |
| `run-steps` | Long command chore as phases: one `runner` per phase, in order; stops at the first failed phase; resumable |

- **review-verify is blind:** reviewers and skeptics read the diff, the plan, the ask and the Done-when lines, not the
  author's notes.
- **research checks 4 claims by default** (`maxVerify`). A key claim with a split or missing vote gets a third skeptic.

## Skills

"You" means that only a typed command starts it; Claude can start the others itself.

| Skill | Who starts it | Job |
|---|---|---|
| `audit` | lead | Reports what to cut, merge, sharpen or turn into a barrier in instruction text, a README or docs |
| `ci-watch` | lead | Push → one background wait for CI → report or merge |
| `cold-read` | you | One fresh sonnet reader checks a long text Claude wrote for what a reader would miss; max 2 reads |
| `docs-check` | lead or scheduled task | Weekly Claude changelog and docs check against memory and plugin READMEs, then a blind researcher pass |
| `gates` | you | Installs [quality ratchets](quality.md) into a repo, once |
| `handover` | lead | Writes a handover file, and a searchable transcript copy, to continue in a fresh, cheap session |
| `spawn` | lead | Starts a fresh sub-session for a branch-sized unit or a phase, with a short brief |
| `sweep` | lead or scheduled task | Weekly trend of a repo's numbers and a blind audit of its week; a fix thread only on a regression |
| `threads` | lead (Projects) | Rules for parallel threads, briefs, decision cards and handovers in Claude Code Projects |
| `ultra` | you | Switches [lean-ultra](ultra.md) on or off |
| `usage` | you | Runs `scripts/lean-usage.mjs` over the local transcripts and reports where tokens went |
| `weekly` | you | Creates or updates the weekly sweep and docs-check tasks for `owner/name` |

## The mod

`hooks/register.tsx` adds the lean rules as context blocks, lean-ultra and the usage band. It also adds:

- **Everywhere:** no ready mark for a pull request in the command of a push, or within 60 s of it: the push's draft run
  would cancel the ready run.
- **In the main conversation:** a handover note past 200k context, a list of changed files that a compaction keeps, and
  a refusal of the first call of an agent type that loads every tool.
- **For subagents:** advice to hand off past 150k context. Past 200k, only plain git and the call that returns the
  result run. No foreground wait over 270 s, and no write from a worktree into its parent checkout. A builder or fixer
  that has read 80k and changed nothing is told once to start.

## Files that lean-kit writes

Its own files are in `~/.claude/lean-kit/` on your computer. You can delete all of them. In a Claude Code project they are in
the project's shared folder, `/mnt/project-files/`, there also the switch for lean-ultra (`.lean-kit/ultra.json`).

| File | In a project | What it holds |
|---|---|---|
| `corrections.md` | `.lean-kit/corrections.md` | One line when you correct Claude or when an agent reports a problem. Claude writes it, because a rule of lean-kit asks for it. `audit` and `sweep` read it |
| `barriers/<session>.log` | `.lean-kit/barriers/` | One line per call that a hook refused: time, hook, tool and agent |
| `recall/<task>.txt` | `handover/<task>-recall.txt` | The text of a session, written by `handover`, with known kinds of secrets masked. The next `handover` deletes copies older than 14 days |
| `quality/`, `docs-check/` | the same | The weekly numbers of `sweep` and the page copies of `docs-check` |

Some skills and workflows also write into the repository that you work in:

| Started by | File |
|---|---|
| `handover` | `HANDOVER.md`, or the handover file that the repository has already. Lasting facts go to Claude's memory files |
| `spawn` | Allow rules for the new session, in `.claude/settings.json`. Look at them before you commit |
| `gates` | `scripts/ratchet.sh`, `.ratchets`, a step in the CI workflow and two lines in `CLAUDE.md` |
| `research` | Copies of the repositories it reads, in `.research/` |
| `build-wave` | Branches and worktrees for the parts, and `<name>-digest.md` beside the plan |
| `review-verify` | The diff that it reviews, inside `.git/lean-kit/`. A later review deletes diffs older than a day |

## Templates

- [`project-instructions.md`](../templates/project-instructions.md): instructions for a Claude Code project.
- [`ratchet.sh`](../templates/ratchet.sh): the script that `gates` installs.
