// @ts-check
export const meta = {
  name: 'research',
  description: 'Clone repos shallowly -> up to 4 parallel readers -> synthesis -> 2 sonnet skeptics per checked claim (+1 on a key claim with a split or a missing vote) -> draft and verdicts; the caller writes the report',
  whenToUse: 'Answering a question that spans several repos, docs or web sources. Args: {question, topics, repos?, workDir?, out?, context?, maxVerify?, local?}',
  phases: [{ title: 'Clone' }, { title: 'Read' }, { title: 'Synthesize' }, { title: 'Verify' }],
}

// args: {
//   question: what the research must answer
//   topics: [{key, focus}], e.g. {key: 'RHI', focus: 'how the RHI exposes watt limits'}; at most 4 readers run,
//           so topics beyond 4 are folded into the readers in turn
//   repos: optional [git URLs] cloned with --depth 1 before reading, so readers grep locally instead of fetching
//   workDir: where clones go (default '.research'); existing clones are reused, not re-cloned
//   out: optional path for the final Markdown report; the caller writes it from draft and judged (the result's note says how)
//   context: optional extra text (constraints, what is already known)
//   maxVerify: max claims that get skeptics (default 4; key claims first, then single-source ones)
//   local: true for a small question about local files: one reader takes every topic, no skeptics
// }
/**
 * @typedef {{ key: string, focus: string }} Topic
 * @typedef {{ question: string, topics: Topic[], repos?: string[], workDir?: string, out?: string, context?: string, maxVerify?: number,
 *   local?: boolean }} ResearchArgs
 * @typedef {{ ok: boolean, dirs: { repo: string, path: string }[], failures?: string }} Cloned
 * @typedef {{ topic: string, claim: string, source: string, evidence: string }} Note
 * @typedef {{ id: string, claim: string, sources: string[], excerpt: string, key: boolean }} Claim
 * @typedef {{ refuted: boolean, reason: string }} Verdict
 * @typedef {Claim & { votes: number, upheld: number, missing: number, confirmed: boolean, disputed?: boolean, unverified?: boolean }} Judged
 */

const MAX_READERS = 4
const KNOWN_ARGS = ['question', 'topics', 'repos', 'workDir', 'out', 'context', 'maxVerify', 'local']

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
  if (typeof a.question !== 'string' || !a.question.trim()) p.push('question must be a non-empty string')
  if (!Array.isArray(a.topics) || !a.topics.length) p.push('topics must be a non-empty array of {key, focus}')
  else if (a.topics.some((/** @type {any} */ t) => !t || typeof t.key !== 'string' || typeof t.focus !== 'string')) p.push('every topic must be a {key, focus} object of strings')
  if (a.repos !== undefined && (!Array.isArray(a.repos) || a.repos.some((/** @type {any} */ r) => typeof r !== 'string' || !r.trim()))) p.push('repos must be an array of git URLs')
  for (const k of ['workDir', 'out', 'context']) {
    if (a[k] !== undefined && typeof a[k] !== 'string') p.push(`${k} must be a string`)
  }
  if (a.maxVerify !== undefined && !(Number.isInteger(a.maxVerify) && a.maxVerify >= 0)) p.push('maxVerify must be a whole number >= 0')
  if (a.local !== undefined && typeof a.local !== 'boolean') p.push('local must be true or false')
  return p
}

const problems = argProblems(args)
if (problems.length) throw new Error(`research: bad args:\n- ${problems.join('\n- ')}`)

/** @type {ResearchArgs} */
const A = args
const WORK = A.workDir || '.research'
const REPOS = A.repos || []
const LOCAL_ONLY = A.local === true

/** @type {ObjectSchema} */
const CLONED = {
  type: 'object', required: ['ok', 'dirs'],
  properties: { ok: { type: 'boolean' }, failures: { type: 'string' },
    dirs: { type: 'array', items: { type: 'object', properties: { repo: { type: 'string' }, path: { type: 'string' } } } } },
}
/** @type {ObjectSchema} */
const NOTES = {
  type: 'object', required: ['notes'],
  properties: { notes: { type: 'array', items: { type: 'object', required: ['topic', 'claim', 'source', 'evidence'],
    properties: { topic: { type: 'string' }, claim: { type: 'string' }, source: { type: 'string' }, evidence: { type: 'string' } } } } },
}
/** @type {ObjectSchema} */
const SYNTHESIS = {
  type: 'object', required: ['summary', 'claims'],
  properties: { summary: { type: 'string' }, claims: { type: 'array', items: { type: 'object',
    required: ['id', 'claim', 'sources', 'excerpt', 'key'],
    properties: { id: { type: 'string' }, claim: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } },
      excerpt: { type: 'string' }, key: { type: 'boolean' } } } } },
}
/** @type {ObjectSchema} */
const VERDICT = {
  type: 'object', required: ['refuted', 'reason'],
  properties: { refuted: { type: 'boolean' }, reason: { type: 'string' } },
}
// Research claims fail differently from code findings: misread sources, stale versions, contradictions.
const LENSES = ['does the cited source really say this (open it)', 'is it still current (look for newer versions, changelogs, dates)', 'does any other source contradict it']

