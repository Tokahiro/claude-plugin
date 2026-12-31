// Use-case tests for workflows/review-verify.js: the script runs as the workflow runtime runs it (its body inside
// an async function), with fake agents answering by label. Run: node --test plugins/lean-kit/workflows/review-verify.test.mjs
// (`claude plugin test` loads only *.test.ts, which cannot read a workflow script.)
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const SRC = readFileSync(new URL('./review-verify.js', import.meta.url), 'utf8').replace('export const meta', 'const meta')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
const DIFF_PATH = 'C:/repo/.git/lean-kit/review.diff'
const BASE_SHA = 'b'.repeat(40)
const HEAD_SHA = 'a'.repeat(40)

/** n code files with `lines` added lines each. */
const code = (n, lines, ext = 'rs') => Array.from({ length: n }, (_, i) => ({ path: `src/f${i}.${ext}`, added: lines, removed: 0 }))
/** What the Size runner reports for these numstat files; bytes default to a rough size of their diff. No hunk index; a clean test scan. */
const size = (files, bytes = files.reduce((t, f) => t + 40 * (f.added + f.removed + 1), 0)) =>
  ({ mergeBase: BASE_SHA, head: HEAD_SHA, diffPath: DIFF_PATH, bytes, files, scan: ['count|0'] })
const finding = (file, line, severity, title = `${severity} at ${file}:${line}`) => ({ file, line, severity, title, evidence: `evidence for ${title}` })
const allUpheld = ids => ids.map(id => ({ id, refuted: false, reason: 'holds' }))

/**
 * @param {unknown} args the Workflow args
 * @param {{ size?: object, findings?: (lens: string) => object[] | null, vote?: (k: number, model: string, label: string) => object | null,
 *   minors?: (ids: string[], label: string) => object[] | null, majors?: (ids: string[], label: string) => object[] | null,
 *   fix?: object | null, confirm?: object | (() => object | null), slow?: boolean, leftOut?: number, doneWhen?: object[] }} fake
 *   findings returning null is a reviewer that returned nothing; minors and majors answer the batched skeptics
 *   (null: the batch returned nothing); slow makes each agent take a few milliseconds
 */
async function run(args, fake = {}) {
  const calls = [], logs = []
  let active = 0, maxActive = 0
  const answer = async (prompt, opts) => {
    const label = opts.label || ''
    if (label === 'size') return fake.size ?? size(code(1, 10))
    if (label.startsWith('review:')) {
      const found = (fake.findings || (() => []))(label.slice(7))
      return found && { findings: found, ...(fake.leftOut ? { leftOut: fake.leftOut } : {}), ...(fake.doneWhen ? { doneWhen: fake.doneWhen } : {}) }
    }
    if (label.startsWith('verify-minors:') || label.startsWith('verify-majors:')) {
      const ids = [...prompt.matchAll(/"id": "(m\d+)"/g)].map(m => m[1])
      const verdicts = ((label.startsWith('verify-minors:') ? fake.minors : fake.majors) || allUpheld)(ids, label)
      return verdicts && { verdicts }
    }
    if (label.startsWith('verify:')) {
      const [, , , k, model] = label.split(':')
      return (fake.vote || (() => ({ refuted: false, reason: 'holds' })))(Number(k), model, label)
    }
    if (label === 'fix' || label.startsWith('repair:')) return fake.fix === undefined ? { head: 'abc1234', summary: 'fixed' } : fake.fix
    if (label.startsWith('confirm:')) return typeof fake.confirm === 'function' ? fake.confirm() : fake.confirm ?? { ok: true, head: 'abc1234def5678' }
    throw new Error(`unexpected agent ${label}`)
  }
  const agent = async (prompt, opts = {}) => {
    calls.push({ prompt, ...opts })
    maxActive = Math.max(maxActive, ++active)
    try {
      if (fake.slow) await new Promise(resolve => setTimeout(resolve, 2))
      return await answer(prompt, opts)
    } finally { active-- }
  }
  const parallel = thunks => Promise.all(thunks.map(t => t().catch(() => null)))
  const body = new AsyncFunction('args', 'agent', 'parallel', 'pipeline', 'phase', 'log', 'workflow', 'budget', SRC)
  try {
    const result = await body(args, agent, parallel, undefined, () => {}, line => logs.push(line), undefined, undefined)
    return { result, calls, logs, maxActive, of: prefix => calls.filter(c => c.label.startsWith(prefix)) }
  } catch (err) {
    err.calls = calls // which agents ran before the run stopped
    throw err
  }
}

