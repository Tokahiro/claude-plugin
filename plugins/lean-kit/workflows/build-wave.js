// @ts-check
export const meta = {
  name: 'build-wave',
  description: 'Plan check -> digest plan -> build work items in parallel worktrees -> merge with the latest base -> review-verify-fix -> confirm/repair (modes: wave, item, spike)',
  whenToUse: 'Implementing a planned stage of several independent work items (mode wave), one item with review (mode item), or a quick unreviewed spike (mode spike). Args: {name, docs, items, mode?, base?, integration?, fastCheck, fullCheck, scopes?, ask?, repairRounds?, worth (wave of 2+ items: goal served and estimated cost), planCheck?, builderModel? (mode item: sonnet default, opus, haiku)}',
  phases: [{ title: 'Plan check' }, { title: 'Digest' }, { title: 'Build' }, { title: 'Merge' }, { title: 'Review' }, { title: 'Confirm' }],
}

// args: {
//   name: wave name, e.g. 'stage5'                (used for branch names and the digest file)
//   mode: 'wave' (default): every item, merge, review, confirm
//         'item': exactly one item; review-verify and confirm run on its branch, no merger
//         'spike': exactly one item; the builder checks its own work, no digest, no review, no confirm
//   docs: [paths]: plan/brief/notes files; condensed into a digest for 3 or more items, read directly below that, by
//     the builders and by the review
//   digestDir: where to write the digest (default: directory of the first doc)
//   items: [{id, task}]: independent work items, one builder each; branch wave/<name>/<id>. A task ends with
//     "Done when:" and a list of the checks that show it (indent a wrapped line), and quotes the owner's words where they set the behaviour (builders and the fixer read the task; pass those words as
//     ask too, since the reviewers read only the Done-when block). It may carry
//     one "Riskiest:" line, the assumption the item rests on: the builder tests it first and stops with one question if it fails
//   base: base branch (default 'main'); integration: branch to merge into (default 'wave/<name>/integration')
//   fastCheck: quick check command (e.g. 'cargo check -q && cargo test -q --lib')
//   fullCheck: full check command for Confirm (e.g. 'cargo xtask ci'; default: fastCheck)
//   scopes: optional [{key, focus}] review lenses (a plain string s means {key: s, focus: s}), passed through to review-verify
//   ask: optional, the person's words that set the behaviour, verbatim; passed to review-verify, whose reviewers and
//        skeptics read it (they get the item tasks' Done-when blocks, not the tasks or the builder summaries)
//   repairRounds: max confirm/repair rounds (default 2)
//   worth: one line, the goal the wave serves and its estimated cost; required in mode wave with 2 or more items; the result returns it
//   planCheck: false skips the plan check (default: on in mode wave with docs and 2 or more items)
//   builderModel: 'sonnet' (default), 'opus' or 'haiku'; mode item only (wave and spike builders stay opus). Fixers and
//     reviewers keep their models. Haiku is opt-in: in a test of builders it failed hidden tests in 2 of 15 runs,
//     once with a green result on an unchanged base
// }
// The plan check: a fresh reader (no history) paraphrases the plan and lists the gaps where a builder would have to guess,
// including a goal or item a builder could reasonably build another way.
// A blocker gap, or one on no single item, stops the run before any build (planGaps); a minor gap goes to the builder
// of its item. planSummary is the
// paraphrase: compare it with the intent, since a wrong paraphrase means an unclear plan.
// Any item that is not complete, with its check passing, stops the run after the builds: nothing is merged or reviewed,
// notComplete lists those items and built the complete branches, so they can be finished and the run repeated.
// A branch the merger skipped (a conflict it would not resolve) stops the run after the merge, before the review:
// skipped lists it. Either way checksGreen is false.
// Builders report what they assumed where the task was silent: every result after the build carries it as assumed, one
// `<item>: <choice>` line each, for the lead to check against the plan and the person's words. The review is blind, so
// of its agents only the fixer reads those lines. The result also carries the review's Done-when verdicts (doneWhen).
// Builders also report problems: what in the environment
// got in the way (missing tool, refused command, a tool that failed without an error); every result after the build
// carries them as problems, one `<item>: <problem>` line each, so the lead can log them for /lean-kit:audit and sweep.
// So does the tools runner (`tools: <problem>`, first). The review's fixer, the Confirm runner and the repair fixer report them too, as `review fix: <problem>`,
// `confirm:<round>: <problem>` and `repair:<round>: <problem>`.
// Each agent's own rule breaks (an instruction it did not follow) go in notes, never in problems, labelled the same way.
// A check that ran 0 tests (exit 0 with --passWithNoTests, a filter that matched nothing, cargo "running 0 tests") is a
// failed check with the reason "0 tests ran": the builder's item is not complete, and Confirm is red with no repair. A
// check with no test step (lint or build only) still passes, and the progress line says "no test step".
// Builders get a "Tools here" list made once per run by one haiku runner (when 2+ items build, or no fastCheck is given):
// the fast and full check, the repo's script names and its test runner, capped at TOOLS_CUT characters (~150 tokens).
// checksGreen is true only when Confirm's full check passed and, after the review fixed findings, Confirm found the
// branch at the head the review's fixer reported (headMismatch otherwise); fixReport says what the fixer did.
/**
 * @typedef {'wave' | 'item' | 'spike'} Mode
 * @typedef {{ id: string, task: string }} WorkItem
 * @typedef {{ key: string, focus: string }} Scope
 * @typedef {{ name: string, mode?: Mode, docs?: string[], digestDir?: string, items: WorkItem[], base?: string, integration?: string,
 *   fastCheck?: string, fullCheck?: string, scopes?: Array<Scope | string>, ask?: string, repairRounds?: number, worth?: string, planCheck?: boolean,
 *   builderModel?: 'opus' | 'sonnet' | 'haiku' }} WaveArgs
 * @typedef {{ item: string, severity: 'blocker' | 'minor', gap: string }} PlanGap
 * @typedef {{ summary: string, gaps: PlanGap[] }} PlanChecked
 * @typedef {{ status: 'complete' | 'partial' | 'blocked', branch: string, head: string, summary: string, checksPassed: boolean,
 *   assumed?: string[], problems?: string[], notes?: string[], tests?: 'ran' | 'none ran' | 'no test step' }} Built
 * @typedef {{ id: string, status: string, checksPassed: boolean, branch: string, summary: string, reason?: string }} NotComplete
 * @typedef {{ scripts: string[], testRunner: string, check: string, problems?: string[], notes?: string[] }} Tools
 * @typedef {{ ref: string, merged: boolean, reason?: string }} BaseMerge
 * @typedef {{ head: string, merged: string[], skipped: { branch: string, reason: string }[], baseMerge: BaseMerge }} Merged
 * @typedef {{ confirmed: unknown[], rejected: unknown[], unverified: unknown[], missingReviews?: string[], fixReport?: string,
 *   fixHead?: string, doneWhen?: unknown[], problems?: string[], notes?: string[] }} Reviewed
 * @typedef {{ ok: boolean, head?: string, failures?: string, tests?: 'ran' | 'none ran' | 'no test step', problems?: string[], notes?: string[] }} Check
 * @typedef {{ summary: string, problems: string[], notes?: string[] }} Repaired
 */