// One line per phase reached, with its counts: the caller sets its status checklist from these when the run ends.
/** @type {string[]} */
const progress = []

phase('Clone')
/** @type {Cloned | null} */
let cloned = null
if (REPOS.length) {
  cloned = await agent(`For each repo below, if ${WORK}/<repo name> does not exist yet, run \`git clone -q --depth 1 <url> ${WORK}/<repo name>\`; otherwise leave it. Continue after a failed clone and list it in failures.\n${REPOS.join('\n')}`,
    { agentType: 'lean-kit:runner', schema: CLONED, phase: 'Clone', label: 'clone' })
  if (!cloned || !cloned.ok) log(`clone problems: ${cloned ? cloned.failures : 'runner returned nothing'}`)
}
progress.push(REPOS.length ? `Clone: ${cloned ? cloned.dirs.length : 0} of ${REPOS.length} repos` : 'Clone: no repos')
const LOCAL = cloned && cloned.dirs.length
  ? `Local shallow clones (grep these before fetching anything online): ${cloned.dirs.map(d => `${d.path} (${d.repo})`).join(', ')}.`
  : ''
const CONTEXT = `Research question: ${A.question}` + (LOCAL ? `\n${LOCAL}` : '') + (A.context ? `\nContext: ${A.context}` : '')

/**
 * Deals the topics out to at most `width` readers in turn, so reader i takes topics i, i + width, i + 2 * width, ...
 * @param {Topic[]} topics
 * @param {number} width
 * @returns {Topic[][]}
 */
function foldTopics(topics, width) {
  /** @type {Topic[][]} */
  const groups = Array.from({ length: Math.min(width, topics.length) }, () => [])
  topics.forEach((t, i) => groups[i % groups.length].push(t))
  return groups
}

phase('Read')
const groups = foldTopics(A.topics, LOCAL_ONLY ? 1 : MAX_READERS)
const folded = groups.filter(g => g.length > 1)
if (folded.length) log(`${A.topics.length} topics on ${groups.length} reader(s); folded: ${folded.map(g => g.map(t => t.key).join(' + ')).join('; ')}`)
/** @type {{ topics: string[], notes: Note[] }[]} */
const read = (await parallel(groups.map(g => async () => {
  const list = g.map(t => `- ${t.key}: ${t.focus}`).join('\n')
  /** @type {{ notes: Note[] } | null} */
  const r = await agent(`${CONTEXT}\n\nYour topic${g.length > 1 ? 's' : ''}:\n${list}\nCollect facts for ${g.length > 1 ? 'these topics' : 'this topic'} only, and give each note its topic key. ` +
    'Each note needs a precise source (file:line, URL, doc section) and a short quoted or paraphrased piece of evidence. No conclusions.',
  { agentType: 'lean-kit:researcher', model: 'sonnet', effort: 'medium', schema: NOTES, phase: 'Read', label: `read:${g.map(t => t.key).join('+')}` })
  return { topics: g.map(t => t.key), notes: r ? r.notes : [] }
}))).filter(r => r !== null)
const empty = A.topics.map(t => t.key).filter(k => !read.some(r => r.notes.some(n => n.topic === k)))
if (empty.length) log(`no notes for: ${empty.join(', ')}`)
progress.push(`Read: ${A.topics.length} topics on ${groups.length} reader(s), ${read.reduce((n, r) => n + r.notes.length, 0)} notes` +
  (empty.length ? `, none for ${empty.length}` : ''))

phase('Synthesize')
/** @type {{ summary: string, claims: Claim[] } | null} */
const synth = await agent(`${CONTEXT}\n\nReader notes:\n${JSON.stringify(read.flatMap(r => r.notes), null, 2)}\n\nAnswer the question. Break the answer into atomic claims, each with its sources ` +
  'and an excerpt: the reader evidence it rests on, quoted as given. Mark key=true on claims the answer depends on.',
{ agentType: 'lean-kit:reader', model: 'opus', effort: 'high', schema: SYNTHESIS, phase: 'Synthesize', label: 'synthesize' })
// A throw carries the phases reached, so the caller can still set its status checklist.
if (!synth) throw new Error(`synthesis agent returned nothing; progress: ${progress.join('; ')}`)
progress.push(`Synthesize: ${synth.claims.length} claims`)

