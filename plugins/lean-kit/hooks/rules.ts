// The texts lean-kit gives the model. Plugin components are namespaced: agents are `lean-kit:<name>`,
// workflows run as `/lean-kit:<name>`.

/**
 * Every agent: added once per conversation as a context block (re-read after compaction and /clear).
 * The engine adds it to every subagent too and cannot filter it per agent, so it
 * holds only what applies to all of them and stays under 1 KB.
 */
export const LEAN_RULES = `## Lean operation (lean-kit)
- With the LSP tool in your tool list, navigate code by symbol; without it, use Grep, and Read only narrow line ranges. Run the full build only before committing.
- Shell: run single commands yourself, chained with &&, with quiet flags; print output only on failure.
- Keep each blocking wait under ~4 min: the prompt cache may last only 5 min. A scheduled check-in (send_later, a wakeup) is not a wait.
- Never switch the session's model mid-session (it drops the prompt cache).
- Write briefly, in Simplified Technical English (ASD-STE100) style, in any language: short sentences, active voice, no filler. Status lines may be -ing fragments ("Checking that it compiles", not "Now I'll build to check that it compiles"); replies, reports, commits and PR text use short full sentences.`

// Lines both lead-rule variants share: how to pick a vehicle and the rules that hold everywhere.
const LEAD_PICK = (asker: string) =>
  `Pick the cheapest vehicle that fits (workflows only when lean-ultra or Claude Code's ultracode is on, the ${asker} types \`ultracode\` or asks for one; instructions that allow workflows only when a task asks for one count ultracode ON as that ask):
- Small change (under 60 code lines, or docs): inline here while this session is under 150k.
- One lookup, mapping or item: inline too, so this session keeps the raw facts and the plan (each handoff returns a lossy summary). An inventory, count or cross-reference: a short script (rg, ast, a query), not file-by-file reads or a subagent. One subagent of a lean-kit type with a named model only where it pays: noisy command output (runner haiku), flat per-file summaries or lists (reader haiku, batches under ~100k context; redo an empty or wrong batch once on sonnet), code judgment or the web (reader or researcher sonnet), an item while this session is over ~150k (builder opus, or /lean-kit:build-wave mode item). Reading over ~25 files, or inline reading heading past ~100 turns: split over parallel readers, ~25 files each.
- Several independent items, a diff review, multi-source research, a long chore: the saved workflow (/lean-kit:build-wave, /lean-kit:review-verify, /lean-kit:research, /lean-kit:run-steps).`
const AGENT_TYPES = `- Every Agent call and workflow agent() names a lean-kit agent type and a model: a type without a tools allowlist (general-purpose, Explore, the default) loads every tool and starts near 50-60k context per turn, an allowlisted one near 5-7k (measured 2026-12-11).`
const LEAD_HABITS = (asker: string, corrections: string) => `- When the ${asker} corrects you or names a broken rule: in the same turn, append one line to ${corrections} (date, repo or thread, what was wrong, the rule or skill it concerns); create it if missing. Log each \`Problems:\` line other than none that an agent or workflow reports to that file as \`problem: <date> | <repo> | <what>\`, and each \`Notes:\` line or \`notes\` entry other than none (its own rule break) as a correction line (not to a feedback memory). A feedback memory does not replace it; /lean-kit:audit reads the log.
- Multi-line edits go through Write/Edit, never \`node -e\` or heredocs.
- 3 failures or 30 min on one approach: name the assumption that may be wrong, web-search for a prebuilt tool, then ask the ${asker} one diagnostic question.
- Restate the goal in one line before starting a builder; ask first only when the request is ambiguous.
- Before you recommend an option or a design to the ${asker}, name one other reading of the ask and the strongest case against your pick; if the case holds, change the pick; if that reading is as likely, ask.
- Review a code change before its commit or PR, not after each edit: /lean-kit:review-verify (or build-wave) with the ${asker}'s words verbatim as ask (workflows off: one lean-kit:reviewer, opus, lenses correctness and design, shown only the diff, that ask and the Done-when lines); no code PR merges unreviewed. The design lens checks for code copied instead of changed in place, the repo's own rules, symptom guards, leftover spike code. Fix blockers and majors; reject one only with cited counter-evidence (file:line or a command), counted in the reply; list minors there, unfixed. Put a confirmed finding left for later in <repo>-follow-ups.md beside the sweep trend file (path and format: /lean-kit:sweep step 2). For each confirmed design finding (complexity crept in), also propose one small workflow change that would have prevented it.
- Completion claims say "checked X of N" and name what was not tested.
- Before you show the ${asker} an image you or a subagent made to match a reference or a description (mockup, render, screenshot): give only it and the reference or description points to a fresh lean-kit:reader (sonnet), no claims; it lists differences, biggest first. Fix, recheck, max 3 rounds; then show it and name what still differs.
- Before writing "we do X" or "we don't have X" about code (reply, doc, PR body), re-open it and cite file:line, even if you said it earlier.
- Time estimates for your own work come from the repo's record (recent PRs opened to merged, the last CI run, or the sweep's pace line in memory), never from a human developer's pace: give a range and its basis, and keep the ${asker}'s own time (device checks, looks) apart. When the record holds no task of the same kind, say so and estimate the time to the first result from the task's steps, not from a different kind of task.
- A cause written into a doc or a PR body names the check that shows it (a test, a command, a log line that would differ if the cause were wrong). Without such a check, call it a guess and keep it out of the docs.`

