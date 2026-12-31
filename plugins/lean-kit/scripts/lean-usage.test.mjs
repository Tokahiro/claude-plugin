// Use-case tests for lean-usage.mjs: run the script on a small transcript folder and read its report.
// Run: node --test plugins/lean-kit/scripts/lean-usage.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "lean-usage.mjs");
const at = (min) => new Date(Date.UTC(2026, 9, 12, 10, min)).toISOString();

// One API message as Claude Code writes it: one line per content block, the same id and usage on each.
const message = (id, min, usage, tools) =>
  tools.map((t, i) => ({
    type: "assistant", uuid: `${id}-${i}`, timestamp: at(min),
    message: { id, model: "claude-opus-5-5", usage, content: [{ type: "tool_use", ...t }] },
  }));
const A = message("msg_a", 0, { input_tokens: 2, cache_creation_input_tokens: 60_000, cache_read_input_tokens: 0, output_tokens: 10 }, [
  { id: "tu_1", name: "Bash", input: { command: "sleep 60; gh run view" } },
  { id: "tu_2", name: "Agent", input: { subagent_type: "lean-kit:runner", prompt: "x" } },
]);
// A compaction, then a large cache write ten minutes later: class compact, not an idle miss (cmp shows it).
const B = message("msg_b", 10, { input_tokens: 2, cache_creation_input_tokens: 70_000, cache_read_input_tokens: 60_000, output_tokens: 10 }, [
  { id: "tu_3", name: "Agent", input: { subagent_type: "lean-kit:runner", model: "haiku", prompt: "y" } },
]);
// One compaction as Claude Code writes it: a boundary line and a summary line, each with its own uuid.
const COMPACTION = [
  { type: "system", subtype: "compact_boundary", uuid: "cb-1", timestamp: at(5), compactMetadata: { trigger: "auto", preTokens: 60_000 } },
  { type: "user", uuid: "cs-1", timestamp: at(5), isCompactSummary: true, message: { role: "user", content: "summary" } },
];
// The fork copies A, the compaction and B into its own file, then adds C.
const C = message("msg_c", 11, { input_tokens: 2, cache_creation_input_tokens: 1_000, cache_read_input_tokens: 130_000, output_tokens: 10 }, [
  { id: "tu_4", name: "mcp__ccd_session__start_session", input: { title: "t" } },
]);
const workflow = {
  workflowName: "review-verify", runId: "wf_1", timestamp: at(5), status: "completed", agentCount: 4, totalTokens: 400_000, durationMs: 600_000,
  workflowProgress: [
    { type: "workflow_agent", agentId: "ag1", label: "one", agentType: "lean-kit:skeptic", model: "claude-sonnet-5-5", tokens: 100_000 },
    { type: "workflow_agent", agentId: "ag2", label: "two", agentType: "lean-kit:skeptic", model: "claude-sonnet-5-5", tokens: 200_000 },
    { type: "workflow_agent", agentId: "ag3", label: "three", agentType: "lean-kit:reviewer", model: "claude-opus-5-5", tokens: 50_000 },
    // An older run: no transcript on disk.
    { type: "workflow_agent", agentId: "ag4", label: "four", agentType: "lean-kit:runner", model: "claude-haiku-5-5", tokens: 50_000 },
  ],
};
// A workflow agent's transcript line: one API message, model and usage as given.
const line = (id, model, u) => ({
  type: "assistant", uuid: id + u.output_tokens, timestamp: at(6),
  message: { id, model, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, ...u }, content: [] },
});
const sonnet = "claude-sonnet-5-5";
// ag1: a 70k first request; msg_s1 spans two lines (output 3 while streaming, 1000 final), so it counts once with 1000.
const AG1 = [
  line("msg_s1", sonnet, { cache_creation_input_tokens: 70_000, output_tokens: 3 }),
  line("msg_s1", sonnet, { cache_creation_input_tokens: 70_000, output_tokens: 1_000 }),
  line("msg_s2", sonnet, { cache_creation_input_tokens: 1_000, cache_read_input_tokens: 70_000, output_tokens: 500 }),
];
const AG2 = [line("msg_t1", sonnet, { cache_creation_input_tokens: 10_000, cache_read_input_tokens: 10_000, output_tokens: 100 })];
// ag3 writes 4 lines (a 3-line Write and a 1-line Edit; the Write repeated on a streamed line counts once).
const write3 = { type: "tool_use", id: "tu_w", name: "Write", input: { file_path: "a.ts", content: "a\nb\nc" } };
const edit1 = { type: "tool_use", id: "tu_e", name: "Edit", input: { file_path: "a.ts", old_string: "a", new_string: "x" } };
const r1 = line("msg_r1", "claude-opus-5-5", { cache_creation_input_tokens: 5_000, output_tokens: 200 });
const AG3 = [{ ...r1, message: { ...r1.message, content: [write3] } }, { ...r1, message: { ...r1.message, content: [write3, edit1] } }];

