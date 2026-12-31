---
name: audit
description: Audit instruction text for dead weight (rules Claude follows anyway, contradictions, duplicates, old one-off fixes, vague rules, rules broken twice) and report what to cut or turn into a barrier, with the tokens saved. Use when the user says "audit", "trim the rules", "bloat review", or types /lean-kit:audit; also to review a README or docs folder (structure, wording, claims); and before adding a rule from a review, a correction or a chat review.
---

# Instruction audit

Every rule in always-loaded text costs tokens on every turn and competes with the rules that matter. This audit checks each rule and reports a verdict. It changes no rule until the person picks.

Argument: the files to audit. Without one, audit the always-loaded text of the current setup: the root CLAUDE.md and the files it imports, the project instructions (in a Claude Project, the session context block), the memory index (`MEMORY.md`), lean-kit's own rules (`${CLAUDE_PLUGIN_ROOT}/hooks/rules.ts`), and the descriptions of the skills that are turned on. Audit the largest file first. For pages people read, follow [readme.md](readme.md) instead: a file such as `README.md`, or `docs [folder]` for the README and all docs as one set.

1. Read each file once. Split it into rules: one instruction or fact each.
2. Ask the six questions for each rule:
   1. **Default?** Does Claude do this without being told? If a fail-before eval case exists (`${CLAUDE_PLUGIN_ROOT}/CONTRIBUTING.md`), its result decides; without one, mark the verdict a guess.
   2. **Contradiction?** Does it go against another rule, in this file or another one?
   3. **Duplicate?** Does another rule or file already say it?
   4. **One-off fix?** Was it added for one bad output that has not come back?
   5. **Vague?** Would two sessions read it differently ("be natural", "be careful")?
   6. **Broken twice?** Did a session break it two or more times while it was loaded? Check that it was loaded first: a path-scoped rule whose files were not read, text lost at compaction, or a skill that was not invoked. A rule that was not loaded gets a fix where it lives (LOAD), not BARRIER. Evidence: the corrections log (`/mnt/project-files/.lean-kit/corrections.md` in a Claude Project, else `~/.claude/lean-kit/corrections.md`), `node "${CLAUDE_PLUGIN_ROOT}/scripts/lean-usage.mjs" --friction` on a local machine (corrections the log missed), feedback memories, reviews, the barrier logs (`barriers/*.log` beside the corrections log, one line `<time> | <barrier> | <tool> | <who>` per refusal). A `problem:` line in the log is environment trouble an agent reported (missing tool, refused command): a rule broken because of it gets its step or setup fixed, not BARRIER.
3. Give each rule one verdict:
   - **BARRIER**: broken twice although clear (a vague rule gets SHARPEN first). Propose a hook that refuses the call, a test or gate that fails, a default that removes the wrong path, or a script that does the step. Never new wording, more emphasis or a better place: the rule was in context each time it broke. A barrier counts once it has refused the real wrong call and passed a real right one.
   - **UNBAR**: a barrier with no barrier-log line for 4+ weeks while its tool was in use (unsure: ask): propose removing it (docs: delete hooks for mere preferences). One that fires often stays.
   - **LOAD**: broken while not loaded; fix its path scope, its skill description, or where it lives so it survives compaction.
   - **CUT**: Claude does it anyway, or its end date has passed: `ceilings.txt` in the root of the rule's plugin says `check by <date>: <rule>`, and no thread or log since the rule was added shows it in use (name the date and where you looked).
   - **RESOLVE**: it contradicts rule X; name the one to keep.
   - **MERGE**: it says what rule X says; name the one place.
   - **EVALUATE**: a one-off fix; say whether the failure still happens.
   - **SHARPEN**: vague; give the exact do and do not, or cut it.
   - **MOVE**: needed only for one kind of task; move it into a skill or a doc that loads on demand.
   - **KEEP**: specific, acts often, and not a default.
4. Before CUT or EVALUATE, look for why the rule exists: `git log -S '<a phrase of the rule>' --oneline -- <file>` (in a shallow clone, such as in a cloud session, it names the wrong commit: `git fetch --unshallow` first), and the repo's evals when it has them (lean-kit's whole-task evals do not ship with it). A rule that an eval or a past failure needs stays (past its end date, only use keeps it, not an eval case or an old failure): models skip some defaults, and the default changes between versions. When you cannot find a reason, say so instead of guessing.
5. Report, in this shape (a file for the person when it is longer than 15 lines):
   - Scope: the files, their sizes, the count of rules.
   - One section per verdict except KEEP: each rule as `file:line`, quoted in 12 words or fewer, and the reason in one line.
   - KEEP as a count, plus a line only for a rule that looks cuttable but is not, and why.
   - Saved: lines and tokens (characters / 4; German text counts about 1.75 times) per turn, and per day at the session's usual turn count when you know it.
6. Make no edit until the person picks the rules to change. Then change each kind in its own place: repo files (CLAUDE.md, a plugin's source) in one PR; memory files directly; project instructions and other settings as one complete copy-paste block in the reply, since only the person can change them. Afterwards, delete the corrections-log lines the picks dealt with.

## Before adding a rule

Use this when a review, a correction or a chat review proposes a new rule for always-loaded text or a skill.

1. Ask the four questions. Two or more "no" answers to questions 2-4 mean it is context for this task, not a rule: put it in the task's notes or a memory, or drop it.
   1. Would it still make sense in another project? Yes: a lean-kit or user-level rule. No: the repo's CLAUDE.md or project instructions.
   2. Would it apply to another task of the same kind?
   3. Does it name a missing rule or step, not only fix this one output?
   4. Is there evidence it will come back: the same correction in 2 or more distinct sessions (corrections log without `problem:` lines, `--friction`)? One case goes to a memory or the task notes, not a rule.
2. Write the general form: not "the person wanted X in repo Y", but the missing guidance behind it.
3. When the proposal restates a rule that already exists and broke twice while loaded, it gets a barrier (question 6), not new text.
4. Optional, for a rule meant to save tokens or turns, when the person accepts the cost of the runs: smoke-test it first. Take 2-3 tasks the rule targets and 1-2 it must not touch (from the corrections log or a recent session). Run each twice, with and without the rule text in the prompt (one lean-kit agent per run, same type and model). Keep the rule only when the targets got cheaper or better and the controls did not get worse; report the runs as a table (task, tokens, turns, result).