const MODES = ['wave', 'item', 'spike']
const KNOWN_ARGS = ['name', 'mode', 'docs', 'digestDir', 'items', 'base', 'integration', 'fastCheck', 'fullCheck', 'scopes', 'ask', 'repairRounds', 'worth', 'planCheck', 'builderModel']
const BUILDER_MODELS = ['opus', 'sonnet', 'haiku']
const RISKIEST = /^[ \t-]*Riskiest:/gim

/**
 * A name git accepts as one component of wave/<name>/<id>: letters, digits, `.`, `_` and `-`, starting with a letter or
 * digit, with no `..`, no trailing `.` and no `.lock` ending (git check-ref-format refuses those).
 * @param {unknown} s
 */
const branchSafe = s => typeof s === 'string' && /^[A-Za-z0-9][\w.-]*$/.test(s) && !s.includes('..') && !s.endsWith('.') && !/\.lock$/i.test(s)

/**
 * Full SHAs, or one a prefix of the other (at least 7 characters): the same rule as review-verify's.
 * @param {string | undefined} a
 * @param {string | undefined} b
 */
function sameCommit(a, b) {
  const x = (a || '').trim().toLowerCase(), y = (b || '').trim().toLowerCase()
  return x.length >= 7 && y.length >= 7 && (x.startsWith(y) || y.startsWith(x))
}

/**
 * The same rule as review-verify's: a non-empty string, or {key, focus} with both non-empty.
 * @param {any} s
 */
const scopeOk = s => (typeof s === 'string' && !!s.trim()) ||
  (!!s && typeof s === 'object' && typeof s.key === 'string' && !!s.key.trim() && typeof s.focus === 'string' && !!s.focus.trim())

const WORTH_RULE = 'worth must be one line: the goal this wave serves and its estimated cost (time range from the repo record, rough tokens)'

/**
 * Lists every problem with the args, so a bad call fails before any agent runs.
 * @param {any} a
 * @returns {string[]}
 */
