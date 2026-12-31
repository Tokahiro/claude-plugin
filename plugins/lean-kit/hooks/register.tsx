import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { AgentContext, UltraMode, UsageSnapshot } from '../types'
import {
  contextAdvisory,
  contextCeiling,
  handoverContext,
  handoverNote,
  changedFiles,
  KEEP_LIST,
  KEEP_MARK,
  threadHandoverContext,
  LEAD_RULES,
  LEAN_RULES,
  PROGRESS_RULES,
  PROJECTS_LEAD_RULES,
  PROJECTS_ULTRA_RULES,
  readyAfterPush,
  startNow,
  ultraConfirm,
  ultraRelay,
  ULTRA_OFF,
  ULTRA_REMINDER,
  ULTRA_RULES,
  waitCap,
  wideAgent,
  writeFence,
} from './rules'

// Session state lives in $.state: it survives a hot reload of this module, and a new session starts
// from these initial values. A reload fires session.start again, so session.start resets nothing:
// compaction and session.end are what make the next prompt carry the rules again.
const mode = atom({ plugin: 'lean-kit', key: 'mode' } as const, null as UltraMode | null)
const needsFullRules = atom({ plugin: 'lean-kit', key: 'needsFullRules' } as const, true)
const needsLeadRules = atom({ plugin: 'lean-kit', key: 'needsLeadRules' } as const, true)
const needsProgressRules = atom({ plugin: 'lean-kit', key: 'needsProgressRules' } as const, true)
const noteAt = atom({ plugin: 'lean-kit', key: 'noteAt' } as const, null as number | null)
// The size owed to the model on the next prompt (it cannot see its own context size). A local session also
// shows it to the person as the note under an answer; a Project thread shows no note.
const sizeDue = atom({ plugin: 'lean-kit', key: 'sizeDue' } as const, null as string | null)
// Set by the session's first prompt or command: a Project thread whose very first input is /lean-kit:ultra
// was opened by typing it in the project's main chat.
const prompted = atom({ plugin: 'lean-kit', key: 'prompted' } as const, false)
// The shared file sits on a network mount: read it once per turn (each prompt marks it unread again), not
// on every band render and rule check.
const sharedMode = atom({ plugin: 'lean-kit', key: 'sharedMode' } as const, 'unread' as UltraMode | null | 'unread')
const usage = atom({ plugin: 'lean-kit', key: 'usage' } as const, null as UsageSnapshot | null)
// The main loop's model request in flight (turn id and step index): its response's tool calls run under it.
const mainStep = atom({ plugin: 'lean-kit', key: 'mainStep' } as const, null as string | null)
// The main loop's step whose call of each all-tools agent type was refused, by type.
const wideRefused = atom({ plugin: 'lean-kit', key: 'wideRefused' } as const, {} as Record<string, string>)
// When the session's last `git push` ended, main loop and subagents alike; one in a background command, when it started.
const lastPush = atom({ plugin: 'lean-kit', key: 'lastPush' } as const, null as number | null)
// Each running subagent's context size from its last model response, and whether it got the advisory.
const agentContext = atom({ plugin: 'lean-kit', key: 'agentContext' } as const, {} as Record<string, AgentContext>)
// Each subagent's type by its id, a workflow's too: `$.agent.list` names no agent that a workflow started.
const agentTypes = atom({ plugin: 'lean-kit', key: 'agentTypes' } as const, {} as Record<string, string>)
// This session's barrier refusals, newest last: its barrier log, written whole on each refusal.
const barrierLines = atom({ plugin: 'lean-kit', key: 'barrierLines' } as const, [] as string[])

const COMMAND = 'ultra'
// Prompts a person typed: at the prompt, or through Remote Control.
const PERSON = new Set(['composer', 'bridge'])
// Agent types that load every tool (a missing type means the default, general-purpose).
const WIDE_AGENTS = new Set(['general-purpose', 'Explore', 'claude'])
const KEYWORD = /\blean-ultra\b/i

// Context size: the band turns amber and red at these fills; past HANDOVER_AT a turn's end suggests a
// handover, again only after the context grew by another NOTE_STEP.
const AMBER_AT = 150_000
const RED_AT = 250_000
const HANDOVER_AT = 200_000
const NOTE_STEP = 100_000

