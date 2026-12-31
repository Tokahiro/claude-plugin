---
name: usage
description: Report where lean-kit tokens went over the last days (workflow runs by name and agent type, main sessions by cache reads, misses after idle, wait loops), from the local transcripts with no model.
disable-model-invocation: true
---

# lean-kit usage

In a Claude Project (`CLAUDE_CODE_PROJECTS_SESSION=1`): point the person to **Project settings > Usage**, which shows tokens by thread and model. The script below sees only this thread's own container (no other thread, no local session), so run it only if they ask for this thread's figures, and say so.

Run the script once and show its output as it is (it reads `~/.claude/projects` locally; no network, no model):

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/lean-usage.mjs" --since YYYY-MM-DD --project <folder-substring>
```

Both flags are optional: `--since` defaults to 7 days ago, `--project` matches part of the project folder name (for example `my-app`). `--runs` lists every workflow run, `--top N` sets how many sessions are listed (default 20). `--friction` lists each friction signal with a quote.

Then explain the numbers in at most 10 lines:
- **WORKFLOWS**: per workflow name and per agentType|model: agents (tx = with a transcript), **$ est.** (list prices from the agents' own transcripts: input, cache write, cache read, output; not a plan bill), cw/cr (cache written/read), avg turns, avg **1st-ctx** (context of the agent's first request). "written (wf record)" is the workflow record's own token figure, roughly cw + input only: it hides cache reads and is not cost. `-` means no transcript (older runs).
- **<- all tools loaded: give it a tools allowlist**: an agent type whose average first-turn context is over 40k carries every tool schema and the full system prompt on each turn; give the agent a `tools` allowlist (and `model`) to shrink it.
- **<- N ran on another model**: the agent's transcript shows a model family other than the one the workflow record names, or more than one family. The record holds the model the agent started on, so this finds a change during the run (a fallback). $ est. uses the models that ran.
- **lines written, $/100 lines**: lines that Write and Edit calls wrote, and $ est. per 100 of them. It stands in for cost per changed line, the fair efficiency figure (cost per PR rewards splitting); compare it week to week, not across repos.
- **cacheR / cacheW**: tokens the main sessions re-read from cache and wrote to it. Re-reads grow with context size times turns, so a large lead is the main cost.
- **peak / median** context, and the `ctx` histogram (turns under 100k / 100-200k / 200-400k / over 400k): a median over ~200k means hand over sooner (`/lean-kit:handover`, `/lean-kit:spawn`).
- **cmp**: compactions; each is a summary plus a cold cache rewrite.
- **misses(gap)**: cache writes over 50k after a gap over the cache TTL (1 hour after a write with 1-hour tokens, else 5 minutes), and the longest gap; these are full-price re-sends of the context. A write after a compaction counts in cmp, not here.
- **warm**: a large write with no idle gap: tools, model or a deny rule changed mid-session; pick them at the start.
- **FRICTION**: only what the person did: corrections (a message that opens with "no", "wrong", "stop", "nein", "falsch" and similar), interrupts, the same tool call with the same input 3+ times (loop), and the same message sent twice (repeat). Compare the corrections with the corrections log; a missing one goes there, so `/lean-kit:audit` sees it.
- **REREADS**: Reads of the same file, offset, limit and pages in one context (main loop or one subagent) with no edit to that path and no compaction between. Since Claude Code 2.1.317 each returns the whole content again. Tokens are an estimate (chars / 2.3). "most re-read" names the files.
- **sleep**: shell commands with `sleep`; waits belong in one background command (`/lean-kit:ci-watch`).
- **noModel**: Agent calls that named no model and so inherited the lead's; **ss**: start_session calls.
- **WARNING**: `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` is on or `CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL` is set here; it overrides every model lean-kit names. Unset it in the shell profile or a settings `env` block.
- Not counted: the background-agent status line (every ~30 s Claude Code sends each background agent's transcript to its model for a 3-5 word summary). These requests are not written to the transcripts (anthropics/claude-code#104358); only the OpenTelemetry export shows them (`query_source = agent_summary`). Say so when a run used background agents.
- A message copied into a resumed or forked session counts once, in the older file. How cache reads count against plan limits is not known; treat $ est. as relative, not as a bill. Main sessions show $ est. per session too.