function argProblems(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return ['args must be an object']
  /** @type {string[]} */
  const p = []
  const unknown = Object.keys(a).filter(k => !KNOWN_ARGS.includes(k))
  if (unknown.length) p.push(`unknown args: ${unknown.join(', ')} (known: ${KNOWN_ARGS.join(', ')})`)
  if (!branchSafe(a.name)) p.push('name must be a branch-safe string (letters, digits, . _ -; no "..", no trailing "." or ".lock")')
  if (a.mode !== undefined && !MODES.includes(a.mode)) p.push(`mode must be one of ${MODES.join(', ')}, got ${JSON.stringify(a.mode)}`)
  if (!Array.isArray(a.items) || !a.items.length) p.push('items must be a non-empty array of {id, task}')
  else {
    a.items.forEach((/** @type {any} */ it, /** @type {number} */ i) => {
      if (!it || !branchSafe(it.id)) p.push(`items[${i}].id must be a branch-safe string`)
      else if (it.id === 'integration') p.push(`items[${i}].id 'integration' is the default integration branch's name`)
      if (!it || typeof it.task !== 'string' || !it.task.trim()) p.push(`items[${i}].task must be a non-empty string`)
      else if ((it.task.match(RISKIEST) || []).length > 1) p.push(`items[${i}].task has more than one "Riskiest:" line; keep the one a failed test would stop the build on`)
    })
    const ids = a.items.map((/** @type {any} */ it) => it && it.id)
    const dup = [...new Set(ids.filter((/** @type {any} */ id, /** @type {number} */ i) => ids.indexOf(id) !== i))]
    if (dup.length) p.push(`duplicate item ids: ${dup.join(', ')}`)
    if ((a.mode === 'item' || a.mode === 'spike') && a.items.length !== 1) p.push(`mode ${a.mode} takes exactly one item, got ${a.items.length}`)
    if ((a.mode ?? 'wave') === 'wave' && a.items.length >= 2 && a.worth === undefined) p.push(WORTH_RULE)
  }
  if (a.docs !== undefined && (!Array.isArray(a.docs) || a.docs.some((/** @type {any} */ d) => typeof d !== 'string' || !d.trim()))) p.push('docs must be an array of paths')
  if (a.ask !== undefined && typeof a.ask !== 'string') p.push(`ask must be a string, got ${JSON.stringify(a.ask)}`)
  if (a.worth !== undefined && (typeof a.worth !== 'string' || !a.worth.trim() || /[\r\n]/.test(a.worth))) p.push(WORTH_RULE)
  for (const k of ['digestDir', 'base', 'integration', 'fastCheck', 'fullCheck']) {
    if (a[k] !== undefined && (typeof a[k] !== 'string' || !a[k].trim())) p.push(`${k} must be a non-empty string`)
  }
  if (typeof a.integration === 'string' && typeof a.name === 'string' && Array.isArray(a.items)) {
    // Git keeps refs as paths: wave/x cannot exist next to wave/x/<id>, nor the other way round.
    const clash = a.items.map((/** @type {any} */ it) => `wave/${a.name}/${it && it.id}`)
      .filter((/** @type {string} */ b) => b === a.integration || b.startsWith(`${a.integration}/`) || a.integration.startsWith(`${b}/`))
    if (clash.length) p.push(`integration ${a.integration} clashes with the item branch ${clash[0]} (git cannot hold both refs)`)
  }
  if (a.scopes !== undefined && a.scopes !== null && (!Array.isArray(a.scopes) || !a.scopes.length || !a.scopes.every(scopeOk))) {
    p.push('scopes must be a non-empty array of {key, focus} objects or strings')
  }
  if (a.planCheck !== undefined && typeof a.planCheck !== 'boolean') p.push('planCheck must be true or false')
  if (a.builderModel !== undefined) {
    if (!BUILDER_MODELS.includes(a.builderModel)) p.push(`builderModel must be one of ${BUILDER_MODELS.join(', ')}, got ${JSON.stringify(a.builderModel)}`)
    else if (a.mode !== 'item') p.push('builderModel is valid in mode item only')
  }
  if (a.repairRounds !== undefined && !(Number.isInteger(a.repairRounds) && a.repairRounds >= 0)) p.push('repairRounds must be a whole number >= 0')
  return p
}

const problems = argProblems(args)
if (problems.length) throw new Error(`build-wave: bad args:\n- ${problems.join('\n- ')}`)

/** @type {WaveArgs} */
const A = args
/** @type {Mode} */
const MODE = A.mode || 'wave'
const BASE = A.base || 'main'
const INTEGRATION = A.integration || `wave/${A.name}/integration`
const DOCS = A.docs || []
const WORTH = A.worth === undefined ? {} : { worth: A.worth }
const ROUNDS = A.repairRounds ?? 2
const BUILDER_MODEL = A.builderModel || (MODE === 'item' ? 'sonnet' : 'opus')
// Medium was tested on opus only (docs/results.md): the other models stay at high.
/** @type {Effort} */
const BUILDER_EFFORT = BUILDER_MODEL === 'opus' ? 'medium' : 'high'
// A digest only pays off when several builders read it: with fewer, each builder reads the documents itself and the
// review is pointed at them, one handoff fewer (a spike never digests).
const DIGEST_MIN_ITEMS = 3
const USE_DIGEST = DOCS.length > 0 && MODE !== 'spike' && A.items.length >= DIGEST_MIN_ITEMS
const USE_PLAN_CHECK = A.planCheck !== false && DOCS.length > 0 && MODE === 'wave' && A.items.length >= 2
const DIR = A.digestDir || (DOCS[0] ? DOCS[0].replace(/[\\/][^\\/]*$/, '') : '.')
const DIGEST = `${DIR}/${A.name}-digest.md`
// The Tools here list: one runner per run, only where it saves reads (2+ builders) or finds the missing fast check.
const USE_TOOLS = A.items.length >= 2 || !A.fastCheck
// The list's caps: script names, characters per entry (longer ones are dropped), and the whole block (~150 tokens).
const TOOLS_MAX = 12
const TOOL_CUT = 40
const TOOLS_CUT = 600
// A test command that exits 0 with no test run proves nothing (the same rule as review-verify's).
const TESTS_RULE = 'Report tests: "ran" when at least one test ran; "none ran" when a test command ran 0 tests, even with exit code 0 ' +
  '(--passWithNoTests, a filter that matched nothing, cargo "running 0 tests" in every target, pytest "no tests ran"); "no test step" when the check only lints or builds.'
