// Use-case tests for workflows/research.js: the script runs as the workflow runtime runs it (its body inside
// an async function), with fake agents answering by label. Run: node --test plugins/lean-kit/workflows/research.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const SRC = readFileSync(new URL('./research.js', import.meta.url), 'utf8').replace('export const meta', 'const meta')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor

const claim = (id, key, sources = ['a.md:1']) => ({ id, claim: `claim ${id}`, sources, excerpt: `excerpt ${id}`, key })

/**
 * @param {unknown} args the Workflow args
 * @param {{ claims: object[], vote: (id: string, k: number) => object | null }} fake
 *   vote answers skeptic k (0, 1, or 2 for the third) on claim id; null is a skeptic that returned nothing
 */
async function run(args, fake) {
  const calls = []
  const agent = async (prompt, opts = {}) => {
    calls.push({ prompt, ...opts })
    const label = opts.label || ''
    if (label.startsWith('read:')) return { notes: [{ topic: label.slice(5), claim: 'c', source: 's', evidence: 'e' }] }
    if (label === 'synthesize') return { summary: 'draft', claims: fake.claims }
    if (label.startsWith('verify:')) {
      const [, id, k] = label.split(':')
      return fake.vote(id, Number(k))
    }
    throw new Error(`unexpected agent ${label}`)
  }
  const parallel = thunks => Promise.all(thunks.map(t => t().catch(() => null)))
  const body = new AsyncFunction('args', 'agent', 'parallel', 'pipeline', 'phase', 'log', 'workflow', 'budget', SRC)
  const result = await body(args, agent, parallel, undefined, () => {}, () => {}, undefined, undefined)
  return { result, of: prefix => calls.filter(c => c.label.startsWith(prefix)) }
}

test('skeptic votes: a key claim escalates on a split or a missing vote, and a lone refutation never refutes', async () => {
  const up = { refuted: false, reason: 'the source says so' }, no = { refuted: true, reason: 'a newer version says otherwise' }
  const cases = [
    // [what, key claim?, votes of skeptics 0, 1, 2, skeptics asked, outcome]
    ['key: both uphold', true, [up, up], 2, 'confirmed'],
    ['key: both refute', true, [no, no], 2, 'refuted'],
    ['key: split, third upholds', true, [up, no, up], 3, 'confirmed'],
    ['key: split, third refutes', true, [up, no, no], 3, 'refuted'],
    ['key: split, third missing', true, [up, no, null], 3, 'disputed'],
    ['key: one missing, one refutes, third refutes', true, [null, no, no], 3, 'refuted'],
    ['key: one missing, one refutes, third upholds', true, [null, no, up], 3, 'disputed'],
    ['key: one missing, one refutes, third missing', true, [null, no, null], 3, 'disputed'],
    ['key: one missing, one upholds, third missing', true, [up, null, null], 3, 'confirmed'],
    ['key: no answers at all', true, [null, null, null], 3, 'unverified'],
    ['single source: split, no third', false, [up, no], 2, 'disputed'],
    ['single source: one missing, one refutes, no third', false, [no, null], 2, 'disputed'],
    ['single source: both refute', false, [no, no], 2, 'refuted'],
  ]
  for (const [what, key, votes, asked, outcome] of cases) {
    const { result, of } = await run({ question: 'q', topics: [{ key: 't', focus: 'f' }] }, {
      claims: [claim('c1', key)],
      vote: (id, k) => votes[k],
    })
    assert.equal(of('verify:').length, asked, what)
    const where = ['refuted', 'disputed', 'unverified'].filter(k => result[k].some(j => j.id === 'c1'))
    assert.deepEqual(where, outcome === 'confirmed' ? [] : [outcome], what)
    const judged = result.judged.find(j => j.id === 'c1')
    if (outcome === 'confirmed') assert.equal(judged && judged.confirmed, true, what)
  }
})

test('the result carries one progress line per phase, with counts', async () => {
  const { result } = await run({ question: 'q', topics: [{ key: 't1', focus: 'f' }, { key: 't2', focus: 'f' }] }, {
    claims: [claim('c1', true), claim('c2', false, ['a', 'b'])],
    vote: () => ({ refuted: false, reason: 'ok' }),
  })
  assert.deepEqual(result.progress, [
    'Clone: no repos',
    'Read: 2 topics on 2 reader(s), 2 notes',
    'Synthesize: 2 claims',
    'Verify: 1 of 2 claims checked, 0 refuted, 0 disputed',
  ])
})

test('the Verify progress line counts a claim no skeptic answered as unverified, not checked', async () => {
  const { result } = await run({ question: 'q', topics: [{ key: 't1', focus: 'f' }] }, {
    claims: [claim('c1', true), claim('c2', true)],
    vote: id => (id === 'c1' ? null : { refuted: false, reason: 'ok' }),
  })
  assert.equal(result.progress[3], 'Verify: 1 of 2 claims checked, 0 refuted, 0 disputed, 1 unverified (no skeptic answered)')
})

test('no Final agent runs: the caller writes the report from draft, judged and unchecked, to out when set', async () => {
  const claims = [claim('c1', false)]
  for (const out of [undefined, 'r.md']) {
    const { result, of } = await run({ question: 'q', topics: [{ key: 't', focus: 'f' }], out }, { claims, vote: () => ({ refuted: false, reason: 'r' }) })
    assert.equal(of('final').length, 0)
    assert.equal(typeof result.draft, 'string')
    assert.match(result.note, /^Write the final answer in Markdown from draft, judged and unchecked/)
    assert.equal(/Write it to r\.md\./.test(result.note), out === 'r.md')
  }
})
