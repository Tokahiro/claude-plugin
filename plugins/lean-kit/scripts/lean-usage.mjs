#!/usr/bin/env node
// lean-usage: where the tokens went, from the local Claude Code transcripts.
// Reads ~/.claude/projects (or $CLAUDE_CONFIG_DIR/projects); no network, no model, no dependencies.
// Usage: node lean-usage.mjs [--since YYYY-MM-DD] [--project <substring>] [--top N] [--runs] [--friction]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { mask, maskJson } from "./mask.mjs"; // quotes are printed as they are, so secret values are masked

// List prices in USD per million tokens (platform.claude.com/docs/en/about-claude/pricing, 2026-11-16):
// input, 5-minute cache write, cache read, output. Fable 5.2 is $8 / $10 / $0.20 / $40. A 1-hour cache
// write costs 2x input (priced that way below when the transcript says how much of a write was 1-hour).
// Haiku 5.5 is priced per request by prompt length (input, cache reads and cache writes): a prompt over
// 100,000 tokens pays 5x every rate. Fast mode (usage.speed "fast"; Opus and Fable list it) pays 2x every
// rate; the cache multipliers stack on it. Plan limits may weight
// tokens differently (unverified), so "$ est." is a relative list-price figure, not what a plan is charged.
const PRICE = {
  fable: { in: 8, w5: 10, r: 0.2, out: 40 },
  opus: { in: 4, w5: 5, r: 0.2, out: 20 },
  sonnet: { in: 2, w5: 2.5, r: 0.1, out: 10 },
  haiku: { in: 0.1, w5: 0.125, r: 0.01, out: 0.5, long: { over: 100_000, x: 5 } },
};
const FAST_X = 2;
const FIRST_CTX_FLAG = 40_000; // an agent whose first request already carries this much has all tools loaded

// A main-session cache write over MISS_MIN (not the session's first request) gets one class
// (code.claude.com/docs/en/prompt-caching, read 2026-11-17):
// compact: a compact_boundary came since the previous request; idle: the gap is over the cache TTL;
// warm: the prefix changed while the cache was warm (tools, model, a deny rule changed mid-session).
// A write counts only when the request also left over MISS_MIN of the previous context unread: a large tool
// result appended to a read prefix is growth, not a rewrite.
// The main conversation gets a 1-hour TTL on a subscription within plan usage, else 5 minutes. The TTL is read
// from the last cache write before the gap: 1 hour when it had 1-hour tokens (cw1h > 0).
const MISS_MIN = 50_000;
const TTL_5M = 5 * 60_000, TTL_1H = 60 * 60_000;

// Friction counts only what the person did, not machine signals such as failed commands.
// A correction opens the person's message after a Claude turn. It knows English and German openers.
// Openers that start instructions as often as corrections ("don't", "stop", "nicht") are left out.
const Q = "['\u2019]?";
const CORRECTION = new RegExp(
  `^(no\\b(?! (need|problem|worries|rush)\\b)|nope\\b|wrong\\b|that${Q}s (not|wrong)\\b|not what\\b|i (said|asked)\\b|why did you\\b|` +
    `you (forgot|missed|didn${Q}t|ignored)\\b|nein\\b|nee\\b|falsch\\b|das ist (falsch|nicht)\\b|warum hast du\\b|ich (sagte|hab(e)? gesagt)\\b)`, "i");
