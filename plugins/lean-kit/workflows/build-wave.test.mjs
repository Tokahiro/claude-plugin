// Use-case tests for workflows/build-wave.js: the script runs as the workflow runtime runs it (its body inside
// an async function), with fake agents answering by label. Run: node --test plugins/lean-kit/workflows/build-wave.test.mjs
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const SRC = readFileSync(new URL('./build-wave.js', import.meta.url), 'utf8').replace('export const meta', 'const meta')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
const HEAD_SHA = 'c'.repeat(40)

const items = (...ids) => ids.map(id => ({ id, task: `do ${id}` }))
const built = (id, status = 'complete', checksPassed = true) =>
  ({ status, branch: `wave/w/${id}`, head: HEAD_SHA, summary: `${id} ${status}`, checksPassed })
const merged = (baseMerged, branches) => ({ head: HEAD_SHA, merged: branches, skipped: [], baseMerge: { ref: 'origin/main', merged: baseMerged } })
// What review-verify returns with confirm: false: no findings, or findings its fixer worked on.
const CLEAN_REVIEW = { confirmed: [], rejected: [], unverified: [], missingReviews: [] }
const CLEAN_PLAN = { summary: 'it builds w', gaps: [] }
const NO_TOOLS = { scripts: [], testRunner: '', check: '' }
const FIXED_REVIEW = { ...CLEAN_REVIEW, confirmed: [{ file: 'a.rs', severity: 'major' }], fixReport: '1 fixed', fixHead: HEAD_SHA.slice(0, 7) }

/**
 * @param {unknown} args the Workflow args
 * @param {{ plan?: object | null, tools?: object | null, build?: (id: string) => object | null, merge?: object, review?: object | null, repair?: object, confirm?: object | ((round: number) => object | null) }} fake
 */
async function run(args, fake = {}) {
  // A wave of 2 or more items needs a worth line; a test that checks its absence passes worth: undefined.
  if (args && typeof args === 'object' && !Array.isArray(args) && !('worth' in args)) args = { ...args, worth: 'goal g, about 1 h' }
  const calls = []
  const reviews = []
  const agent = async (prompt, opts = {}) => {
    calls.push({ prompt, ...opts })
    const label = opts.label || ''
    if (label === 'digest') return 'ok'
    if (label === 'tools') return fake.tools === undefined ? NO_TOOLS : fake.tools
    if (label === 'plan') return fake.plan === undefined ? CLEAN_PLAN : fake.plan
    if (label.startsWith('build:')) return (fake.build || (id => built(id)))(label.slice(6))
    if (label === 'merge') return fake.merge ?? merged(true, [])
    if (label.startsWith('confirm:')) {
      const c = fake.confirm ?? { ok: true, head: HEAD_SHA }
      return typeof c === 'function' ? c(Number(label.slice(8))) : c
    }
    if (label.startsWith('repair:')) return fake.repair ?? 'fixed'
    throw new Error(`unexpected agent ${label}`)
  }
  const pipeline = (list, ...stages) => Promise.all(list.map(async (item, i) => {
    let v = item
    for (const stage of stages) {
      try { v = await stage(v, item, i) } catch { return null }
    }
    return v
  }))
  const workflow = async (name, wfArgs) => {
    reviews.push({ name, args: wfArgs })
    return fake.review === undefined ? CLEAN_REVIEW : fake.review
  }
  const body = new AsyncFunction('args', 'agent', 'parallel', 'pipeline', 'phase', 'log', 'workflow', 'budget', SRC)
  try {
    const result = await body(args, agent, undefined, pipeline, () => {}, () => {}, workflow, undefined)
    return { result, calls, reviews, of: prefix => calls.filter(c => c.label.startsWith(prefix)) }
  } catch (err) {
    err.calls = calls // which agents ran before the run stopped
    throw err
  }
}

test('bad args throw before any agent runs', async () => {
  const ok = { name: 'w', items: items('a'), fastCheck: 'check' }
  const cases = [
    // [what, args, error]
    ['a name with ..', { ...ok, name: 'a..b' }, /name must be a branch-safe/],
    ['a name ending in .', { ...ok, name: 'fix.' }, /name must be a branch-safe/],
    ['a name ending in .lock', { ...ok, name: 'x.lock' }, /name must be a branch-safe/],
    ['an id with ..', { ...ok, items: items('a..b') }, /items\[0\]\.id/],
    ['an id ending in .', { ...ok, items: items('a', 'fix.') }, /items\[1\]\.id/],
    ['an id ending in .lock', { ...ok, items: items('x.LOCK') }, /items\[0\]\.id/],
    ['an empty scope string', { ...ok, scopes: [''] }, /scopes must be/],
    ['a scope without focus', { ...ok, scopes: [{ key: 'k' }] }, /scopes must be/],
    ['an empty scope list', { ...ok, scopes: [] }, /scopes must be/],
    ['a wave of 2 items without worth', { ...ok, items: items('a', 'b'), worth: undefined }, /worth must be one line/],
    ['a blank worth', { ...ok, items: items('a', 'b'), worth: ' ' }, /worth must be one line/],
    ['a worth of two lines', { ...ok, items: items('a', 'b'), worth: 'goal\ncost' }, /worth must be one line/],
    ['a worth that is not a string', { ...ok, worth: 5 }, /worth must be one line/],
    ['a planCheck that is not a boolean', { ...ok, planCheck: 'no' }, /planCheck must be true or false/],
    ['an unknown builderModel', { ...ok, mode: 'item', builderModel: 'fable' }, /builderModel must be one of opus, sonnet, haiku/],
    ['a builderModel in mode wave', { ...ok, builderModel: 'sonnet' }, /builderModel is valid in mode item only/],
    ['a builderModel in mode spike', { ...ok, mode: 'spike', builderModel: 'haiku' }, /builderModel is valid in mode item only/],
  ]
  for (const [what, args, error] of cases) {
    const err = await run(args).then(() => null, e => e)
    assert.ok(err, `${what}: the run must not start`)
    assert.match(err.message, error, what)
    assert.equal(err.calls.length, 0, what)
  }
})