// Subagent barriers: a subagent grown by AGENT_ADVISORY_AT is told once to
// finish at its next commit, by AGENT_CEILING_AT only git and its result call run; no foreground command waits past
// WAIT_CAP_S, under the 5-minute prompt cache.
const AGENT_ADVISORY_AT = 150_000
const AGENT_CEILING_AT = 200_000
const WAIT_CAP_S = 270
// The timeout allowed: the cap plus a margin for start-up, as the call gives it in milliseconds.
const WAIT_CAP_MS = (WAIT_CAP_S + 20) * 1000
// A builder or fixer that has read START_BY past its first request and changed nothing is told once to start: one that
// reads on ends at the ceiling without a result.
const START_BY = 80_000
const STARTERS = new Set(['lean-kit:builder', 'lean-kit:fixer'])
const READ_TOOLS = new Set<string>(['Read', 'Grep', 'Glob', 'LSP'])
// The options before a subcommand, such as git's `-C <folder>`.
const OPTIONS = String.raw`(?:-\S+\s+(?:[^-\s]\S*\s+)?)*`
const GIT = String.raw`\bgit\s+${OPTIONS}`
const READS = new RegExp(String.raw`^\s*(?:cd\s[^;&|]+[;&]+\s*)?(?:(?:cat|sed\s+-n|head|tail|less|rg|grep|find|Get-Content|Get-ChildItem|Select-String)\b|${GIT}(?:show|grep|log|diff)\b)`, 'i')
// Shell commands that change a file. A target under /tmp, in a variable named like it or a .log file is no change of the item.
const SCRATCH = String.raw`["']?(?:/dev/|/tmp/|\$\{?\w*(?:TMP|TEMP)|[^\s;&|]*\.log\b)`
// Where a command begins: the words "mv" and "patch" in `rg mv src` or `git log --grep patch` run nothing.
const BEGINS = String.raw`(?:^|[\n;&|({]|\s-exec\s|\b(?:then|do|else|sudo|time|nohup|env|command|timeout\s+\S+)\s)[ \t]*(?:\w+=\S*\s+)*`
const EDITS = new RegExp([
  String.raw`${GIT}(?:commit|apply|am|mv|rm|cherry-pick|revert|stash\s+(?:pop|apply))\b`,
  String.raw`\bsed\s+(?:-\S+\s+)*-i|\bperl\s+(?:-\S+\s+)*-\w*i`,
  String.raw`(?<![-=<>\d&$])[1&]?>{1,2}(?![=&>])\|?\s*(?!${SCRATCH})\S`,
  String.raw`${BEGINS}(?:cp|mv|rm|tee|touch|patch|(?:Set|Add)-Content|Out-File|(?:Copy|Move|Rename|Remove|New)-Item)\s+(?![^\n;&|]*(?<=\s)${SCRATCH}[^\s;&|]*\s*(?:$|[\n;&|)]))\S`,
  String.raw`\bxargs\s+(?:-\S+\s+(?:\d+\s+)?)*(?:cp|mv|rm|tee|touch)\b`,
].join('|'), 'i')
// A script given on the command line or as a heredoc that writes a file; `sys.stdout.write` writes none.
const SCRIPT_EDITS = /(?:^|[\n;&|(])[ \t]*(?:\w+=\S*\s+)*(?:python3?|node|ruby|perl)\s[^]*(?:\bopen\([^)]*,\s*(?:mode=)?['"][rbt]*[wax+]|(?<!stdout|stderr)\.write(?:_text|_bytes)?\(|\b(?:write|append)File|\bos\.(?:rename|replace|remove)\(|\bshutil\.)/
/** Whether `command` changes a file or commits. A folder that it made with `mktemp` or that it names under /tmp is scratch. */
export const editsFiles = (command: string) => {
  const temp = [...command.matchAll(/\b(\w+)=["']?(?:(?:\$\(|`)mktemp\b|\/tmp\/)/g)].map(m => m[1])
  const runs = temp.length ? bare(command).replace(new RegExp(String.raw`\$(?:(?:${temp.join('|')})\b|\{(?:${temp.join('|')})\})`, 'g'), '/tmp/x') : bare(command)
  return EDITS.test(runs) || SCRIPT_EDITS.test(command)
}
// A PR marked ready this soon after a push runs only the push's draft checks.
const READY_WAIT_S = 60
const PUSHES = new RegExp(String.raw`${GIT}push\b(?![^\n;&|]*\s(?:--dry-run|-n)\b)`)
const MARKS_READY = new RegExp(String.raw`\bgh\s+(?:${OPTIONS}pr\s+${OPTIONS}ready\b(?![^\n;&|]*--undo)|api\b[^\n;&|]*\bccr/ready_for_review\b)`)
/** The calls that hand a subagent's result back: never refused, or the finished work is lost. */
const RESULT_TOOLS = new Set<string>(['StructuredOutput', 'SubagentHandback'])
/** Both take `command`, `timeout` and `run_in_background` (code.claude.com/docs/en/tools-reference, 2026-12-28). */
type ShellInput = { tool: string; command: string; timeout?: number; run_in_background?: boolean }
const shellInput = (e: { tool: string }) => (e.tool === 'Bash' || e.tool === 'PowerShell' ? (e as ShellInput) : undefined)
const FILE_TOOLS = new Set(['Write', 'Edit', 'NotebookEdit'])
/** The path a FILE_TOOLS call writes, from its input. */
function filePath(input: unknown): unknown {
  const args = input as { file_path?: unknown; notebook_path?: unknown } | null | undefined
  return args?.file_path ?? args?.notebook_path
}
const WORKTREE = /^(.*)\/\.claude\/worktrees\/[^/]+/

const kilo = (tokens: number) => `${Math.round(tokens / 1000)}k`

/**
 * On when switched on in this session; otherwise, in a Claude Project, as switched from its main chat;
 * otherwise the LEAN_ULTRA=1 default (env or a project's settings "env").
 */
async function isOn($: EngineInterface, how: SharedRead = 'cached'): Promise<boolean> {
  const set = await read($, mode)
  if (set !== null) return set === 'on'
  const shared = await projectMode($, how)
  if (shared !== null) return shared === 'on'
  return (await $.env.get('LEAN_ULTRA')) === '1'
}

/**
 * A Claude Project's coordinator or thread: each runs in its own container. Nothing tells the two apart,
 * so the Project rules say what the coordinator itself does instead of asking the coordinator.
 */
async function isProjects($: EngineInterface): Promise<boolean> {
  return (await $.env.get('CLAUDE_CODE_PROJECTS_SESSION')) === '1'
}

/** The project-wide switch lives in the folder every session of a Project shares. */
const PROJECT_FILE = '/mnt/project-files/.lean-kit/ultra.json'

/**
 * How to get the shared mode: 'cached' reads the file once per turn; 'fresh' (a toggle, which runs outside
 * prompt.submit) reads it again; 'render' never writes state (drawing is pure), so it reads without caching.
 */
type SharedRead = 'cached' | 'fresh' | 'render'

/** The mode switched from a Project's main chat, or null outside a Project or when never switched there. */
async function projectMode($: EngineInterface, how: SharedRead = 'cached'): Promise<UltraMode | null> {
  if (!(await isProjects($))) return null
  if (how !== 'fresh') {
    const cached = await read($, sharedMode)
    if (cached !== 'unread') return cached
  }
  const shared = await readProjectMode($)
  // A failed read (the network mount) is not cached, so the next call tries again.
  if (shared === 'unreadable') return null
  // A fresh read is the newest; a cached one must not overwrite a value set while it was in flight.
  if (how !== 'render') await update($, sharedMode, v => (how === 'fresh' || v === 'unread' ? shared : v))
  return shared
}

async function readProjectMode($: EngineInterface): Promise<UltraMode | null | 'unreadable'> {
  let text: string
  try {
    text = await $.fs.read(PROJECT_FILE)
  } catch (err) {
    return isMissing(err) ? null : 'unreadable'
  }
  try {
    const { mode: shared } = JSON.parse(text) as { mode?: unknown }
    return shared === 'on' || shared === 'off' ? shared : null
  } catch {
    return null
  }
}

function isMissing(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null | undefined
  return e?.code === 'ENOENT' || (typeof e?.message === 'string' && e.message.includes('ENOENT'))
}

// At most this many changed files go into a compaction's KEEP_LIST, each cut to KEEP_PATH characters.
const KEEP_FILES = 30
const KEEP_PATH = 300

/** The files the conversation wrote or edited, each once, the last KEEP_FILES of them. */
function changedPaths(messages: readonly { toolUses?: readonly { tool: string; input: unknown }[] }[]): string[] {
  const paths = new Set<string>()
  for (const m of messages) {
    for (const use of m.toolUses ?? []) {
      if (!FILE_TOOLS.has(use.tool)) continue
      const raw = filePath(use.input)
      // A path is model input: no control character may add a line to the instructions.
      const path = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, KEEP_PATH) : ''
      if (path === '') continue
      paths.delete(path)
      paths.add(path)
    }
  }
  return [...paths].slice(-KEEP_FILES)
}

/** The full lean-ultra rules, with the Project variant's lower fan-out cap in a Project. */
async function ultraRules($: EngineInterface): Promise<string> {
  return (await isProjects($)) ? PROJECTS_ULTRA_RULES : ULTRA_RULES
}

/**
 * A cloud session (Claude Code on the web): no Desktop sub-sessions there, so no ultra text and, outside a
 * Project, no handover note (a Project thread hands over through the coordinator).
 */
async function isRemote($: EngineInterface): Promise<boolean> {
  return (await $.env.get('CLAUDE_CODE_REMOTE')) === 'true'
}

/** A barrier's name in the barrier log, which /lean-kit:audit reads for barriers that never fire. */
export type Barrier = 'wide-agent' | 'context-ceiling' | 'wait-cap' | 'write-fence' | 'start-now' | 'ready-push'
export const PROJECT_BARRIERS = '/mnt/project-files/.lean-kit/barriers'
// The longest a refusal waits for its log line; a slow or hung write on the network mount keeps the deny on time.
const LOG_WAIT_MS = 2_000
// The most lines one session's log keeps (the newest).
const LOG_LINES = 500

/**
 * The folder of barrier logs, beside the corrections log: the Project's shared folder, else ~/.claude/lean-kit
 * (USERPROFILE first, as Node's homedir on Windows). None in another cloud session: its container is discarded.
 */
async function barrierFolder($: EngineInterface): Promise<string | undefined> {
  if (await isProjects($)) return PROJECT_BARRIERS
  if (await isRemote($)) return undefined
  const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))
  return home ? `${home.replace(/[\\/]+$/, '')}/.claude/lean-kit/barriers` : undefined
}

/**
 * Logs `<ISO time> | <barrier> | <tool> | <main or agent type>` and returns the deny. Each session writes its own
 * file, `<folder>/<session id>.log`, whole from $.state: no read, and no other session's write to lose. The deny
 * waits at most LOG_WAIT_MS; a failed or late write is ignored and never changes it.
 */
async function logged($: EngineInterface, barrier: Barrier, tool: string, agentId: string | undefined, deny: string) {
  // The log is evidence for the audit, never a reason to change the refusal: each failure is dropped here.
  const quiet = () => undefined
  await Promise.race([appendBarrier($, barrier, tool, agentId).catch(quiet), $.clock.sleep(LOG_WAIT_MS).catch(quiet)])
  return { deny }
}

/** The type of the subagent `id`; `agent` when its start was not seen. */
async function agentType($: EngineInterface, id: string): Promise<string> {
  return (await read($, agentTypes))[id] || 'agent'
}

async function appendBarrier($: EngineInterface, barrier: Barrier, tool: string, agentId: string | undefined): Promise<void> {
  const folder = await barrierFolder($)
  if (!folder) return
  const who = agentId === undefined ? 'main' : await agentType($, agentId)
  const line = `${new Date(await $.clock.now()).toISOString()} | ${barrier} | ${tool} | ${who}`
  let all: string[] = []
  await update($, barrierLines, lines => (all = [...lines, line].slice(-LOG_LINES)))
  await $.fs.write(`${folder}/${await $.session.id()}.log`, `${all.join('\n')}\n`)
}

async function setMode($: EngineInterface, next: UltraMode): Promise<void> {
  await update($, mode, () => next)
  await update($, needsFullRules, () => next === 'on')
}

/** The next prompt starts a conversation the model has not read the rules in. */
async function rulesDue($: EngineInterface): Promise<void> {
  await update($, needsFullRules, () => true)
  await update($, needsLeadRules, () => true)
  await update($, needsProgressRules, () => true)
  await update($, noteAt, () => null)
  await update($, sizeDue, () => null)
}

// The command is registered at session start, and again on the first prompt or turn end of a session
// that loaded the plugin after it started (an install or /reload-plugins mid-session). Registering again replaces it.
let commandRegistered = false
async function ensureCommand($: EngineInterface): Promise<void> {
  if (commandRegistered) return
  commandRegistered = true
  try {
    await $.command.register({
      name: COMMAND,
      description: 'lean-ultra mode: launch lean-kit workflows without asking where separate contexts pay',
      argumentHint: '[on|off]',
      immediate: true,
    })
  } catch {
    // Never let a failed registration cost the prompt its rules; try again on the next prompt.
    commandRegistered = false
  }
}

/**
 * /lean-kit:ultra and /ultra: run at once, no model turn; the rules reach the model as hidden context.
 * A cloud session (a Project thread, the web) may not show a command's output, so there the switch
 * also queues a turn in which the model confirms it through whatever reaches the person.
 * In a Project, the command typed in the main chat opens a thread that runs it as its first input: that
 * switches the whole project (every session reads the shared file), and the thread only relays the
 * confirmation to the main chat. Typed in a running thread, it switches that thread alone.
 */
async function switchMode($: EngineInterface, args: string): Promise<{ text: string; context: string[] }> {
  let projectWide = (await isProjects($)) && !(await read($, prompted))
  await update($, prompted, () => true)
  const arg = args.trim().toLowerCase()
  const current = projectWide ? (await projectMode($, 'fresh')) === 'on' : await isOn($, 'fresh')
  const turnOn = arg === 'on' ? true : arg === 'off' ? false : !current
  const next: UltraMode = turnOn ? 'on' : 'off'
  if (projectWide) {
    // An unwritable shared folder leaves the switch to this session rather than failing the command.
    projectWide = await $.fs.write(PROJECT_FILE, JSON.stringify({ mode: next })).then(() => true, () => false)
    if (projectWide) await update($, sharedMode, () => next)
  }
  if (!projectWide) await setMode($, next)
  if (turnOn) await update($, needsFullRules, () => false)
  const scope = projectWide ? 'this project (the main chat and every thread)' : 'this session'
  const off = projectWide ? '/lean-kit:ultra off in the main chat' : '/lean-kit:ultra off'
  const text = turnOn
    ? `lean-ultra is ON for ${scope}: workflows launch without asking where separate contexts pay; single items, lookups and debugging stay in this session. Switch off with ${off}.`
    : `lean-ultra is OFF for ${scope}: no workflow unless ultracode is on or you ask for one. Switch on with /lean-kit:ultra on.`
  // Submitted from a timer: a command.run hook may not submit while it holds the turn.
  const confirm = projectWide ? ultraRelay(text) : ultraConfirm(text)
  if (await isRemote($)) $.clock.after(0, () => void $.prompt.submit({ text: confirm }))
  return { text, context: [turnOn ? await ultraRules($) : ULTRA_OFF] }
}

/** What a person's prompt carries for lean-ultra: the full rules once, a reminder after, the keyword's one-off. */
async function ultraNote($: EngineInterface, text: string): Promise<string | undefined> {
  if (await isOn($)) {
    const full = await read($, needsFullRules)
    if (full) await update($, needsFullRules, () => false)
    return full ? await ultraRules($) : ULTRA_REMINDER
  }
  if (KEYWORD.test(text)) return `${await ultraRules($)}\n\n(Applies to this prompt only.)`
  return undefined
}

/**
 * The handover note at a main-loop turn's end: past HANDOVER_AT, at most once per NOTE_STEP of growth.
 * A Project thread shows nothing beneath its answer (only its tool calls reach the person), so there the
 * next prompt alone carries the size.
 */
async function sizeNote($: EngineInterface): Promise<string | undefined> {
  const projects = await isProjects($)
  if (!projects && (await isRemote($))) return undefined
  const tokens = (await $.session.usage()).context.tokens
  if (tokens === undefined || tokens < HANDOVER_AT) return undefined
  const last = await read($, noteAt)
  if (last !== null && tokens < last + NOTE_STEP) return undefined
  await update($, noteAt, () => tokens)
  await update($, sizeDue, () => kilo(tokens))
  return projects ? undefined : handoverNote(kilo(tokens))
}

/** The size line a prompt owes the model after a handover note, taken once. */
async function sizeLine($: EngineInterface, projects: boolean): Promise<string | undefined> {
  const size = await read($, sizeDue)
  if (size === null) return undefined
  await update($, sizeDue, () => null)
  return projects ? threadHandoverContext(size) : handoverContext(size)
}

/**
 * The size a subagent's limits apply to: its context, or for a fork (a first request already past the
 * advisory size, which no fresh subagent starts at) its growth since then.
 */
const judged = (c: AgentContext) => (c.first >= AGENT_ADVISORY_AT ? c.tokens - c.first : c.tokens)

type ShellCall = { tool: string; command: string; agentId?: string }

// A shell in front of the text it runs: `bash -lc '...'`, `eval "..."`, `pwsh -Command '...'`, `bash <<'EOF'`.
const SHELL = String.raw`(?<![\w.-])(?:(?:ba|z|da)?sh|pwsh|powershell)(?:\.exe)?\s+${OPTIONS}`
const RUNS_QUOTE = new RegExp(String.raw`(?:${SHELL}-\w*c(?:ommand)?|\beval)\s+\$?$`, 'i')
const RUNS_HEREDOC = new RegExp(String.raw`${SHELL}(?:-s?\s*)?$`, 'i')
const TO_SHELL = new RegExp(String.raw`^\s*\|\s*${SHELL}(?:-s?\s*)?(?=$|[;&|<>\n])`, 'i')

/**
 * `command` without the text it writes: heredocs, comments and quotes with a space or a shell sign (`;`, `|`, `>`) in them. A
 * single word in quotes, such as a path, stays, and so does what runs: a double-quoted `$(...)` and the text a shell gets.
 */
export const bare = (command: string): string => command
  .replace(/<<-?\s*(['"]?)([\w-]+)\1([^\n]*)\n((?:[^\n]*\n)*?)\s*\2(?=[\s)]|$)/g, (_, _q, _word, rest, body, at) =>
    RUNS_HEREDOC.test(command.slice(0, at)) || TO_SHELL.test(`${rest} `) ? `${rest}\n${body}` : rest)
  // From left to right, so that an apostrophe in a comment opens no quote and a "#" in a quote no comment.
  .replace(/(?<=^|[\s;&|(])#[^\n]*|'[^']*'|"(?:\\[^]|[^"\\])*"/g, (q, at, all) => {
    if (q.startsWith('#')) return ''
    const text = q.slice(1, -1)
    if (RUNS_QUOTE.test(all.slice(0, at)))
      return `\n${bare(q.startsWith('"') ? text.replace(/\\(["\\$`])/g, '$1') : all[at - 1] === '$' ? text.replace(/\\n/g, '\n') : text)}\n`
    return !/[\s;&|<>]/.test(q) || /^".*\$\(/s.test(q) ? text : "''"
  })

/** Whether `command` pushes, and whether it marks a PR ready. */
export function shipping(command: string): { pushes: boolean; ready: boolean } {
  const runs = bare(command)
  return { pushes: PUSHES.test(runs), ready: MARKS_READY.test(runs) }
}

// A push as the last command, alone or behind `&&`: then "fatal:" in the output is its own, or that of a command that stopped it.
const PUSH_LAST = new RegExp(String.raw`^(?:[^;&|\n]|&&)*?${GIT}push\b([^;&|<>\n]*)(?:2>&1\s*)?(?:\|[^;&|\n]*)?$`)
/**
 * Whether the one push of `command` sent nothing. False where it may have sent something: a second push, more than one
 * branch or tag (one can pass while another is rejected), or a command whose "fatal:" could stand for the push's.
 */
const nothingPushed = (command: string, output = '') => {
  const runs = bare(command).replace(/\$\(cat\s*\)/g, '').trim()
  const args = PUSH_LAST.exec(runs)?.[1]
  return args !== undefined && runs.match(new RegExp(PUSHES, 'g'))?.length === 1 &&
    args.trim().split(/\s+/).filter(a => !a.startsWith('-')).length <= 2 && !/\s--(?:all|branches|tags|mirror|follow-tags)\b|\*|\s:\s/.test(`${args} `) &&
    !/^(?!\s*!).* -> /m.test(output) && /^\s*! \[(?:remote )?rejected\]|^error: failed to push|^fatal: |^Everything up-to-date/m.test(output)
}

/** Refuses a ready mark in the command of a push, or within READY_WAIT_S of the session's last one; notes a push. */
async function readyAfter<R extends { deny?: string; text?: string }>($: EngineInterface, e: ShellCall, run: () => Promise<R>) {
  const { pushes, ready } = shipping(e.command)
  if (ready) {
    const last = await read($, lastPush)
    const left = last === null ? 0 : Math.ceil(READY_WAIT_S - ((await $.clock.now()) - last) / 1000)
    if (pushes || left > 0) return logged($, 'ready-push', e.tool, e.agentId, readyAfterPush(pushes ? READY_WAIT_S : left))
  }
  const r = await run()
  if (pushes && r.deny === undefined && !nothingPushed(e.command, r.text)) {
    const now = await $.clock.now()
    await update($, lastPush, () => now)
  }
  return r
}

/** True when every statement of `command` runs git: what a subagent past the ceiling needs to commit. */
export function gitOnly(command: string, tool = 'Bash'): boolean {
  const text = tool === 'PowerShell' ? fromPowerShell(command) : command.replace(/\r\n/g, '\n')
  const statements = text === undefined ? undefined : gitWords(text)
  return statements !== undefined && statements.every(s => s.length === 0 || gitStatement(s))
}

// Subcommands that run no program of the caller's choosing, and the options that would make one run.
const GIT_SAFE = new Set(['add', 'commit', 'status', 'diff', 'log', 'show', 'push', 'fetch', 'pull', 'stash',
  'restore', 'rm', 'mv', 'switch', 'checkout', 'branch', 'tag', 'reset', 'rev-parse'])
// Git takes any unambiguous prefix of a long option, so a word that starts one of these is refused too.
const GIT_RUNS_LONG = ['config-env', 'exec-path', 'exec', 'upload-pack', 'receive-pack', 'ext-diff', 'textconv', 'output']
const runsProgram = (w: string) => {
  if (w === '-c' || w === '-x') return true
  const name = /^--([^=]+)/.exec(w)?.[1]
  return name !== undefined && GIT_RUNS_LONG.some(o => o.startsWith(name))
}

const POWERSHELL_STRING = /@'\n([^]*?)\n'@|@"\n([^]*?)\n"@|'((?:[^']|'')*)'|"((?:[^"]|"")*)"/g

/**
 * A PowerShell command as bash text with the same statements and words, for `gitWords`; undefined where PowerShell (tested
 * on 7.5.5) reads what bash does not: a variable, `--%`, a lone carriage return, a curly quote (it closes a string), or text
 * right behind a string, a comma or a bracket (an argument of its own). Windows PowerShell 5.1 splits an argument at a `"`
 * in it, so each part counts, and takes a `\` in front of a closing quote for an escape.
 */
function fromPowerShell(command: string): string | undefined {
  if (/\r(?!\n)|--%|[\u2018-\u201e]|\0|\\["']/.test(command)) return undefined
  let same = true
  const text = command.replace(/\r\n/g, '\n').replace(/\\/g, '/').replace(POWERSHELL_STRING, (_, raw, here, single, double) => {
    const body: string = raw ?? here ?? single ?? double
    if (/[$`]/.test(here ?? double ?? '') || (body.includes('"') && body.split(/[\s"]+/).some(runsProgram))) same = false
    return `'${body.replace(/'/g, '')}'\0`
  })
  const outside = text.replace(/'[^']*'\0/g, '\0')
  return same && !/\0[^\s;|&]|[[\],\u0085]/.test(outside) ? text.replace(/\0/g, '') : undefined
}

function gitStatement(words: string[]): boolean {
  // `| head -5` or `| tail -n 5` after git only trims its output.
  if ((words[0] === 'head' || words[0] === 'tail') && words.slice(1).every(w => /^(-n|-?n?\d+)$/.test(w))) return true
  if (words[0] !== 'git') return false
  let i = 1
  while (words[i] === '-C' || words[i] === '--no-pager') i += words[i] === '-C' ? 2 : 1
  return GIT_SAFE.has(words[i] ?? '') && !words.some(runsProgram)
}

/**
 * The statements of `command` as word lists, read left to right as bash quotes them; undefined when the
 * command expands anything (`$(`, backticks, unquoted `$`, `!`, braces), redirects other than `2>&1` and
 * `>/dev/null`, or runs in the background. A quoted heredoc in `"$(cat <<'EOF' ... EOF)"` is literal text.
 * `"$name"` counts as empty, so that text behind it cannot hide an option; `"$_"`, a word of the command before, is refused.
 */
function gitWords(command: string): string[][] | undefined {
  const statements: string[][] = [[]]
  let word: string | null = null
  const end = () => {
    if (word !== null) statements[statements.length - 1]!.push(word)
    word = null
  }
  let i = 0
  const c = command
  while (i < c.length) {
    const ch = c[i]!
    if (ch === "'") {
      const close = c.indexOf("'", i + 1)
      if (close < 0) return undefined
      word = (word ?? '') + c.slice(i + 1, close)
      i = close + 1
    } else if (ch === '"') {
      i++
      word ??= ''
      while (c[i] !== '"') {
        if (i >= c.length) return undefined
        const heredoc = /^\$\(cat <<'(\w+)'\n/.exec(c.slice(i))
        if (heredoc) {
          const body = c.slice(i + heredoc[0].length)
          const stop = body.split('\n').indexOf(heredoc[1]!)
          if (stop < 0) return undefined
          const lines = body.split('\n')
          const rest = lines.slice(stop + 1).join('\n')
          const close = /^\s*\)/.exec(rest)
          if (!close) return undefined
          word += lines.slice(0, stop).join('\n').replace(/\n+$/, '')
          i += heredoc[0].length + lines.slice(0, stop + 1).join('\n').length + 1 + close[0].length
          continue
        }
        const name = /^\$(\w+|\{\w+\}|[@*#?$!-])/.exec(c.slice(i))
        if (c[i] === '`' || (c[i] === '$' && /[({]/.test(c[i + 1] ?? '') && !name) || /^\$\{?_\}?$/.test(name?.[0] ?? '')) return undefined
        if (name) {
          i += name[0].length
          continue
        }
        // In double quotes a backslash escapes only these characters, and joins the lines at a line break.
        const escaped = c[i] === '\\' && /[$`"\\\n]/.test(c[i + 1] ?? '')
        if (escaped) i++
        if (!(escaped && c[i] === '\n')) word += c[i]
        i++
      }
      i++
    } else if (/\s/.test(ch) && ch !== '\n') {
      end()
      i++
    } else if (/^(2>&1|>\s*\/dev\/null|2>\s*\/dev\/null)/.test(c.slice(i))) {
      end()
      i += /^(2>&1|>\s*\/dev\/null|2>\s*\/dev\/null)/.exec(c.slice(i))![0].length
    } else if (/^(&&|\|\||[;|\n])/.test(c.slice(i))) {
      end()
      statements.push([])
      i += /^(&&|\|\|)/.test(c.slice(i)) ? 2 : 1
    } else if ('&$`(){}<>!\\'.includes(ch) || (ch === '#' && word === null)) {
      return undefined
    } else {
      word = (word ?? '') + ch
      i++
    }
  }
  end()
  return statements
}

/** A path with `/` separators and no `.` or `..` segments; Windows drive paths in lower case. */
export function normalPath(path: string, cwd: string): string {
  let p = path.replace(/\\/g, '/')
  const c = cwd.replace(/\\/g, '/')
  if (!p.startsWith('/') && !/^[a-z]:\//i.test(p)) p = `${c}/${p}`
  const out: string[] = []
  for (const seg of p.split('/')) {
    if (seg === '.' || (seg === '' && out.length > 0)) continue
    if (seg === '..') out.length > 1 && out.pop()
    else out.push(seg)
  }
  const joined = out.join('/') || '/'
  return /^[a-z]:\//i.test(joined) ? joined.toLowerCase() : joined
}

/**
 * The checkout a worktree agent may not write to: for a cwd inside `<repo>/.claude/worktrees/<name>`,
 * a refusal when `path` is in `<repo>` but outside that worktree; undefined otherwise.
 */
export function fenced(path: string, cwd: string): string | undefined {
  const [tree, repo] = WORKTREE.exec(normalPath('.', cwd)) ?? []
  if (tree === undefined || repo === undefined) return undefined
  const p = normalPath(path, cwd)
  const inside = (dir: string) => p === dir || p.startsWith(`${dir}/`)
  return inside(repo) && !inside(tree) ? writeFence(path, tree) : undefined
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await ensureCommand($)
    return next(e)
  })

  // The rules for every agent ride along with each conversation's first message, like CLAUDE.md.
  on('prompt.context', async ($, e, next) => {
    const r = await next(e)
    return { ...r, blocks: [...r.blocks, { name: 'leanKit', text: LEAN_RULES }] }
  })

  // /lean-kit:ultra [on|off] (the plugin's skill, so it is listed with the others) and /ultra (registered here).
  on('command.run', { command: 'ultra' }, ($, e) => switchMode($, e.args))
  on('command.run', { command: 'lean-kit:ultra' }, ($, e) => switchMode($, e.args))

  // Only the main conversation raises prompt.submit. Its first prompt after start, compaction or /clear
  // carries the lead rules, whoever sent it: in a Project the Project variant, a relay included (most of a
  // thread's input is relayed); elsewhere the Desktop rules, never with a relay.
  // lean-ultra text goes only with a person's prompt, and in a cloud session only in a Project, where every
  // message reaches the session relayed (a person switched it on there, so their relayed prompts carry it).
  on('prompt.submit', async ($, e, next) => {
    await ensureCommand($)
    await update($, prompted, () => true)
    await update($, sharedMode, () => 'unread')
    const from = e.origin?.kind
    const projects = await isProjects($)
    const notes: string[] = []
    if ((projects || from !== 'projects-relay') && (await read($, needsLeadRules))) {
      notes.push(projects ? PROJECTS_LEAD_RULES : LEAD_RULES)
      await update($, needsLeadRules, () => false)
    }
    // The status checklist rule, once per conversation in a cloud session, relays included.
    if ((projects || (await isRemote($))) && (await read($, needsProgressRules))) {
      notes.push(PROGRESS_RULES)
      await update($, needsProgressRules, () => false)
    }
    // A relayed prompt carries the size only in a Project, where relays are how a thread gets its work.
    // The plugin's own prompt (the ultra confirmation, "do nothing else") leaves it for the next one.
    const carries = from !== 'plugin' && (projects || from !== 'projects-relay')
    const size = carries ? await sizeLine($, projects) : undefined
    if (size) notes.push(size)
    if (from === 'projects-relay') {
      const ultra = projects ? await ultraNote($, e.text) : undefined
      if (ultra) notes.push(ultra)
      return notes.length ? next({ ...e, context: [...(e.context ?? []), ...notes] }) : next(e)
    }
    if ((from === undefined || PERSON.has(from) || (projects && from !== 'plugin')) && (projects || !(await isRemote($)))) {
      const ultra = await ultraNote($, e.text)
      if (ultra) notes.push(ultra)
    }
    return notes.length ? next({ ...e, context: [...(e.context ?? []), ...notes] }) : next(e)
  })

  // Compaction summarizes the rules away: give them in full again on the next prompt. A `precompute`
  // installs nothing and a skipped compaction keeps the conversation, so neither counts.
  // The main loop's summary also gets KEEP_LIST, on every trigger (a precomputed summary must keep it too).
  // Idea from bcanozgur/cc-side-context v0.10.1 (MIT), hooks/register.tsx session.compact; no code copied.
  on('session.compact', async ($, e, next) => {
    let sent = e
    try {
      if (!e.agentId && e.messages.length > 0 && !(e.instructions ?? '').includes(KEEP_MARK)) {
        const files = changedPaths(e.messages)
        const keep = files.length ? `${KEEP_LIST}\n${changedFiles(files)}` : KEEP_LIST
        sent = { ...e, instructions: [e.instructions, keep].filter(Boolean).join('\n\n') }
      }
    } catch {
      sent = e
    }
    const r = await next(sent)
    if (!e.agentId && e.trigger !== 'precompute' && r.skip === undefined) await rulesDue($)
    return r
  })

  // A barrier for the AGENT_TYPES lead rule, in the main loop only (subagents never get that rule): the first
  // call of an all-tools type is refused with the lean-kit alternatives, with every call of that type in the
  // same message; a later call of it goes through, as a choice made on purpose. Another plugin's call passes.
  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    const type = e.subagent_type || 'general-purpose'
    if (e.agentId !== undefined || next.origin.plugin !== 'engine' || !WIDE_AGENTS.has(type)) return next(e)
    const step = await read($, mainStep)
    let refuse = false
    await update($, wideRefused, refused => {
      const at = refused[type]
      refuse = at === undefined || (step !== null && at === step)
      return at === undefined ? { ...refused, [type]: step ?? '' } : refused
    })
    return refuse ? logged($, 'wide-agent', e.tool, undefined, wideAgent(type)) : next(e)
  })

  // A ready mark in the command of a push, or right after it, is refused in every session: the draft run the push
  // starts cancels the ready run.
  on('tool.call', { tool: 'Bash' }, ($, e, next) => readyAfter($, e, () => next(e)))
  on('tool.call', { tool: 'PowerShell' }, ($, e, next) => readyAfter($, e, () => next(e)))

  on('classic.SubagentStart', async ($, e, next) => {
    await update($, agentTypes, all => ({ ...all, [e.agent_id]: e.agent_type }))
    return next(e)
  })

  // Subagent barriers: the context ceiling, the foreground wait cap and the worktree write fence. The main
  // loop has its own handover note; a subagent cannot see its context size, so this tells it.
  on('tool.call', async ($, e, next) => {
    const id = e.agentId
    if (id === undefined) return next(e)
    const shell = shellInput(e)
    const ctx = (await read($, agentContext))[id]
    const grown = ctx ? judged(ctx) : 0
    if (ctx && grown >= AGENT_CEILING_AT && !RESULT_TOOLS.has(e.tool) && !(shell && gitOnly(shell.command, shell.tool))) {
      return logged($, 'context-ceiling', e.tool, id, contextCeiling(kilo(ctx.tokens)))
    }
    if (shell && !shell.run_in_background && (shell.timeout ?? 0) > WAIT_CAP_MS) return logged($, 'wait-cap', e.tool, id, waitCap(WAIT_CAP_S))
    if (FILE_TOOLS.has(e.tool)) {
      const path = filePath(e)
      const refusal = typeof path === 'string' ? fenced(path, await $.session.cwd()) : undefined
      if (refusal) return logged($, 'write-fence', e.tool, id, refusal)
    }
    if (ctx && !ctx.started) {
      const starts = FILE_TOOLS.has(e.tool) || (shell !== undefined && editsFiles(shell.command))
      const reads = READ_TOOLS.has(e.tool) || (shell !== undefined && READS.test(shell.command))
      const late = !starts && reads && ctx.tokens - ctx.first >= START_BY && STARTERS.has(await agentType($, id))
      // As with the advisory below, only the attempt that was written decides: one of a step's parallel reads is refused.
      let first = false
      if (starts || late) {
        await update($, agentContext, all => {
          const c = all[id]
          first = c !== undefined && !c.started
          return first ? { ...all, [id]: { ...c!, started: true } } : all
        })
      }
      if (late && first) return logged($, 'start-now', e.tool, id, startNow(kilo(ctx.tokens)))
    }
    // Marked before the call runs, so the other calls of the same step do not repeat it.
    let due = false
    // update re-runs this on a version miss: only the attempt that was written decides.
    await update($, agentContext, all => {
      due = false
      const c = all[id]
      if (!c || c.told || judged(c) < AGENT_ADVISORY_AT) return all
      due = true
      return { ...all, [id]: { ...c, told: true } }
    })
    const r = await next(e)
    if (!due || !ctx) return r
    if (r.deny !== undefined) {
      await update($, agentContext, all => (all[id] ? { ...all, [id]: { ...all[id], told: false } } : all))
      return r
    }
    return { ...r, context: [...(r.context ?? []), contextAdvisory(kilo(ctx.tokens))] }
  })

  // The barrier's message boundary: a fan-out shares one step, a retry comes in a later one. A subagent's
  // step records its context size: the prompt its request sent.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined && next.origin.plugin === 'engine') await update($, mainStep, () => `${e.turnId}:${e.index}`)
    const r = yield* next(e)
    const id = e.agentId
    if (id !== undefined && r.usage) {
      const u = r.usage
      const tokens = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
      await update($, agentContext, all => ({ ...all, [id]: { ...all[id], tokens, first: all[id]?.first ?? tokens, told: all[id]?.told ?? false } }))
    }
    return r
  })

  // /clear, a resume or an exit ends the conversation: the next one must carry the rules again.
  on('session.end', async ($, e, next) => {
    await rulesDue($)
    return next(e)
  })

  // A large main conversation: suggest the handover beneath the answer, before the idle gap that
  // would make its next prompt a cache miss.
  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    await ensureCommand($)
    if (e.agentId !== undefined || e.reason !== 'answer') return r
    const note = await sizeNote($)
    return note ? { ...r, text: note } : r
  })

  // The engine pushes its usage figures after each turn and whenever a rate-limit window moves a whole
  // point, mid-turn included, so the band no longer waits for the turn to end.
  on('session.measure', async ($, e, next) => {
    const pct = (kind: string) => e.rateLimits.find(r => r.kind === kind)?.percentUsed
    await update($, usage, () => ({
      fiveHour: pct('five_hour'),
      sevenDay: pct('seven_day'),
      context: e.context.percent,
      contextTokens: e.context.tokens,
    }))
    // Caches the shared mode for the band when this turn's read has not happened or failed (renders cannot write).
    await projectMode($)
    return next(e)
  })

  // The band above the prompt: mode, plan limits and context size, with a toggle.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const ultra = await isOn($, 'render')
    const u = await read($, usage)
    const limits = [
      u?.fiveHour !== undefined ? `5h ${u.fiveHour}%` : undefined,
      u?.sevenDay !== undefined ? `7d ${u.sevenDay}%` : undefined,
    ].filter(Boolean)
    const tokens = u?.contextTokens
    const ctx =
      tokens !== undefined ? `ctx ${kilo(tokens)}` : u?.context !== undefined ? `ctx ${Math.round(u.context)}%` : undefined
    const ctxColor = tokens === undefined ? undefined : tokens >= RED_AT ? 'error' : tokens >= AMBER_AT ? 'warning' : undefined
    return (
      <Box>
        <Button
          key="lean-ultra"
          plain
          label={ultra ? 'lean-ultra ON' : 'lean-ultra off'}
          onPress={async () => setMode($, (await isOn($, 'fresh')) ? 'off' : 'on')}
        />
        <Text dimColor>{limits.length ? `  ${limits.join(' · ')}` : ''}</Text>
        {ctx !== undefined ? (
          <Text color={ctxColor} dimColor={ctxColor === undefined}>
            {`${limits.length ? ' · ' : '  '}${ctx}`}
          </Text>
        ) : null}
      </Box>
    )
  })
}