// Project "tiers": the prices that depend on the request, not only on the model.
const haiku = "claude-haiku-5-5", opus = "claude-opus-5-5";
// A haiku agent: a 20k prompt, a prompt of exactly 100k (still the base rate) and a 200k one (over 100k: 5x).
const AG5 = [
  line("msg_h1", haiku, { cache_creation_input_tokens: 20_000, output_tokens: 100 }),
  line("msg_h2", haiku, { input_tokens: 0, cache_read_input_tokens: 100_000, output_tokens: 0 }),
  line("msg_h3", haiku, { cache_creation_input_tokens: 50_000, cache_read_input_tokens: 150_000, output_tokens: 20_000 }),
];
const tiersWorkflow = {
  workflowName: "run-steps", runId: "wf_2", timestamp: at(5), status: "completed", agentCount: 1, totalTokens: 100_000, durationMs: 60_000,
  workflowProgress: [{ type: "workflow_agent", agentId: "ag5", label: "five", agentType: "lean-kit:runner", model: haiku, tokens: 100_000 }],
};
// A main session: msg_e streams (output 3 on its first line, 10000 on its last), msg_f ran in fast mode.
const E = [
  line("msg_e", opus, { cache_creation_input_tokens: 10_000, output_tokens: 3 }),
  line("msg_e", opus, { cache_creation_input_tokens: 10_000, output_tokens: 10_000 }),
];
const F = [line("msg_f", opus, { cache_creation_input_tokens: 10_000, output_tokens: 1_000, speed: "fast" })];

// Project "fable": one main-session request of 1,000,000 input and 100,000 output tokens: 8 + 4 = $12.00 at Fable list prices.
const FABLE = [line("msg_fb", "claude-fable-5-2", { input_tokens: 1_000_000, output_tokens: 100_000 })];

// Project "mixed": workflow agents whose transcripts show another model family than the record names.
const mixedWorkflow = {
  workflowName: "build-wave", runId: "wf_3", timestamp: at(5), status: "completed", agentCount: 4, totalTokens: 40_000, durationMs: 60_000,
  workflowProgress: [
    // Named haiku, ran on sonnet: flagged.
    { type: "workflow_agent", agentId: "m1", label: "m1", agentType: "lean-kit:runner", model: haiku, tokens: 10_000 },
    // Named sonnet, ran on opus, then sonnet (a fallback): two families, flagged.
    { type: "workflow_agent", agentId: "m2", label: "m2", agentType: "lean-kit:reviewer", model: sonnet, tokens: 10_000 },
    // Named sonnet, ran on sonnet: not flagged.
    { type: "workflow_agent", agentId: "m3", label: "m3", agentType: "lean-kit:skeptic", model: sonnet, tokens: 10_000 },
    // No named model: nothing to compare, not flagged.
    { type: "workflow_agent", agentId: "m4", label: "m4", agentType: "lean-kit:builder", tokens: 10_000 },
  ],
};
const small = { cache_creation_input_tokens: 1_000, output_tokens: 10 };
const MIXED = {
  m1: [line("msg_m1", sonnet, small)],
  m2: [line("msg_m2a", opus, small), line("msg_m2b", sonnet, small)],
  m3: [line("msg_m3", sonnet, small)],
  m4: [line("msg_m4", sonnet, small)],
};