const INTERRUPT = /^\[Request interrupted by user/;
const REJECTED = /the user said:\s*([\s\S]+)/; // a refused tool call with the person's reason, inside its tool_result
const LOOP_MIN = 3; // the same tool call with the same input this often in one session is a loop
const REPEAT_MIN_CHARS = 20; // a message this long sent twice in one session is a repeated ask

// The person's own text in a user line, or "" for tool results, reminders, command markup and summaries.
// A Project thread wraps each message in a wake envelope; its <message from="human"> holds the text.
function personText(j) {
  if (j.type !== "user" || j.isMeta || j.isCompactSummary || !j.message) return "";
  const c = j.message.content;
  const blocks = typeof c === "string" ? [{ type: "text", text: c }] : Array.isArray(c) ? c : [];
  const out = [];
  for (const b of blocks) {
    if (b.type === "text") {
      const t = String(b.text || "").trim();
      const wake = /<message\b[^>]*\bfrom="human"[^>]*>([\s\S]*?)<\/message>/.exec(t);
      if (wake) out.push(wake[1]);
      else if (!t.startsWith("<")) out.push(t);
    } else if (b.type === "tool_result") {
      const r = typeof b.content === "string" ? b.content : Array.isArray(b.content) ? b.content.map((x) => x.text || "").join("\n") : "";
      const said = REJECTED.exec(r);
      if (said) out.push(said[1]);
    }
  }
  return out.join("\n").trim();
}

function parseArgs(argv) {
  const a = { since: null, project: "", top: 20, runs: false, friction: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => {
      if (i + 1 >= argv.length) throw new Error(`${k} needs a value`);
      return argv[++i];
    };
    if (k === "--since") a.since = v();
    else if (k === "--project") a.project = v().toLowerCase();
    else if (k === "--top") a.top = Number(v());
    else if (k === "--runs") a.runs = true;
    else if (k === "--friction") a.friction = true;
    else if (k === "-h" || k === "--help") a.help = true;
    else throw new Error(`unknown argument ${k}`);
  }
  if (a.since && !/^\d{4}-\d{2}-\d{2}$/.test(a.since)) throw new Error("--since must be YYYY-MM-DD");
  if (!Number.isInteger(a.top) || a.top < 1) throw new Error("--top must be a positive integer");
  a.sinceMs = a.since ? Date.parse(a.since + "T00:00:00Z") : Date.now() - 7 * 86_400_000;
  return a;
}

const family = (model) => /fable|opus|sonnet|haiku/.exec(String(model || "").toLowerCase())?.[0];
// u: one request's {in, cw, cw1h, cr, out, fast} (cw includes cw1h). Unknown or synthetic models cost 0.
function cost(model, u) {
  const p = PRICE[family(model)];
  if (!p) return 0;
  const prompt = (u.in || 0) + (u.cw || 0) + (u.cr || 0);
  const x = (p.long && prompt > p.long.over ? p.long.x : 1) * (u.fast ? FAST_X : 1);
  const cw1h = u.cw1h || 0;
  return (x * ((u.in || 0) * p.in + ((u.cw || 0) - cw1h) * p.w5 + cw1h * 2 * p.in + (u.cr || 0) * p.r + (u.out || 0) * p.out)) / 1e6;
}
const usageOf = (u = {}) => ({
  in: u.input_tokens || 0,
  cw: u.cache_creation_input_tokens || 0,
  cw1h: u.cache_creation?.ephemeral_1h_input_tokens || 0,
  cr: u.cache_read_input_tokens || 0,
  out: u.output_tokens || 0,
  fast: u.speed === "fast" ? 1 : 0,
});
const D = (n) => "$" + n.toFixed(2);
const T = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : Math.round(n / 1e3) + "k");
const M = (n) => (n / 1e6).toFixed(1) + "M";
const K = (n) => Math.round(n / 1e3) + "k";
const shortProject = (p) => p.replace(/^C--Users-[^-]+-(Documents-)?/, "").replace(/^C--/, "").slice(0, 28);
const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

function listProjects(root, filter) {
  let es;
  try {
    es = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    throw new Error(`cannot read ${root}`);
  }
  return es.filter((e) => e.isDirectory() && e.name.toLowerCase().includes(filter)).map((e) => e.name);
}

// Lines a file tool call wrote: a stand-in for changed lines, the base of $ per 100 lines.
const countLines = (t) => (typeof t === "string" && t ? t.split("\n").length : 0);
function linesWritten(name, i = {}) {
  if (name === "Write") return countLines(i.content);
  if (name === "Edit") return countLines(i.new_string);
  if (name === "MultiEdit") return (i.edits || []).reduce((n, e) => n + countLines(e.new_string), 0);
  if (name === "NotebookEdit") return countLines(i.new_source);
  return 0;
}
const per100 = (cost, lines) => (lines ? D((cost * 100) / lines) : "-");