test('scopes as strings or {key, focus} pass through to review-verify', async () => {
  const cases = [
    // [what, scopes]
    ['strings', ['races', 'leaks']],
    ['objects', [{ key: 'idle-cost', focus: 'no polling' }]],
    ['mixed', ['races', { key: 'device', focus: 'focus and foreground' }]],
    ['none', undefined],
  ]
  for (const [what, scopes] of cases) {
    const { reviews } = await run({ name: 'w', items: items('a'), scopes })
    assert.deepEqual(reviews.map(r => r.args.scopes), [scopes], what)
  }
})

test('an item that is not complete stops the wave before the merge', async () => {
  const cases = [
    // [what, build result by id, expected notComplete as id:status]
    ['b blocked', id => built(id, id === 'b' ? 'blocked' : 'complete'), ['b:blocked']],
    ['b partial', id => built(id, id === 'b' ? 'partial' : 'complete'), ['b:partial']],
    ['b complete, its check failed', id => built(id, 'complete', id !== 'b'), ['b:complete']],
    ['b returned nothing', id => (id === 'b' ? null : built(id)), ['b:no result']],
    ['both blocked', id => built(id, 'blocked'), ['a:blocked', 'b:blocked']],
  ]
  for (const [what, build, expected] of cases) {
    const { result, of, reviews } = await run({ name: 'w', items: items('a', 'b') }, { build })
    assert.equal(result.checksGreen, false, what)
    assert.equal(result.stopped, true, what)
    assert.deepEqual(result.notComplete.map(n => `${n.id}:${n.status}`), expected, what)
    assert.deepEqual(result.built, expected.length === 1 ? ['wave/w/a'] : [], what)
    assert.deepEqual([of('merge').length, reviews.length, of('confirm').length], [0, 0, 0], what)
  }
})

test('the review diffs against origin/<base> once the merger merged it, else against <base>', async () => {
  const cases = [
    // [what, mode, merger report, base the review uses]
    ['wave, origin merged', 'wave', merged(true, ['wave/w/a']), 'origin/main'],
    ['wave, no origin', 'wave', merged(false, ['wave/w/a']), 'main'],
    ['item: no merger', 'item', undefined, 'main'],
  ]
  for (const [what, mode, merge, base] of cases) {
    const { result, reviews } = await run({ name: 'w', mode, items: items('a') }, { merge })
    assert.deepEqual(reviews.map(r => r.args.base), [base], what)
    assert.equal(result.reviewBase, base, what)
  }
})

test('Confirm always runs the full check, also after a green review with the same command', async () => {
  const cases = [
    // [what, fastCheck, fullCheck]
    ['no fullCheck', 'check', undefined],
    ['the same command', 'check', 'check'],
    ['a longer fullCheck', 'check', 'check && more'],
  ]
  for (const [what, fastCheck, fullCheck] of cases) {
    const { result, of } = await run({ name: 'w', items: items('a'), fastCheck, fullCheck })
    const confirms = of('confirm')
    assert.equal(confirms.length, 1, what)
    assert.ok(confirms[0].prompt.includes(`run: \`${fullCheck || fastCheck}\`.`), what)
    assert.ok(!/skip/i.test(confirms[0].prompt), what)
    assert.equal(result.checksGreen, true, what)
  }
})

test('lenses review-verify could not review are passed on', async () => {
  const { result } = await run({ name: 'w', items: items('a') }, { review: { ...CLEAN_REVIEW, missingReviews: ['tests'] } })
  assert.deepEqual(result.missingReviews, ['tests'])
})

test('a branch the merger skipped stops the wave before the review', async () => {
  const merge = { ...merged(true, ['wave/w/a']), skipped: [{ branch: 'wave/w/b', reason: 'conflict in src/x.rs' }] }
  const { result, of, reviews } = await run({ name: 'w', items: items('a', 'b') }, { merge })
  assert.equal(result.stopped, true)
  assert.equal(result.checksGreen, false)
  assert.deepEqual(result.skipped, merge.skipped)
  assert.deepEqual(result.merged, ['wave/w/a'])
  assert.deepEqual([reviews.length, of('confirm').length], [0, 0])
})