const ZERO_TESTS = '0 tests ran'
/** @type {ObjectSchema['properties']} */
const TESTS = { type: 'string', enum: ['ran', 'none ran', 'no test step'] }
const PRE = USE_DIGEST
  ? `Read ${DIGEST} first. Open the full documents (${DOCS.join(', ')}) only if the digest is not enough for a specific question.`
  : DOCS.length ? `The plan is in: ${DOCS.join(', ')}. Read only the parts your item needs.` : ''

/** @param {WorkItem} it */
const branchOf = it => `wave/${A.name}/${it.id}`

const PROBLEMS = { type: 'array', items: { type: 'string' } }
const PROBLEMS_RULE = 'Report problems: only what in the environment got in the way (missing tool, refused command, a tool that failed without an error), one line each ([] if none). Report notes: each instruction you did not follow (a rule break of yours, never a problem), one line each ([] if none).'
/** @param {string} label @param {{ problems?: string[], notes?: string[], assumed?: string[] } | null | undefined} r an agent result @param {'problems' | 'notes' | 'assumed'} [key] */
const problemLines = (label, r, key = 'problems') => (r && Array.isArray(r[key]) ? r[key].map(p => `${label}: ${p}`) : [])
/** @param {string} label @param {{ notes?: string[] } | null | undefined} r */
const noteLines = (label, r) => problemLines(label, r, 'notes')
/** @type {ObjectSchema} */
const BUILT = {
  type: 'object', required: ['status', 'branch', 'head', 'summary', 'checksPassed', 'assumed', 'problems', 'notes', 'tests'],
  properties: {
    status: { type: 'string', enum: ['complete', 'partial', 'blocked'] },
    branch: { type: 'string' }, head: { type: 'string' }, summary: { type: 'string' }, checksPassed: { type: 'boolean' },
    assumed: { type: 'array', items: { type: 'string' } }, problems: PROBLEMS, notes: PROBLEMS, tests: TESTS,
  },
}
/** @type {ObjectSchema} */
const PLAN_CHECKED = {
  type: 'object', required: ['summary', 'gaps'],
  properties: { summary: { type: 'string' },
    gaps: { type: 'array', items: { type: 'object', required: ['item', 'severity', 'gap'],
      properties: { item: { type: 'string' }, severity: { type: 'string', enum: ['blocker', 'minor'] }, gap: { type: 'string' } } } } },
}
/** @type {ObjectSchema} */
const MERGED = {
  type: 'object', required: ['head', 'merged', 'skipped', 'baseMerge'],
  properties: { head: { type: 'string' }, merged: { type: 'array', items: { type: 'string' } },
    skipped: { type: 'array', items: { type: 'object', properties: { branch: { type: 'string' }, reason: { type: 'string' } } } },
    baseMerge: { type: 'object', required: ['ref', 'merged'],
      properties: { ref: { type: 'string' }, merged: { type: 'boolean' }, reason: { type: 'string' } } } },
}
/** @type {ObjectSchema} */
const CHECK = {
  type: 'object', required: ['ok', 'head', 'tests', 'problems', 'notes'],
  properties: { ok: { type: 'boolean' }, head: { type: 'string' }, failures: { type: 'string' }, tests: TESTS, problems: PROBLEMS, notes: PROBLEMS },
}
/** @type {ObjectSchema} */
const REPAIRED = { type: 'object', required: ['summary', 'problems', 'notes'], properties: { summary: { type: 'string' }, problems: PROBLEMS, notes: PROBLEMS } }
/** @type {ObjectSchema} */
const TOOLS = {
  type: 'object', required: ['scripts', 'testRunner', 'check', 'problems', 'notes'],
  properties: { scripts: { type: 'array', items: { type: 'string' } }, testRunner: { type: 'string' }, check: { type: 'string' }, problems: PROBLEMS, notes: PROBLEMS },
}

// One line per phase reached, with its counts: the caller sets its status checklist from these when the run ends.
/** @type {string[]} */
const progress = []

// Started before the plan check and awaited before the build, so it adds no wait. A runner that returns nothing
// leaves the builders without the list, as before. When the plan check stops the run, its result is thrown away
// (one haiku run lost, accepted).
/** @type {Promise<Tools | null>} */
const toolsJob = !USE_TOOLS ? Promise.resolve(null) : agent('List the tools this repo has; run no build, test or install. Read package.json ' +
  '"scripts", Makefile and justfile targets, .cargo/config.toml [alias] and other task files at the root. scripts: each as the command ' +
  `to type (e.g. "npm run lint", "make test", "just ci", "cargo xtask"), at most ${TOOLS_MAX}, the most useful first. testRunner: the ` +
  'test runner that is installed (e.g. vitest in node_modules/.bin, pytest, cargo nextest), or "" if none. check: ' +
  (A.fastCheck ? '"". ' : 'the quickest command from those files that builds and runs the unit tests, or "" if none fits. ') + PROBLEMS_RULE,
{ agentType: 'lean-kit:runner', model: 'haiku', schema: TOOLS, phase: 'Plan check', label: 'tools' }).catch(() => null)

