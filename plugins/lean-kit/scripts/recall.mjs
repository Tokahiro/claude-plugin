#!/usr/bin/env node
// recall: a text-only copy of this session's transcript, for /lean-kit:handover.
// Keeps user and assistant text, tool calls (name + input, cut at 500 chars) and tool results (cut at 4 KB each);
// of the hidden (isMeta) messages only what a Project's main chat sent the thread; drops images, attachments and every other record type. The secrets that mask.mjs knows are masked before the cuts. No network, no dependencies; runs on Windows too.
// Usage: node recall.mjs <task> [--session <id>] [--out <file>] [--days 14]
// Default --session: $CLAUDE_CODE_SESSION_ID. Default --out: /mnt/project-files/handover/<task>-recall.txt in a
// Claude Project (CLAUDE_CODE_PROJECTS_SESSION=1), else ~/.claude/lean-kit/recall/<task>.txt.
// After writing, it deletes recall copies older than --days days in the same folder (only files that start with HEAD).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mask, maskJson } from "./mask.mjs";

const HEAD = "lean-kit recall:";
const CALL_MAX = 500;
const RESULT_MAX = 4096;

function args(argv) {
  const o = { task: "", session: process.env.CLAUDE_CODE_SESSION_ID || "", out: "", days: 14 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--session") o.session = argv[++i] || "";
    else if (a === "--out") o.out = argv[++i] || "";
    else if (a === "--days") o.days = Number(argv[++i]);
    else if (!a.startsWith("--") && !o.task) o.task = a;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!o.task && !o.out) throw new Error("usage: recall.mjs <task> [--session <id>] [--out <file>] [--days 14]");
  if (!o.session) throw new Error("no session id: CLAUDE_CODE_SESSION_ID is not set; pass --session <id>");
  if (!(o.days > 0)) throw new Error("--days needs a positive number");
  // A kebab-case name keeps the copy in the recall folder: "../" could put it in the repo.
  if (o.task && !/^[a-z0-9][a-z0-9-]*$/.test(o.task)) throw new Error(`task must be kebab-case: ${o.task}`);
  if (!o.out) {
    o.out = process.env.CLAUDE_CODE_PROJECTS_SESSION === "1"
      ? path.join("/mnt/project-files/handover", `${o.task}-recall.txt`)
      : path.join(os.homedir(), ".claude", "lean-kit", "recall", `${o.task}.txt`);
  }
  return o;
}

// The transcript is <config>/projects/<cwd slug>/<id>.jsonl. The slug comes from the cwd the session started in,
// which may not be the cwd now, so look in every project folder.
function findTranscript(id) {
  const root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects");
  const dirs = fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()) : [];
  for (const d of dirs) {
    const f = path.join(root, d.name, `${id}.jsonl`);
    if (fs.existsSync(f)) return f;
  }
  throw new Error(`no transcript ${id}.jsonl under ${root}`);
}

const cut = (s, max) => (s.length > max ? `${s.slice(0, max)} [cut ${s.length - max} chars]` : s);
// Results are cut at max bytes (4 KB means bytes); a character split at the cut is dropped.
function cutBytes(s, max) {
  const b = Buffer.from(s);
  if (b.length <= max) return s;
  return `${b.subarray(0, max).toString("utf8").replace(/\uFFFD$/, "")} [cut ${b.length - max} bytes]`;
}

// Text blocks of a tool result; images and other blocks are dropped.
function resultText(c) {
  if (typeof c === "string") return c;
  if (!Array.isArray(c)) return "";
  return c.filter((b) => b && b.type === "text").map((b) => b.text || "").join("\n");
}

// A Project thread gets its brief, with the person's messages quoted in it, as an isMeta record of this kind; other isMeta
// records are skill bodies and status notes.
const isBrief = (j) => j.origin?.subkind === "projects-relay";
// The project's instructions, memory index and file list ahead of a brief: the fresh thread gets its own.
const SESSION_CONTEXT = /^\s*<session-context nonce="(\w+)">[\s\S]*?<\/session-context nonce="\1">\s*/;

function toRecall(lines) {
  const out = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    if ((j.type !== "user" && j.type !== "assistant") || (j.isMeta && !isBrief(j)) || !j.message) continue;
    const role = j.isMeta ? "brief" : j.type;
    const c = j.message.content;
    const blocks = typeof c === "string" ? [{ type: "text", text: c }] : Array.isArray(c) ? c : [];
    for (const b of blocks) {
      if (!b) continue;
      if (b.type === "text" && String(b.text || "").trim()) out.push(`[${j.isCompactSummary ? "summary" : role}] ${mask(String(b.text).replace(SESSION_CONTEXT, ""))}`);
      else if (b.type === "tool_use") out.push(`[tool ${b.name}] ${cut(maskJson(b.input ?? {}), CALL_MAX)}`);
      else if (b.type === "tool_result") out.push(`[result${b.is_error ? " error" : ""}] ${cutBytes(mask(resultText(b.content)), RESULT_MAX)}`);
    }
  }
  return out;
}

function prune(dir, keep, days) {
  const limit = Date.now() - days * 86_400_000;
  let n = 0;
  for (const name of fs.readdirSync(dir)) {
    const f = path.join(dir, name);
    if (!name.endsWith(".txt") || path.resolve(f) === path.resolve(keep)) continue;
    try { // a file it cannot read is skipped: the copy is already written
      const st = fs.statSync(f);
      if (!st.isFile() || st.mtimeMs >= limit) continue;
      const fd = fs.openSync(f, "r");
      const buf = Buffer.alloc(HEAD.length);
      fs.readSync(fd, buf, 0, HEAD.length, 0);
      fs.closeSync(fd);
      if (buf.toString("utf8") === HEAD) { fs.unlinkSync(f); n++; }
    } catch {}
  }
  return n;
}

function main() {
  const o = args(process.argv.slice(2));
  const src = findTranscript(o.session);
  const body = toRecall(fs.readFileSync(src, "utf8").split("\n"));
  fs.mkdirSync(path.dirname(o.out), { recursive: true, mode: 0o700 });
  const text = `${HEAD} session ${o.session}, from ${src}, ${new Date().toISOString()}\n${body.join("\n")}\n`;
  // It holds everything the session saw, less masked secrets. 0600 guards it on a local disk only: the Project
  // folder (/mnt/project-files, an rclone mount) ignores file modes, so there masking is the only protection, and it
  // does not know every secret.
  fs.writeFileSync(o.out, text, { mode: 0o600 });
  const removed = prune(path.dirname(o.out), o.out, o.days);
  const kb = (n) => `${Math.round(n / 1024)} KB`;
  console.log(`${o.out} (${kb(Buffer.byteLength(text))} from ${kb(fs.statSync(src).size)}; ${removed} old recall file(s) deleted)`);
}

try { main(); } catch (e) { console.error(`recall: ${e.message}`); process.exit(1); }
