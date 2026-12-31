---
name: spawn
description: Move a branch-sized unit of work, a new phase, or an owner-steered study into its own Claude Desktop sub-session with a short brief, so the lead stays small. Use at a phase or item boundary when the lead is large, when the user says "spawn", "split this off", "new session for X", or types /lean-kit:spawn.
---

# Spawn a sub-session

Desktop only: `start_session` exists only in the Claude Desktop app. In a Claude Project (`CLAUDE_CODE_PROJECTS_SESSION=1`) do not look for it: run `/lean-kit:handover` (it writes `/mnt/project-files/handover/<task>.md`) and ask the coordinator (`message_coordinator`) for a fresh thread that starts from that file, with the person's request attached. Only the coordinator starts threads.

A sub-session starts near zero context and pays only for its own work. The lead pays one wake-up per child turn-end, which is cheap only while the lead is small. Spawn at a boundary, not in the middle of a step.

## When

Use it for:
- a branch-sized unit (one work item, one wave, one PR);
- a phase change (plan to build, build to device test);
- a lead over ~200k context at a phase or item boundary (hand over first with `/lean-kit:handover`);
- a study the owner will steer turn by turn.

Never for:
- work a subagent or a saved workflow can do (one Agent call or `/lean-kit:build-wave` is cheaper);
- one child per file, per finding or per command;
- a `fork` from a lead over ~150k: a fork copies the whole conversation into the child.

## How

1. Load the tool first: ToolSearch `select:mcp__ccd_session__start_session`.
2. Pick `initiation` by who wants the session:
   - `user_asked`: the user told you in words to start it (an owner-typed `/lean-kit:spawn` counts). It starts at once.
   - `offer`: the user's latest message names the task and asks to split it off, suggest it or make a session for it ("split this off", "new session for X"). Call `start_session` with only `title` and `initiation: "offer"`, as the only tool call in that message. The user sees a "New session" / "Do it here" card and the call waits for the answer. Then follow its result: on "New session" it asks for the brief, so call again with `proposal_id`, the brief (`prompt`) and `background` from step 4, and nothing else unless the result asks for it; on "Do it here", do the work in this session.
   - `own_initiative`: only for work you propose yourself that the user has not asked for (a follow-up you noticed). It shows a card and runs nothing until the user starts it; never use it for a task the user's message tells you to do.
   - The size handover (lean-kit's "context is at Nk" line): `own_initiative`, without asking first. Run `/lean-kit:handover`, then call `start_session` with `context: "fresh"`, a brief that points at the handover file (its paste-ready prompt), and `use_worktree` as the work needs (step 4), then tell the owner in one line: "click the card to continue fresh; this session can then be archived". Do it at a boundary when a longer phase follows (about 20+ more turns) or an idle gap over 1 h is likely (the cache expires and the whole context is written again); stay when only a few quick turns remain.
3. Write the brief so it stands alone. Pre-add the allow rules the child will need (for example `Workflow(lean-kit:build-wave)` and the project's fastCheck commands) to the project's `.claude/settings.json`, so it does not stall on prompts.
4. The call that carries the brief (the `user_asked` or `own_initiative` call; the second `offer` call takes only `prompt` and `background` of these) takes:
   - `context: "fresh"`;
   - `prompt`: the brief, 15 lines or fewer. It names the task, points at the plan and handover files to read (paths, not their content), says what done looks like, and ends with the STATUS rule below;
   - `background`: at least 80 characters: the overall goal, decisions so far, and how this piece fits;
   - `model`: a Sonnet model id for docs and research; omit it (inherit) for code;
   - `use_worktree: true` for code, with a short `branch_name`;
   - `permission_mode`: omit, or one no higher than the lead's.

   The start_session schema documents only the brief next to `proposal_id` ("its task_id and nothing else" when starting a proposal), so `model`, `use_worktree`, `branch_name` and `permission_mode` may be refused on the second `offer` call. When code needs its own worktree there, say so in the brief: the child runs `git worktree add` itself.
5. The child's last message must start with one line: `STATUS: done|partial|blocked · PR #n · <file>` (the PR, or the file it wrote). Put this rule in the brief. After the STATUS line the child is finished: further conversation goes to a fresh unlinked session or to the lead, and the owner archives the child (the lead offers to), because every turn a linked child ends wakes the lead and re-reads its whole context.
6. When the child reports, verify before telling the owner: read its STATUS line, then check the diff yourself (`git diff --stat <base>...<branch>`, and the files it names). Report what you checked, not what the child claimed.

Any linked child that ends a turn wakes an idle lead, so keep the lead idle and small while children run. An `own_initiative` card cannot take `wake_when_done`.

From a Desktop session, cloud Project threads (claude.ai Projects) are started by the owner only; do not start or plan around them from here.