test('the review fixes without a check of its own; Confirm runs the full check and checks the fixer head', async () => {
  const fail = { ok: false, head: HEAD_SHA, failures: 'test x failed' }
  const cases = [
    // [what, review result, Confirm result by round, checksGreen, headMismatch, repair rounds run]
    ['no findings: nothing to check against', CLEAN_REVIEW, { ok: true, head: HEAD_SHA }, true, undefined, 0],
    ['fixed, Confirm finds the fixer head', FIXED_REVIEW, { ok: true, head: HEAD_SHA }, true, undefined, 0],
    ['the fixer returned nothing', { ...FIXED_REVIEW, fixReport: 'the fixer returned nothing', fixHead: '' }, { ok: true, head: HEAD_SHA },
      false, { reported: '', actual: HEAD_SHA }, 0],
    ['the fixer reports another head', { ...FIXED_REVIEW, fixHead: 'd'.repeat(40) }, { ok: true, head: HEAD_SHA },
      false, { reported: 'd'.repeat(40), actual: HEAD_SHA }, 0],
    ['an older review-verify without fixHead', { ...FIXED_REVIEW, fixHead: undefined }, { ok: true, head: HEAD_SHA },
      false, { reported: '', actual: HEAD_SHA }, 0],
    // After a repair the head moves on: only the first round is held to the fixer's head.
    ['fixed, the full check fails once and a repair fixes it', FIXED_REVIEW,
      round => (round === 0 ? fail : { ok: true, head: 'e'.repeat(40) }), true, undefined, 1],
  ]
  for (const [what, review, confirm, green, mismatch, repairs] of cases) {
    const { result, of, reviews } = await run({ name: 'w', items: items('a'), fastCheck: 'fast', fullCheck: 'full' }, { review, confirm })
    assert.deepEqual(reviews.map(r => [r.args.fix, r.args.confirm, r.args.check, r.args.repairRounds]), [[true, false, 'fast', undefined]], what)
    assert.ok(of('confirm').every(c => c.prompt.includes('run: `full`.')), what)
    assert.equal(result.checksGreen, green, what)
    assert.deepEqual(result.headMismatch, mismatch, what)
    assert.equal(of('repair').length, repairs, what)
    assert.equal(result.fixReport, review.confirmed.length ? review.fixReport : undefined, what)
  }
})

test('every agent call names a model: opus for builders and fixers', async () => {
  const { calls } = await run({ name: 'w', docs: ['plan/p.md'], items: items('a', 'b', 'c'), repairRounds: 1 }, {
    merge: merged(true, ['wave/w/a', 'wave/w/b', 'wave/w/c']),
    review: FIXED_REVIEW,
    confirm: round => (round === 0 ? { ok: false, head: HEAD_SHA, failures: 'x' } : { ok: true, head: HEAD_SHA }),
  })
  assert.deepEqual(calls.map(c => `${c.label}:${c.model}`), [
    'tools:haiku', 'plan:sonnet', 'digest:sonnet', 'build:a:opus', 'build:b:opus', 'build:c:opus', 'merge:sonnet', 'confirm:0:haiku', 'repair:0:opus', 'confirm:1:haiku',
  ])
})

test('mode item builds with sonnet unless builderModel names another; spikes, fixers and reviewers keep theirs', async () => {
  const confirm = round => (round === 0 ? { ok: false, head: HEAD_SHA, failures: 'x' } : { ok: true, head: HEAD_SHA })
  for (const [builderModel, want] of [[undefined, 'sonnet'], ['opus', 'opus'], ['sonnet', 'sonnet'], ['haiku', 'haiku']]) {
    const { calls, reviews } = await run({ name: 'w', mode: 'item', items: items('a'), repairRounds: 1, builderModel }, { review: FIXED_REVIEW, confirm })
    assert.deepEqual(calls.map(c => `${c.label}:${c.model}`), ['tools:haiku', `build:a:${want}`, 'confirm:0:haiku', 'repair:0:opus', 'confirm:1:haiku'], String(builderModel))
    assert.equal(calls[1].effort, want === 'opus' ? 'medium' : 'high', String(builderModel))
    assert.equal('builderModel' in reviews[0].args, false, String(builderModel))
  }
  const spike = await run({ name: 'w', items: items('a'), mode: 'spike', fastCheck: 'check' })
  assert.equal(spike.of('build:')[0].model, 'opus', 'a spike builder stays opus')
})

test('the result carries one progress line per phase reached, with counts', async () => {
  const wave = await run({ name: 'w', items: items('a', 'b', 'c'), docs: ['plan/p.md'], fastCheck: 'fast' },
    { merge: merged(true, ['wave/w/a', 'wave/w/b', 'wave/w/c']), review: FIXED_REVIEW })
  assert.deepEqual(wave.result.progress, [
    'Plan check: 0 blocker, 0 minor gaps',
    'Digest: 1 documents',
    'Tools: 0 scripts, test runner none',
    'Build: 3 of 3 items complete',
    'Merge: 3 of 3 branches, origin/main merged in',
    'Review: 1 confirmed, 0 rejected, 0 unverified findings, fixed',
    'Confirm: checks green after 1 round(s)',
  ])
  const stopped = await run({ name: 'w', items: items('a', 'b') }, { build: id => built(id, id === 'b' ? 'partial' : 'complete') })
  assert.deepEqual(stopped.result.progress, ['Plan check: skipped', 'Digest: skipped', 'Tools: 0 scripts, test runner none, fast check not found', 'Build: 1 of 2 items complete'])
  const silent = await run({ name: 'w', items: items('a') }, { review: CLEAN_REVIEW, confirm: () => null })
  assert.equal(silent.result.progress.at(-1), 'Confirm: no result (the runner returned nothing) after 1 round(s)')
})

