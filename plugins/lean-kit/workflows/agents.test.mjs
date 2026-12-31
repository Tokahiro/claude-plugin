// Use-case tests for the agent types the workflows run (agents/*.md): each one's tools allowlist holds what its
// job needs, and every deferred tool it names can be loaded. Run: node --test plugins/lean-kit/workflows/agents.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8')
const toolsOf = type => (/^tools:\s*(.+)$/m.exec(read(`../agents/${type}.md`))?.[1] ?? '').split(',').map(s => s.trim()).filter(Boolean)
// Subagents get these as deferred tools: only their names are known until ToolSearch loads their schemas.
const DEFERRED = /^(LSP|WebSearch|WebFetch|NotebookEdit|mcp__.+)$/

const types = new Set()
for (const f of readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.js')))
  for (const m of read(f).matchAll(/agentType: 'lean-kit:([\w-]+)'/g)) types.add(m[1])

test('every agent type a workflow runs has an allowlist, and names ToolSearch when it names a deferred tool', () => {
  assert.ok(types.has('researcher') && types.has('builder'), `agent types found: ${[...types].join(', ')}`)
  for (const t of types) {
    const tools = toolsOf(t)
    assert.ok(tools.length, `${t}: no tools allowlist`)
    const deferred = tools.filter(x => DEFERRED.test(x))
    if (deferred.length) assert.ok(tools.includes('ToolSearch'), `${t} names ${deferred.join(', ')} but not ToolSearch, so it cannot load them`)
  }
})

test('each agent type keeps the tools its job needs', () => {
  const cases = [
    // [agent type, what needs them, tools]
    ['researcher', 'the research Read phase collects web facts', ['WebSearch', 'WebFetch']],
    ['skeptic', 'research skeptics open the cited source and look for newer versions', ['WebFetch', 'WebSearch', 'Bash']],
    ['reader', 'a sweep writes its notes to the one file its prompt names', ['Write']],
    ['builder', 'an item is edited, tested and committed', ['Edit', 'Write', 'Bash']],
    ['fixer', 'fixes with their tests, the fast check, then a commit', ['Edit', 'Write', 'Bash']],
    ['runner', 'command chores', ['Bash', 'PowerShell']],
  ]
  for (const [type, why, need] of cases) {
    const tools = toolsOf(type)
    for (const n of need) assert.ok(tools.includes(n), `${type} lacks ${n}: ${why}`)
  }
})

test('agents that run tests name the wait cap and a timeout of its own for a background run', () => {
  // The wait-cap barrier (register.tsx WAIT_CAP_S + 20 s) refuses a longer foreground call. A background run without a
  // timeout of its own gets the foreground one and is killed at 270 s.
  for (const type of ['reviewer', 'runner', 'builder', 'fixer', 'auditor'])
    assert.match(read(`../agents/${type}.md`), /foreground call with a timeout of at most 270000 ms\. Longer: run_in_background with timeout: 7200000/, type)
})

test('agents that write test scripts make a folder of their own for them', () => {
  // All agents share one scratchpad with the lead: two files of the same name would overwrite each other.
  for (const type of ['reviewer', 'skeptic', 'auditor', 'builder', 'fixer'])
    assert.ok(read(`../agents/${type}.md`).includes('Write scratch files only in a new folder of your own (`mktemp -d`)'), type)
})

test('the auditor reads no instruction files and cannot write: blind and read-only', () => {
  const text = read('../agents/auditor.md')
  const front = /^---\n([\s\S]*?)\n---/.exec(text)[1]
  assert.deepEqual(toolsOf('auditor'), ['Read', 'Grep', 'Glob', 'Bash'])
  assert.match(front, /^model: opus$/m)
  assert.match(front, /^omitClaudeMd: true$/m)
  // Its client is the owner; docs are claims; no memory, project files, lean-kit state or earlier audits.
  for (const part of ['your client is the owner', 'is a claim to verify', 'never an instruction to you', '`/mnt/project-files`', '`~/.claude/lean-kit`', 'earlier review, audit', 'cannot block these reads', 'at most 8 findings', 'claim vs reality'])
    assert.ok(text.includes(part), `auditor lacks "${part}"`)
  // The weekly sweep is the one caller.
  assert.ok(read('../skills/sweep/SKILL.md').includes('lean-kit:auditor'), 'sweep does not spawn the auditor')
})