phase('Plan check')
/** @type {PlanChecked | null} */
let plan = null
if (USE_PLAN_CHECK) {
  plan = await agent(`You know nothing about this project except these files. Plan: ${DOCS.join(', ')}.\nWork items:\n${A.items.map(i => `- ${i.id}: ${i.task}`).join('\n')}\n` +
    'summary: in 3 to 6 sentences of your own words, what the plan builds and why, from the files alone.\n' +
    'gaps: each place where a builder would have to make a design choice the plan does not settle: no file or module named, ' +
    'no signature or data shape another item depends on, no way to tell when the item is done (no "Done when" list), a behaviour ' +
    'the owner set given only in other words (quote the owner), two items changing the same thing ' +
    'without saying how. Also list each goal or item a builder could reasonably build another way: in gap, name that ' +
    'reading and the assumption behind it; skip readings whose builds differ only in detail. item: the work item id, or "plan" when the gap involves more than one item. severity blocker: a wrong ' +
    'guess means rework; minor: the builder of that one item can decide it safely. Do not judge whether the design is good; ' +
    'read code only to check that a named file or symbol exists.',
  { agentType: 'lean-kit:reader', model: 'sonnet', schema: PLAN_CHECKED, phase: 'Plan check', label: 'plan' })
  if (!plan) throw new Error(`the plan check returned nothing: run it again, or pass planCheck: false; progress: ${progress.join('; ')}`)
}
const planGaps = plan ? plan.gaps : []
// Builders run in parallel, so a gap on no single known item (several items, or an id the reader got wrong) would be
// decided differently by each: it blocks like a blocker.
const blockers = planGaps.filter(g => g.severity === 'blocker' || !A.items.some(i => i.id === g.item))
const PLAN = plan ? { planSummary: plan.summary, planGaps } : {}
progress.push(!plan ? 'Plan check: skipped' : `Plan check: ${blockers.length} blocker, ${planGaps.length - blockers.length} minor gaps`)
// Fail closed: a builder that has to guess a design choice builds the wrong thing; settle the plan first.
if (blockers.length) {
  log(`stopped before the build, plan gaps: ${blockers.map(g => `${g.item}: ${g.gap}`).join('; ')}`)
  // @ts-ignore TS1108
  return { progress, ...WORTH, ...PLAN, mode: MODE, stopped: true, target: null, built: [], merged: [], skipped: [], notComplete: [], checksGreen: false }
}

phase('Digest')
if (USE_DIGEST) {
  await agent(`Condense these documents into a digest at ${DIGEST}: ${DOCS.join(', ')}. Wave: ${A.name}. Work items: ${A.items.map(i => i.id).join(', ')}.`,
    { agentType: 'lean-kit:digest-writer', model: 'sonnet', phase: 'Digest', label: 'digest' })
}
progress.push(USE_DIGEST ? `Digest: ${DOCS.length} documents` : 'Digest: skipped')

phase('Build')
/** @type {Tools | null} */
const tools = await toolsJob
// An entry longer than TOOL_CUT is dropped, not cut: a cut command would not run.
/** @param {unknown} s */
const clean = s => String(s).replace(/\s+/g, ' ').trim()
const FAST_CMD = A.fastCheck || (tools && typeof tools.check === 'string' && tools.check.trim()) || ''
const FULL_CMD = A.fullCheck || FAST_CMD
// A given command goes in backticks, so the sentence's own punctuation never reads as part of it.
const FAST = FAST_CMD ? `\`${FAST_CMD}\`` : 'the project\'s fast check (find it in the README or build scripts)'
const FULL = FULL_CMD ? `\`${FULL_CMD}\`` : FAST
const runner = tools && typeof tools.testRunner === 'string' && clean(tools.testRunner).length <= TOOL_CUT ? clean(tools.testRunner) : ''
const TOOLS_HEAD = 'Tools here (use these; do not reach for a script, task runner or test runner the repo lacks):'
const headLines = [
  FAST_CMD ? `- fast check: ${FAST}${FULL_CMD !== FAST_CMD ? `; full check: ${FULL}` : ''}` : '',
  runner ? `- test runner: ${runner}` : '',
].filter(Boolean)
// Scripts come last and take whole entries while the block stays within TOOLS_CUT, so no line is cut.
/** @type {string[]} */
const scripts = []
let room = TOOLS_CUT - [TOOLS_HEAD, ...headLines].join('\n').length - '\n- scripts: '.length
for (const raw of tools && Array.isArray(tools.scripts) ? tools.scripts : []) {
  const t = clean(raw)
  const cost = t.length + (scripts.length ? 2 : 0)
  if (!t || t.length > TOOL_CUT || cost > room) continue
  if (scripts.push(t) === TOOLS_MAX) break
  room -= cost
}
const toolLines = [...headLines, scripts.length ? `- scripts: ${scripts.join(', ')}` : '']
  .filter(Boolean)