test('under 3 items no digest runs: builders read the plan and the review is pointed at it', async () => {
  const { calls, reviews, result } = await run({ name: 'w', docs: ['plan/p.md'], items: items('a'), mode: 'item', fastCheck: 'fast' })
  assert.equal(calls.filter(c => c.label === 'digest').length, 0)
  assert.deepEqual(result.progress.slice(0, 2), ['Plan check: skipped', 'Digest: skipped'])
  assert.match(calls.find(c => c.label === 'build:a').prompt, /The plan is in: plan\/p\.md/)
  assert.equal(reviews[0].args.digest, undefined)
  assert.deepEqual(reviews[0].args.docs, ['plan/p.md'], 'reviewers read docs, only the fixer reads context')
})

test('the review gets each item task as the spec, and Confirm checks out the target first', async () => {
  const fail = { ok: false, head: HEAD_SHA, failures: 'x' }
  const { of, reviews } = await run({ name: 'w', mode: 'item', items: [{ id: 'a', task: 'do a; change no other file' }], repairRounds: 1 },
    { review: FIXED_REVIEW, confirm: round => (round === 0 ? fail : { ok: true, head: HEAD_SHA }) })
  assert.match(reviews[0].args.context, /Item tasks \(the spec\)[^\n]*not fixed: the task excludes it[^\n]*\n\nItem a: do a; change no other file\n\n/)
  assert.deepEqual(reviews[0].args.items, [{ id: 'a', task: 'do a; change no other file' }])
  assert.equal(reviews[0].args.ask, undefined)
  const prompts = [...of('confirm'), ...of('repair')].map(c => c.prompt)
  assert.equal(prompts.length, 3)
  for (const p of prompts) assert.match(p, /First run `git worktree list`\. If a worktree has wave\/w\/a checked out, cd into it\./)
  assert.match(prompts[0], /report ok=false with failures starting "checkout: uncommitted changes"/)
  // The status command it names, run in a repo that does not ignore .claude/ and holds a builder's worktree.
  const status = /if `(git status [^`]+)` prints nothing/.exec(prompts[0])[1]
  const dir = mkdtempSync(join(tmpdir(), 'confirm-'))
  try {
    const sh = cmd => execSync(cmd, { cwd: dir, encoding: 'utf8', stdio: 'pipe' })
    sh('git init -q && git -c user.name=t -c user.email=t@t commit -q --allow-empty -m x && git worktree add -q .claude/worktrees/w1 -b w1')
    assert.notEqual(sh('git status --porcelain'), '')
    assert.equal(sh(status), '')
    writeFileSync(join(dir, '.claude/notes.md'), 'x')
    assert.equal(sh(status), '?? .claude/\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('with a digest the review gets the digest instead of the plan files, and each task whole', async () => {
  const task = `${'x'.repeat(500)}\nDone when:\n\n- y is set\n\n- ${'z'.repeat(700)}`
  const { reviews } = await run({ name: 'w', docs: ['plan/p.md'], items: ['a', 'b', 'c'].map(id => ({ id, task })), worth: 'g, 1 h' },
    { merge: merged(true, ['wave/w/a', 'wave/w/b', 'wave/w/c']) })
  assert.equal(reviews[0].args.digest, 'plan/w-digest.md')
  assert.equal(reviews[0].args.docs, undefined)
  assert.ok(reviews[0].args.context.includes(`\n\nItem a: ${task}\n\nItem b: ${task}\n\nItem c: ${task}\n\nBuilder summaries:\n`))
})

test('a checkout refused for uncommitted changes stops Confirm with no repair', async () => {
  const { of, result } = await run({ name: 'w', mode: 'item', items: items('a') },
    { confirm: () => ({ ok: false, head: HEAD_SHA, failures: 'checkout: uncommitted changes in README.md' }) })
  assert.equal(of('repair').length, 0)
  assert.equal(result.checksGreen, false)
  assert.equal(result.progress.at(-1), 'Confirm: checks not run (checkout: uncommitted changes in README.md) after 1 round(s)')
})

test('a throw after the first phases carries the progress so far', async () => {
  await assert.rejects(run({ name: 'w', items: items('a') }, { review: null }),
    /review-verify returned nothing for .*; progress: Plan check: skipped; Digest: skipped; Tools: 0 scripts, test runner none, fast check not found; Build: 1 of 1 items complete; Merge: /)
})

test('a spike asks for its question and ends with the retirement step', async () => {
  const { result, of } = await run({ name: 'w', items: items('a'), mode: 'spike', fastCheck: 'check' })
  assert.match(of('build:')[0].prompt, /question this spike answers/)
  assert.match(result.retire, /never merges: record the verdict in the repo, then delete the branch/)
})

test('a single item needs no worth line; a given one comes back in the result', async () => {
  const { result } = await run({ name: 'w', items: items('a'), fastCheck: 'check', worth: undefined })
  assert.equal(result.checksGreen, true)
  assert.equal('worth' in result, false)
  const wave = await run({ name: 'w', items: items('a', 'b'), fastCheck: 'check', worth: 'goal g, about 1 h' })
  assert.equal(wave.result.worth, 'goal g, about 1 h')
})

test('the plan check runs in a wave of 2+ items with docs, unless planCheck is false', async () => {
  const cases = [
    // [what, args, plan check runs]
    ['wave, 2 items, docs', { items: items('a', 'b'), docs: ['plan/p.md'] }, true],
    ['wave without docs', { items: items('a', 'b') }, false],
    ['wave of 1 item', { items: items('a'), docs: ['plan/p.md'] }, false],
    ['mode item', { mode: 'item', items: items('a'), docs: ['plan/p.md'] }, false],
    ['mode spike', { mode: 'spike', items: items('a'), docs: ['plan/p.md'] }, false],
    ['planCheck: false', { items: items('a', 'b'), docs: ['plan/p.md'], planCheck: false }, false],
  ]
  for (const [what, args, runs] of cases) {
    const { of, result } = await run({ name: 'w', fastCheck: 'check', ...args })
    assert.equal(of('plan').length, runs ? 1 : 0, what)
    assert.equal(result.planSummary, runs ? CLEAN_PLAN.summary : undefined, what)
  }
})

test('a blocker gap, or a gap on no single item, stops the wave before any build', async () => {
  const wave = { name: 'w', items: items('a', 'b'), docs: ['plan/p.md'], fastCheck: 'check' }
  const cases = [
    // [what, gap]
    ['a blocker on item a', { item: 'a', severity: 'blocker', gap: 'no file named for the parser' }],
    ['a minor gap on several items', { item: 'plan', severity: 'minor', gap: 'changelog entry not named' }],
    ['a minor gap on an unknown id', { item: 'zz', severity: 'minor', gap: 'gap on an unknown id' }],
  ]
  for (const [what, gap] of cases) {
    const { result, of, reviews } = await run(wave, { plan: { summary: 's', gaps: [gap] } })
    assert.equal(result.stopped, true, what)
    assert.equal(result.checksGreen, false, what)
    assert.deepEqual(result.planGaps, [gap], what)
    assert.deepEqual(result.progress, ['Plan check: 1 blocker, 0 minor gaps'], what)
    assert.deepEqual([of('build').length, of('digest').length, reviews.length], [0, 0, 0], what)
  }
})

test('a minor gap goes only to the builder of its item', async () => {
  const gaps = [{ item: 'a', severity: 'minor', gap: 'log level not named' }]
  const { result, of } = await run({ name: 'w', items: items('a', 'b'), docs: ['plan/p.md'], fastCheck: 'check' },
    { plan: { summary: 's', gaps }, merge: merged(true, ['wave/w/a', 'wave/w/b']) })
  assert.match(of('build:a')[0].prompt, /leaves these points open[^]*log level not named/)
  assert.ok(!of('build:b')[0].prompt.includes('leaves these points open'))
  assert.equal(result.progress[0], 'Plan check: 0 blocker, 1 minor gaps')
  assert.equal(result.checksGreen, true)
})

test('a plan check that returns nothing stops the run before any build', async () => {
  const err = await run({ name: 'w', items: items('a', 'b'), docs: ['plan/p.md'], fastCheck: 'check' }, { plan: null }).then(() => null, e => e)
  assert.match(err.message, /the plan check returned nothing: run it again, or pass planCheck: false; progress: $/)
  assert.deepEqual(err.calls.map(c => c.label), ['tools', 'plan'])
})

test('a task with more than one Riskiest line is refused before any agent runs', async () => {
  const task = 'do a\nRiskiest: the API takes a batch\n- Riskiest: the cache is warm'
  const err = await run({ name: 'w', mode: 'item', items: [{ id: 'a', task }] }).then(() => null, e => e)
  assert.match(err.message, /items\[0\]\.task has more than one "Riskiest:" line/)
  assert.equal(err.calls.length, 0)
  const one = await run({ name: 'w', mode: 'item', items: [{ id: 'a', task: 'do a\nRiskiest: the API takes a batch' }] })
  assert.match(one.of('build:a')[0].prompt, /Riskiest: the API takes a batch/)
})

test('builders report what they assumed; every result after the build carries it, and the review verdicts on Done when', async () => {
  const doneWhen = [{ item: 'a', line: 'x is set', verdict: 'MET', evidence: 'a.rs:3' }]
  const { of, reviews, result } = await run({ name: 'w', items: items('a', 'b') }, {
    build: id => ({ ...built(id), assumed: id === 'a' ? ['x defaults to 0'] : [] }),
    merge: merged(true, ['wave/w/a', 'wave/w/b']),
    review: { ...CLEAN_REVIEW, doneWhen },
  })
  assert.match(of('build:a')[0].prompt, /Report assumed: each choice you made where the task was silent/)
  assert.ok(of('build:a')[0].schema.required.includes('assumed'))
  assert.match(reviews[0].args.context, /\nBuilder assumptions \([^\n]*\):\n- a: x defaults to 0$/)
  assert.deepEqual(result.assumed, ['a: x defaults to 0'])
  assert.deepEqual(result.doneWhen, doneWhen)
  const assumed = id => ({ ...built(id, id === 'b' ? 'blocked' : 'complete'), assumed: [`${id} is new`] })
  const stopped = await run({ name: 'w', items: items('a', 'b') }, { build: assumed })
  assert.deepEqual(stopped.result.assumed, ['a: a is new', 'b: b is new'])
  const skipped = await run({ name: 'w', items: items('a', 'c') },
    { build: assumed, merge: { ...merged(true, ['wave/w/a']), skipped: [{ branch: 'wave/w/c', reason: 'conflict' }] } })
  assert.deepEqual(skipped.result.assumed, ['a: a is new', 'c: c is new'])
  const spike = await run({ name: 'w', mode: 'spike', items: items('a') }, { build: assumed })
  assert.deepEqual(spike.result.assumed, ['a: a is new'])
  const none = await run({ name: 'w', mode: 'item', items: items('a') })
  assert.doesNotMatch(none.reviews[0].args.context, /Builder assumptions/)
})

test('builders report problems; every result after the build carries them, a blocked item included', async () => {
  const build = id => ({ ...built(id, id === 'b' ? 'blocked' : 'complete'), problems: id === 'b' ? ['rg not installed'] : [] })
  const stopped = await run({ name: 'w', items: items('a', 'b') }, { build })
  assert.match(stopped.of('build:a')[0].prompt, /Report problems: only what in the environment got in the way.*Report notes: each instruction you did not follow/)
  assert.ok(stopped.of('build:a')[0].schema.required.includes('problems'))
  assert.equal(stopped.result.stopped, true)
  assert.deepEqual(stopped.result.problems, ['b: rg not installed'])
  assert.match(stopped.result.progress.join('\n'), /Build: 1 of 2 items complete, 1 problems reported/)
  const green = await run({ name: 'w', mode: 'item', items: items('a') }, { build: id => ({ ...built(id), problems: ['gh refused'] }) })
  assert.deepEqual(green.result.problems, ['a: gh refused'])
  const spike = await run({ name: 'w', mode: 'spike', items: items('a') }, { build: id => ({ ...built(id), problems: ['gh refused'] }) })
  assert.deepEqual(spike.result.problems, ['a: gh refused'])
  const tooled = await run({ name: 'w', items: items('a', 'b') }, { tools: { ...NO_TOOLS, problems: ['make not installed'] }, build: id => ({ ...built(id), problems: id === 'a' ? ['gh refused'] : [] }) })
  assert.match(tooled.of('tools')[0].prompt, /Report problems: only what in the environment.*Report notes:/)
  assert.ok(tooled.of('tools')[0].schema.required.includes('problems'))
  assert.deepEqual(tooled.result.problems, ['tools: make not installed', 'a: gh refused'])
  const none = await run({ name: 'w', mode: 'item', items: items('a') })
  assert.deepEqual(none.result.problems, [])
  assert.doesNotMatch(none.result.progress.join('\n'), /problems reported/)
})

test('the Confirm runner and the repair fixer report problems; the result and the Confirm line carry them', async () => {
  const { result, of } = await run({ name: 'w', mode: 'item', items: items('a'), repairRounds: 1 }, {
    build: id => ({ ...built(id), problems: ['gh refused'] }),
    confirm: round => (round === 0 ? { ok: false, head: HEAD_SHA, failures: 'x', problems: ['jest cache read-only'] } : { ok: true, head: HEAD_SHA, problems: [] }),
    repair: { summary: 'fixed x', problems: ['rg not installed'] },
  })
  for (const c of [of('confirm:0')[0], of('repair:0')[0]]) {
    assert.match(c.prompt, /Report problems: only what in the environment got in the way.*Report notes: each instruction you did not follow/)
    assert.ok(c.schema.required.includes('problems'))
  }
  assert.deepEqual(result.problems, ['a: gh refused', 'confirm:0: jest cache read-only', 'repair:0: rg not installed'])
  assert.match(result.progress.join('\n'), /Build: 1 of 1 items complete, 1 problems reported/)
  assert.match(result.progress.join('\n'), /Confirm: checks green after 2 round\(s\), 2 problems reported/)
  // Problems count also where Confirm stops early: a head mismatch, a refused checkout.
  const mismatch = await run({ name: 'w', mode: 'item', items: items('a') },
    { review: { ...FIXED_REVIEW, problems: ['fix: gh refused'] }, confirm: { ok: true, head: 'f'.repeat(40), problems: ['git lock held'] } })
  assert.ok(mismatch.result.headMismatch)
  assert.deepEqual(mismatch.result.problems, ['review fix: gh refused', 'confirm:0: git lock held'])
  assert.match(mismatch.result.progress.join('\n'), /Review: .*fixed, 1 problems reported/)
  assert.match(mismatch.result.progress.join('\n'), /after 1 round\(s\), 1 problems reported/)
  const refused = await run({ name: 'w', mode: 'item', items: items('a') },
    { confirm: { ok: false, head: HEAD_SHA, failures: 'checkout: uncommitted changes', problems: ['disk full'] } })
  assert.deepEqual(refused.result.problems, ['confirm:0: disk full'])
  const plain = await run({ name: 'w', mode: 'item', items: items('a'), repairRounds: 1 },
    { confirm: round => (round === 0 ? { ok: false, head: HEAD_SHA, failures: 'x' } : { ok: true, head: HEAD_SHA }) })
  assert.deepEqual(plain.result.problems, [])
  assert.doesNotMatch(plain.result.progress.join('\n'), /problems reported/)
})

test('agents report their own rule breaks as notes, apart from problems; every result carries them', async () => {
  const { result, of } = await run({ name: 'w', mode: 'item', items: items('a'), repairRounds: 1 }, {
    tools: { ...NO_TOOLS, notes: ['read the whole README'] },
    build: id => ({ ...built(id), problems: ['gh refused'], notes: ['skipped the fast check'] }),
    review: { ...CLEAN_REVIEW, notes: ['fix: committed twice'] },
    confirm: round => (round === 0 ? { ok: false, head: HEAD_SHA, failures: 'x', notes: ['did not cd to the given cwd'] } : { ok: true, head: HEAD_SHA }),
    repair: { summary: 'fixed x', problems: [], notes: ['pushed nothing'] },
  })
  for (const c of [of('build:a')[0], of('confirm:0')[0], of('repair:0')[0]]) assert.ok(c.schema.required.includes('notes'))
  assert.deepEqual(result.problems, ['a: gh refused'])
  assert.deepEqual(result.notes, ['tools: read the whole README', 'a: skipped the fast check', 'review fix: committed twice', 'confirm:0: did not cd to the given cwd', 'repair:0: pushed nothing'])
  const stopped = await run({ name: 'w', items: items('a', 'b') }, { build: id => ({ ...built(id, id === 'b' ? 'blocked' : 'complete'), notes: id === 'b' ? ['x'] : [] }) })
  assert.deepEqual(stopped.result.notes, ['b: x'])
})

test('a builder that saw 0 tests run is not complete, whatever it reported, and the wave stops before the merge', async () => {
  const { result, of } = await run({ name: 'w', items: items('a', 'b'), fastCheck: 'npm test' },
    { build: id => ({ ...built(id), tests: id === 'b' ? 'none ran' : 'ran' }) })
  assert.equal(result.stopped, true)
  assert.equal(of('merge').length, 0)
  assert.deepEqual(result.notComplete.map(n => [n.id, n.status, n.checksPassed, n.reason]), [['b', 'complete', false, '0 tests ran']])
  assert.match(of('build:a')[0].prompt, /A check that ran 0 tests has not passed: report checksPassed false\. Report tests: .*--passWithNoTests/)
})

test('a lint-only check still passes, and the progress lines say it ran no tests', async () => {
  const { result } = await run({ name: 'w', items: items('a'), fastCheck: 'npm run lint' },
    { build: id => ({ ...built(id), tests: 'no test step' }), review: CLEAN_REVIEW, confirm: { ok: true, head: HEAD_SHA, tests: 'no test step' } })
  assert.equal(result.checksGreen, true)
  assert.ok(result.progress.includes('Build: 1 of 1 items complete (no test step: a)'))
  assert.equal(result.progress.at(-1), 'Confirm: checks green (no test step) after 1 round(s)')
})

test('a Confirm check that ran 0 tests is red with "0 tests ran" and gets no repair', async () => {
  const { result, of } = await run({ name: 'w', items: items('a'), fastCheck: 'npm test', repairRounds: 2 },
    { review: CLEAN_REVIEW, confirm: { ok: true, head: HEAD_SHA, tests: 'none ran' } })
  assert.equal(result.checksGreen, false)
  assert.equal(result.lastFailures, '0 tests ran')
  assert.equal(of('repair:').length, 0)
  assert.equal(result.progress.at(-1), 'Confirm: checks red (0 tests ran) after 1 round(s)')
  assert.match(of('confirm:0')[0].prompt, /"none ran" when a test command ran 0 tests, even with exit code 0/)
})

test('Tools here: one runner per wave; every builder gets the capped list', async () => {
  const many = [`npm run ${'x'.repeat(50)}`, ...Array.from({ length: 20 }, (_, i) => `npm run script-${i}-${'y'.repeat(20)}`)]
  const { of } = await run({ name: 'w', items: items('a', 'b', 'c'), fastCheck: 'npm test', fullCheck: 'npm run ci' },
    { merge: merged(true, ['wave/w/a', 'wave/w/b', 'wave/w/c']), tools: { scripts: many, testRunner: 'vitest', check: 'ignored' } })
  assert.equal(of('tools').length, 1)
  assert.match(of('tools')[0].prompt, /check: ""\./, 'with a fastCheck the runner looks for none')
  const prompts = of('build:').map(c => c.prompt)
  assert.equal(prompts.length, 3)
  const block = prompts[0].match(/Tools here[\s\S]*?\n\n/)[0]
  for (const p of prompts) assert.ok(p.includes(block))
  assert.match(block, /- fast check: `npm test`; full check: `npm run ci`\n- test runner: vitest\n- scripts: /)
  assert.ok(block.length <= 602, `block of ${block.length} characters`)
  assert.match(block, /- test runner: vitest\n/, 'the cap never drops the test runner')
  const listed = block.match(/- scripts: (.*)/)[1].split(', ')
  assert.ok(listed.length >= 8 && listed.length <= 12, `${listed.length} scripts`)
  assert.ok(listed.every(e => /^npm run script-\d+-y{20}$/.test(e)), 'an entry is whole or dropped, never cut')
  assert.ok(!block.includes('ignored'))
})

test('Tools here: no runner and no list for one item with a fastCheck (the brief names the check already)', async () => {
  const { calls, of } = await run({ name: 'w', items: items('a'), mode: 'item', fastCheck: 'cargo test -q' }, { review: CLEAN_REVIEW })
  assert.equal(calls.some(c => c.label === 'tools'), false)
  assert.ok(!of('build:a')[0].prompt.includes('Tools here'))
  assert.match(of('build:a')[0].prompt, /run: `cargo test -q`, commit/)
})

test('"none ran" counts only on a check that passed: a failed one keeps its output, its repair and the checkout stop', async () => {
  const failed = await run({ name: 'w', items: items('a'), fastCheck: 'cargo test', repairRounds: 1 }, {
    review: CLEAN_REVIEW,
    confirm: round => (round === 0 ? { ok: false, head: HEAD_SHA, failures: 'error[E0425]', tests: 'none ran' } : { ok: true, head: HEAD_SHA, tests: 'ran' }),
  })
  assert.equal(failed.of('repair:').length, 1)
  assert.match(failed.of('repair:0')[0].prompt, /error\[E0425\]/)
  assert.equal(failed.result.checksGreen, true)
  const refused = await run({ name: 'w', items: items('a'), fastCheck: 'cargo test' },
    { review: CLEAN_REVIEW, confirm: { ok: false, head: HEAD_SHA, failures: 'checkout: uncommitted changes', tests: 'none ran' } })
  assert.equal(refused.result.progress.at(-1), 'Confirm: checks not run (checkout: uncommitted changes) after 1 round(s)')
  const blocked = await run({ name: 'w', items: items('a', 'b'), fastCheck: 'cargo test' },
    { build: id => ({ ...built(id, id === 'b' ? 'blocked' : 'complete', id !== 'b'), tests: 'none ran' }) })
  assert.deepEqual(blocked.result.notComplete.map(n => [n.id, n.reason]), [['a', '0 tests ran'], ['b', undefined]])
})

test('a spike whose check ran 0 tests reports checksPassed false', async () => {
  const { result } = await run({ name: 'w', items: items('a'), mode: 'spike', fastCheck: 'npm test' },
    { build: id => ({ ...built(id), tests: 'none ran' }) })
  assert.equal(result.checksPassed, false)
})

test('with a wrong fixer head and 0 tests, Confirm still reports the head mismatch', async () => {
  const { result } = await run({ name: 'w', items: items('a'), fastCheck: 'npm test' },
    { review: FIXED_REVIEW, confirm: { ok: true, head: 'd'.repeat(40), tests: 'none ran' } })
  assert.ok(result.headMismatch)
  assert.equal(result.checksGreen, false)
})

test('Tools here: a check the runner found replaces "find it in the README"; a silent runner leaves the old text', async () => {
  const found = await run({ name: 'w', items: items('a'), mode: 'item' },
    { review: CLEAN_REVIEW, tools: { scripts: ['make test'], testRunner: 'cargo nextest', check: 'make test' } })
  const p = found.of('build:a')[0].prompt
  assert.match(p, /run: `make test`, commit/)
  assert.ok(!p.includes('find it in the README'))
  assert.match(p, /- test runner: cargo nextest/)
  assert.equal(found.reviews[0].args.check, 'make test')
  assert.match(found.of('confirm:0')[0].prompt, /Then run: `make test`\./)
  const silent = await run({ name: 'w', items: items('a'), mode: 'item' }, { review: CLEAN_REVIEW, tools: null })
  assert.match(silent.of('build:a')[0].prompt, /find it in the README or build scripts/)
  assert.ok(!silent.of('build:a')[0].prompt.includes('Tools here'))
  assert.ok(silent.result.progress.includes('Tools: no result'))
})

test('the person\'s ask goes to review-verify verbatim; a non-string ask is refused before any agent runs', async () => {
  const { reviews } = await run({ name: 'w', mode: 'item', items: items('a'), ask: 'make a "quick"' })
  assert.equal(reviews[0].args.ask, 'make a "quick"')
  const err = await run({ name: 'w', mode: 'item', items: items('a'), ask: 3 }).then(() => null, e => e)
  assert.match(err.message, /ask must be a string/)
  assert.equal(err.calls.length, 0)
})