// Re-reads: a Read with the same file_path, offset, limit and pages as an earlier Read in the same context (the main
// loop, or one subagent's file), with no Edit, Write or NotebookEdit to that path and no compaction between them.
// Since Claude Code 2.1.317 such a Read returns the whole content again (the "file unchanged" stub is gone).
// A Read that failed (is_error) put nothing in context, so it is no base for a re-read.
// Result size is the text of its tool_result. Tokens are estimated as chars / CHARS_PER_TOKEN: measured on Opus 5.5
// (2.1.349, 2026-12-16) from the context growth after one Read: 2.2 chars per token for JS code, 2.4 for Markdown.
const CHARS_PER_TOKEN = 2.3;
const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"]);
const readPath = (p) => {
  const s = String(p || "");
  return /^[a-z]:[\\/]/i.test(s) ? s.replace(/\//g, "\\").toLowerCase() : s; // Windows paths ignore case
};
const resultChars = (c) => (typeof c === "string" ? c.length : Array.isArray(c) ? c.reduce((n, x) => n + (x.type === "text" ? String(x.text || "").length : 0), 0) : 0);
function rereadLedger() {
  const keys = new Map(); // read key -> path
  const pending = new Map(); // tool_use id -> {key, again}
  const r = { reads: 0, rereads: 0, chars: 0, rechars: 0, byFile: new Map() };
  return {
    r,
    reset: () => keys.clear(),
    // c: a tool_use block; count: false for a call a fork copied (it moves the state on, but counts nothing).
    use(c, count) {
      const i = c.input || {};
      if (EDIT_TOOLS.has(c.name)) {
        const p = readPath(i.file_path || i.notebook_path);
        for (const [k, v] of keys) if (v === p) keys.delete(k);
        return;
      }
      if (c.name !== "Read") return;
      const p = readPath(i.file_path);
      const key = JSON.stringify([p, i.offset ?? null, i.limit ?? null, i.pages ?? null]);
      const again = keys.has(key);
      keys.set(key, p);
      if (!count) return;
      r.reads++;
      if (again) {
        r.rereads++;
        r.byFile.set(p, (r.byFile.get(p) || 0) + 1);
      }
      pending.set(c.id, { key, again });
    },
    result(b) {
      const u = pending.get(b.tool_use_id);
      if (!u) return;
      pending.delete(b.tool_use_id);
      if (b.is_error) keys.delete(u.key);
      const n = resultChars(b.content);
      r.chars += n;
      if (u.again) r.rechars += n;
    },
  };
}
// Feeds one transcript line to a ledger. counts(id): false for a tool_use that already counted elsewhere (a fork copy, a streamed repeat).
function rereadLine(rr, j, counts) {
  if (j.type === "system" && j.subtype === "compact_boundary") rr.reset();
  const c = j.message?.content;
  if (!Array.isArray(c)) return;
  for (const b of c) {
    if (j.type === "assistant" && b.type === "tool_use") rr.use(b, counts(b.id));
    else if (j.type === "user" && b.type === "tool_result") rr.result(b);
  }
}
// Every subagent transcript of a session: <session>/subagents/**/agent-*.jsonl (plain Agent calls and workflow agents).
function subagentRereads(sessionDir, sinceMs, total) {
  const walk = (dir, depth) => {
    let es;
    try {
      es = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of es) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 3) walk(p, depth + 1);
      else if (e.isFile() && /^agent-.+\.jsonl$/.test(e.name)) {
        let lines;
        try {
          if (fs.statSync(p).mtimeMs < sinceMs) continue;
          lines = fs.readFileSync(p, "utf8").split("\n");
        } catch {
          continue;
        }
        const rr = rereadLedger(), ids = new Set();
        for (const line of lines) {
          let j;
          try {
            j = JSON.parse(line);
          } catch {
            continue;
          }
          if (!(Date.parse(j.timestamp) >= sinceMs)) continue;
          rereadLine(rr, j, (id) => !ids.has(id) && !!ids.add(id));
        }
        addReads(total, rr.r);
      }
    }
  };
  walk(path.join(sessionDir, "subagents"), 0);
}
const newReads = () => ({ reads: 0, rereads: 0, chars: 0, rechars: 0, byFile: new Map() });
function addReads(t, r) {
  for (const k of ["reads", "rereads", "chars", "rechars"]) t[k] += r[k];
  for (const [f, n] of r.byFile) t.byFile.set(f, (t.byFile.get(f) || 0) + n);
}