// Without scripts or a test runner the list would only repeat the check the brief already names.
const TOOLS_HERE = scripts.length || runner ? `${TOOLS_HEAD}\n${toolLines.join('\n')}\n\n` : ''
if (USE_TOOLS) progress.push(tools ? `Tools: ${scripts.length} scripts, test runner ${runner || 'none'}${!A.fastCheck ? `, fast check ${FAST_CMD ? 'found' : 'not found'}` : ''}` : 'Tools: no result')
const STATUS_RULE = 'Report status complete only when the whole item is done and the check passes; partial when part of it is done (say what is left); blocked when you could not go on (say why). ' +
  `A check that ran 0 tests has not passed: report checksPassed false. ${TESTS_RULE}\n` +
  'Report assumed: each choice you made where the task was silent, one line each ([] if none). ' + PROBLEMS_RULE
const MODE_RULE = {
  wave: '',
  // review-verify then works on this branch from the main checkout, which git refuses while a worktree has it checked out.
  item: `\nWhen you have committed, run \`git checkout -q --detach\` so the branch is free for the review that follows.`,
  spike: '\nThis is a spike: no review follows, so check your own work. Run the check, read your diff once against the task, and say in the summary what you verified and what you did not. Start the summary with the question this spike answers.',
}[MODE]
/** @param {WorkItem} it */
const openPoints = it => {
  const own = planGaps.filter(g => g.item === it.id)
  return own.length ? `\nThe plan leaves these points open; decide each and say how in your summary:\n${own.map(g => `- ${g.gap}`).join('\n')}` : ''
}
/** @type {Array<Built | null>} */
const results = await pipeline(A.items, it =>
  agent(`${PRE}\n\n${TOOLS_HERE}Work item ${it.id}: ${it.task}${openPoints(it)}\nCreate branch ${branchOf(it)} from ${BASE}, implement, run: ${FAST}, commit. Do not push.\n${STATUS_RULE}${MODE_RULE}`,
    { agentType: 'lean-kit:builder', model: BUILDER_MODEL, effort: BUILDER_EFFORT, schema: BUILT, isolation: 'worktree', phase: 'Build', label: `build:${it.id}` }),
)
// pipeline keeps the items' order, so results pair with items by index, whatever branch name a builder reports.
const outcomes = A.items.map((item, i) => ({ item, built: results[i] || null }))
// A builder that saw 0 tests run has no passing check, whatever it reported as checksPassed.
/** @param {Built | null} b */
const zeroTests = b => !!b && b.checksPassed && b.tests === 'none ran'
const complete = outcomes.filter(o => o.built && o.built.status === 'complete' && o.built.checksPassed && !zeroTests(o.built))
/** @type {NotComplete[]} */
const notComplete = outcomes.filter(o => !complete.includes(o)).map(({ item, built }) => ({
  id: item.id,
  status: built ? built.status : 'no result',
  checksPassed: !!(built && built.checksPassed) && !zeroTests(built),
  branch: built ? built.branch : branchOf(item),
  summary: built ? built.summary : 'the builder returned nothing',
  ...(zeroTests(built) ? { reason: ZERO_TESTS } : {}),
}))
/** @param {{ item: WorkItem, built: Built | null }} o */
const builtBranch = o => (o.built ? o.built.branch : branchOf(o.item))
// The tools runner's and every builder's problems, complete or not: a blocked item is where they matter most.
const reported = [...problemLines('tools', tools), ...outcomes.flatMap(o => problemLines(o.item.id, o.built))]
// Their own rule breaks, labelled the same way: the lead logs them as rule breaks, not as environment trouble.
const noted = [...noteLines('tools', tools), ...outcomes.flatMap(o => noteLines(o.item.id, o.built))]
// What they chose where the task was silent: the lead's to check, as the blind reviewers never see it.
const assumed = outcomes.flatMap(o => problemLines(o.item.id, o.built, 'assumed'))
const noTestStep = complete.filter(o => o.built && o.built.tests === 'no test step').map(o => o.item.id)
progress.push(`Build: ${complete.length} of ${A.items.length} items complete${noTestStep.length ? ` (no test step: ${noTestStep.join(', ')})` : ''}${reported.length ? `, ${reported.length} problems reported` : ''}`)

if (MODE === 'spike') {
  const { item, built } = outcomes[0]
  // The runtime runs the body inside an async function, so a top-level return is valid there.
  // @ts-ignore TS1108
  return { progress, ...WORTH, ...PLAN, mode: MODE, item: item.id, ...(built ? { ...built, checksPassed: built.checksPassed && !zeroTests(built) } : { status: 'no result', branch: branchOf(item), checksPassed: false }), notComplete, assumed, problems: reported, notes: noted,
    retire: 'The spike branch is unreviewed, so it never merges: record the verdict in the repo, then delete the branch; if the decision keeps the approach, rebuild it as a reviewed item.' }
}
// Fail closed: a wave with an unfinished item is not green, so it stops here instead of merging the rest.
if (notComplete.length) {
  log(`stopped before the merge, not complete: ${notComplete.map(n => `${n.id} (${n.status}${n.reason ? `, ${n.reason}` : n.status === 'complete' ? ', check failed' : ''})`).join(', ')}`)
  // @ts-ignore TS1108
  return { progress, ...WORTH, ...PLAN, mode: MODE, stopped: true, target: null, built: complete.map(builtBranch), merged: [], skipped: [], notComplete, assumed, problems: reported, notes: noted, checksGreen: false }
}