// Project "classes": one session per class of a large cache write. h marks a write with 1-hour tokens; cr is
// the prefix read from cache (0: the whole previous context was written again).
const req = (id, min, cw, h, cr = 0) => ({
  ...line(id, opus, { cache_creation_input_tokens: cw, cache_read_input_tokens: cr, cache_creation: { ephemeral_1h_input_tokens: h ? cw : 0, ephemeral_5m_input_tokens: h ? 0 : cw }, output_tokens: 10 }),
  timestamp: at(min),
});
const CLASSES = {
  // 5-minute TTL, a 10-minute gap: idle.
  c1idle05: [req("msg_c1a", 0, 60_000), req("msg_c1b", 10, 100_000)],
  // 1-hour TTL, a 70-minute gap: idle.
  c2idle1h: [req("msg_c2a", 0, 60_000, 1), req("msg_c2b", 70, 200_000, 1)],
  // 1-hour TTL, a 10-minute gap: the cache was still warm, so warm, not idle.
  c3warm1h: [req("msg_c3a", 0, 60_000, 1), req("msg_c3b", 10, 300_000, 1)],
  // 5-minute TTL, a 2-minute gap: warm.
  c4warm05: [req("msg_c4a", 0, 60_000), req("msg_c4b", 2, 100_000)],
  // A compaction between the two requests: compact, neither idle nor warm.
  c5compac: [req("msg_c5a", 0, 60_000), { ...COMPACTION[0], uuid: "cb-5" }, req("msg_c5b", 10, 400_000)],
  // A 60k tool result appended to a prefix read from cache: growth, neither idle nor warm.
  c6growth: [req("msg_c6a", 0, 60_000), req("msg_c6b", 1, 60_000, 0, 60_002)],
};
// Project "resume": a resumed session copies its parent's lines, then writes 300k two hours later: idle in the copy.
const RESUME_PARENT = [req("msg_r1", 0, 60_000)];

// Project "friction": what the person said and did. Only their own text counts, not tool results or reminders,
// and a correction only after a Claude turn.
const said = (uuid, min, content, extra = {}) => ({ type: "user", uuid, timestamp: at(min), message: { role: "user", content }, ...extra });
const wake = (text) => `<wake reason="mention"><project id="p"><thread ts="t"><message trigger="true" from="human" trust="principal" author="T">${text}</message></thread></project></wake>`;
const refused = "The user doesn't want to proceed with this tool use. The tool use was rejected. To tell you how to proceed, the user said:\nWrong file, edit the README";
const PERSON = [
  said("u0", 0, "No, this opens the session"),
  line("msg_p0", opus, { cache_creation_input_tokens: 1_000, output_tokens: 10 }),
  said("u1", 0, "Please add a test for the parser"),
  said("u2", 1, "No, use the haiku runner for that"),
  said("u3", 2, [{ type: "text", text: "nein, das ist falsch" }]),
  said("u4", 3, [{ type: "text", text: "[Request interrupted by user for tool use]" }]),
  said("u5", 4, "Please add a test for the parser"),
  said("u6", 5, [{ type: "tool_result", tool_use_id: "tu_x", content: "No such file" }]),
  said("u7", 6, "<system-reminder>No, stop</system-reminder>"),
  said("u8", 7, "No wait", { isMeta: true }),
  said("u9", 8, "Nothing wrong here, carry on"),
  said("u10", 8, "That\u2019s wrong, use main"),
  said("u11", 8, "Don't merge yet, first run the tests"),
  said("u12", 8, "No need to run CI for docs"),
  said("u13", 8, [{ type: "text", text: wake("Why did you skip the tests?") }]),
  said("u14", 8, [{ type: "tool_result", tool_use_id: "tu_y", content: [{ type: "text", text: refused }] }]),
];
// The same Bash call four times is one loop; a call with another input is not part of it. Both its tokens are masked,
// also the one right after a line break.
const call = (id, min, command) =>
  message("msg_" + id, min, { input_tokens: 2, cache_creation_input_tokens: 1_000, cache_read_input_tokens: 0, output_tokens: 10 },
    [{ id: "tu_" + id, name: "Bash", input: { command } }]);