// One workflow agent's transcript: every API message counts once by message.id (it spans several lines, the
// usage repeats, and output_tokens grows while streaming, so the largest value per field wins).
function readAgent(file) {
  let lines;
  try {
    lines = fs.readFileSync(file, "utf8").split("\n");
  } catch {
    return null;
  }
  const msgs = new Map();
  const uses = new Set();
  let written = 0;
  for (const line of lines) {
    let j;
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    if (j.type !== "assistant" || !j.message || j.message.model === "<synthetic>") continue;
    for (const c of j.message.content || []) {
      if (c.type === "tool_use" && !uses.has(c.id)) {
        uses.add(c.id);
        written += linesWritten(c.name, c.input);
      }
    }
    const id = j.message.id || j.requestId || j.uuid;
    const u = usageOf(j.message.usage);
    const m = msgs.get(id);
    if (!m) msgs.set(id, { model: j.message.model, ...u });
    else for (const k of Object.keys(u)) m[k] = Math.max(m[k], u[k]);
  }
  if (!msgs.size) return null;
  // families: every model family the agent ran on; a second one means a fallback during the run.
  const a = { turns: msgs.size, cost: 0, cw: 0, cr: 0, out: 0, first: 0, families: new Set(), lines: written };
  for (const m of msgs.values()) {
    a.first ||= m.in + m.cw + m.cr;
    if (family(m.model)) a.families.add(family(m.model));
    a.cost += cost(m.model, m);
    a.cw += m.cw;
    a.cr += m.cr;
    a.out += m.out;
  }
  return a;
}

// <session>/subagents/workflows/<runId>/agent-<agentId>.jsonl, with agent-<agentId>.meta.json {description}.
// Returns {byId, byLabel}; both empty when the folder is missing (older runs).
function runTranscripts(sessionDir, runId) {
  const dir = path.join(sessionDir, "subagents", "workflows", runId);
  const byId = new Map(), byLabel = new Map();
  let es = [];
  try {
    es = fs.readdirSync(dir);
  } catch {
    return { byId, byLabel };
  }
  for (const e of es) {
    const m = /^agent-(.+)\.jsonl$/.exec(e);
    if (!m) continue;
    const a = readAgent(path.join(dir, e));
    if (!a) continue;
    byId.set(m[1], a);
    try {
      const d = JSON.parse(fs.readFileSync(path.join(dir, `agent-${m[1]}.meta.json`), "utf8")).description;
      if (d) byLabel.set(d, a);
    } catch {}
  }
  return { byId, byLabel };
}

const newBucket = () => ({ n: 0, tok: 0, nt: 0, cost: 0, cw: 0, cr: 0, turns: 0, first: 0, lines: 0, off: 0 });
function addBucket(b, o) {
  for (const k of Object.keys(o)) b[k] += o[k];
}

// Workflow runs: <project>/<session>/workflows/wf_*.json (also nested a few levels down).
function workflowRuns(root, projects, sinceMs) {
  const runs = [];
  const walk = (dir, depth) => {
    if (depth > 4) return;
    let es;
    try {
      es = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of es) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/^wf_.*\.json$/.test(e.name) && path.basename(dir) === "workflows") {
        let j;
        try {
          if (fs.statSync(p).mtimeMs < sinceMs) continue;
          j = JSON.parse(fs.readFileSync(p, "utf8"));
        } catch {
          continue;
        }
        const t = Date.parse(j.timestamp);
        if (!(t >= sinceMs)) continue;
        const rel = path.relative(root, p).split(path.sep);
        const by = {};
        const runId = j.runId || e.name.replace(/\.json$/, "");
        const tx = runTranscripts(path.dirname(dir), runId);
        const total = newBucket();
        for (const ag of (j.workflowProgress || []).filter((x) => x.type === "workflow_agent")) {
          const k = (ag.agentType || "default") + "|" + (ag.model || "inherit");
          const b = (by[k] ||= newBucket());
          const t = tx.byId.get(ag.agentId) || tx.byLabel.get(ag.label);
          // The record holds the model the agent started on (after any forced override), so "off" finds a change during the run.
          const named = family(ag.model);
          const off = t && named && (!t.families.has(named) || t.families.size > 1) ? 1 : 0;
          const one = { n: 1, tok: ag.tokens || 0, nt: t ? 1 : 0, cost: t?.cost || 0, cw: t?.cw || 0, cr: t?.cr || 0, turns: t?.turns || 0, first: t?.first || 0, lines: t?.lines || 0, off };
          addBucket(b, one);
          addBucket(total, one);
        }
        const name = j.workflowName || (String(j.script || "").match(/name:\s*['"]([^'"]+)['"]/) || [])[1] || "?";
        runs.push({
          ts: j.timestamp,
          project: rel[0],
          session: (rel[1] || "").slice(0, 8),
          name,
          saved: !!j.workflowName,
          status: j.status,
          agents: j.agentCount || 0,
          tokens: j.totalTokens || 0,
          min: Math.round((j.durationMs || 0) / 60000),
          by,
          total,
        });
      }
    }
  };
  for (const pr of projects) walk(path.join(root, pr), 0);
  return runs.sort((x, y) => String(x.ts).localeCompare(String(y.ts)));
}