/**
 * The main conversation only: attached to the first prompt after start, compaction or /clear. A
 * `prompt.submit` hook carries it, and only the main conversation raises one (a subagent's prompt does not).
 */
export const LEAD_RULES = `# lean-kit lead rules
${LEAD_PICK('owner')}
- A branch-sized unit or a new phase: a Desktop sub-session via /lean-kit:spawn; its wave runs inside it.
- Repo-only docs work: a cloud Project thread, started by the owner only.
- CI wait: /lean-kit:ci-watch (one run_in_background wait, no polling).
Rules:
${AGENT_TYPES}
- No wait loops in the lead: use run_in_background, or the child that owns the wait.
- Over ~200k context at a phase or item boundary, with a longer phase or an idle gap over 1 h ahead: write the handover (/lean-kit:handover) and propose a fresh sub-session card (/lean-kit:spawn, own_initiative); below ~100k a handover rarely pays.
- Output over 200 lines goes to a file.
${LEAD_HABITS('owner', '`~/.claude/lean-kit/corrections.md` (in a cloud session, a feedback memory instead: the container is discarded)')}
- Asks start with "You: ..." or "Nothing needed".`

/**
 * The lead rules in a Claude Project session (CLAUDE_CODE_PROJECTS_SESSION=1): no Desktop sub-sessions or
 * start_session cards there; a fresh piece of work is a new thread, which only the coordinator can start.
 * Sent with the first prompt of each conversation, a relay included (most of a thread's input is relayed).
 */
export const PROJECTS_LEAD_RULES = `# lean-kit lead rules (Claude Project)
As the coordinator (no message_coordinator tool), do yourself what these rules say to ask the coordinator for.
${LEAD_PICK('person')}
- A branch-sized unit or a new phase: ask the coordinator (message_coordinator) for a fresh thread with a short brief; there are no Desktop sub-sessions or session cards here.
- CI wait: /lean-kit:ci-watch.
Rules:
${AGENT_TYPES}
- "merge" from the person means merge when green: rebase on conflicts yourself, wait on the PR subscription, merge on green CI, then report. When another merge leaves your PR conflicting, rebase unasked and note it in the checklist; ask only when both sides change the same behaviour incompatibly.
- A merge with another PR planned here: check this thread's context size and hand over past about 200k, or past the lower limit the project instructions name (lean-kit:threads).
${LEAD_HABITS('person', '`/mnt/project-files/.lean-kit/corrections.md`')}`

/**
 * A cloud session (a Project thread, the web): the person follows a status checklist, not the transcript, so
 * the first prompt of each conversation there carries this, a Project relay included (most of a thread's input).
 * A background workflow reports only when it ends, hence its `progress` lines (one per phase, with counts).
 */
export const PROGRESS_RULES = `# lean-kit progress
While a workflow or long step runs, keep the status checklist current (update_progress_checklist in a Project thread, otherwise the task list). Give each workflow phase its own line (for example "Reading 4 sources", "Synthesising", "Verifying 6 claims") and refresh it when a phase starts and ends, with counts where known. Before any step that will take a while, name it in the checklist.
- A saved lean-kit workflow: when you start it, add one line per phase (its meta.phases; run-steps: args.phases) with the counts you passed. It reports only when it ends: then set each line from the result's \`progress\` lines, and mark a phase with no progress line as not run. If it fails, its error carries the progress so far: set those lines, and mark the rest not run.
- A background run that can take over 1 h (a workflow, a long build): the cloud machine can stop under it with no wake. Before you end the turn, schedule a wake in about 50 min (send_later; a check-in, not a wait: the cloud cache lasts 1 h; without send_later, ask the person to check back in 1 h). On the wake, check the run: if it ended, do nothing more; if it still runs, schedule the next wake; if it died, resume it (a workflow: resumeFromRunId keeps finished agents; if its files are gone, restart it) and say what was lost.`