const LOOP = ["l1", "l2", "l3", "l4"].map((id, i) => call(id, 9 + i, "curl -H token=ghp_abcdefghijkl12345\nghp_abcdefghijkl12345 x")).flat().concat(call("l5", 13, "git log"));
// Project "forkloop": two calls in the parent and a third in its fork make one loop, in the fork.
const FORK_PARENT = [...call("f1", 0, "npm test"), ...call("f2", 1, "npm test")];

// Project "rereads": a Read is a re-read when the same file, offset, limit and pages were read earlier in the same
// context, with no edit to that path, no compaction and no failed first Read between them.
let rr = 0;
const use = (name, input) => ({
  type: "assistant", uuid: `rr-u${++rr}`, timestamp: at(rr),
  message: { id: `msg_rr${rr}`, model: opus, usage: { input_tokens: 2, output_tokens: 10 }, content: [{ type: "tool_use", id: `tu_rr${rr}`, name, input }] },
});
const result = (u, content = "x".repeat(2300), extra = {}) => ({
  type: "user", uuid: u.uuid + "-r", timestamp: u.timestamp,
  message: { role: "user", content: [{ type: "tool_result", tool_use_id: u.message.content[0].id, content, ...extra }] },
});
const read = (input, ...rest) => {
  const u = use("Read", input);
  return [u, result(u, ...rest)];
};
const READS = [
  ...read({ file_path: "/r/a.ts" }),
  ...read({ file_path: "/r/a.ts" }), // re-read
  ...read({ file_path: "/r/a.ts", offset: 10, limit: 5 }), // another range
  use("Edit", { file_path: "/r/a.ts", old_string: "a", new_string: "b" }),
  ...read({ file_path: "/r/a.ts" }), // after an edit
  { ...COMPACTION[0], uuid: "cb-rr" },
  ...read({ file_path: "/r/b.md" }, [{ type: "text", text: "File does not exist." }], { is_error: true }),
  ...read({ file_path: "/r/b.md" }), // the first Read failed
  ...read({ file_path: "C:\\R\\w.md" }),
  ...read({ file_path: "c:/r/W.md" }), // re-read: a Windows path ignores case and slash style
  ...read({ file_path: "/r/a.ts" }), // after the compaction
];
const AGENT_X = [...read({ file_path: "/r/a.ts" }), ...read({ file_path: "/r/a.ts" })]; // its own context: the second only
const AGENT_Y = read({ file_path: "/r/a.ts" });

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lean-usage-"));
  const write = (rel, lines, mtime) => {
    const f = path.join(dir, "projects", rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, Array.isArray(lines) ? lines.map((l) => JSON.stringify(l)).join("\n") + "\n" : JSON.stringify(lines));
    fs.utimesSync(f, mtime, mtime);
  };
  write("C--Users-x-Documents-demo/s1aaaaaa.jsonl", [...A, ...COMPACTION, ...B], new Date("2026-10-12T11:00:00Z"));
  write("C--Users-x-Documents-demo/s2bbbbbb.jsonl", [...A, ...COMPACTION, ...B, ...C], new Date("2026-10-12T12:00:00Z"));
  write("C--Users-x-Documents-demo/s1aaaaaa/workflows/wf_1.json", workflow, new Date("2026-10-12T11:00:00Z"));
  const tx = "C--Users-x-Documents-demo/s1aaaaaa/subagents/workflows/wf_1";
  for (const [id, lines] of [["ag1", AG1], ["ag2", AG2], ["ag3", AG3]]) {
    write(`${tx}/agent-${id}.jsonl`, lines, new Date("2026-10-12T11:00:00Z"));
    write(`${tx}/agent-${id}.meta.json`, { agentType: "workflow-subagent", description: id }, new Date("2026-10-12T11:00:00Z"));
  }
  write("C--Users-x-Documents-other/s3cccccc.jsonl", C.map((l) => ({ ...l, message: { ...l.message, id: "msg_other" } })), new Date("2026-10-12T12:00:00Z"));
  const t = new Date("2026-10-12T11:00:00Z");
  write("C--Users-x-Documents-tiers/s4dddddd.jsonl", [...E, ...F], t);
  write("C--Users-x-Documents-tiers/s4dddddd/workflows/wf_2.json", tiersWorkflow, t);
  write("C--Users-x-Documents-tiers/s4dddddd/subagents/workflows/wf_2/agent-ag5.jsonl", AG5, t);
  write("C--Users-x-Documents-fable/s9aaaaaa.jsonl", FABLE, t);
  write("C--Users-x-Documents-mixed/s9bbbbbb/workflows/wf_3.json", mixedWorkflow, t);
  for (const [id, lines] of Object.entries(MIXED)) write(`C--Users-x-Documents-mixed/s9bbbbbb/subagents/workflows/wf_3/agent-${id}.jsonl`, lines, t);
  for (const [id, lines] of Object.entries(CLASSES)) write(`C--Users-x-Documents-classes/${id}.jsonl`, lines, t);
  write("C--Users-x-Documents-resume/r1aaaaaa.jsonl", RESUME_PARENT, t);
  write("C--Users-x-Documents-resume/r2bbbbbb.jsonl", [...RESUME_PARENT, req("msg_r2", 120, 300_000)], new Date("2026-10-12T12:00:00Z"));
  write("C--Users-x-Documents-friction/s5eeeeee.jsonl", [...PERSON, ...LOOP], t);
  // A fork copies the parent's lines: nothing in it counts again.
  write("C--Users-x-Documents-friction/s6ffffff.jsonl", [...PERSON, ...LOOP], new Date("2026-10-12T12:00:00Z"));
  write("C--Users-x-Documents-forkloop/s7aaaaaa.jsonl", FORK_PARENT, t);
  write("C--Users-x-Documents-forkloop/s8bbbbbb.jsonl", [...FORK_PARENT, ...call("f3", 2, "npm test")], new Date("2026-10-12T12:00:00Z"));
  write("C--Users-x-Documents-rereads/s10aaaaa.jsonl", READS, t);
  // A fork copies the lines and counts only its own new re-read.
  write("C--Users-x-Documents-rereads/s11bbbbb.jsonl", [...READS, ...read({ file_path: "/r/a.ts" })], new Date("2026-10-12T12:00:00Z"));
  write("C--Users-x-Documents-rereads/s10aaaaa/subagents/agent-x.jsonl", AGENT_X, t);
  write("C--Users-x-Documents-rereads/s10aaaaa/subagents/workflows/wf_9/agent-y.jsonl", AGENT_Y, t);
  return dir;
}