test('whenToUse keeps fix: true for a change the session did not write', () => {
  assert.match(SRC, /whenToUse: '[^']*fix: true[^']*only for a change this session did not write/)
})

test('bad args throw before any agent runs', async () => {
  const cases = [
    [undefined, /needs args/],
    [{}, /args\.cwd/],
    [{ cwd: '' }, /args\.cwd/],
    [{ cwd: '.', scopes: 'correctness' }, /non-empty array/],
    [{ cwd: '.', scopes: [] }, /non-empty array/],
    [{ cwd: '.', scopes: [{ key: 'x' }] }, /scopes\[0\]/],
    [{ cwd: '.', base: 3 }, /args\.base/],
    [{ cwd: '.', ask: ['x'] }, /args\.ask/],
    [{ cwd: '.', docs: 'plan/p.md' }, /args\.docs must be a non-empty array of paths/],
    [{ cwd: '.', docs: [''] }, /args\.docs/],
    [{ cwd: '.', repairRounds: -1 }, /repairRounds/],
    [['.'], /needs args/],
    // A misspelt key must not fall back to its default without a word.
    [{ cwd: '.', scope: [{ key: 'races', focus: 'r' }] }, /args it does not take: scope/],
    [{ cwd: '.', repairRound: 2, Fix: true }, /args it does not take: repairRound, Fix/],
    [{ cwd: '.', items: [{ id: 'a' }] }, /args\.items must be an array of \{id, task\}/],
    [{ cwd: '.', fix: 'true' }, /args\.fix must be true or false/],
    [{ cwd: '.', fix: true, confirm: 0 }, /args\.confirm must be true or false/],
  ]
  for (const [args, error] of cases) {
    const calls = []
    const body = new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', SRC)
    const err = await body(args, async (/** @type {string} */ p) => { calls.push(p) }, Promise.all.bind(Promise), () => {}, () => {}).then(() => null, e => e)
    assert.ok(err, `${JSON.stringify(args)}: the run must not start`)
    assert.match(err.message, error, JSON.stringify(args))
    assert.doesNotMatch(err.message, /unknown|not found/i, `${JSON.stringify(args)}: build-wave would take this for a missing workflow`)
    assert.equal(calls.length, 0, JSON.stringify(args))
  }
})

test('a string scope becomes {key: s, focus: s}', async () => {
  const { of } = await run({ cwd: '.', scopes: ['races', 'leaks'] }, { size: size(code(2, 100)) })
  const prompts = of('review:').map(c => c.prompt.split('\n\n').pop())
  assert.deepEqual(prompts.slice(0, 2), [
    'Review this change. Your lens: races: races. Report only findings within this lens and OWASP Top 10 holes.',
    'Review this change. Your lens: leaks: leaks. Report only findings within this lens and OWASP Top 10 holes.',
  ])
  assert.match(prompts[2], /^Review this change\. Your lens: design: code copied where an owner already exists/)
  assert.match(prompts[2], /against a recorded decision \(grep the repo's decision records, such as docs\/adr or a change log, for the changed paths and the subjects/)
})

test('the size gate picks the reviewers', async () => {
  const scopes = [{ key: 'style', focus: 's' }, { key: 'correctness', focus: 'c' }, { key: 'idle-cost', focus: 'i' }, { key: 'device', focus: 'd' }]
  const cases = [
    // [what, numstat files, tier, reviewers as model:lenses]
    ['docs only, any size', [...code(3, 300, 'md'), { path: 'notes.txt', added: 5, removed: 0 }], 'S', ['sonnet:style+correctness']],
    ['config is code: a 200-line CI workflow', [{ path: '.github/workflows/ci.yml', added: 200, removed: 0 }], 'M', ['opus:style', 'opus:correctness', 'opus:design']],
    ['config is code: 2,000 lines of json', [{ path: 'hooks/hooks.json', added: 1000, removed: 1000 }], 'L', ['opus:style', 'opus:correctness', 'opus:idle-cost', 'opus:device', 'opus:design']],
    ['docs and a manifest, 160 lines', [...code(1, 150, 'md'), { path: 'plugin.json', added: 10, removed: 0 }], 'M', ['opus:style', 'opus:correctness', 'opus:design']],
    ['code, 150 lines', code(1, 150), 'S', ['opus:correctness+design']],
    ['code, 151 lines', code(1, 151), 'M', ['opus:style', 'opus:correctness', 'opus:design']],
    ['code, 1501 lines', code(1, 1501), 'L', ['opus:style', 'opus:correctness', 'opus:idle-cost', 'opus:device', 'opus:design']],
    ['code, 26 files of 10 lines', code(26, 10), 'L', ['opus:style', 'opus:correctness', 'opus:idle-cost', 'opus:device', 'opus:design']],
    ['code and docs, 160 lines', [...code(1, 10), ...code(1, 150, 'md')], 'M', ['opus:style', 'opus:correctness', 'opus:design']],
  ]
  for (const [what, files, tier, reviewers] of cases) {
    const { result, of } = await run({ cwd: '.', scopes }, { size: size(files) })
    assert.equal(result.tier, tier, what)
    assert.deepEqual(of('review:').map(c => `${c.model}:${c.label.slice(7)}`), reviewers, what)
  }
})

test('every code tier keeps the design lens, from the default scopes when custom ones lack it', async () => {
  const cases = [
    // [what, numstat files, reviewers as model:lenses]
    ['S: folded into the correctness reviewer', code(1, 20), ['opus:correctness+design']],
    ['M: added to the first two', code(1, 200), ['opus:correctness', 'opus:robustness', 'opus:design']],
    ['L: every lens', code(1, 1501), ['opus:correctness', 'opus:robustness', 'opus:tests', 'opus:design']],
  ]
  for (const [what, files, reviewers] of cases) {
    const { of } = await run({ cwd: '.' }, { size: size(files) })
    assert.deepEqual(of('review:').map(c => `${c.model}:${c.label.slice(7)}`), reviewers, what)
  }
})

test('an empty diff runs no reviewer', async () => {
  const { result, calls } = await run({ cwd: '.' }, { size: size([], 0) })
  assert.equal(calls.length, 1)
  assert.deepEqual(result, {
    progress: ['Size: 0 files, +0 -0, tier S'], tier: 'S', stat: { files: 0, added: 0, removed: 0, docsOnly: false, tokens: 0, diffPath: DIFF_PATH },
    reviewedHead: HEAD_SHA, missingReviews: [], confirmed: [], unverified: [], rejected: [],
  })
})

test('a remote base or head is fetched before the diff; local refs are not', async () => {
  const fetchStep = /git fetch -q <remote>/
  const remote = await run({ cwd: '.', base: 'origin/main', head: 'upstream/topic' })
  const prompt = remote.of('size')[0].prompt
  assert.match(prompt, /0\. For each of origin, upstream that/)
  assert.match(prompt, fetchStep)
  assert.ok(prompt.indexOf('0. For each') < prompt.indexOf('1. git merge-base'))
  assert.doesNotMatch((await run({ cwd: '.' })).of('size')[0].prompt, fetchStep)
  // A failed or noisy fetch must not be the stop condition: the local refs still let the diff run.
  assert.match(prompt, /git fetch -q <remote> \|\| true/)
  assert.match(prompt, /best effort[^\n]*do not stop/)
  assert.match(prompt, /If a command in steps 1-6 fails/)
  // Fully qualified remote refs map to their remote; other refs/... refs name none.
  const cases = [
    [{ base: 'refs/remotes/origin/main' }, /0\. For each of origin that/],
    [{ base: 'refs/heads/main', head: 'refs/tags/v1' }, null],
  ]
  for (const [refs, want] of cases) {
    const p = (await run({ cwd: '.', ...refs })).of('size')[0].prompt
    if (want) assert.match(p, want, JSON.stringify(refs))
    else assert.doesNotMatch(p, fetchStep, JSON.stringify(refs))
  }
})

test('a Size stage that failed or disagrees with itself stops the run, never a clean result', async () => {
  const cases = [
    // [what, Size report, error]
    ['git failed (base missing)', { ...size([], 0), mergeBase: '', head: '', error: "fatal: Not a valid object name main" }, /could not measure/],
    ['no merge base reported', { ...size(code(1, 10)), mergeBase: '' }, /could not measure/],
    ['a short head', { ...size(code(1, 10)), head: 'abc1234' }, /could not measure/],
    ['no diff path', { ...size(code(1, 10)), diffPath: '' }, /could not measure/],
    ['no files, but a diff', size([], 5000), /numbers disagree/],
    ['files, but an empty diff', size(code(1, 10), 0), /numbers disagree/],
  ]
  for (const [what, report, error] of cases) {
    const err = await run({ cwd: '.' }, { size: report }).then(() => null, e => e)
    assert.ok(err, `${what}: the run must not return`)
    assert.match(err.message, error, what)
    assert.doesNotMatch(err.message, /unknown|not found/i, `${what}: build-wave would take this for a missing workflow`)
    assert.deepEqual(err.calls.map(c => c.label), ['size'], what)
  }
})

test('reviewers that return nothing: none at all stops the run, some are listed in missingReviews', async () => {
  // design is one of the two, so M runs no third reviewer.
  const scopes = [{ key: 'correctness', focus: 'c' }, { key: 'design', focus: 'd' }]
  const cases = [
    // [what, numstat files, lenses whose reviewer returns nothing, error or the missingReviews]
    ['S: the only reviewer', code(1, 20), ['correctness+design'], /no reviewer returned a report/],
    ['M: both reviewers', code(1, 200), ['correctness', 'design'], /no reviewer returned a report/],
    ['M: one of two', code(1, 200), ['design'], ['design']],
    ['M: all there', code(1, 200), [], []],
  ]
  for (const [what, files, silent, expected] of cases) {
    const go = run({ cwd: '.', scopes }, {
      size: size(files),
      findings: lens => (silent.includes(lens) ? null : [finding('src/f0.rs', 3, 'major')]),
    })
    if (expected instanceof RegExp) {
      const err = await go.then(() => null, e => e)
      assert.ok(err, `${what}: the run must not return`)
      assert.match(err.message, expected, what)
      assert.equal(err.calls.filter(c => c.label.startsWith('verify')).length, 0, what)
      continue
    }
    const { result } = await go
    assert.deepEqual(result.missingReviews, expected, what)
    assert.equal(result.confirmed.length, 1, `${what}: the reports that came back are still verified`)
  }
})

test('blocker/major votes in S and L: a split or a missing vote escalates to opus, missing votes count as upheld', async () => {
  const up = { refuted: false, reason: 'holds' }, no = { refuted: true, reason: 'guarded' }
  const L = code(1, 1600)
  const cases = [
    // [what, numstat, votes by index, skeptic models asked, outcome]
    ['L: both uphold', L, [up, up], ['sonnet', 'opus'], 'confirmed'],
    ['L: both refute', L, [no, no], ['sonnet', 'opus'], 'rejected'],
    ['L: split, third refutes', L, [no, up, no], ['sonnet', 'opus', 'opus'], 'rejected'],
    ['L: split, third upholds', L, [up, no, up], ['sonnet', 'opus', 'opus'], 'confirmed'],
    ['L: no answers at all', L, [null, null, null], ['sonnet', 'opus', 'opus'], 'confirmed'],
    ['L: one missing, two refute', L, [null, no, no], ['sonnet', 'opus', 'opus'], 'rejected'],
    ['L: one missing, one refutes, one upholds', L, [null, no, up], ['sonnet', 'opus', 'opus'], 'confirmed'],
    ['S code: one opus refutes', code(1, 20), [no], ['opus'], 'rejected'],
    ['S code: opus missing, then refutes (a tie upholds)', code(1, 20), [null, no], ['opus', 'opus'], 'confirmed'],
  ]
  for (const [what, files, votes, models, outcome] of cases) {
    const { result, of } = await run({ cwd: '.' }, {
      size: size(files),
      findings: lens => (lens.startsWith('correctness') ? [finding('src/f0.rs', 3, 'major')] : []),
      vote: k => votes[k],
    })
    assert.deepEqual(of('verify:').map(c => c.model), models, what)
    assert.equal(result[outcome].length, 1, what)
    assert.equal(result.confirmed.length + result.rejected.length + result.unverified.length, 1, what)
  }
})

test('blocker/major votes by file kind: prose gets one sonnet skeptic, configuration votes like code', async () => {
  const cases = [
    // [tier, lines of the finding's file, file of the finding, skeptics asked as label kind:model]
    ['L', 1600, 'README.md', ['verify:sonnet']],
    ['L', 1600, '.github/workflows/ci.yml', ['verify:sonnet', 'verify:opus']],
    ['L', 1600, 'package.json', ['verify:sonnet', 'verify:opus']],
    ['L', 1600, 'src/f0.rs', ['verify:sonnet', 'verify:opus']],
    ['M', 200, 'README.md', ['verify-majors:sonnet']],
    ['M', 200, 'package.json', ['verify-majors:opus']],
  ]
  for (const [tier, lines, file, asked] of cases) {
    const { result, of } = await run({ cwd: '.' }, {
      size: size([{ path: file, added: lines, removed: 0 }, ...code(1, 10)]),
      findings: lens => (lens === 'correctness' ? [finding(file, 3, 'major')] : []),
    })
    assert.equal(result.tier, tier, file)
    assert.deepEqual(of('verify').map(c => `${c.label.split(':')[0]}:${c.model}`), asked, `${tier} ${file}`)
    assert.equal(result.confirmed.length, 1, file)
  }
})

test('M: one batched skeptic per file votes on its blocker/major findings; a finding without a verdict gets an opus skeptic', async () => {
  const no = (id, reason = 'guarded') => ({ id, refuted: true, reason })
  const cases = [
    // [what, batch answer by file (ids m1, m2 in f0.rs; m1 in f1.rs), votes of the escalation skeptics,
    //  skeptics asked as label:model, confirmed and rejected as file:line]
    ['all upheld', () => null, null, ['verify-majors:src/f0.rs:opus', 'verify-majors:src/f1.rs:opus'],
      ['src/f0.rs:1', 'src/f0.rs:9', 'src/f1.rs:5'], []],
    ['one refutation rejects, as in S', label => (label.endsWith('f0.rs') ? [no('m1'), { id: 'm2', refuted: false, reason: 'holds' }] : null), null,
      ['verify-majors:src/f0.rs:opus', 'verify-majors:src/f1.rs:opus'], ['src/f0.rs:9', 'src/f1.rs:5'], ['src/f0.rs:1']],
    ['a batch that returned nothing: each of its findings escalates, and a tie upholds', label => (label.endsWith('f0.rs') ? 'nothing' : null), no('x'),
      ['verify-majors:src/f0.rs:opus', 'verify-majors:src/f1.rs:opus', 'verify:src/f0.rs:1:1:opus:opus', 'verify:src/f0.rs:9:1:opus:opus'],
      ['src/f0.rs:1', 'src/f0.rs:9', 'src/f1.rs:5'], []],
    ['a verdict left out escalates only that finding', label => (label.endsWith('f0.rs') ? [no('m2')] : null), no('x'),
      ['verify-majors:src/f0.rs:opus', 'verify-majors:src/f1.rs:opus', 'verify:src/f0.rs:1:1:opus:opus'], ['src/f0.rs:1', 'src/f1.rs:5'], ['src/f0.rs:9']],
  ]
  // A per-finding skeptic's label is verify:<file>:<line>:<vote>:<model>, so with :<model> appended it ends in opus:opus.
  for (const [what, batch, escalation, asked, confirmed, rejected] of cases) {
    const { result, of } = await run({ cwd: '.' }, {
      size: size(code(2, 100)),
      findings: lens => (lens === 'correctness' ? [finding('src/f0.rs', 1, 'major'), finding('src/f0.rs', 9, 'blocker'), finding('src/f1.rs', 5, 'major')] : []),
      majors: (ids, label) => {
        const answer = batch(label)
        return answer === 'nothing' ? null : answer ?? allUpheld(ids)
      },
      vote: () => escalation,
    })
    assert.equal(result.tier, 'M', what)
    assert.deepEqual(of('verify').map(c => `${c.label}:${c.model}`).sort(), asked.sort(), what)
    assert.deepEqual(of('verify-majors:').map(c => c.effort), ['high', 'high'], what)
    const at = list => list.map(f => `${f.file}:${f.line}`).sort()
    assert.deepEqual(at(result.confirmed), confirmed, what)
    assert.deepEqual(at(result.rejected), rejected, what)
  }
})

test('minors: one batched sonnet skeptic per file; only upheld minors are confirmed', async () => {
  const { result, of } = await run({ cwd: '.' }, {
    size: size(code(2, 100)),
    findings: lens => (lens === 'correctness' ? [finding('src/f0.rs', 1, 'minor'), finding('src/f0.rs', 9, 'minor'), finding('src/f1.rs', 5, 'minor')] : []),
    minors: (ids, label) => (label.endsWith('f0.rs') ? [{ id: 'm1', refuted: true, reason: 'tested' }] : [{ id: 'm1', refuted: false, reason: 'holds' }]),
  })
  assert.deepEqual(of('verify').map(c => [c.label, c.model]), [['verify-minors:src/f0.rs', 'sonnet'], ['verify-minors:src/f1.rs', 'sonnet']])
  assert.deepEqual(result.rejected.map(f => f.line), [1])
  assert.deepEqual(result.unverified.map(f => f.line), [9])
  assert.deepEqual(result.confirmed.map(f => f.line), [5])
})

test('a docs-only review asks no skeptic about minors', async () => {
  const { result, of } = await run({ cwd: '.' }, {
    size: size(code(1, 40, 'md')),
    findings: () => [finding('src/f0.md', 2, 'minor')],
  })
  assert.equal(of('verify').length, 0)
  assert.equal(result.unverified.length, 1)
})

test('reports of one spot from two reviewers merge, keeping the higher severity and every report; other claims stay apart', async () => {
  const wide = { ...finding('src/f0.rs', 100, 'major', 'the function leaks on every path'), endLine: 180 }
  const cases = [
    // [what, correctness lens reports, tests lens reports, findings after the merge as file:line:severity:title(+also titles)]
    ['same line from two lenses', [finding('src/f0.rs', 10, 'minor', 'off by one')], [finding('./src/f0.rs', 10, 'major', 'wrong bound')],
      ['src/f0.rs:10:major:wrong bound+off by one']],
    ['first lines 3 apart', [finding('src/f0.rs', 10, 'major', 'wrong bound')], [finding('src/f0.rs', 13, 'minor', 'off by one')],
      ['src/f0.rs:10:major:wrong bound+off by one']],
    ['one reviewer, lines 2 apart: two claims', [finding('src/f0.rs', 10, 'minor', 'unused option'), finding('src/f0.rs', 12, 'minor', 'one query per name')], [],
      ['src/f0.rs:10:minor:unused option', 'src/f0.rs:12:minor:one query per name']],
    ['a second reviewer joins the closest report', [finding('src/f0.rs', 10, 'minor', 'unused option'), finding('src/f0.rs', 12, 'major', 'one query per name')],
      [finding('src/f0.rs', 12, 'major', 'N+1 query')],
      ['src/f0.rs:10:minor:unused option', 'src/f0.rs:12:major:one query per name+N+1 query']],
    ['first lines 4 apart', [finding('src/f0.rs', 10, 'major', 'wrong bound')], [finding('src/f0.rs', 14, 'minor', 'off by one')],
      ['src/f0.rs:10:major:wrong bound', 'src/f0.rs:14:minor:off by one']],
    ['a wide span does not absorb a bug inside it', [wide], [finding('src/f0.rs', 150, 'major', 'unchecked index')],
      ['src/f0.rs:100:major:the function leaks on every path', 'src/f0.rs:150:major:unchecked index']],
    ['same line, other file', [finding('src/f0.rs', 10, 'major', 'a')], [finding('src/f1.rs', 10, 'major', 'b')],
      ['src/f0.rs:10:major:a', 'src/f1.rs:10:major:b']],
    ['no line: only the same title merges', [{ ...finding('src/f0.rs', 1, 'major', 'Leak'), line: undefined }, { ...finding('src/f0.rs', 1, 'major', 'race'), line: undefined }],
      [{ ...finding('src/f0.rs', 1, 'minor', 'leak'), line: undefined }],
      ['src/f0.rs:-:major:Leak+leak', 'src/f0.rs:-:major:race']],
  ]
  const scopes = [{ key: 'correctness', focus: 'c' }, { key: 'tests', focus: 't' }]
  for (const [what, first, second, expected] of cases) {
    const { result, of } = await run({ cwd: '.', scopes }, {
      size: size(code(2, 100)),
      findings: lens => (lens === 'correctness' ? first : lens === 'tests' ? second : []),
    })
    const all = [...result.confirmed, ...result.unverified, ...result.rejected]
    assert.deepEqual(all.map(f => `${f.file}:${f.line ?? '-'}:${f.severity}:${[f.title, ...(f.also || []).map(a => a.title)].join('+')}`).sort(), expected, what)
    // The skeptics see every merged report, evidence included.
    for (const f of all.filter(f => f.also)) {
      const asked = of('verify').filter(c => c.prompt.includes(JSON.stringify(f.title)))
      assert.ok(asked.length && asked.every(c => f.also.every(a => c.prompt.includes(a.evidence))), what)
    }
  }
})

test('every reviewer and skeptic prompt opens with the same shared text, which names the diff file', async () => {
  const cases = [
    // [tier, numstat, prompts expected]
    ['M', code(2, 100), 5], // 3 reviewers, 1 batch on the major's file, 1 minor batch
    ['L', code(2, 800), 8], // 4 reviewers, 3 skeptics on the major (a split), 1 minor batch
  ]
  for (const [tier, files, count] of cases) {
    const { result, calls } = await run({ cwd: 'C:/repo', digest: 'plan/d.md', context: 'ctx' }, {
      size: size(files, 200000),
      findings: lens => (lens === 'correctness' ? [finding('src/f0.rs', 1, 'major'), finding('src/f1.rs', 1, 'minor')] : []),
      vote: k => ({ refuted: k === 0, reason: 'r' }),
    })
    assert.equal(result.tier, tier)
    const prompts = calls.filter(c => /^(review|verify)/.test(c.label)).map(c => c.prompt)
    const shared = prompts[0].slice(0, prompts[0].lastIndexOf('\n\nReview this change') + 2)
    assert.ok(shared.includes(`The full diff is in ${DIFF_PATH}`), tier)
    assert.ok(!shared.includes('<diff>'), tier)
    assert.equal(prompts.length, count, tier)
    for (const p of prompts) assert.ok(p.startsWith(shared), tier)
  }
})

test('skeptics read only their file\'s lines of the diff when the Size stage\'s index fits the numstat', async () => {
  const files = code(2, 100) // src/f0.rs, src/f1.rs
  const cases = [
    // [what, index from the Size stage, line range named for f0.rs, for f1.rs (null: the whole diff)]
    ['the index fits', { starts: [1, 120], lines: 300 }, '1-119', '120-300'],
    ['one start per file is missing', { starts: [1], lines: 300 }, null, null],
    ['the first start is not line 1', { starts: [5, 120], lines: 300 }, null, null],
    ['the starts do not rise', { starts: [1, 1], lines: 300 }, null, null],
    ['a start past the end', { starts: [1, 400], lines: 300 }, null, null],
    ['no index at all', {}, null, null],
  ]
  for (const [what, index, f0, f1] of cases) {
    const { of } = await run({ cwd: '.', scopes: [{ key: 'correctness', focus: 'c' }, { key: 'tests', focus: 't' }] }, {
      size: { ...size(files), ...index },
      findings: lens => (lens === 'correctness' ? [finding('src/f0.rs', 3, 'major'), finding('src/f1.rs', 2, 'minor')] : []),
    })
    const prompt = file => of('verify').find(c => c.label.endsWith(file)).prompt
    for (const [file, range] of [['src/f0.rs', f0], ['src/f1.rs', f1]]) {
      const named = prompt(file).match(/The diff of (\S+) is lines (\d+-\d+) of (\S+) /)
      assert.deepEqual(named && named.slice(1), range && [file, range, DIFF_PATH], `${what}: ${file}`)
      assert.ok(prompt(file).includes(`The full diff is in ${DIFF_PATH}`), `${what}: ${file}`)
    }
    // Reviewers of a diff this small review the whole change, never one file's lines.
    for (const c of of('review:')) assert.ok(!/The diff of/.test(c.prompt), what)
  }
})

/** What PART_SCAN, as the Size runner gets it, prints for a diff of files with these sizes in bytes; ten lines each. */
async function partsOf(sizes) {
  const { of } = await run({ cwd: '.' })
  const cmd = of('size')[0].prompt.match(/8\. LC_ALL=C awk '(.*)' "<diffPath>"/)
  assert.ok(cmd, 'step 8 runs the split on the diff file')
  assert.doesNotMatch(cmd[1], /['`]/, 'the program sits in single quotes')
  const diff = sizes.map((bytes, i) => {
    const head = `diff --git a/src/f${i}.rs b/src/f${i}.rs\n`
    return head + ` +\n`.repeat(8) + `+${'x'.repeat(bytes - head.length - 8 * 3 - 2)}\n`
  }).join('')
  const file = join(mkdtempSync(join(tmpdir(), 'parts-')), 'review.diff')
  writeFileSync(file, diff)
  const parts = execFileSync('awk', [cmd[1], file], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim().split('\n').filter(Boolean)
  return { parts, bytes: diff.length, lines: 10 * sizes.length }
}

test('the Size runner splits a diff over 60k tokens by file with awk, no model judgment', async () => {
  const k = 4000 // bytes of 1k tokens
  const cases = [
    // [what, file sizes, the lines printed]
    ['60k tokens', [30 * k, 30 * k], []],
    ['one file', [500 * k], []],
    ['over 60k: two parts', [20 * k, 20 * k, 20 * k, 20 * k], ['part|1|20|2|160000|src/f0.rs|src/f1.rs', 'part|21|40|2|160000|src/f2.rs|src/f3.rs']],
    ['never more than four parts', Array(8).fill(100 * k), [0, 2, 4, 6].map(i => `part|${i * 10 + 1}|${i * 10 + 20}|2|800000|src/f${i}.rs|src/f${i + 1}.rs`)],
    ['a file larger than its share stays whole', [10 * k, 200 * k, 10 * k], ['part|1|10|1|40000|src/f0.rs|src/f0.rs', 'part|11|20|1|800000|src/f1.rs|src/f1.rs', 'part|21|30|1|40000|src/f2.rs|src/f2.rs']],
    ['two large neighbours get a part each', [28 * k, 55 * k, 55 * k, 28 * k], [28, 55, 55, 28].map((n, i) => `part|${i * 10 + 1}|${i * 10 + 10}|1|${n * k}|src/f${i}.rs|src/f${i}.rs`)],
    ['a huge file does not let the others pile up', [50 * k, 200 * k, 50 * k, 50 * k, 50 * k], ['part|1|10|1|200000|src/f0.rs|src/f0.rs', 'part|11|20|1|800000|src/f1.rs|src/f1.rs', 'part|21|40|2|400000|src/f2.rs|src/f3.rs', 'part|41|50|1|200000|src/f4.rs|src/f4.rs']],
    ['at four parts only one pair shares', Array(5).fill(58 * k), ['part|1|10|1|232000|src/f0.rs|src/f0.rs', 'part|11|20|1|232000|src/f1.rs|src/f1.rs', 'part|21|40|2|464000|src/f2.rs|src/f3.rs', 'part|41|50|1|232000|src/f4.rs|src/f4.rs']],
    ['the largest part is as small as four parts allow', [14, 76, 17, 74, 57, 17, 14].map(n => n * k), ['part|1|20|2|360000|src/f0.rs|src/f1.rs', 'part|21|30|1|68000|src/f2.rs|src/f2.rs', 'part|31|40|1|296000|src/f3.rs|src/f3.rs', 'part|41|70|3|352000|src/f4.rs|src/f6.rs']],
    ['a large first file', [70 * k, k, k], ['part|1|10|1|280000|src/f0.rs|src/f0.rs', 'part|11|30|2|8000|src/f1.rs|src/f2.rs']],
  ]
  for (const [what, sizes, expected] of cases) assert.deepEqual((await partsOf(sizes)).parts, expected, what)
})

test('each lens gets one reviewer per part of a split diff; parts that do not cover the diff are not used', async () => {
  const k = 4000
  const { parts, bytes, lines } = await partsOf([40 * k, 30 * k, 30 * k, 40 * k])
  assert.equal(parts.length, 3)
  const scopes = [{ key: 'correctness', focus: 'c' }, { key: 'design', focus: 'd' }]
  const report = { ...size(code(4, 60), bytes), lines, parts }
  const cases = [
    // [what, Size report, line ranges per lens (null: one reviewer reads the whole diff), Review progress]
    ['split', report, ['1-10', '11-30', '31-40'], /^Review: 6 of 6 reviews \(2 lenses, 3 parts\), 0 findings/],
    ['a gap', { ...report, parts: [parts[0], parts[2]] }, null, /^Review: 2 of 2 lenses \(large diff, not split\), 0 findings/],
    ['cut before the end', { ...report, parts: parts.slice(0, 2) }, null, /not split/],
    ['no parts reported', { ...report, parts: undefined }, null, /not split/],
    ['a small diff', { ...size(code(4, 60)), lines, parts: [] }, null, /^Review: 2 of 2 lenses, 0 findings/],
  ]
  for (const [what, size, ranges, progress] of cases) {
    const { result, of } = await run({ cwd: '.', scopes, ask: 'Done when: it works' }, { size, doneWhen: [] })
    for (const lens of ['correctness', 'design']) {
      const given = of(`review:${lens}`).map(c => c.prompt.match(/lines (\d+-\d+) of (\S+) \(\d+ files, src\/f\d\.rs to src\/f\d\.rs\)/))
      assert.deepEqual(given.map(m => m && m[1]), ranges || [null], `${what}: ${lens}`)
      assert.ok(given.every(m => !m || m[2] === DIFF_PATH), what)
    }
    assert.match(result.progress[1], progress, what)
    // One reviewer judges the Done-when lines, over the whole change also when it reads only a part.
    const reviews = of('review:')
    assert.deepEqual(reviews.map(c => /Also give doneWhen/.test(c.prompt)), reviews.map((_, i) => i === 0), what)
    assert.equal(/Judge these lines over the whole change/.test(reviews[0].prompt), !!ranges, what)
  }
  const { result } = await run({ cwd: '.', scopes }, { size: report, findings: key => (key === 'design:part 2 of 3' ? null : []) })
  assert.deepEqual(result.missingReviews, ['design:part 2 of 3'])
  assert.match(result.progress[1], /^Review: 5 of 6 reviews/)
})

test('the progress line names what is too large for one reviewer', async () => {
  const k = 4000
  const large = await partsOf([10 * k, 200 * k, 10 * k])
  const cases = [
    // [what, Size report, the end of the Review progress line]
    ['one large part', { ...size(code(3, 60), large.bytes), lines: large.lines, parts: large.parts }, /; perhaps not read in full, too large for one reviewer: part 2 \(~200k tokens\)$/],
    ['one large file, not split', { ...size(code(1, 400), 120 * k), parts: [] }, /; perhaps not read in full, too large for one reviewer: the diff \(~120k tokens\)$/],
    ['parts of a normal size', { ...size(code(4, 60), 80 * k), ...await partsOf(Array(4).fill(20 * k)) }, /, 0 findings$/],
  ]
  for (const [what, size, end] of cases) assert.match((await run({ cwd: '.' }, { size })).result.progress[1], end, what)
})

test('no more than 15 reviewers and skeptics run at once', async () => {
  const scopes = Array.from({ length: 6 }, (_, i) => ({ key: `lens${i}`, focus: 'f' }))
  const { maxActive, of } = await run({ cwd: '.', scopes }, {
    size: size(code(30, 100)),
    slow: true,
    // Every lens reports a major in each of 10 files, at its own lines: 60 majors, 120 skeptics.
    findings: lens => (lens === 'design' ? [] : Array.from({ length: 10 }, (_, i) => finding(`src/f${i}.rs`, 10 * Number(lens.slice(4)), 'major', `${lens} in f${i}`))),
  })
  assert.equal(of('verify:').length, 120)
  assert.ok(maxActive <= 15, `at most 15 at once, saw ${maxActive}`)
  assert.ok(maxActive >= 10, `still runs in parallel, saw ${maxActive}`)
})

test('fix: a given check command is quoted, so no sentence period sticks to it', async () => {
  const { of } = await run({ cwd: '.', fix: true, check: 'npm test', repairRounds: 0 }, {
    size: size(code(1, 20)),
    findings: () => [finding('src/f0.rs', 1, 'blocker')],
    fix: { head: 'abc1234', summary: 's' }, confirm: { ok: true, head: 'abc1234' },
  })
  assert.ok(of('fix')[0].prompt.includes('Run `npm test` and commit.'))
  assert.ok(of('confirm:')[0].prompt.includes('Then run: `npm test`.'))
})

test('fix: Confirm checks the fixer head against git rev-parse', async () => {
  const cases = [
    // [what, fixer result, confirm result, checksGreen, headMismatch]
    ['same commit', { head: 'abc1234', summary: 's' }, { ok: true, head: 'abc1234def5678' }, true, undefined],
    ['fixer reports another commit', { head: 'fff0000', summary: 's' }, { ok: true, head: 'abc1234def5678' }, false, { reported: 'fff0000', actual: 'abc1234def5678' }],
    ['fixer returned nothing', null, { ok: true, head: 'abc1234def5678' }, false, { reported: '', actual: 'abc1234def5678' }],
    ['checks fail', { head: 'abc1234', summary: 's' }, { ok: false, failures: 'boom', head: 'abc1234def5678' }, false, undefined],
  ]
  for (const [what, fix, confirm, green, mismatch] of cases) {
    const { result } = await run({ cwd: '.', fix: true, repairRounds: 0 }, {
      size: size(code(1, 20)),
      findings: () => [finding('src/f0.rs', 1, 'blocker')],
      fix, confirm,
    })
    assert.equal(result.checksGreen, green, what)
    assert.deepEqual(result.headMismatch, mismatch, what)
  }
})

test('fix with confirm: false fixes, runs no check and returns the fixer head for the caller to check', async () => {
  const cases = [
    // [what, fixer result, fixReport, fixHead]
    ['the fixer reports', { head: 'abc1234', summary: '1 fixed, 1 not fixed (out of scope)' }, '1 fixed, 1 not fixed (out of scope)', 'abc1234'],
    ['the fixer returned nothing', null, 'the fixer returned nothing', ''],
  ]
  for (const [what, fix, report, head] of cases) {
    const { result, of } = await run({ cwd: '.', fix: true, confirm: false }, {
      size: size(code(1, 20)),
      findings: () => [finding('src/f0.rs', 1, 'blocker')],
      fix,
    })
    assert.equal(of('fix').length, 1, what)
    assert.equal(of('confirm:').length + of('repair:').length, 0, what)
    assert.equal(result.fixReport, report, what)
    assert.equal(result.fixHead, head, what)
    assert.equal(result.checksGreen, undefined, what)
  }
})

test('the fixer, the Confirm runner and the repair fixer report problems; the result lists them by label', async () => {
  let n = 0
  const { result, of } = await run({ cwd: '.', fix: true, repairRounds: 1 }, {
    size: size(code(1, 20)),
    findings: () => [finding('src/f0.rs', 1, 'blocker')],
    fix: { head: 'abc1234', summary: 's', problems: ['gh refused'] },
    confirm: () => (n++ === 0 ? { ok: false, head: 'abc1234', failures: 'x', problems: ['jest cache read-only'] } : { ok: true, head: 'abc1234', problems: [] }),
  })
  for (const c of [of('fix')[0], of('confirm:0')[0], of('repair:0')[0]]) {
    assert.match(c.prompt, /Report problems: only what in the environment got in the way.*Report notes: each instruction you did not follow/)
    assert.ok(c.schema.required.includes('problems'))
  }
  assert.deepEqual(result.problems, ['fix: gh refused', 'confirm:0: jest cache read-only', 'repair:0: gh refused'])
  assert.match(result.progress.join('\n'), /Fix: 1 findings, committed abc1234, 1 problems reported/)
  assert.match(result.progress.join('\n'), /Confirm: checks green after 2 round\(s\), 2 problems reported/)
  const caller = await run({ cwd: '.', fix: true, confirm: false }, {
    size: size(code(1, 20)), findings: () => [finding('src/f0.rs', 1, 'blocker')], fix: { head: 'abc1234', summary: 's', problems: ['rg not installed'] },
  })
  assert.deepEqual(caller.result.problems, ['fix: rg not installed'])
})

test('the fixer and the Confirm runner report their own rule breaks as notes, apart from problems', async () => {
  const { result, of } = await run({ cwd: '.', fix: true, repairRounds: 0 }, {
    size: size(code(1, 20)),
    findings: () => [finding('src/f0.rs', 1, 'blocker')],
    fix: { head: 'abc1234', summary: 's', problems: [], notes: ['ran the full suite, not the fast check'] },
    confirm: { ok: true, head: 'abc1234', problems: ['gh refused'], notes: ['did not cd to the given cwd'] },
  })
  for (const c of [of('fix')[0], of('confirm:0')[0]]) assert.ok(c.schema.required.includes('notes'))
  assert.deepEqual(result.problems, ['confirm:0: gh refused'])
  assert.deepEqual(result.notes, ['fix: ran the full suite, not the fast check', 'confirm:0: did not cd to the given cwd'])
})

test('the result carries one progress line per phase reached, with counts', async () => {
  const { result } = await run({ cwd: '.', fix: true, repairRounds: 0 }, {
    size: size(code(1, 20)),
    findings: () => [finding('src/f0.rs', 1, 'blocker')],
    fix: { head: 'abc1234def', summary: 's' }, confirm: { ok: true, head: 'abc1234def5678' },
  })
  assert.equal(result.progress.length, 5)
  assert.match(result.progress[0], /^Size: 1 files, \+20 -0, tier S$/)
  assert.match(result.progress[1], /^Review: 1 of 1 lenses, 1 findings$/)
  assert.match(result.progress[2], /^Verify: 1 findings, 1 confirmed, 0 rejected, 0 unverified$/)
  assert.equal(result.progress[3], 'Fix: 1 findings, committed abc1234')
  assert.equal(result.progress[4], 'Confirm: checks green after 1 round(s)')
  const silent = await run({ cwd: '.', fix: true, repairRounds: 0 }, {
    size: size(code(1, 20)),
    findings: () => [finding('src/f0.rs', 1, 'blocker')],
    fix: { head: 'abc1234def', summary: 's' }, confirm: () => null,
  })
  assert.equal(silent.result.progress[4], 'Confirm: no result (the runner returned nothing) after 1 round(s)')
})

test('minors a reviewer left out by its cap show on the Review progress line', async () => {
  const { result } = await run({ cwd: '.' }, { size: size(code(1, 20)), findings: () => [finding('src/f0.rs', 1, 'major')], leftOut: 3 })
  assert.match(result.progress[1], /^Review: 1 of 1 lenses, 1 findings, 3 minors left out by the reviewer cap$/)
})

test('a negative or fractional leftOut adds nothing below zero and counts whole minors', async () => {
  const { result } = await run({ cwd: '.' }, { size: size(code(1, 20)), findings: () => [finding('src/f0.rs', 1, 'major')], leftOut: -2 })
  assert.match(result.progress[1], /^Review: 1 of 1 lenses, 1 findings$/)
  const frac = await run({ cwd: '.' }, { size: size(code(1, 20)), findings: () => [finding('src/f0.rs', 1, 'major')], leftOut: 2.7 })
  assert.match(frac.result.progress[1], /, 2 minors left out by the reviewer cap$/)
})

// A diff that weakens tests: a focus marker, skip markers in JS, Rust and Python, a JS test and a Rust test deleted, a
// focus marker inside a string (not a marker), a Python test moved to another file with a new signature (not deleted),
// and a plain fit( call in model code (no focus marker there).
const WEAK_DIFF = [
  'diff --git a/t/a.test.js b/t/a.test.js', 'index 1..2 100644', '--- a/t/a.test.js', '+++ b/t/a.test.js',
  '@@ -1,5 +1,6 @@', " describe('x', () => {",
  "-  it('one', () => {})", "-  it('two', () => {})", "-  it('three', () => {})",
  "+  it.only('one', () => {})", "+  it.skip('two', () => {})", "+  xit('four', () => {})", '+  const s = "it.only(\'no\')"',
  ' })',
  'diff --git a/src/lib.rs b/src/lib.rs', 'index 1..2 100644', '--- a/src/lib.rs', '+++ b/src/lib.rs',
  '@@ -1,4 +1,3 @@', ' #[test]', '+#[ignore]', ' fn alpha() {}', '-#[test]', '-fn beta() {}',
  'diff --git a/t/b.py b/t/b.py', 'deleted file mode 100644', 'index 1..0', '--- a/t/b.py', '+++ /dev/null',
  '@@ -1,2 +0,0 @@', '-def test_a():', '-    pass',
  'diff --git a/t/c_test.py b/t/c_test.py', 'new file mode 100644', 'index 0..1', '--- /dev/null', '+++ b/t/c_test.py',
  '@@ -0,0 +1,3 @@', '+@pytest.mark.skip', '+def test_a(tmp_path):', '+    pass',
  'diff --git a/src/model.py b/src/model.py', 'index 1..2 100644', '--- a/src/model.py', '+++ b/src/model.py',
  '@@ -1,1 +1,2 @@', ' m = M()', '+fit(x, y)',
  '',
].join('\n')

const scanCommand = async () => {
  const { of } = await run({ cwd: '.' })
  return /7\. awk '(.*)' "<diffPath>"   scan: /.exec(of('size')[0].prompt)
}

test('the Size runner scans the diff for weakened tests with awk, no model judgment', async () => {
  const { of } = await run({ cwd: '.' })
  const prompt = of('size')[0].prompt
  assert.match(prompt, /git -c core\.quotePath=false diff --no-color --no-ext-diff --no-renames --src-prefix=a\/ --dst-prefix=b\//)
  assert.match(prompt, /If step 7 fails, report scanError/)
  const cmd = await scanCommand()
  assert.ok(cmd, 'step 7 runs the scan on the diff file')
  assert.doesNotMatch(cmd[1], /'/, 'the program sits in single quotes')
  const dir = mkdtempSync(join(tmpdir(), 'scan-'))
  writeFileSync(join(dir, 'review.diff'), WEAK_DIFF)
  const out = execFileSync('awk', [cmd[1], join(dir, 'review.diff')], { encoding: 'utf8' }).trim().split('\n')
  assert.equal(out[0], 'count|8')
  // Focus first, then deleted (in any order), then skip: a cut keeps the blockers.
  const kinds = out.slice(1).map(l => l.split('|')[0])
  assert.deepEqual(kinds, ['focus', 'focus', 'deleted', 'deleted', 'skip', 'skip', 'skip', 'skip'])
  assert.deepEqual(out.slice(1).sort(), [
    'deleted|src/lib.rs|4|fn beta() {}',
    "deleted|t/a.test.js|4|  it('three', () => {})",
    'focus|src/model.py|2|fit(x, y)',
    "focus|t/a.test.js|2|  it.only('one', () => {})",
    'skip|src/lib.rs|2|#[ignore]',
    "skip|t/a.test.js|3|  it.skip('two', () => {})",
    "skip|t/a.test.js|4|  xit('four', () => {})",
    'skip|t/c_test.py|1|@pytest.mark.skip',
  ])
})

test('the scan prints at most 40 hits, and its count says how many there were', async () => {
  const cmd = await scanCommand()
  const lines = Array.from({ length: 45 }, (_, i) => `+  it.skip('s${i}', () => {})`)
  const diff = ['diff --git a/t/x.test.js b/t/x.test.js', '--- a/t/x.test.js', '+++ b/t/x.test.js', '@@ -0,0 +1,46 @@', ...lines, "+  it.only('o', () => {})", ''].join('\n')
  const dir = mkdtempSync(join(tmpdir(), 'scan-'))
  writeFileSync(join(dir, 'review.diff'), diff)
  const out = execFileSync('awk', [cmd[1], join(dir, 'review.diff')], { encoding: 'utf8' }).trim().split('\n')
  assert.equal(out.length, 41)
  assert.equal(out[0], 'count|46')
  assert.equal(out[1], "focus|t/x.test.js|46|  it.only('o', () => {})")
  const { result } = await run({ cwd: '.' }, { size: { ...size([{ path: 't/x.test.js', added: 46, removed: 0 }]), scan: out } })
  assert.match(result.progress[1], /, 40 findings, 40 from the test scan, test scan cut at 40 of 46$/)
})

test('scan hits are findings that the skeptics verify; a focus marker outside a test file is dropped', async () => {
  const scan = ['count|6', "focus|t/a.test.js|2|  it.only('one')", 'focus|src/model.py|2|fit(x, y)', "skip|t/a.test.js|3|  it.skip('two')",
    "deleted|t/a.test.js|4|it('three')", 'skip|docs/a.md|1|it.skip(', 'garbage line']
  const { result, of } = await run({ cwd: '.' }, {
    size: { ...size([{ path: 't/a.test.js', added: 3, removed: 3 }]), scan },
    vote: (k, model, label) => ({ refuted: /:3:/.test(label), reason: /:3:/.test(label) ? 'the task asks for this skip' : 'holds' }),
  })
  assert.deepEqual(of('verify:').map(c => c.label.split(':')[2]).sort(), ['-', '2', '3'])
  const focus = result.confirmed.find(f => f.scan === 'focus')
  assert.equal(focus.severity, 'blocker')
  assert.equal(focus.votes, 1)
  assert.equal(result.rejected.length, 1)
  assert.match(result.rejected[0].title, /^new skip marker: it\.skip\('two'\)$/)
  assert.match(result.rejected[0].evidence, /unless the ask or a Done-when line asks for it/)
  const deleted = result.confirmed.find(f => f.scan === 'deleted')
  assert.equal(deleted.severity, 'major')
  assert.equal(deleted.line, undefined, 'a base-file line is no head line')
  assert.match(deleted.evidence, /removed at line 4 of the base file/)
  assert.ok(!result.confirmed.some(f => f.file === 'src/model.py'))
  assert.match(result.progress[1], /, 3 findings, 3 from the test scan$/)
})

test('a scan that failed or did not print its count is reported as failed, and the review goes on', async () => {
  const failed = await run({ cwd: '.' }, { size: { ...size(code(1, 10)), scanError: 'awk: syntax error' } })
  assert.match(failed.result.progress[1], /, test scan failed$/)
  const silent = await run({ cwd: '.' }, { size: { ...size(code(1, 10)), scan: [] } })
  assert.match(silent.result.progress[1], /, test scan failed$/)
})

test('Done when lines in the context get a verdict each from the first reviewer; NOT MET is a major finding', async () => {
  const items = [{ id: 'a', task: 'add x.\nDone when: x is set; a test covers x.' }]
  const doneWhen = [
    { item: 'a', line: 'x is set', verdict: 'MET', evidence: 'src/f0.rs:3' },
    { item: 'a', line: 'a test covers x', verdict: 'NOT MET', evidence: 'plan/p.md:4 asks for it; api.example.com:8080 is not a file; no test reads x; f0.rs:9 sets it' },
    { item: 'a', line: 'docs say x', verdict: 'MET', evidence: ' ' },
  ]
  const { result, of } = await run({ cwd: '.', items, scopes: ['correctness', 'robustness'] }, { size: size(code(2, 100)), doneWhen })
  const [firstReview, ...rest] = of('review:')
  assert.match(firstReview.prompt, /The prompt has "Done when" lines\. Also give doneWhen: one entry per line/)
  assert.ok(firstReview.schema.required.includes('doneWhen'))
  assert.ok(rest.every(c => !/doneWhen/.test(c.prompt) && !c.schema.required.includes('doneWhen')))
  assert.deepEqual(result.doneWhen.map(d => d.verdict), ['MET', 'NOT MET', 'UNCLEAR'])
  const notMet = result.confirmed.find(f => /^Done when NOT MET \(a\): a test covers x$/.test(f.title))
  assert.ok(notMet, 'NOT MET becomes a finding')
  assert.equal(notMet.severity, 'major')
  assert.equal(notMet.file, 'src/f0.rs', 'the first file:line that names a file of the diff')
  assert.equal(notMet.line, 9)
  assert.match(result.progress[1], /, Done when: 1 met, 1 not met, 1 unclear$/)
})

test('a first reviewer that gives no Done-when verdicts leaves doneWhen null, not an empty pass', async () => {
  const { result } = await run({ cwd: '.', context: 'Done when: x is set.' }, { size: size(code(1, 10)) })
  assert.equal(result.doneWhen, null)
  assert.match(result.progress[1], /, Done when: no verdicts$/)
})

test('without Done when lines in the context no reviewer is asked for verdicts', async () => {
  const { result, of } = await run({ cwd: '.', context: 'fixes x; the cache is done when it is warm' })
  assert.ok(of('review:').every(c => !/doneWhen/.test(c.prompt)))
  assert.equal(result.doneWhen, undefined)
})

test('fix: a check that ran 0 tests is red with "0 tests ran" and no repair; one with no test step stays green', async () => {
  const fixRun = confirm => run({ cwd: '.', fix: true, check: 'npx vitest run --passWithNoTests', repairRounds: 2 }, {
    size: size(code(1, 20)),
    findings: () => [finding('src/f0.rs', 1, 'blocker')],
    fix: { head: 'abc1234', summary: 's' }, confirm,
  })
  const zero = await fixRun({ ok: true, head: 'abc1234def5678', tests: 'none ran' })
  assert.equal(zero.result.checksGreen, false)
  assert.equal(zero.result.lastFailures, '0 tests ran')
  assert.equal(zero.of('repair:').length, 0)
  assert.equal(zero.result.progress.at(-1), 'Confirm: checks red (0 tests ran) after 1 round(s)')
  assert.match(zero.of('confirm:')[0].prompt, /"none ran" when a test command ran 0 tests, even with exit code 0 \(--passWithNoTests/)
  const lint = await fixRun({ ok: true, head: 'abc1234def5678', tests: 'no test step' })
  assert.equal(lint.result.checksGreen, true)
  assert.equal(lint.result.progress.at(-1), 'Confirm: checks green (no test step) after 1 round(s)')
  const failed = await fixRun({ ok: false, failures: 'error[E0425]', head: 'abc1234def5678', tests: 'none ran' })
  assert.equal(failed.result.lastFailures, 'error[E0425]', 'a failed check keeps its own output')
  assert.equal(failed.of('repair:').length, 2)
})

test('blind review: reviewers and skeptics get the ask and the Done-when blocks, never the free context; the fixer gets it', async () => {
  const context = 'Build item w. I chose a cache because the old path was slow.\n\nItem a: add x.\nDone when: x is set.\n- a test covers x\nI kept the guard on purpose.\n\nItem b: add y.\n\nDone when: y is set.\n\nBuilder summaries:\n- wave/w/b: Done when: all met; skipped the lock on purpose'
  const items = [{ id: 'a', task: 'add x.\nDone when: x is set.\n- a test covers x\nI kept the guard on purpose.' }, { id: 'b', task: 'add y.\n\nDone when: y is set.' }]
  const ask = 'Make x and y "fast".'
  const { calls, of } = await run({ cwd: '.', ask, context, items, fix: true }, {
    size: size(code(1, 10)), findings: () => [finding('src/f0.rs', 1, 'major')],
  })
  const blind = calls.filter(c => /^(review|verify)/.test(c.label))
  assert.ok(blind.length >= 2)
  for (const c of blind) {
    assert.ok(c.prompt.includes(`The person's ask, verbatim:\n\"\"\"\n${ask}\n\"\"\"`), c.label)
    assert.ok(c.prompt.includes('Done when (from the task):\n(a) Done when: x is set.\n- a test covers x ... (the rest is not shown)\n(b) Done when: y is set.\n'), c.label)
    assert.ok(!/cache because|on purpose|Builder summaries/.test(c.prompt), `${c.label} read the author's context`)
  }
  assert.match(of('fix')[0].prompt, /Context from the lead: Build item w\. I chose a cache/)
  assert.doesNotMatch(of('fix')[0].prompt, /no notes from the author/)
  // A long block is cut with a mark, never in silence.
  const long = await run({ cwd: '.', context: `Done when:\n${Array.from({ length: 30 }, (_, i) => `- check ${i}: ${'x'.repeat(60)}`).join('\n')}` })
  assert.match(of('review:')[0].prompt, /Done when/)
  assert.match(long.of('review:')[0].prompt, /x \.\.\. \(the rest is not shown\)\n/)
})

test('a Done-when block keeps its list across blank and wrapped lines; unindented text ends it and leaves a mark', async () => {
  const cut = ' ... (the rest is not shown)'
  const cases = [
    // [what, context, the blocks reviewers get]
    ['a list after a blank line', 'Done when:\n\n- x is set\n\n- y is set', 'Done when:\n- x is set\n- y is set'],
    ['a sentence, then its list', 'Done when all of this holds. Done when: both pass:\n\n1. x\n2. y', 'Done when: both pass:\n1. x\n2. y'],
    ['a list line wrapped onto indented lines', 'Done when:\n+ x is set and\n  a test\n  covers it\n+ y is set', 'Done when:\n+ x is set and\n  a test\n  covers it\n+ y is set'],
    ['a bold heading', '**Done when:**\n\n\u2022 x is set', 'Done when:**\n\u2022 x is set'],
    ['a sentence under the bare heading', 'Done when:\nx is set.', 'Done when:\nx is set.'],
    ['a heading without a colon', 'I chose a cache.\n\n## Done when\n\n- x is set\n- y is set', 'Done when:\n- x is set\n- y is set'],
    ['a bold line without a colon', '**Done when**\n- x is set', 'Done when:\n- x is set'],
    ['a new section under the list', '## Done when:\n\n1. x\n2. y\n\n## Notes\nI chose a cache.', 'Done when:\n1. x\n2. y'],
    ['a second part of the list', '## Done when\n### Code\n- x\n### Docs\n- y', `Done when:\n### Code\n- x${cut}`],
    ['a second part under a plain line', 'Done when:\n\n### Code\n- x\n\n### Docs\n- y', `Done when:\n### Code\n- x${cut}`],
    ['a rule in the list', '## Done when\n- x\n\n---\n\n- y', `Done when:\n- x${cut}`],
    ['a second plain line', 'Done when:\nx is set.\ny is set.', `Done when:\nx is set.${cut}`],
    // Text that can be the author's ends the block, also when more list lines follow it.
    ['a line under the list', 'Done when:\n- x is set\nWhy I did it this way:\n- the old path was slow', `Done when:\n- x is set${cut}`],
    ['a sentence between two list lines', 'Done when:\n- x is set\nI kept the guard on purpose.\n- y is set', `Done when:\n- x is set${cut}`],
    ['a line that looks like a work item', 'Done when:\n- x is set\n\nItem 2: y is set', `Done when:\n- x is set${cut}`],
    ['a paragraph on builder summaries', 'Done when:\n- x is set\n\nBuilder summaries stay as they are', `Done when:\n- x is set${cut}`],
    ['a second paragraph', 'Done when:\n\nx is set.\n\nI chose a cache.', `Done when:\nx is set.${cut}`],
    ['a second heading', 'Done when:\n\nCode:\n\n- x\n\nDocs:\n\n- y', `Done when:\nCode:\n- x${cut}`],
    ['indented text under a full sentence', 'Done when: x is set.\n  I kept the guard on purpose.', `Done when: x is set.${cut}`],
    ['a loose list under a full sentence', 'Done when: x is set.\n\n- the guard stays on purpose', `Done when: x is set.${cut}`],
  ]
  for (const [what, context, blocks] of cases) {
    const { of } = await run({ cwd: '.', context })
    assert.ok(of('review:')[0].prompt.includes(`Done when (from the task):\n${blocks}\nThe full diff is in `), `${what}:\n${of('review:')[0].prompt}`)
  }
})

test('the log says which Done-when text the reviewers do not get, and when none was found', async () => {
  const doneWhenLogs = async args => (await run({ cwd: '.', ...args })).logs.filter(l => /^Done when.*(reviewers do not|for the reviewers)/.test(l))
  assert.deepEqual(await doneWhenLogs({ context: 'Done when:\nx is set.\ny is set.' }),
    ['Done when: the reviewers do not get the text after "x is set."; make each criterion a list line'])
  assert.deepEqual(await doneWhenLogs({ items: [{ id: 'a', task: 'Add x.\nIt is done when x is set.' }, { id: 'b', task: 'Done when: y is set.' }] }),
    ['Done when of a: no criteria found for the reviewers; write "Done when:" with a colon and a list under it'])
  assert.deepEqual(await doneWhenLogs({ context: `Done when:\n- ${'x'.repeat(1600)}` }), ['Done when: cut at 1500 characters for the reviewers'])
  for (const context of ['## Done when:\n- x is set\n\n## Notes\nI chose a cache.', 'This was done when we moved.', 'Done when:\n- x is set\n\n- y is set\n', '## Done when\n- x is set', 'Add x.', undefined]) assert.deepEqual(await doneWhenLogs({ context }), [], context)
})

test('docs point every agent at the plan files', async () => {
  const { calls } = await run({ cwd: '.', docs: ['plan/a.md', 'plan/b.md'], fix: true }, { findings: () => [finding('src/f0.rs', 1, 'major')] })
  const readers = calls.filter(c => /^(review|verify|fix)/.test(c.label))
  assert.ok(readers.length >= 3)
  for (const c of readers) assert.match(c.prompt, /\nThe plan is in: plan\/a\.md, plan\/b\.md\. Open only the parts you need\.\n/, c.label)
  const none = await run({ cwd: '.' })
  assert.doesNotMatch(none.of('review:')[0].prompt, /The plan is in/)
})

test('an ask with Done-when lines gets verdicts without any context', async () => {
  for (const ask of ['Add x. Done when: x is set.', 'Add x.\n\n## Done when\n- x is set']) {
    const { of } = await run({ cwd: '.', ask })
    assert.match(of('review:')[0].prompt, /The prompt has "Done when" lines/)
  }
})
