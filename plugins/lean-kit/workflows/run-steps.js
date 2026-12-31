// @ts-check
export const meta = {
  name: 'run-steps',
  description: 'Long mechanical chore as phases: one runner (haiku) per phase runs its commands in order; stops at the first failed phase',
  whenToUse: 'A command chore that takes over ~10 minutes or has several stages (render passes, build -> test -> package), when a progress card and resume after a failure are worth one cheap agent per phase. Short chores: one lean-kit:runner. Args: {phases: [{title, steps, note?}], cwd?, context?, keepGoing?}',
}
// No meta.phases: the phases come from args, and each phase() call gets its own group on the card.

// args: {
//   phases: [{title, steps, note?}] run in order, one lean-kit:runner each (aim for 3-10 phases, not one per command)
//     title: the phase's name on the card, e.g. 'Render strong'
//     steps: shell commands, run in order, one Bash call each
//     note: optional per-phase instruction, e.g. 'a "GLOW must be one of" line is expected'
//   cwd: directory to run in (default: the session's working directory)
//   context: optional text every runner gets, e.g. 'a step that times out may be run once more'
//   keepGoing: true to run the remaining phases after a failed one (default false: stop)
// }
// Phases run one after another, never in parallel: chores like renders and builds compete for the same CPU and files.
// Resume with the run ID: finished phases come back from cache and only the failed phase onwards runs again.
/**
 * @typedef {{ title: string, steps: string[], note?: string }} Phase
 * @typedef {{ phases: Phase[], cwd?: string, context?: string, keepGoing?: boolean }} RunArgs
 * @typedef {{ cmd: string, ok: boolean, summary: string }} StepResult
 * @typedef {{ ok: boolean, steps: StepResult[], unexpected?: string, failure?: string, problems?: string[], notes?: string[] }} PhaseResult
 */

/** @type {RunArgs} */
const A = args || {}
if (!A.phases || !A.phases.length) throw new Error('run-steps needs args.phases: [{title, steps}]')
const bad = A.phases.find(p => !p.title || !p.steps || !p.steps.length)
if (bad) throw new Error(`run-steps: every phase needs a title and at least one step (${JSON.stringify(bad)})`)
if (A.phases.length > 12) log(`${A.phases.length} phases: each one is an agent; group commands into fewer phases if they belong together`)

/** @type {ObjectSchema} */
const PHASE_RESULT = {
  type: 'object', required: ['ok', 'steps', 'problems', 'notes'],
  properties: {
    ok: { type: 'boolean' },
    steps: { type: 'array', items: { type: 'object', required: ['cmd', 'ok', 'summary'],
      properties: { cmd: { type: 'string' }, ok: { type: 'boolean' }, summary: { type: 'string' } } } },
    unexpected: { type: 'string' },
    failure: { type: 'string' },
    problems: { type: 'array', items: { type: 'string' } },
    notes: { type: 'array', items: { type: 'string' } },
  },
}

/**
 * @param {Phase} p
 * @returns {string}
 */
function prompt(p) {
  const where = A.cwd ? `Run from ${A.cwd}. ` : ''
  const list = p.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')
  return `${where}Run these shell commands in order, one per Bash call:\n${list}\n\n` +
    // hooks/register.tsx refuses a subagent's foreground call with a longer timeout (WAIT_CAP_S); a background command
    // is killed at its timeout too.
    'Before you start each command, choose:\n' +
    '- It can take over 4 minutes, or you cannot tell (a long sleep, a build, a render, a test suite, a script you do not know): run_in_background: true and timeout: 7200000. ' +
    'Then wait with foreground calls that each end within 270 s until it has ended, and read its output and exit code.\n' +
    '- It is quick: a foreground call with timeout: 270000.\n' +
    'A command that timed out has failed: do not start it again.\n\n' +
    (A.context ? `${A.context}\n` : '') + (p.note ? `${p.note}\n` : '') +
    'Stop at the first failing command. Per command, give a one-line summary of its result (e.g. "rendered 84"). ' +
    'Put any output line that looks like a warning or error but did not fail the command into `unexpected`. ' +
    'On failure, put the command, exit code and at most 40 relevant lines into `failure`. ' +
    'Report problems: only what in the environment got in the way (missing tool, refused command, a tool that failed without an error), one line each ([] if none). Report notes: each instruction you did not follow (a rule break of yours, never a problem), one line each ([] if none).'
}

/** @type {Array<PhaseResult & { title: string }>} */
const results = []
/** @type {string[]} */
const skipped = []
for (const p of A.phases) {
  if (results.some(r => !r.ok) && !A.keepGoing) { skipped.push(p.title); continue }
  phase(p.title)
  /** @type {PhaseResult | null} */
  const r = await agent(prompt(p), { agentType: 'lean-kit:runner', schema: PHASE_RESULT, phase: p.title, label: p.title })
  const result = r || { ok: false, steps: [], failure: 'the runner died (API error) or was skipped' }
  results.push({ title: p.title, ...result })
  log(`${p.title}: ${result.ok ? 'ok' : 'FAILED'}${result.unexpected ? ' (unexpected output)' : ''}`)
}
if (skipped.length) log(`skipped after a failure: ${skipped.join(', ')}`)
// One line per phase, with its step count: the caller sets its status checklist from these when the run ends.
// The total is the phase's planned steps (results run in A.phases order, skips only after them): the runner stops at
// the first failing command, and reports none when it dies.
const progress = [
  ...results.map((r, i) => `${r.title}: ${r.ok ? 'ok' : 'FAILED'}, ${r.steps.filter(s => s.ok).length} of ${A.phases[i].steps.length} steps ok`),
  ...skipped.map(t => `${t}: skipped`),
]

const failed = results.find(r => !r.ok)
// One `<phase>: <problem>` line each, so the lead can log them for /lean-kit:audit and sweep; notes the same way.
/** @param {'problems' | 'notes'} key */
const linesOf = key => results.flatMap(r => (Array.isArray(r[key]) ? r[key] : []).map(p => `${r.title}: ${p}`))
const problems = linesOf('problems')
const notes = linesOf('notes')
// The runtime runs the body inside an async function, so a top-level return is valid there.
// @ts-ignore TS1108
return {
  progress,
  ok: !failed && !skipped.length,
  failedAt: failed ? failed.title : undefined,
  skipped,
  problems,
  notes,
  phases: results,
}