/**
 * Picks which claims get skeptics. Every verified claim costs 2-3 agents.
 * @param {Claim[]} claims
 * @returns {Claim[]}
 */
function claimsToVerify(claims) {
  if (LOCAL_ONLY) return []
  // Key claims first, then non-key claims resting on a single source (where misreadings slip through).
  const key = claims.filter(c => c.key)
  const thin = claims.filter(c => !c.key && c.sources.length <= 1)
  return [...key, ...thin].slice(0, A.maxVerify ?? 4)
}

/**
 * A skeptic sees only the question, the claim with its sources, and the excerpt: no reader notes, no draft answer.
 * @param {Claim} c
 * @param {number} k index into LENSES
 * @returns {Promise<Verdict | null>}
 */
function skeptic(c, k) {
  return agent(`Research question: ${A.question}\n\nClaim: ${c.claim}\nSources: ${c.sources.join(', ') || 'none given'}\nExcerpt: ${c.excerpt}\n\n` +
    `This is a research claim, not a code finding. Try to REFUTE it using the lens "${LENSES[k]}".`,
  { agentType: 'lean-kit:skeptic', model: 'sonnet', effort: 'medium', schema: VERDICT, phase: 'Verify', label: `verify:${c.id}:${k}` })
}

/**
 * Two votes. On a key claim a third breaks a split or stands in for a missing vote (null: capped, API error).
 * A missing vote never counts against a claim: refuted takes at least two refutations and more refutations than
 * upholds; a tie, or a lone refutation, is disputed. No vote at all leaves the claim unverified.
 * @param {Claim} c
 * @returns {Promise<Judged>}
 */
async function verify(c) {
  let asked = 2
  /** @type {Verdict[]} */
  let votes = (await parallel([0, 1].map(k => () => skeptic(c, k)))).filter(v => v !== null)
  const split = votes.some(v => v.refuted) && votes.some(v => !v.refuted)
  if (c.key && (votes.length < 2 || split)) {
    asked++
    const third = await skeptic(c, 2)
    if (third) votes = [...votes, third]
  }
  const missing = asked - votes.length
  if (!votes.length) return { ...c, votes: 0, upheld: 0, missing, confirmed: false, unverified: true }
  const upheld = votes.filter(v => !v.refuted).length
  const refutedBy = votes.length - upheld
  const confirmed = upheld > refutedBy
  const refuted = refutedBy > upheld && refutedBy >= 2
  return { ...c, votes: votes.length, upheld, missing, confirmed, disputed: !confirmed && !refuted }
}

phase('Verify')
const picked = claimsToVerify(synth.claims)
/** @type {Judged[]} */
const judged = (await parallel(picked.map(c => () => verify(c)))).filter(j => j !== null)
const refuted = judged.filter(j => !j.confirmed && !j.disputed && !j.unverified)
const disputed = judged.filter(j => j.disputed)
const unverified = judged.filter(j => j.unverified)
const unchecked = synth.claims.filter(c => !picked.includes(c))
log(`${synth.claims.length} claims, ${judged.length} verified, ${refuted.length} refuted, ${disputed.length} disputed, ${unchecked.length} not checked` +
  (LOCAL_ONLY ? ' (local: no skeptics)' : ''))
// A claim no skeptic answered was not checked: it counts as unverified, not as checked.
progress.push(`Verify: ${judged.length - unverified.length} of ${synth.claims.length} claims checked, ${refuted.length} refuted, ${disputed.length} disputed` +
  (unverified.length ? `, ${unverified.length} unverified (no skeptic answered)` : ''))

// No Final agent: the caller writes the report from the draft and the verdicts, so it weighs each refuted or disputed
// claim itself instead of reading a third context's rewrite (and only the caller may write report files anyway).
const REPORT_RULE = 'Write the final answer in Markdown from draft, judged and unchecked: drop or correct refuted claims, mark disputed, unverified and unchecked ones as such, cite sources inline.'

// The runtime runs the body inside an async function, so a top-level return is valid there.
// @ts-ignore TS1108
return { progress, draft: synth.summary, judged, refuted, disputed, unverified, unchecked, out: A.out,
  note: A.out ? `${REPORT_RULE} Write it to ${A.out}.` : REPORT_RULE, cloneFailures: cloned && cloned.failures }