// Main sessions: <project>/<session>.jsonl. One API message spans several lines with the same
// message.id and repeated usage, so usage counts once per id. A resumed or forked session copies
// its parent's lines into its own file, so `seen` (message, tool_use and line ids) is shared
// across files read oldest first: each message counts in the file that first holds it.
async function mainSession(file, sinceMs, seen) {
  const s = {
    file, cr: 0, cw: 0, out: 0, cost: 0, ctx: [], compact: 0, misses: [], warm: [], sleeps: 0, lines: 0,
    agentNoModel: 0, agents: 0, startSession: 0, workflows: 0, first: null, friction: [], rr: rereadLedger(),
  };
  let lastTs = null;
  let compactSince = false; // a compact_boundary since the previous request
  let ttl = TTL_5M; // the TTL of the last cache write
  let lastCtx = 0; // the previous request's context (input + cache read + cache write)
  const calls = new Map(); // tool name + input -> {n, ts}
  const asks = new Set(); // the person's messages so far, normalized
  let claudeSpoke = false; // a correction needs a Claude turn before it
  const own = new Map(); // message id -> {model, u: its usage so far} for messages this file counted
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    let j;
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    const ts = j.timestamp ? Date.parse(j.timestamp) : NaN;
    if (!(ts >= sinceMs) || j.isSidechain) continue;
    // A compaction writes two lines, a system compact_boundary line and the user line with isCompactSummary,
    // each with its own uuid: count the boundary only, or every compaction counts twice.
    const compact = j.type === "system" && j.subtype === "compact_boundary";
    if (compact) compactSince = true;
    if (compact && !seen.has("line:" + j.uuid)) {
      seen.add("line:" + j.uuid);
      s.compact++;
    }
    rereadLine(s.rr, j, (id) => !seen.has(id)); // before the tool_use loop below marks the id seen
    const said = personText(j);
    if (said) {
      // A line a fork copied from its parent fills calls and asks but reports nothing again.
      const copied = seen.has("line:" + j.uuid);
      seen.add("line:" + j.uuid);
      const one = said.replace(/\s+/g, " ");
      const add = (kind) => copied || s.friction.push({ kind, ts: j.timestamp, quote: mask(one).slice(0, 80) });
      if (INTERRUPT.test(one)) add("interrupt");
      else {
        if (claudeSpoke && CORRECTION.test(one)) add("correction");
        const key = one.toLowerCase();
        if (key.length >= REPEAT_MIN_CHARS && asks.has(key)) add("repeat");
        asks.add(key);
      }
    }
    if (j.type !== "assistant" || !j.message) continue;
    claudeSpoke = true;
    const m = j.message;
    const id = m.id || j.requestId || j.uuid;
    if (seen.has(id)) {
      // output_tokens grows while a message streams: the later line carries the final figure. The added
      // output is priced at the request's own rate (its prompt-length tier and speed).
      const o = own.get(id), more = (m.usage?.output_tokens || 0) - (o?.u.out || 0);
      if (o && more > 0) {
        const before = cost(o.model, o.u);
        o.u.out += more;
        s.out += more;
        s.cost += cost(o.model, o.u) - before;
      }
    }
    if (!seen.has(id)) {
      seen.add(id);
      s.first ||= j.timestamp;
      const u = m.usage || {};
      const cr = u.cache_read_input_tokens || 0;
      const cw = u.cache_creation_input_tokens || 0;
      s.cr += cr;
      s.cw += cw;
      s.out += u.output_tokens || 0;
      own.set(id, { model: m.model, u: usageOf(u) });
      if (m.model !== "<synthetic>") s.cost += cost(m.model, usageOf(u));
      const ctx = (u.input_tokens || 0) + cr + cw;
      if (ctx > 0 && m.model !== "<synthetic>") s.ctx.push(ctx);
      if (cw > MISS_MIN && lastTs != null && !compactSince && lastCtx - cr > MISS_MIN) {
        const gap = ts - lastTs;
        if (gap > ttl) s.misses.push({ cw, gapMin: Math.round(gap / 60000) });
        else s.warm.push({ cw });
      }
    }
    // Every line of a message, copied from a parent or not, moves the state on.
    lastTs = ts;
    compactSince = false;
    const u = usageOf(m.usage);
    if (u.cw) ttl = u.cw1h ? TTL_1H : TTL_5M;
    if (u.in + u.cr + u.cw) lastCtx = u.in + u.cr + u.cw;
    for (const c of m.content || []) {
      if (c.type !== "tool_use") continue;
      const i = c.input || {};
      const call = c.name + " " + JSON.stringify(i);
      const k = calls.get(call) || { n: 0, ts: j.timestamp };
      calls.set(call, k);
      if (seen.has(c.id)) {
        k.n++; // a call a fork copied counts toward a loop that the fork continues
        continue;
      }
      seen.add(c.id);
      if (++k.n === LOOP_MIN) s.friction.push({ kind: "loop", ts: k.ts, quote: `${c.name} ${maskJson(i)}`.slice(0, 80) });
      s.lines += linesWritten(c.name, i);
      if (c.name === "Agent" || c.name === "Task") {
        s.agents++;
        if (!i.model) s.agentNoModel++;
      } else if (c.name === "Workflow") s.workflows++;
      else if (/start_session$/.test(c.name)) s.startSession++;
      else if ((c.name === "Bash" || c.name === "PowerShell") && /\bsleep\b|Start-Sleep/i.test(i.command || "")) s.sleeps++;
    }
  }
  return s;
}