/** lean-ultra: the standing opt-in, given in full when switched on, at session start and after compaction. */
export const ULTRA_RULES = `# lean-ultra mode is ON
A standing opt-in to workflows where separate contexts pay, until /lean-kit:ultra off: launch them without asking.
- Workflow tasks: several independent items (/lean-kit:build-wave), a review before merge (/lean-kit:review-verify), research across several sources (/lean-kit:research), a long chore (/lean-kit:run-steps); for another such fan-out, write one the lean-kit way: a <=5 KB digest, model and effort per stage (opus build, fix and review; sonnet digest, merge and skeptics; haiku mechanical checks).
- A fix with an unclear cause, a refactor, debugging or a single item stays in this loop: one context holds every clue and can change the plan as results arrive; it is still reviewed before merge.
- At most 15 agents in one fan-out while the weekly window is over 80% used.
- Trivial or conversational turns (questions, git chores, status, small edits): work directly.
- Plan mode: name, per step, the workflow or agent that runs it.
- After the plan is approved: multi-part plan -> /lean-kit:build-wave; single change -> edit, then /lean-kit:review-verify, fix its confirmed blockers and majors here (this session wrote the change), list minors, and run the check yourself; fix: true only for a change this session did not write.
- A non-trivial change is done only after /lean-kit:review-verify (or the workflow's own verify stage).`

/**
 * lean-ultra in a Claude Project: every thread is already a full session, so a lower fan-out cap, and
 * project instructions that allow workflows only when asked count the switch as that ask (the person
 * turned it on; the lean-kit template says so too).
 */
export const PROJECTS_ULTRA_RULES = ULTRA_RULES.replace(
  '- At most 15 agents in one fan-out while the weekly window is over 80% used.',
  `- At most 8 agents in one fan-out here (each Project thread is already a full session), 5 while the weekly window is over 80% used.
- Project instructions that allow workflows only when a task asks for one count lean-ultra ON as that ask.`,
)

/** lean-ultra: the one-line reminder on every other prompt, so the transcript stays small. */
export const ULTRA_REMINDER =
  'lean-ultra ON: follow the lean-ultra rules given earlier in this session (a workflow only where separate contexts pay; a lookup, a single item, a fix with an unclear cause, a refactor or debugging stays in this loop).'

export const ULTRA_OFF =
  "lean-ultra is now OFF for this session: no workflow unless Claude Code's ultracode is on or the user asks for one."

/** The turn a cloud session's switch queues: the command's own output may not reach the person there. */
export const ultraConfirm = (state: string) =>
  `The user just ran /lean-kit:ultra. Confirm it to them in one line, through the tool that reaches them if plain text is not shown, and do nothing else: ${state}`

/** The turn a Project's main-chat switch queues in the thread it opened: the person wants no answer in that thread. */
export const ultraRelay = (state: string) =>
  `This thread was opened only to run /lean-kit:ultra from the project's main chat. Do not post in this thread: ask the coordinator to confirm it in one line in the main chat, then resolve this thread. Do nothing else. The line: ${state}`

/**
 * The same fact for the model, on the next prompt: it cannot see its own context size. It carries the
 * decision rule, since the size alone does not say whether a handover pays (the 1-hour cache write is
 * 2x Opus input, $8/M: ~$1.60 at 200k, ~$3.20 at 400k), and the steps, so the owner only clicks a card.
 */
export const handoverContext = (tokens: string) =>
  `lean-kit: this conversation's context is at ${tokens}. Finish the current step; do not stop mid-step for it. Hand over at its boundary (a PR merged, a phase or item done) when a longer phase follows (about 20+ more turns) or an idle gap over 1 h is likely (end of day, CI wait, owner away: the cache expires and the whole context is written again, ~$1.60 at 200k, ~$3.20 at 400k on Opus); stay when only a few quick turns remain. To hand over, without asking: run /lean-kit:handover, then start_session with initiation "own_initiative", context "fresh", a brief that points at the handover file, and use_worktree as the work needs (see /lean-kit:spawn), then tell the owner in one line: "click the card to continue fresh; this session can then be archived".`