phase('Merge')
const TARGET = MODE === 'wave' ? INTEGRATION : builtBranch(complete[0])
/** @type {Merged | null} */
let merge = null
if (MODE === 'wave') {
  const branches = complete.map(builtBranch)
  merge = await agent(`Create ${INTEGRATION} from ${BASE} and merge, in order: ${branches.join(', ')}. Fast check after each merge: ${FAST}.\n` +
    `Then bring in the latest base, so the review sees what will really land: \`git fetch -q origin ${BASE}\` and merge origin/${BASE} into ${INTEGRATION}, ` +
    `with the fast check after it too. With no origin remote, skip this step. Report it in baseMerge (ref, merged, and the reason when not merged).`,
  { agentType: 'lean-kit:merger', model: 'sonnet', schema: MERGED, phase: 'Merge', label: 'merge' })
  if (!merge) throw new Error(`merge agent returned nothing; built branches: ${branches.join(', ')}; progress: ${progress.join('; ')}`)
  if (!merge.baseMerge.merged) log(`${merge.baseMerge.ref} not merged into ${INTEGRATION}: ${merge.baseMerge.reason || 'no reason given'}`)
  progress.push(`Merge: ${merge.merged.length} of ${branches.length} branches, ${merge.baseMerge.ref} ${merge.baseMerge.merged ? 'merged in' : 'not merged'}`)
  // Fail closed: an item left out of the integration branch is as missing as one that was never finished.
  if (merge.skipped.length) {
    log(`stopped after the merge, skipped: ${merge.skipped.map(s => `${s.branch} (${s.reason})`).join('; ')}`)
    // @ts-ignore TS1108
    return { progress, ...WORTH, ...PLAN, mode: MODE, stopped: true, target: INTEGRATION, integration: INTEGRATION, built: branches,
      merged: merge.merged, skipped: merge.skipped, baseMerge: merge.baseMerge, notComplete, assumed, problems: reported, notes: noted, checksGreen: false }
  }
} else progress.push('Merge: none (one item)')

phase('Review')
// Installed as a plugin the workflow is namespaced; a copy in ~/.claude/workflows is not.
// review-verify fixes confirmed findings itself (its fixer runs the fast check) but runs no check of its own
// (confirm: false): Confirm below runs the full check once and checks the fixer's head.
// Once origin/<base> is merged in, the review diffs against it: the local base may lag behind it, and its
// merge-base would put upstream commits into the reviewed (and fixed) diff.
const REVIEW_BASE = merge && merge.baseMerge.merged ? `origin/${BASE}` : BASE
const reviewArgs = {
  cwd: '.', base: REVIEW_BASE, head: TARGET, digest: USE_DIGEST ? DIGEST : undefined, docs: !USE_DIGEST && DOCS.length ? DOCS : undefined,
  scopes: A.scopes, ask: A.ask || undefined,
  fix: true, check: FAST_CMD || undefined, confirm: false,
  // The item tasks are the spec: without them the review asks for what a task forbids, and its fixer does it.
  // Only the fixer reads the context; reviewers and skeptics get just the Done-when block of each of these items.
  items: complete.map(o => ({ id: o.item.id, task: o.item.task })),
  context: `Build ${MODE} ${A.name}.` +
    `\nItem tasks (the spec). A finding stays a finding when its fix needs a change a task excludes; the fixer then leaves it unfixed and reports it as "not fixed: the task excludes it".\n\n` +
    `${complete.map(o => `Item ${o.item.id}: ${o.item.task}`).join('\n\n')}` +
    `\n\nBuilder summaries:\n${complete.map(o => `- ${o.built && o.built.branch}: ${o.built && o.built.summary}`).join('\n')}` +
    (assumed.length ? `\nBuilder assumptions (choices the task left open):\n${assumed.map(a => `- ${a}`).join('\n')}` : ''),
}
/** @type {Reviewed} */
let review
try { review = await workflow('lean-kit:review-verify', reviewArgs) } catch (err) {
  // Fall back only when the namespaced name is unknown; a real failure must surface, not run twice.
  if (!/unknown|not found|no (saved )?workflow/i.test(String(err))) throw err
  review = await workflow('review-verify', reviewArgs)
}
// A throw carries the phases reached, so the caller can still set its status checklist.
if (!review) throw new Error(`review-verify returned nothing for ${TARGET}; progress: ${progress.join('; ')}`)
const missingReviews = review.missingReviews || []
if (missingReviews.length) log(`not reviewed: ${missingReviews.join(', ')} (the reviewer returned nothing)`)
// With confirmed findings the review ran its fixer; its reported head ('' or missing: it returned nothing) is
// what the first Confirm round must find, or the fix is not verified.
const FIXED = review.confirmed.length > 0
const fixHead = FIXED ? review.fixHead || '' : undefined
if (FIXED) log(`review fix: ${(review.fixReport || 'no report').slice(0, 200)}`)
// The review's fixer reports problems too: they follow the builders' lines as `review fix: <problem>`.
/** @param {'problems' | 'notes'} key */
const reviewLines = key => (Array.isArray(review[key]) ? review[key] : []).map(p => `review ${p}`)
const reviewProblems = reviewLines('problems')
reported.push(...reviewProblems)
noted.push(...reviewLines('notes'))
const beforeConfirm = reported.length
progress.push(`Review: ${review.confirmed.length} confirmed, ${review.rejected.length} rejected, ${review.unverified.length} unverified findings` +
  (FIXED ? ', fixed' : '') + (reviewProblems.length ? `, ${reviewProblems.length} problems reported` : ''))