function histogram(ctx) {
  const b = [0, 0, 0, 0];
  for (const c of ctx) b[c < 100e3 ? 0 : c < 200e3 ? 1 : c < 400e3 ? 2 : 3]++;
  return b.join("/");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("node lean-usage.mjs [--since YYYY-MM-DD] [--project <substring>] [--top N] [--runs] [--friction]");
    return;
  }
  const base = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
  const root = path.join(base, "projects");
  const projects = listProjects(root, args.project);
  const sinceStr = new Date(args.sinceMs).toISOString().slice(0, 10);
  console.log(`lean-usage since ${sinceStr}${args.project ? `, projects matching "${args.project}"` : ""} (${projects.length} project folders)`);
  // A model lean-kit names wins over CLAUDE_CODE_SUBAGENT_MODEL. It loses to _FORCE (read as a boolean), and, for
  // workflow agents, to CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL (not "inherit"); set in the shell, _FORCE wins over that
  // one too (tested on 2.1.326).
  const env = (k) => (process.env[k] || "").trim();
  const wf = env("CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL").toLowerCase() === "inherit" ? "" : env("CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL");
  if (["1", "true", "yes", "on"].includes(env("CLAUDE_CODE_SUBAGENT_MODEL_FORCE").toLowerCase())) {
    const forced = env("CLAUDE_CODE_SUBAGENT_MODEL") || "the main model";
    console.log(`WARNING  CLAUDE_CODE_SUBAGENT_MODEL_FORCE is on: subagents and workflow agents run on ${forced}, whatever model lean-kit names`);
  } else if (wf) console.log(`WARNING  CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL=${wf}: workflow agents run on it, whatever model lean-kit names`);

  // Workflows. $ est. and the transcript columns cover the agents whose transcripts exist (tx); '-' where none.
  const runs = workflowRuns(root, projects, args.sinceMs);
  const all = newBucket();
  for (const r of runs) addBucket(all, r.total);
  const dash = (n, f) => (n ? f : "-");
  const cells = (v) => [
    String(v.n).padStart(6), String(v.nt).padStart(3), dash(v.nt, D(v.cost)).padStart(8), dash(v.nt, T(v.cw)).padStart(8), dash(v.nt, T(v.cr)).padStart(8),
    dash(v.nt, (v.turns / v.nt).toFixed(1)).padStart(6), dash(v.nt, K(v.first / v.nt)).padStart(8), M(v.tok).padStart(9),
    per100(v.cost, v.lines).padStart(18),
  ].join("  ");
  console.log(`
WORKFLOWS  runs ${runs.length}  agents ${all.n}  tokens ${M(runs.reduce((x, r) => x + r.tokens, 0))}  written (wf record) ${M(all.tok)}  $ est. ${dash(all.nt, D(all.cost))} (transcripts for ${all.nt} of ${all.n} agents)  lines written ${all.lines}  $/100 lines ${per100(all.cost, all.lines)}`);
  if (args.runs) {
    for (const r of runs)
      console.log(" ", [String(r.ts).slice(5, 16), shortProject(r.project).padEnd(28), r.session, r.name.slice(0, 34).padEnd(34), r.saved ? "saved" : "ad-hoc", r.status, r.agents + "ag", dash(r.total.nt, D(r.total.cost)), M(r.tokens), r.min + "m"].join("  "));
  }
  const byName = {}, byType = {};
  for (const r of runs) {
    const n = (byName[r.name] ||= { runs: 0, ...newBucket() });
    n.runs++;
    addBucket(n, r.total);
    for (const [k, v] of Object.entries(r.by)) addBucket((byType[k] ||= newBucket()), v);
  }
  const head = "agents  tx     $ est.        cw        cr   turns  1st-ctx  written (wf record)  $/100L";
  console.log(`
  by name                                   runs  ${head}`);
  for (const [k, v] of Object.entries(byName).sort((x, y) => y[1].cost - x[1].cost || y[1].tok - x[1].tok))
    console.log(" ", k.slice(0, 40).padEnd(40), String(v.runs).padStart(5), " " + cells(v));
  console.log(`
  by agentType|model                              ${head}`);
  const flagged = [];
  for (const [k, v] of Object.entries(byType).sort((x, y) => y[1].cost - x[1].cost || y[1].tok - x[1].tok)) {
    const flag = v.nt && v.first / v.nt > FIRST_CTX_FLAG;
    if (flag) flagged.push(k);
    const notes = (flag ? "  <- all tools loaded: give it a tools allowlist" : "") + (v.off ? `  <- ${v.off} ran on another model` : "");
    console.log(" ", k.slice(0, 40).padEnd(40), "     ", " " + cells(v), notes);
  }
  if (flagged.length) console.log(`  first-turn context over ${K(FIRST_CTX_FLAG)} (avg of the agent's first request): ${flagged.length} agent type(s) flagged`);

  // Main sessions
  const files = [];
  for (const pr of projects) {
    let es;
    try {
      es = fs.readdirSync(path.join(root, pr), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of es) {
      if (!e.isFile() || !e.name.endsWith(".jsonl")) continue;
      const f = path.join(root, pr, e.name);
      try {
        const mtime = fs.statSync(f).mtimeMs;
        if (mtime >= args.sinceMs) files.push({ f, pr, id: e.name.slice(0, 8), mtime });
      } catch {
        continue;
      }
    }
  }
  files.sort((a, b) => a.mtime - b.mtime);
  const seen = new Set();
  const sessions = [], friction = [];
  const mainReads = newReads(), subReads = newReads();
  for (const { f, pr, id } of files) {
    const s = await mainSession(f, args.sinceMs, seen);
    addReads(mainReads, s.rr.r);
    subagentRereads(f.slice(0, -".jsonl".length), args.sinceMs, subReads);
    if (s.ctx.length) sessions.push({ ...s, project: pr, id });
    for (const f of s.friction) friction.push({ ...f, project: pr, id });
  }
  sessions.sort((a, b) => b.cr - a.cr);
  const sum = (k) => sessions.reduce((a, s) => a + (typeof s[k] === "number" ? s[k] : s[k].length), 0);
  const cwOf = (k) => sessions.reduce((a, s) => a + s[k].reduce((x, m) => x + m.cw, 0), 0);
  console.log(`\nMAIN SESSIONS  ${sessions.length}  cacheR ${M(sum("cr"))}  cacheW ${M(sum("cw"))}  out ${M(sum("out"))}  $ est. ${D(sum("cost"))}  compactions ${sum("compact")}  idle misses ${sum("misses")} (${M(cwOf("misses"))})  warm rewrites ${sum("warm")} (${M(cwOf("warm"))})`);
  console.log(`  lines written ${sum("lines")}  $/100 lines ${per100(sum("cost"), sum("lines"))}  sleep cmds ${sum("sleeps")}  Agent calls ${sum("agents")} (no model ${sum("agentNoModel")})  Workflow calls ${sum("workflows")}  start_session ${sum("startSession")}`);
  console.log(`\n  top ${Math.min(args.top, sessions.length)} by cache read; ctx = <100k/100-200k/200-400k/>400k turns`);
  console.log("  project                       session  start        $ est.  cacheR  cacheW  peak   median  ctx            cmp  misses(gap)          warm        sleep  noModel  ss");
  for (const s of sessions.slice(0, args.top)) {
    const miss = s.misses.length ? `${s.misses.length}:${K(s.misses.reduce((a, m) => a + m.cw, 0))}(max ${Math.max(...s.misses.map((m) => m.gapMin))}m)` : "0";
    const warm = s.warm.length ? `${s.warm.length}:${K(s.warm.reduce((a, m) => a + m.cw, 0))}` : "0";
    console.log(" ", [
      shortProject(s.project).padEnd(28), s.id, String(s.first).slice(5, 16).padEnd(11),
      D(s.cost).padStart(7), M(s.cr).padStart(7), M(s.cw).padStart(7), K(s.ctx.reduce((a, c) => Math.max(a, c), 0)).padStart(5), K(median(s.ctx)).padStart(6),
      histogram(s.ctx).padEnd(14), String(s.compact).padStart(3), miss.padEnd(20), warm.padEnd(10),
      String(s.sleeps).padStart(5), String(s.agentNoModel).padStart(8), String(s.startSession).padStart(3),
    ].join("  "));
  }

  const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) : "0.0") + "%";
  const reads = (r) => `${r.rereads} of ${r.reads} Reads (${pct(r.rereads, r.reads)}), ~${K(r.rechars / CHARS_PER_TOKEN)} of ~${K(r.chars / CHARS_PER_TOKEN)} result tokens`;
  const allReads = newReads();
  addReads(allReads, mainReads);
  addReads(allReads, subReads);
  console.log(`\nREREADS  main ${reads(mainReads)}  subagents ${reads(subReads)}  all ${pct(allReads.rereads, allReads.reads)}`);
  console.log(`  (same file, offset, limit and pages in one context, no edit or compaction between; tokens est. chars / ${CHARS_PER_TOKEN})`);
  const most = [...allReads.byFile].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (most.length) console.log("  most re-read: " + most.map(([f, n]) => `${path.basename(f.replace(/\\/g, "/"))} ${n}`).join(", "));

  const n = (kind) => friction.filter((f) => f.kind === kind).length;
  console.log(`\nFRICTION  corrections ${n("correction")}  interrupts ${n("interrupt")}  loops ${n("loop")} (same call ${LOOP_MIN}+ times)  repeats ${n("repeat")}${args.friction ? "" : "  (--friction lists them)"}`);
  if (args.friction) {
    friction.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
    for (const f of friction) console.log(" ", [String(f.ts).slice(5, 16), shortProject(f.project).padEnd(28), f.id, f.kind.padEnd(10), f.quote].join("  "));
  }
}

main().catch((e) => {
  console.error("lean-usage:", e.message);
  process.exit(1);
});