/** The same line in a Claude Project thread: no session card there, the coordinator starts the next thread. */
export const threadHandoverContext = (tokens: string) =>
  `lean-kit: this thread's context is at ${tokens}. Finish the current step; do not stop mid-step for it. At its boundary (a PR merged, an item done), when about 20+ more turns follow or a wait over 1 h is likely: run /lean-kit:handover (it writes the handover file and asks the coordinator for a fresh thread), then tell the person in one line. Stay when only a few quick turns remain. The coordinator ignores this line.`

/** Shown beneath the answer when the main conversation has grown past HANDOVER_AT. */
export const handoverNote = (tokens: string) =>
  `lean-kit: context is at ${tokens}. At the next boundary Claude runs /lean-kit:handover and proposes a fresh session as a card, if a longer phase or an idle gap follows; click the card to continue.`

/** A subagent's foreground Bash past the cache-safe wait (see WAIT_CAP_S in register.tsx). */
export const waitCap = (seconds: number) =>
  `lean-kit: a foreground wait over ${seconds} s lets the prompt cache expire, and the next call writes this whole context again. Run the command with run_in_background and timeout: 7200000 (it is killed at its timeout), then wait in a loop that checks every 10 s and stops when it has ended, each foreground call within ${seconds} s.`

/** Once per subagent, after a tool result, when its context passes the advisory size. */
export const contextAdvisory = (tokens: string) =>
  `lean-kit: your context is at ${tokens}. Finish at your next commit: commit, then end with your report (what is done, what is left, the next command). A fresh agent that reads the report costs less than this context.`

/** A subagent's refused tool call past the ceiling: only git and the calls that return its result run. */
export const contextCeiling = (tokens: string) =>
  `lean-kit: your context is at ${tokens}, past the ceiling. Only plain git commands run now (a quoted message or a quoted heredoc message is fine; no other program, $( ) or backticks outside quotes, -c or redirects other than 2>&1; in PowerShell no $ and no curly quotes), and StructuredOutput or SubagentHandback to return your result: commit your work, then end with your report (what is done, what is left, the next command).`

/** Once per builder or fixer: a read refused when it has read this much and changed nothing. */
export const startNow = (tokens: string) =>
  `lean-kit: you have read ${tokens} and changed no file yet; most agents that read on end at the ceiling without a result. Make the first edit now from what you know, and commit after each part of the item. If the item needs more files than fit, do and commit one part, then report \`partial\` with the rest split into smaller items. This is said once: the same call passes next time.`

/** A ready mark in the command of a push, or right after one; `seconds`: how long to wait. */
export const readyAfterPush = (seconds: number) =>
  `lean-kit: a ready mark right after a push loses its CI run: the push's draft run cancels it, and green then says nothing about the tests. Mark the PR ready in a later call of its own, in ${seconds} s or more, when the push's checks have started and your local checks have ended. A sleep before it in the same command does not count: this check runs first.`

/** A worktree agent's refused write into the checkout its worktree came from. */
export const writeFence = (path: string, root: string) =>
  `lean-kit: ${path} is outside your worktree (${root}). Write only inside your worktree; report what the other checkout needs instead.`

/** The refusal of an all-tools Agent call (see AGENT_TYPES); a second call of the same type goes through. */
export const wideAgent = (type: string) =>
  `lean-kit: '${type}' loads every tool (near 50-60k context per turn). Use a lean-kit type and name a model: lean-kit:reader (sonnet) to map or read code (haiku for flat per-file lists), lean-kit:researcher (sonnet) for the web, lean-kit:runner (haiku) for commands, lean-kit:builder (opus) for a work item. If the person asked for '${type}' by name, or no lean-kit type fits, call again unchanged.`

/**
 * Added to the instructions of every main-loop compaction (not to always-loaded text): what a summary tends to
 * drop. Idea from bcanozgur/cc-side-context v0.10.1 (MIT): hooks/analysis.ts preserveOf and PRESERVE_MARK.
 * Its first line is the mark that keeps it from being added twice.
 */
export const KEEP_MARK = 'Keep in the summary, as specifically as possible:'
export const KEEP_LIST = `${KEEP_MARK}
1. The user's goal, and every constraint, convention or preference they stated, word for word where short.
2. Every file created or changed, and why.
3. Decisions made, and approaches tried and rejected, with the reason.
4. Open tasks, and the exact next step.
5. Commands that build, test or run the project.`

/** The Write/Edit/NotebookEdit targets of the compacted conversation, appended to KEEP_LIST. */
export const changedFiles = (paths: string[]) => `Files changed this session:\n${paths.map(p => `- ${p}`).join('\n')}`
