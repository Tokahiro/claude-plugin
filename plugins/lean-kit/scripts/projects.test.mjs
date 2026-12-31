// The skills and the project-instructions template say what to do in a Claude Project, where there is no
// Desktop start_session, no gh CLI and a shared /mnt/project-files folder. Run: node --test plugins/lean-kit/scripts/projects.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8')
const skill = name => read(`../skills/${name}/SKILL.md`)

test('each skill that assumes a local or Desktop session carries its Project branch', () => {
  const cases = [
    // [skill, why, texts it must hold]
    ['handover', 'the next session is a thread only the coordinator starts, reading a file every thread shares', ['/mnt/project-files/handover/', 'message_coordinator']],
    ['spawn', 'start_session exists only in Desktop', ['Desktop only', '/lean-kit:handover', 'message_coordinator']],
    ['ci-watch', 'the PR subscription and a background wait wake the thread, with one timed check behind them', ['subscribe_pr_activity', 'unsubscribe_pr_activity', 'get_job_logs', 'gh run list --limit 1', '`send_later` check']],
    ['usage', 'the transcript scan sees only the thread\'s container', ['Project settings > Usage']],
    ['sweep', 'the trend lives in the shared folder, every run replies in its thread, and a regression gets a fix thread from the coordinator', ['/mnt/project-files/quality/', 'message_coordinator', 'post_message', '/lean-kit:weekly']],
    ['weekly', 'Claude creates the tasks; they show on the Overview, a bound task\'s prompt change needs the owner\'s card', ['Overview > Scheduled tasks', 'no model choice', 'parent_session_id', 'ask_owner: true', 'list_triggers', 'Claude Project']],
    ['docs-check', 'its state and page copy live in the project memory and the shared folder', ['/mnt/project-files/docs-check/', 'project memory', 'post_message']],
  ]
  // A scheduled task Claude creates cannot pick a model, and Project settings has no section for it.
  for (const name of ['sweep', 'weekly']) assert.doesNotMatch(skill(name), /routine on Sonnet|Project settings > (Routines|Scheduled)/)
  for (const [name, why, need] of cases) {
    const text = skill(name)
    assert.match(text, /CLAUDE_CODE_PROJECTS_SESSION=1|Claude Project/, `${name}: no Project branch (${why})`)
    for (const n of need) assert.ok(text.includes(n), `${name} lacks "${n}": ${why}`)
  }
})

test('the threads skill holds the situational Project rules the lead rules no longer carry', () => {
  const text = skill('threads')
  assert.match(text, /^description: .*parallel threads.*sequential number.*change-log conflict.*visual tuning.*40 replies/m)
  // Every trigger of the moved handover line, and the Project-only scope, are in the description the skill list shows.
  assert.match(text, /^description: .*CLAUDE_CODE_PROJECTS_SESSION=1\), elsewhere ignore it.*after a compaction.*40 replies.*a day on one look.*continue fresh/m)
  assert.ok(text.includes('Outside a Project (Desktop, CLI) these rules do not apply'), 'threads lacks the non-Project branch')
  // The handover also fires at a merge with another PR planned, from the size the session record gives.
  assert.match(text, /^description: .*after a PR merges and the thread would start another/m)
  for (const part of ['after a PR merges with another PR planned', 'over about 200k, or over the lower limit the project instructions name', 'context_usage.used_tokens'])
    assert.ok(text.includes(part), `threads lacks "${part}"`)
  // Independent parts become parallel threads unasked only with lean-ultra on, within the guards.
  for (const part of ['independent parts', 'different files', 'state the split in one line', 'With lean-ultra on', 'otherwise offer them', 'At most 3 extra threads', 'owns the version bump', 'bookkeeping files'])
    assert.ok(text.includes(part), `threads lacks "${part}"`)
  // Placeholder numbers, a fresh look after 3 rounds, and a size-free handover trigger with its cost guard.
  for (const part of ['D-next-1', 'keep both sides', 'After 3 rounds the person rejects', 'blind reader check (lead rules)', 'about 40 replies', 'when the person asks to continue fresh', 'after a compaction or many turns', 'a handover early in a thread rarely pays', '/mnt/project-files/handover/'])
    assert.ok(text.includes(part), `threads lacks "${part}"`)
})

test('the template lets lean-ultra stand in for "the task asks for a workflow"', () => {
  assert.match(read('../templates/project-instructions.md'), /workflows \([^)]*\) only when lean-ultra is\s+ON[^.]*or the task asks for one/)
})

test('gates ships the ratchet script it copies, and handover fixes the repo entry doc', () => {
  const gates = skill('gates')
  assert.ok(gates.includes('${CLAUDE_PLUGIN_ROOT}/templates/ratchet.sh') && read('../templates/ratchet.sh').startsWith('#!/usr/bin/env bash'))
  assert.ok(gates.includes('${CLAUDE_PLUGIN_ROOT}/docs/quality.md') && read('../docs/quality.md').includes('ratchet-raise'))
  assert.match(skill('handover'), /entry doc[\s\S]{0,300}fix the stale lines/)
})

test('the weekly tasks run one-line prompts that call the skills, and both checks have a blind pass', () => {
  const weekly = skill('weekly')
  assert.match(weekly, /^disable-model-invocation: true$/m)
  assert.ok(weekly.includes('`Start one thread titled "Weekly quality sweep" that runs /lean-kit:sweep <owner/name> itself, inline. No helper agent for the measuring; the auditor agent that the sweep skill names is allowed. Do not post in the project chat unless a number got worse.`'))
  assert.ok(weekly.includes('`Run /lean-kit:docs-check <owner/name>.`'))
  const docs = skill('docs-check')
  assert.doesNotMatch(docs, /^disable-model-invocation/m)
  for (const part of ['`lean-kit:researcher` (model sonnet)', 'only when that file is written', 'Blind pass dropped', 'Keep no list of items not reported', 'Never drop one only because memory or an earlier run', 'Blind pass: <n> items, <m> not on my own list, <d> dropped'])
    assert.ok(docs.includes(part), `docs-check lacks "${part}"`)
  assert.ok(docs.indexOf('**Own pass:**') < docs.indexOf('**Blind pass,**'), 'the own list comes before the blind pass')
  const sweep = skill('sweep')
  for (const part of ['`lean-kit:auditor` (model opus)', 'no follow-ups file, corrections log, trend file, memory or earlier audit', 'no audit: no change on main', '"fresh-eyes new"', 'never worse', 'cited counter-evidence'])
    assert.ok(sweep.includes(part), `sweep lacks "${part}"`)
})