const cases = [
  {
    name: "counts each message once, even when a fork copies it into a second file",
    args: ["--since", "2026-01-01", "--project", "demo"],
    lines: [
      "WORKFLOWS  runs 1  agents 4  tokens 0.4M  written (wf record) 0.4M",
      "MAIN SESSIONS  2  cacheR 0.2M  cacheW 0.1M",
      "idle misses 0 (0.0M)  warm rewrites 0 (0.0M)",
      "sleep cmds 1  Agent calls 2 (no model 1)  Workflow calls 0  start_session 1",
    ],
  },
  {
    name: "a workflow agent's message spanning several lines counts once, with its final output; sonnet is priced at list",
    args: ["--since", "2026-01-01", "--project", "demo"],
    // skeptics: 2 agents, both with transcripts; cw 71k+10k, cr 70k+10k; turns (2+1)/2; first turn (70k+20k)/2 = 45k.
    // ag1 = 4*2 + 71000*2.5 + 70000*0.1 + 1500*10 = 199508 micro-$, ag2 = 4 + 25000 + 1000 + 1000 = 27004: $0.23.
    agentRow: /lean-kit:skeptic\|claude-sonnet-5-5\s+2\s+2\s+\$0\.23\s+81k\s+80k\s+1\.5\s+45k\s+0\.3M/,
  },
  {
    name: "opus agents are priced at the opus rates and a small first turn is not flagged",
    args: ["--since", "2026-01-01", "--project", "demo"],
    // 8 + 5000*5 + 200*20 = 29008 micro-$ = $0.03; first turn 5k.
    agentRow: /lean-kit:reviewer\|claude-opus-5-5\s+1\s+1\s+\$0\.03\s+5k\s+0k\s+1\.0\s+5k\s+0\.1M\s+\$0\.\d\d\s*$/m,
    notRow: /lean-kit:reviewer\|.*allowlist/,
  },
  {
    name: "an agent type whose first turn averages over 40k is flagged for a tools allowlist",
    args: ["--since", "2026-01-01", "--project", "demo"],
    agentRow: /lean-kit:skeptic\|.*<- all tools loaded: give it a tools allowlist/,
  },
  {
    name: "an agent without a transcript shows dashes, not zeros, and adds nothing to the dollar total",
    args: ["--since", "2026-01-01", "--project", "demo"],
    lines: ["$ est. $0.26 (transcripts for 3 of 4 agents)"],
    agentRow: /lean-kit:runner\|claude-haiku-5-5\s+1\s+0\s+-\s+-\s+-\s+-\s+-\s+0\.1M\s+-\s*$/m,
  },
  {
    name: "lines written count each Write and Edit once, and price per 100 lines over all transcript agents",
    args: ["--since", "2026-01-01", "--project", "demo"],
    // The exact $0.2556 over 4 lines; counting the repeated Write twice (5 lines) would give $5.11.
    lines: ["lines written 4  $/100 lines $6.39", "lines written 0  $/100 lines -"],
  },
  {
    name: "main sessions are priced per message model, each message once: A and B in the first file, C in the fork",
    args: ["--since", "2026-01-01", "--project", "demo"],
    // s1: A+B = 16 + 130000*5 + 60000*0.2 + 20*20 = 662416 micro-$; s2 adds C = 8 + 1000*5 + 130000*0.2 + 200 = 31208.
    lines: ["$ est. $0.69  compactions 1"],
  },
  {
    name: "a haiku request whose prompt is over 100k tokens pays 5x; one of exactly 100k pays the base rate",
    args: ["--since", "2026-01-01", "--project", "tiers"],
    // h1 = 0.2 + 20000*0.125 + 100*0.5 = 2550.2 micro-$; h2 = 100000*0.01 = 1000 (5x would make the total $0.10);
    // h3 = 5 * (0.2 + 50000*0.125 + 150000*0.01 + 20000*0.5) = 88751 (at the base rate the total would be $0.02).
    lines: ["$ est. $0.09 (transcripts for 1 of 1 agents)"],
  },
  {
    name: "a main-session message counts its final streamed output, and a fast-mode request pays 2x",
    args: ["--since", "2026-01-01", "--project", "tiers"],
    // e = 8 + 10000*5 + 10000*20 = 250008 micro-$ (only its first line's output 3 would give $0.19 in all);
    // f = 2 * (8 + 10000*5 + 1000*20) = 140016 (at the standard rate the total would be $0.32).
    lines: ["MAIN SESSIONS  1  cacheR 0.0M  cacheW 0.0M  out 0.0M  $ est. $0.39"],
  },
  {
    name: "Fable is priced at its list rates: 1M input and 100k output cost $12.00",
    args: ["--since", "2026-01-01", "--project", "fable"],
    lines: ["MAIN SESSIONS  1  cacheR 0.0M  cacheW 0.0M  out 0.1M  $ est. $12.00"],
  },
  {
    name: "a workflow agent that ran on another model family than the record names is flagged on its row",
    args: ["--since", "2026-01-01", "--project", "mixed"],
    agentRow: /lean-kit:runner\|claude-haiku-5-5\s.*<- 1 ran on another model/,
  },
  {
    name: "a workflow agent that ran on two model families (a fallback) is flagged",
    args: ["--since", "2026-01-01", "--project", "mixed"],
    agentRow: /lean-kit:reviewer\|claude-sonnet-5-5\s.*<- 1 ran on another model/,
  },
  {
    name: "no flag when the transcript matches the named model or the record names none",
    args: ["--since", "2026-01-01", "--project", "mixed"],
    agentRow: /lean-kit:skeptic\|claude-sonnet-5-5\s/,
    notRow: /(skeptic|builder)\|.*ran on another model/,
  },
  {
    name: "a compaction counts once: its boundary line, not also its summary line, and not again in a fork",
    args: ["--since", "2026-01-01", "--project", "demo"],
    lines: ["compactions 1  idle misses"],
  },
  {
    name: "a large cache write is idle after the TTL (5 minutes, or 1 hour after a 1-hour write), warm before it, compact after a compaction",
    args: ["--since", "2026-01-01", "--project", "classes"],
    // idle: 100k + 200k; warm: 300k + 100k; the compact write (400k) and every first request count in neither.
    lines: ["compactions 1  idle misses 2 (0.3M)  warm rewrites 2 (0.4M)"],
  },
  { name: "idle after a 5-minute write and a 10-minute gap", args: ["--since", "2026-01-01", "--project", "classes"], agentRow: /c1idle05 .* 1:100k\(max 10m\)\s+0\s/ },
  { name: "idle after a 1-hour write and a 70-minute gap", args: ["--since", "2026-01-01", "--project", "classes"], agentRow: /c2idle1h .* 1:200k\(max 70m\)\s+0\s/ },
  { name: "warm, not idle, after a 1-hour write and a 10-minute gap", args: ["--since", "2026-01-01", "--project", "classes"], agentRow: /c3warm1h .* 0\s+1:300k\s/ },
  { name: "warm after a 5-minute write and a 2-minute gap", args: ["--since", "2026-01-01", "--project", "classes"], agentRow: /c4warm05 .* 0\s+1:100k\s/ },
  { name: "a large tool result on a prefix read from cache is neither idle nor warm", args: ["--since", "2026-01-01", "--project", "classes"], // cmp, misses(gap), warm and sleep columns.
    agentRow: /c6growth .*\s0  0 {21}0 {15}0  / },
  {
    name: "a resumed session's first own request after its parent's copied lines is classified, not skipped as a first request",
    args: ["--since", "2026-01-01", "--project", "resume"],
    lines: ["idle misses 1 (0.3M)"],
    agentRow: /r2bbbbbb .* 1:300k\(max 120m\)/,
  },
  { name: "a write after a compaction is neither idle nor warm", args: ["--since", "2026-01-01", "--project", "classes"], agentRow: /c5compac .*\s1  0 {21}0 {15}0  / },
  {
    name: "the project filter keeps only matching folders",
    args: ["--since", "2026-01-01", "--project", "other"],
    lines: ["WORKFLOWS  runs 0  agents 0", "MAIN SESSIONS  1  cacheR 0.1M", "start_session 1"],
  },
  {
    name: "nothing after the since date gives empty totals",
    args: ["--since", "2026-12-01"],
    lines: ["WORKFLOWS  runs 0  agents 0  tokens 0.0M", "MAIN SESSIONS  0"],
  },
  {
    name: "CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1 gives a warning that names the forced model",
    args: ["--since", "2026-12-01"],
    env: { CLAUDE_CODE_SUBAGENT_MODEL: "haiku", CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1" },
    lines: ["WARNING  CLAUDE_CODE_SUBAGENT_MODEL_FORCE is on: subagents and workflow agents run on haiku"],
  },
  {
    name: "CLAUDE_CODE_SUBAGENT_MODEL_FORCE reads as Claude Code reads a boolean (TRUE), and alone names the main model",
    args: ["--since", "2026-12-01"],
    env: { CLAUDE_CODE_SUBAGENT_MODEL: " ", CLAUDE_CODE_SUBAGENT_MODEL_FORCE: " TRUE " },
    lines: ["WARNING  CLAUDE_CODE_SUBAGENT_MODEL_FORCE is on: subagents and workflow agents run on the main model"],
  },
  {
    name: "CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL alone gives its own warning",
    args: ["--since", "2026-12-01"],
    env: { CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL: "sonnet" },
    lines: ["WARNING  CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL=sonnet: workflow agents run on it"],
  },
  {
    name: "with FORCE on, FORCE wins over CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL from the shell: one warning, the forced model",
    args: ["--since", "2026-12-01"],
    env: { CLAUDE_CODE_SUBAGENT_MODEL: "haiku", CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1", CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL: "sonnet" },
    lines: ["WARNING  CLAUDE_CODE_SUBAGENT_MODEL_FORCE is on: subagents and workflow agents run on haiku"],
    notRow: /WORKFLOW_SUBAGENT_MODEL=/,
  },
  {
    name: "no warning for CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL=inherit or a FORCE that is not on",
    args: ["--since", "2026-12-01"],
    env: { CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL: "inherit", CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "0" },
    notRow: /WARNING/,
  },
  {
    name: "no warning for CLAUDE_CODE_SUBAGENT_MODEL alone: a model lean-kit names wins over it",
    args: ["--since", "2026-12-01"],
    env: { CLAUDE_CODE_SUBAGENT_MODEL: "haiku", CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "" },
    notRow: /WARNING/,
  },
  {
    name: "friction counts the person's corrections (English and German, curly apostrophes, Project wakes, refused tool calls), interrupts, repeated asks and tool loops, once across a fork",
    args: ["--since", "2026-01-01", "--project", "friction"],
    lines: ["FRICTION  corrections 5  interrupts 1  loops 1 (same call 3+ times)  repeats 1  (--friction lists them)"],
    notRow: /s5eeeeee\s+correction/,
  },
  {
    name: "--friction lists each signal with its session and a quote, secrets masked",
    args: ["--since", "2026-01-01", "--project", "friction", "--friction"],
    lines: [
      "s5eeeeee  correction  No, use the haiku runner for that",
      "s5eeeeee  correction  nein, das ist falsch",
      "s5eeeeee  correction  That\u2019s wrong, use main",
      "s5eeeeee  correction  Why did you skip the tests?",
      "s5eeeeee  correction  Wrong file, edit the README",
      "s5eeeeee  interrupt   [Request interrupted by user for tool use]",
      "s5eeeeee  repeat      Please add a test for the parser",
      's5eeeeee  loop        Bash {"command":"curl -H token=***\\n*** x"}',
    ],
    notRow: /s6ffffff|No such file|No, stop|No wait|git log|Nothing wrong|opens the session|Don't merge|No need|ghp_/,
  },
  {
    name: "a loop that a fork continues from calls it copied counts once, in the fork",
    args: ["--since", "2026-01-01", "--project", "forkloop", "--friction"],
    lines: ["loops 1", 's8bbbbbb  loop        Bash {"command":"npm test"}'],
    notRow: /s7aaaaaa\s+loop/,
  },
  {
    name: "re-reads: same file and range in one context, not after an edit, a compaction or a failed Read, not across subagents or again in a fork",
    args: ["--since", "2026-01-01", "--project", "rereads"],
    // main: 10 Reads, re-reads a.ts, w.md and the fork's a.ts: 3 x 2300 chars / 2.3 = 3k of (9 x 2300 + 20) / 2.3 = 9k.
    lines: [
      "REREADS  main 3 of 10 Reads (30.0%), ~3k of ~9k result tokens  subagents 1 of 3 Reads (33.3%), ~1k of ~3k result tokens  all 30.8%",
      "most re-read: a.ts 3, w.md 1",
    ],
  },
  { name: "a since date in another format is refused", args: ["--since", "10-10"], exit: 1, stderr: "--since must be YYYY-MM-DD" },
  { name: "an unknown argument is refused", args: ["--days", "3"], exit: 1, stderr: "unknown argument --days" },
];

const dir = fixture();
after(() => fs.rmSync(dir, { recursive: true, force: true }));
for (const c of cases) {
  test(c.name, () => {
    const r = spawnSync(process.execPath, [script, ...c.args], { env: { ...process.env, CLAUDE_CODE_SUBAGENT_MODEL: "", CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "", CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL: "", ...c.env, CLAUDE_CONFIG_DIR: dir }, encoding: "utf8" });
    assert.equal(r.status, c.exit ?? 0, r.stderr);
    if (c.stderr) assert.match(r.stderr, new RegExp(c.stderr.replace(/[-]/g, "\\-")));
    for (const l of c.lines ?? []) assert.ok(r.stdout.includes(l), `missing "${l}" in:\n${r.stdout}`);
    if (c.agentRow) assert.match(r.stdout, c.agentRow);
    if (c.notRow) assert.doesNotMatch(r.stdout, c.notRow);
  });
}
