// Use-case tests for recall.mjs: run the script on a small transcript and read the copy it writes.
// Run: node --test plugins/lean-kit/scripts/recall.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "recall.mjs");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "recall-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const ID = "sess-1";
const records = [
  { type: "user", message: { role: "user", content: "please fix the build" } },
  { type: "attachment", attachment: { type: "file", content: "DROP-attachment" } },
  { type: "user", isMeta: true, message: { role: "user", content: "DROP-meta skill body" } },
  { type: "assistant", message: { content: [{ type: "thinking", thinking: "DROP-thinking" }, { type: "text", text: "Checking the log." }] } },
  { type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "x".repeat(900) } }] } },
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", is_error: true, content: [
    { type: "text", text: `error E0425 ${"y".repeat(5000)}` },
    { type: "image", source: { type: "base64", data: "DROP-image" } },
  ] }] } },
  { type: "system", subtype: "compact_boundary", content: "DROP-system" },
];
// The slug folder does not match the cwd: the script must search every project folder.
const dir = path.join(tmp, "cfg", "projects", "-some-other-cwd");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `${ID}.jsonl`), records.map((r) => JSON.stringify(r)).join("\n") + "\nnot json\n");

const run = (a, env = {}) => spawnSync(process.execPath, [script, ...a], {
  encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: path.join(tmp, "cfg"), CLAUDE_CODE_SESSION_ID: ID, ...env },
});

test("keeps text, calls and results, cut to size; drops the rest; prunes only old recall copies", () => {
  const out = path.join(tmp, "out", "fix-build.txt");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const old = (name, body) => {
    const f = path.join(tmp, "out", name);
    fs.writeFileSync(f, body);
    const t = new Date(Date.now() - 20 * 86_400_000);
    fs.utimesSync(f, t, t);
    return f;
  };
  const oldRecall = old("old.txt", "lean-kit recall: session s0\n");
  const oldOther = old("notes.txt", "my own notes\n");
  const oldHandover = old("old.md", "lean-kit recall: not a txt\n");

  const r = run(["fix-build", "--out", out]);
  assert.equal(r.status, 0, r.stderr);
  const text = fs.readFileSync(out, "utf8");
  assert.match(text, /^lean-kit recall: session sess-1/);
  assert.match(text, /\[user\] please fix the build/);
  assert.match(text, /\[assistant\] Checking the log\./);
  assert.match(text, /\[tool Bash\] \{"command":"x+ \[cut \d+ chars\]/);
  assert.match(text, /\[result error\] error E0425 y+ \[cut \d+ bytes\]/);
  assert.doesNotMatch(text, /DROP-/);
  const call = text.split("\n").find((l) => l.startsWith("[tool Bash]"));
  assert.ok(call.length < 560, `call line ${call.length} chars`);
  const res = text.split("\n").find((l) => l.startsWith("[result"));
  assert.ok(res.length < 4096 + 60, `result line ${res.length} chars`);

  assert.ok(!fs.existsSync(oldRecall), "old recall copy deleted");
  assert.ok(fs.existsSync(oldOther), "other old .txt kept");
  assert.ok(fs.existsSync(oldHandover), "non-.txt kept");
  assert.match(r.stdout, /1 old recall file\(s\) deleted/);
});

test("fails with one line when the transcript is missing", () => {
  const r = run(["x", "--out", path.join(tmp, "x.txt"), "--session", "nope"]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^recall: no transcript nope\.jsonl/);
});

test("outside a Project the copy goes to ~/.claude/lean-kit/recall/<task>.txt; a task with ../ is refused", () => {
  const home = path.join(tmp, "home");
  const env = { HOME: home, USERPROFILE: home, CLAUDE_CODE_PROJECTS_SESSION: "" };
  assert.equal(run(["repo-fix"], env).status, 0);
  assert.ok(fs.existsSync(path.join(home, ".claude", "lean-kit", "recall", "repo-fix.txt")));
  const bad = run(["../escape"], env);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /task must be kebab-case/);
});

test("keeps a Project thread's brief without its session context, masked; other isMeta records stay out", () => {
  const sid = "sess-brief";
  const origin = { kind: "task-notification", subkind: "projects-relay" };
  const brief = '<session-context nonce="ab12">\nDROP-index </session-context>\nDROP-files\n</session-context nonce="ab12">\n\n' +
    '<relay from="coordinator">\n<cited author="user">use password=&#34;hunter2 SECRET&#34;</cited>\n<note>Fix the build.</note>\n</relay>';
  const recs = [
    { type: "user", isMeta: true, origin, message: { content: brief } },
    { type: "user", isMeta: true, message: { content: '<wake reason="thread-computer-status">DROP-status</wake>' } },
    { type: "user", origin, message: { content: "<wake>it&#39;s done</wake>" } },
  ];
  fs.writeFileSync(path.join(dir, `${sid}.jsonl`), recs.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const out = path.join(tmp, "out", "brief.txt");
  const r = run(["brief", "--out", out, "--session", sid]);
  assert.equal(r.status, 0, r.stderr);
  const text = fs.readFileSync(out, "utf8");
  assert.doesNotMatch(text, /DROP-|SECRET/);
  assert.match(text, /\n\[brief\] <relay from="coordinator">\n<cited author="user">use password=&#34;\*\*\*&#34;<\/cited>\n<note>Fix the build\.<\/note>/);
  assert.match(text, /\n\[user\] <wake>it&#39;s done<\/wake>/);
});

test("masks secrets in text, tool calls and results, before the cut", () => {
  const sid = "sess-secret";
  const recs = [
    { type: "user", message: { content: "use password: hunter2-SECRET please" } },
    // The token starts near the 500-char cut: a cut before the mask would leave "ghp_AA" in the copy.
    { type: "assistant", message: { content: [{ type: "tool_use", id: "t2", name: "Bash", input: { command: `${"x".repeat(480)} ghp_${"A".repeat(30)}` } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t2", content: '{"api_key":"sk-live-SECRET123456"} done' }] } },
    // The same near the 4 KB cut of a result.
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t3", content: `${"z".repeat(4090)} ghp_${"B".repeat(30)}` }] } },
  ];
  fs.writeFileSync(path.join(dir, `${sid}.jsonl`), recs.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const out = path.join(tmp, "out", "secret.txt");
  const r = run(["secret", "--out", out, "--session", sid]);
  assert.equal(r.status, 0, r.stderr);
  const text = fs.readFileSync(out, "utf8");
  assert.doesNotMatch(text, /SECRET|ghp_/);
  assert.match(text, /\[user\] use password: \*\*\* please/);
  assert.match(text, /\[tool Bash\] \{"command":"x+ \*\*\*"\}/);
  assert.match(text, /\[result\] z+ \*\*\*\n/);
  assert.match(text, /\[result\] \{"api_key":"\*\*\*"\} done/);
});