phase('Confirm')
// The review's fixer may commit from its own worktree and leave this checkout on another branch. A checkout that would
// carry or risk the lead's uncommitted work is not made: the run stops with checkout: and no repair. The builders' own
// worktrees do not count: a repo that does not ignore .claude/ lists them as untracked.
const ON_TARGET = `First run \`git worktree list\`. If a worktree has ${TARGET} checked out, cd into it. Otherwise, if \`git status --porcelain -- ':/' ':(top,exclude).claude/worktrees'\` ` +
  `prints nothing, run \`git checkout -q ${TARGET}\`; if it prints anything, run nothing more and report ok=false with failures starting "checkout: uncommitted changes".`
/** @type {Check | null} */
let check = null
/** @type {{ reported: string, actual: string } | undefined} */
let headMismatch
let rounds = 0
for (let round = 0; round <= ROUNDS; round++) {
  rounds = round + 1
  check = await agent(`${ON_TARGET} Then run: ${FULL}. Report head = the output of \`git rev-parse ${TARGET}\`, and ok=false with the failing output if anything fails. ${TESTS_RULE} ${PROBLEMS_RULE}`,
    { agentType: 'lean-kit:runner', model: 'haiku', schema: CHECK, phase: 'Confirm', label: `confirm:${round}` })
  if (!check) break
  reported.push(...problemLines(`confirm:${round}`, check))
  noted.push(...noteLines(`confirm:${round}`, check))
  if (round === 0 && fixHead !== undefined && !sameCommit(fixHead, check.head)) {
    headMismatch = { reported: fixHead, actual: check.head || '' }
    log(`the review's fixer reported ${fixHead || 'no head'}, but ${TARGET} is at ${check.head}: the fix is not verified, no repair`)
    break
  }
  if (/^checkout:/.test(check.failures || '')) {
    log(`Confirm did not run: ${check.failures}`)
    break
  }
  // A passing check that ran 0 tests stops red for the lead to settle: a repair could only weaken the command or add a dummy test.
  if (check.ok && check.tests === 'none ran') {
    check = { ...check, ok: false, failures: ZERO_TESTS }
    log(`${ZERO_TESTS}: ${FULL} passed without running a test; no repair`)
    break
  }
  if (check.ok || round === ROUNDS) break
  const repaired = await agent(`${PRE}\n\n${ON_TARGET.replace(/; if it prints anything.*/, '.')}\nOn branch ${TARGET} these checks fail:\n${check.failures}\nFix the root cause, run ${FULL}, commit. ${PROBLEMS_RULE}`,
    { agentType: 'lean-kit:fixer', model: 'opus', schema: REPAIRED, phase: 'Confirm', label: `repair:${round}` })
  if (repaired && typeof repaired.summary === 'string') log(`repair:${round}: ${repaired.summary.slice(0, 200)}`)
  reported.push(...problemLines(`repair:${round}`, repaired))
  noted.push(...noteLines(`repair:${round}`, repaired))
}
const checksGreen = !!(check && check.ok && !headMismatch)
const confirmProblems = reported.length - beforeConfirm
// No check result: the runner returned nothing, so no check ran (not red).
progress.push(`Confirm: ${!check ? 'no result (the runner returned nothing)' : /^checkout:/.test(check.failures || '') ? `checks not run (${check.failures})` : `checks ${checksGreen ? 'green' : headMismatch ? 'not counted (head mismatch)' : 'red'}${
  check.failures === ZERO_TESTS ? ` (${ZERO_TESTS})` : check.tests === 'no test step' ? ' (no test step)' : ''}`} after ${rounds} round(s)${
  confirmProblems ? `, ${confirmProblems} problems reported` : ''}`)

// @ts-ignore TS1108
return {
  progress, ...WORTH, ...PLAN, mode: MODE, target: TARGET, integration: MODE === 'wave' ? INTEGRATION : undefined,
  merged: merge ? merge.merged : [], skipped: merge ? merge.skipped : [], baseMerge: merge ? merge.baseMerge : undefined,
  notComplete, assumed, problems: reported, notes: noted, reviewBase: REVIEW_BASE, missingReviews, doneWhen: review.doneWhen,
  confirmedFindings: review.confirmed.length, rejectedFindings: review.rejected.length,
  unverifiedFindings: review.unverified, fixReport: FIXED ? review.fixReport || 'no report' : undefined, headMismatch,
  checksGreen, head: check ? check.head : undefined,
  lastFailures: check && !check.ok ? check.failures : undefined,
}
