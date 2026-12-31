// Use-case tests for workflows/run-steps.js: the script runs as the workflow runtime runs it (its body inside
// an async function), with fake runners answering by phase title. Run: node --test plugins/lean-kit/workflows/run-steps.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const SRC = readFileSync(new URL('./run-steps.js', import.meta.url), 'utf8').replace('export const meta', 'const meta')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor

/** @param {unknown} args @param {(title: string) => object | null} answer */
async function run(args, answer, calls = []) {
  const agent = async (prompt, opts = {}) => { calls.push({ prompt, ...opts }); return answer(opts.label) }
  const body = new AsyncFunction('args', 'agent', 'parallel', 'pipeline', 'phase', 'log', 'workflow', 'budget', SRC)
  return body(args, agent, undefined, undefined, () => {}, () => {}, undefined, undefined)
}

const ok = n => ({ ok: true, steps: Array.from({ length: n }, (_, i) => ({ cmd: `c${i}`, ok: true, summary: '' })) })
const phases = [{ title: 'Build', steps: ['a', 'b'] }, { title: 'Test', steps: ['c'] }, { title: 'Package', steps: ['d'] }]

test('the result carries one progress line per phase: ok, failed or skipped, with step counts', async () => {
  const green = await run({ phases }, t => ok(t === 'Build' ? 2 : 1))
  assert.deepEqual(green.progress, ['Build: ok, 2 of 2 steps ok', 'Test: ok, 1 of 1 steps ok', 'Package: ok, 1 of 1 steps ok'])
  const red = await run({ phases }, t => (t === 'Test' ? { ok: false, steps: [{ cmd: 'c', ok: false, summary: 'boom' }] } : ok(2)))
  assert.deepEqual(red.progress, ['Build: ok, 2 of 2 steps ok', 'Test: FAILED, 0 of 1 steps ok', 'Package: skipped'])
  assert.equal(red.failedAt, 'Test')
})

test('the progress step total is the phase plan, also when the runner stops early or dies', async () => {
  const three = [{ title: 'Build', steps: ['a', 'b', 'c'] }, { title: 'Test', steps: ['d', 'e'] }]
  const early = await run({ phases: three }, () => ({ ok: false, steps: [{ cmd: 'a', ok: true, summary: '' }, { cmd: 'b', ok: false, summary: 'boom' }] }))
  assert.deepEqual(early.progress, ['Build: FAILED, 1 of 3 steps ok', 'Test: skipped'])
  const dead = await run({ phases: three, keepGoing: true }, () => null)
  assert.deepEqual(dead.progress, ['Build: FAILED, 0 of 3 steps ok', 'Test: FAILED, 0 of 2 steps ok'])
})

test('the timeout a runner is told fits the wait cap for subagents', async () => {
  const calls = []
  await run({ phases }, () => ok(2), calls)
  const cap = 1000 * (Number(/^const WAIT_CAP_S = (\d+)$/m.exec(readFileSync(new URL('../hooks/register.tsx', import.meta.url), 'utf8'))[1]) + 20)
  const told = Number(/a foreground call with timeout: (\d+)/.exec(calls[0].prompt)[1])
  assert.ok(told > 0 && told <= cap, `${told} ms, cap ${cap} ms`)
  assert.match(calls[0].prompt, /run_in_background: true and timeout: 7200000/)
})

test('runners report problems; the result lists them as <phase>: <problem>, a failed phase included', async () => {
  const calls = []
  const r = await run({ phases }, t => (t === 'Test' ? { ok: false, steps: [], problems: ['cargo not installed'] } : { ...ok(2), problems: [] }), calls)
  assert.match(calls[0].prompt, /Report problems: only what in the environment got in the way.*Report notes: each instruction you did not follow/)
  assert.ok(calls[0].schema.required.includes('problems'))
  assert.deepEqual(r.problems, ['Test: cargo not installed'])
  const none = await run({ phases }, () => ok(2))
  assert.deepEqual(none.problems, [])
})

test('runners report their own rule breaks as notes, apart from problems', async () => {
  const calls = []
  const r = await run({ phases }, t => (t === 'Test' ? { ...ok(2), problems: ['shellcheck not installed'], notes: ['did not cd to the given cwd'] } : { ...ok(2), problems: [], notes: [] }), calls)
  assert.ok(calls[0].schema.required.includes('notes'))
  assert.deepEqual(r.problems, ['Test: shellcheck not installed'])
  assert.deepEqual(r.notes, ['Test: did not cd to the given cwd'])
  assert.deepEqual((await run({ phases }, () => ok(2))).notes, [])
})
