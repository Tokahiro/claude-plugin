// @ts-check
export const meta = {
  name: 'review-verify',
  description: 'Size-gated review of a diff by scope; skeptics vote on each finding (blocker/major code: one opus in S, one batched opus per file in M, sonnet + opus in L; +1 opus on a split or a missing vote; one batched sonnet per file for minors); optionally fix and confirm',
  whenToUse: 'Before merging a branch or after a single change. Pass fix: true to have confirmed findings fixed in the same run, only for a change this session did not write; for its own change the lead fixes the findings and runs the check itself. Args: {cwd, base?, head?, digest?, docs? (plan files), scopes?, ask? (person\'s words, verbatim), context? (fixer only), fix?, check?, repairRounds?, confirm?}',
  phases: [{ title: 'Size' }, { title: 'Review' }, { title: 'Verify' }, { title: 'Fix' }, { title: 'Confirm' }],
}

// args: {
//   cwd: repo or worktree path to review in (required; '.' is the session folder)
//   base: base ref (default 'main'), head: head ref (default 'HEAD')
//   digest: optional path to a short digest the agents read instead of big plan files
//   docs: optional [paths]: the plan files, when there is no digest; every agent is pointed at them
//   scopes: optional [{key, focus}] review lenses (a plain string s becomes {key: s, focus: s}); defaults below
//   ask: optional, the person's words that set the behaviour, quoted verbatim; reviewers and skeptics read it
//   context: optional extra text (known issues, what changed and why); only the fixer reads it, so the author's
//            reasons never reach the reviewers and skeptics (blind review). Its "Done when:" blocks are the exception:
//            the line and the list under it, where a line that a list line wraps onto must be indented. Put no reasons
//            in that list or directly under it: another list item or an indented line there counts as part of it. A line
//            "Done when" of its own, such as a heading, needs no colon. The log says when a block was cut or none was found
//   items: optional [{id, task}]: the work items behind the change; the Done-when blocks then come from these tasks, each
//          led by its id, and not from the context
//   fix: true to fix confirmed findings on head in the same run (default false: report only)
//   check: command the fixer and Confirm run (default: the project's fast check)
//   repairRounds: max confirm/repair rounds after the fix (default 1)
//   confirm: false to fix without Confirm, for a caller that runs its own check and compares fixHead with
//            `git rev-parse` itself (default true)
// }
// Unknown args and args of the wrong type throw before any agent runs.
// Reviewers and skeptics get only the diff, the digest or plan files, the ask and the Done-when blocks of the context.
// Done-when blocks (in the context or the ask) get a verdict per line from the first reviewer (doneWhen: MET, NOT MET or UNCLEAR,
// with evidence); a NOT MET line becomes a major finding, a MET line without evidence counts as UNCLEAR.
// The Size runner also scans the diff for weakened tests (TEST_SCAN): a new focus marker (.only, fit, fdescribe) in a
// test file is a blocker finding; a new skip marker or a deleted test is a major finding the skeptics may refute when
// the task asks for it. Both go through the skeptic votes like any reviewer finding.
// Returns {tier, stat, reviewedHead, missingReviews (lenses whose reviewer returned nothing, `<lens>:part 2 of 3` when the
// diff was split), confirmed, unverified,
// rejected, doneWhen (undefined without Done-when lines, null when the reviewer gave no verdicts)}, and with fix: {fixReport, fixHead (the fixer's reported head, '' when it returned nothing), problems (`fix: <problem>` lines), notes (the same, for the agents' own rule breaks)}, plus with
// Confirm: {checksGreen, head (what Confirm checked), lastFailures, headMismatch}, and problems and notes add `confirm:<round>:` and `repair:<round>:` lines. A check that ran 0 tests is red with
// lastFailures "0 tests ran" and no repair; one with no test step (lint or build only) is green, and its progress line says so.
// Throws before any fix when the range cannot be measured or no reviewer returned a report: never a clean result.

// Size gate. S: one reviewer; M: the first two scopes; L: every scope. Each times the parts of a split diff.
const S_MAX_CHANGED_LINES = 150
const L_MIN_CHANGED_LINES = 1500  // more than this many added + removed lines is L
const L_MIN_FILES = 25            // more than this many files is L
// A larger diff is split by file between the reviewers of a lens. A reviewer reads about as much source again as diff
// (measured: 180k of context at an 87k diff, 207k at a 106k one), and past 200k the subagent ceiling
// (hooks/register.tsx) stops its reading.
const PART_TOKENS = 60_000
const MAX_PARTS = 4
// More than this for one reviewer is named in the progress line: it can reach the ceiling before it has read it all.
const MAX_READ_TOKENS = 90_000
const BYTES_PER_TOKEN = 4
// awk over the diff file, so no model copies a list of every file: prints part|from|to|files|bytes|first file|last
// file, one line per part, and nothing for a diff of up to PART_TOKENS or one file. A part holds whole files in the diff's
// order, which keeps a folder together. G(c) counts the parts of up to c bytes that the files need (a larger file stands
// alone) and sets g[i], the count from file i on. The number of parts (w) is G(PART_TOKENS), at most MAX_PARTS; l is the
// smallest size that still needs no more than w, so no split has a smaller largest part. A part closes when the next file
// would take it past l, or past an even share (r bytes left / v parts left) while the files after it still fit.
// Run it with LC_ALL=C, so that it counts bytes. The same rules as TEST_SCAN: no ' and no backticks.
const PART_SCAN = String.raw`BEGIN{OFS="|"} /^diff --git /{n++;a[n]=NR;f=$0;sub(/^diff --git a\/.* b\//,"",f);p[n]=f} {b[n]+=length($0)+1;t+=length($0)+1} END{w=G(@@PART@@);if(w>@@MAX@@)w=@@MAX@@;if(w<2)exit;l=1;h=t;while(l<h){m=int((l+h)/2);if(G(m)>w)l=m+1;else h=m}G(l);s=1;r=t;v=w;for(i=1;i<=n;i++){if(z&&(z+b[i]>l||(z+b[i]/2>r/v&&g[i]<v))){P(s,i-1,z);s=i;r-=z;v--;z=0}z+=b[i]}P(s,n,z)} function G(c,i,z,u){u=1;for(i=n;i>0;i--){if(z&&z+b[i]>c){u++;z=0}z+=b[i];g[i]=u}return u} function P(x,y,z){print "part",a[x],(y<n?a[y+1]-1:NR),y-x+1,z,p[x],p[y]}`
  .replace(/@@PART@@/g, String(PART_TOKENS * BYTES_PER_TOKEN)).replace(/@@MAX@@/g, String(MAX_PARTS))
// Prose only. Configuration (.json, .yaml, .toml: CI workflows, plugin and package manifests) is reviewed as code.
const DOC_FILE = /\.(md|markdown|txt|rst|adoc)$/i
// Lenses a docs-only diff has nothing to say about.
const CODE_ONLY_LENS = /idle|device/i
// At most this many reviewers and skeptics run at once: the 15-agent fan-out limit, kept always, since the
// workflow cannot see how much of the weekly window is used.
const MAX_AGENTS_AT_ONCE = 15
// Two reviewers' reports in one file are one finding when their first lines are at most this far apart.
const SAME_SPOT_LINES = 3
const FULL_SHA = /^[0-9a-f]{40}$/i
// awk over the diff file. It prints `count|N` (all hits), then up to SCAN_MAX_LINES hits as kind|file|line|text, in this
// order: each added focus marker (focus), each test removed and not added back anywhere in the diff (deleted, matched by
// its name, line in the base file), each added skip marker (skip). A cheap scan, no model; awk ends the pipe, so its
// exit status is the step's. Keep it free of ' and backticks: it goes into a shell '...' and a template literal.
const SCAN_MAX_LINES = 40
const TEST_SCAN = String.raw`BEGIN{OFS="|"} /^diff --git /{f=$0;sub(/^diff --git a\/.* b\//,"",f);h=1;next} /^@@ /{split($2,o,",");split($3,n,",");ol=-o[1];nl=n[1]+0;h=0;next} h{next} {s=substr($0,1,1);t=substr($0,2);k=K(t)} s=="+"{if(t~/^[ \t]*((it|test|describe|context|suite)\.only|f(it|describe))[ \t]*\(/)F[++nf]=f OFS nl OFS t;else if(t~/^[ \t]*((it|test|describe|context|suite)\.(skip|todo)[ \t]*\(|x(it|describe|test)[ \t]*\(|#\[ignore|@pytest\.mark\.skip|@unittest\.skip|@(Disabled|Ignore)([^A-Za-z]|$))/)S[++ns]=f OFS nl OFS t;if(k!="")c[k]--;nl++;next} s=="-"{if(k!=""){if(!(k in a))a[k]=f OFS ol OFS t;c[k]++};ol++;next} s==" "{ol++;nl++} END{for(k in c)if(c[k]>0)D[++nd]=a[k];print "count",nf+nd+ns;m=0;for(i=1;i<=nf&&m<@@MAX@@;i++){print "focus",F[i];m++}for(i=1;i<=nd&&m<@@MAX@@;i++){print "deleted",D[i];m++}for(i=1;i<=ns&&m<@@MAX@@;i++){print "skip",S[i];m++}} function K(t,u){u=t;gsub(/^[ \t]+|[ \t]+$/,"",u);if(u~/^#\[([a-z_]+::)?test/){pt=1;return ""}if(pt&&u~/^#\[/)return "";if(pt&&match(u,/fn[ \t]+[A-Za-z0-9_]+/)){pt=0;u=substr(u,RSTART,RLENGTH);sub(/^fn[ \t]+/,"",u);return "rs:" u}pt=0;if(u~/^((it|test|describe|context|suite)(\.(only|skip|todo))?|[fx](it|describe|test))[ \t]*\(/&&match(u,/\([ \t]*[\047\042\140][^\047\042\140]*/)){u=substr(u,RSTART+1,RLENGTH-1);sub(/^[ \t]*./,"",u);return "js:" u}if(match(u,/^(async[ \t]+)?def[ \t]+test_[A-Za-z0-9_]*|^(pub[ \t]+)?(async[ \t]+)?fn[ \t]+test_[A-Za-z0-9_]*|^func[ \t]+Test[A-Za-z0-9_]*/)){u=substr(u,RSTART,RLENGTH);sub(/.*[ \t]/,"",u);return "id:" u}return ""}`.replace(/@@MAX@@/g, String(SCAN_MAX_LINES))
// A focus marker counts only in a test file: fit( is also a plain call in model code.
const TEST_FILE = /(^|\/)(tests?|spec|__tests__)\/|[._-](test|spec)\.[^/]+$|(^|\/)test_[^/]+$/i
const KNOWN_ARGS = ['cwd', 'base', 'head', 'digest', 'docs', 'scopes', 'ask', 'context', 'items', 'fix', 'check', 'repairRounds', 'confirm']
const DEFAULT_SCOPES = [
  { key: 'correctness', focus: 'logic errors, wrong conditions, unhandled cases, broken invariants' },
  { key: 'robustness', focus: 'error handling, concurrency, resource leaks, platform-specific behaviour' },
  { key: 'tests', focus: 'changed behaviour without tests, tests that do not assert what they claim: an assertion that cannot fail, the code under test copied into the test, a test that skips itself when something is missing; a warning silenced on one line (allow, ignore, disable) instead of fixed' },
  { key: 'design', focus: "code copied where an owner already exists (helper, component, fake, port) instead of changed in place; breaks of the repo's own rules (root CLAUDE.md, CONTRIBUTING.md); a change that goes against a recorded decision (grep the repo's decision records, such as docs/adr or a change log, for the changed paths and the subjects they touch) with no reason in the PR body or commit; a new check or lint rule that guards a symptom the change could remove; spike, dead or replaced code left behind; YAGNI: behaviour, options or layers that the plan, digest, PR body or commit did not ask for" },
]
// The lens every code tier keeps, from the default scopes when the caller's lack it: S folds it into the correctness reviewer, M and L add it.
const DESIGN_KEY = 'design'

/**
 * @typedef {{ key: string, focus: string }} Scope
 * @typedef {{ cwd: string, base: string, head: string, digest?: string, docs?: string[], scopes: Scope[], ask?: string, context?: string,
 *   items?: { id: string, task: string }[], fix: boolean, check?: string, repairRounds: number, confirm: boolean }} Args
 * @typedef {{ mergeBase: string, head: string, diffPath: string, bytes: number, files: { path: string, added: number, removed: number }[],
 *   starts?: number[], lines?: number, scan?: string[], scanError?: string, parts?: string[], error?: string }} RawStat
 * @typedef {{ files: number, added: number, removed: number, docsOnly: boolean, tokens: number, diffPath: string }} Stat
 * @typedef {{ from: number, to: number }} Hunks lines of the diff file that hold one file's diff
 * @typedef {Hunks & { files: number, tokens: number, first: string, last: string }} Part the lines of the diff file one reviewer reads, and the files in them
 * @typedef {'S' | 'M' | 'L'} Tier
 * @typedef {'blocker' | 'major' | 'minor'} Severity
 * @typedef {{ line?: number, title: string, evidence: string }} Report
 * @typedef {{ file: string, line?: number, endLine?: number, severity: Severity, title: string, evidence: string, also?: Report[],
 *   scan?: 'focus' | 'skip' | 'deleted' }} Finding
 * @typedef {{ item: string, line: string, verdict: 'MET' | 'NOT MET' | 'UNCLEAR', evidence: string }} DoneWhen
 * @typedef {{ refuted: boolean, reason: string }} Verdict
 * @typedef {Finding & { votes: number, upheld: number, missing: number, confirmed: boolean, unverified?: boolean, reasons: string[] }} Judged
 * @typedef {{ head: string, summary: string, problems?: string[], notes?: string[] }} FixResult
 * @typedef {{ ok: boolean, failures?: string, head: string, tests?: 'ran' | 'none ran' | 'no test step', problems?: string[], notes?: string[] }} Check
 */

/**
 * Validates the Workflow args before any agent runs.
 * @param {any} a
 * @returns {Args}
 */
function readArgs(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw new Error('review-verify needs args: {cwd, base?, head?, digest?, docs?, scopes?, ask?, context?, items?, fix?, check?, repairRounds?, confirm?}')
  // A misspelt key would otherwise fall back to its default without a word (scope: [...] reviewing with the default lenses).
  // The message avoids "unknown" and "not found": build-wave takes those for a missing workflow name and retries.
  const extra = Object.keys(a).filter(k => !KNOWN_ARGS.includes(k))
  if (extra.length) throw new Error(`review-verify: args it does not take: ${extra.join(', ')} (it takes: ${KNOWN_ARGS.join(', ')})`)
  if (typeof a.cwd !== 'string' || !a.cwd.trim()) throw new Error('review-verify needs args.cwd: the repo or worktree to review (\'.\' for the session folder)')
  for (const k of ['base', 'head', 'digest', 'ask', 'context', 'check']) {
    if (a[k] !== undefined && typeof a[k] !== 'string') throw new Error(`review-verify: args.${k} must be a string, got ${JSON.stringify(a[k])}`)
  }
  if (a.docs !== undefined && !(Array.isArray(a.docs) && a.docs.length && a.docs.every((/** @type {unknown} */ d) => typeof d === 'string' && d.trim()))) {
    throw new Error(`review-verify: args.docs must be a non-empty array of paths, got ${JSON.stringify(a.docs)}`)
  }
  if (a.items !== undefined && !(Array.isArray(a.items) && a.items.every((/** @type {any} */ i) => i && typeof i.id === 'string' && typeof i.task === 'string'))) {
    throw new Error(`review-verify: args.items must be an array of {id, task}, got ${JSON.stringify(a.items)}`)
  }
  for (const k of ['fix', 'confirm']) {
    if (a[k] !== undefined && typeof a[k] !== 'boolean') throw new Error(`review-verify: args.${k} must be true or false, got ${JSON.stringify(a[k])}`)
  }
  if (a.repairRounds !== undefined && !(Number.isInteger(a.repairRounds) && a.repairRounds >= 0)) {
    throw new Error(`review-verify: args.repairRounds must be a whole number >= 0, got ${JSON.stringify(a.repairRounds)}`)
  }
  return {
    cwd: a.cwd, base: a.base || 'main', head: a.head || 'HEAD', digest: a.digest || undefined, docs: a.docs,
    scopes: readScopes(a.scopes), ask: a.ask || undefined, context: a.context || undefined, items: a.items, fix: a.fix === true,
    check: a.check || undefined, repairRounds: a.repairRounds ?? 1, confirm: a.confirm !== false,
  }
}

/**
 * @param {unknown} scopes
 * @returns {Scope[]}
 */
function readScopes(scopes) {
  if (scopes === undefined || scopes === null) return DEFAULT_SCOPES
  if (!Array.isArray(scopes) || !scopes.length) throw new Error('review-verify: args.scopes must be a non-empty array of {key, focus}')
  return scopes.map((s, i) => {
    if (typeof s === 'string' && s.trim()) return { key: s.trim(), focus: s.trim() }
    if (s && typeof s === 'object' && typeof s.key === 'string' && s.key.trim() && typeof s.focus === 'string' && s.focus.trim()) {
      return { key: s.key.trim(), focus: s.focus.trim() }
    }
    throw new Error(`review-verify: args.scopes[${i}] must be {key, focus} or a string, got ${JSON.stringify(s)}`)
  })
}

/**
 * @param {RawStat} raw what the Size stage measured
 * @returns {Stat}
 */
function diffStat(raw) {
  const files = raw.files || []
  const count = (/** @type {unknown} */ n) => (typeof n === 'number' && n > 0 ? n : 0)
  return {
    files: files.length,
    added: files.reduce((t, f) => t + count(f.added), 0),
    removed: files.reduce((t, f) => t + count(f.removed), 0),
    docsOnly: files.length > 0 && files.every(f => DOC_FILE.test(f.path)),
    tokens: Math.ceil(count(raw.bytes) / BYTES_PER_TOKEN),
    diffPath: raw.diffPath,
  }
}

/**
 * Where each file's diff sits in the diff file, so a skeptic reads its finding's file and not the whole diff.
 * `starts` are the lines that open each file's diff (`diff --git ...`); git prints files in the same order for
 * --numstat and for the patch, so the i-th start belongs to the i-th numstat file. An index that does not fit
 * (another count, not starting at line 1, not rising, past the end) is dropped: skeptics then read the whole diff.
 * @param {RawStat} raw
 * @returns {Map<string, Hunks>}
 */
function hunkIndex(raw) {
  const files = raw.files || [], starts = raw.starts || [], lines = typeof raw.lines === 'number' ? raw.lines : 0
  const fits = files.length > 0 && starts.length === files.length && starts[0] === 1 &&
    starts.every((n, i) => Number.isInteger(n) && (i === 0 || n > starts[i - 1])) && starts[starts.length - 1] <= lines
  if (!fits) return new Map()
  return new Map(files.map((f, i) => [normPath(f.path), { from: starts[i], to: i + 1 < starts.length ? starts[i + 1] - 1 : lines }]))
}

/**
 * The parts PART_SCAN printed. Parts that do not cover the diff file without a gap, from line 1 to its last line, are a
 * wrong copy: then none, and each reviewer reads the whole diff.
 * @param {unknown} list
 * @param {number | undefined} lines the diff file's line count
 * @returns {Part[]}
 */
function diffParts(list, lines) {
  const parts = (Array.isArray(list) ? list.map(String) : []).flatMap(l => {
    const m = /^part\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|([^|]+)\|([^|]+)$/.exec(l.trim())
    return m ? [{ from: Number(m[1]), to: Number(m[2]), files: Number(m[3]), tokens: Math.round(Number(m[4]) / BYTES_PER_TOKEN), first: m[5], last: m[6] }] : []
  })
  const covers = parts.length > 1 && parts[parts.length - 1].to === lines &&
    parts.every((p, i) => p.from === (i ? parts[i - 1].to + 1 : 1) && p.to >= p.from)
  return covers ? parts : []
}

/**
 * @param {Stat} stat
 * @returns {Tier}
 */
function reviewTier(stat) {
  const lines = stat.added + stat.removed
  if (stat.docsOnly || lines <= S_MAX_CHANGED_LINES) return 'S'
  if (lines > L_MIN_CHANGED_LINES || stat.files > L_MIN_FILES) return 'L'
  return 'M'
}

/** @param {string} p */
const normPath = p => p.replace(/\\/g, '/').replace(/^\.\//, '')
const RANK = { blocker: 3, major: 2, minor: 1 }

/**
 * Two reports of one finding: the same file and first lines at most SAME_SPOT_LINES apart; two reports
 * without a line match only on the same title. A report spanning many lines does not absorb the ones
 * inside its span: those are other claims, each verified and fixed on its own.
 * @param {Finding} a
 * @param {Finding} b
 */
function sameSpot(a, b) {
  if (normPath(a.file) !== normPath(b.file)) return false
  if (typeof a.line !== 'number' || typeof b.line !== 'number') {
    return typeof a.line !== 'number' && typeof b.line !== 'number' && a.title.trim().toLowerCase() === b.title.trim().toLowerCase()
  }
  return Math.abs(a.line - b.line) <= SAME_SPOT_LINES
}

/** @param {Finding} a @param {Finding} b */
const gap = (a, b) => (typeof a.line === 'number' && typeof b.line === 'number' ? Math.abs(a.line - b.line) : 0)

/**
 * Merges reports of one finding from different reviewers, keeping the higher severity and its lines; every
 * other report keeps its title and evidence in `also`, so the skeptics and the fixer see all of them. Two
 * reports from one reviewer are two claims and stay apart; a report joins the closest one it matches.
 * @param {Finding[][]} groups the findings of each reviewer
 * @returns {Finding[]}
 */
function dedup(groups) {
  /** @type {Finding[]} */
  const kept = []
  /** @type {Set<number>[]} */
  const from = []
  groups.forEach((findings, g) => {
    for (const f of findings) {
      let i = -1
      kept.forEach((k, j) => {
        if (!from[j].has(g) && sameSpot(k, f) && (i < 0 || gap(k, f) < gap(kept[i], f))) i = j
      })
      if (i < 0) { kept.push({ ...f, file: normPath(f.file) }); from.push(new Set([g])); continue }
      const k = kept[i]
      const [hi, lo] = RANK[f.severity] > RANK[k.severity] ? [f, k] : [k, f]
      kept[i] = {
        ...hi, file: k.file,
        also: [...(k.also || []), ...(f.also || []), { line: lo.line, title: lo.title, evidence: lo.evidence }],
      }
      from[i].add(g)
    }
  })
  return kept
}

/**
 * Findings from the Size runner's test scan lines (kind|file|line|text); a line in another shape, in a docs file, or a
 * focus marker outside a test file is dropped. `count` is the scan's own total: null when its count line is missing,
 * which means the scan did not run to the end.
 * @param {unknown} lines
 * @returns {{ findings: Finding[], count: number | null }}
 */
function scanFindings(lines) {
  const list = Array.isArray(lines) ? lines.map(String) : []
  const head = list.map(l => /^count\|(\d+)$/.exec(l.trim())).find(Boolean)
  const unless = 'It is a finding unless the ask or a Done-when line asks for it.'
  /** @type {Finding[]} */
  const findings = list.flatMap(l => {
    const m = /^(focus|skip|deleted)\|([^|]+)\|(\d+)\|(.*)$/.exec(l)
    if (!m || DOC_FILE.test(m[2]) || (m[1] === 'focus' && !TEST_FILE.test(normPath(m[2])))) return []
    const [, kind, raw, n, rawText] = m, file = normPath(raw), line = Number(n), text = rawText.trim()
    /** @type {Finding} */
    const f = kind === 'focus'
      ? { file, line, severity: 'blocker', scan: 'focus', title: `new focus marker: ${text}`,
        evidence: `Diff scan: added at line ${line}. A focus marker runs only this test, so the rest of the suite stops running.` }
      : kind === 'skip'
        ? { file, line, severity: 'major', scan: 'skip', title: `new skip marker: ${text}`,
          evidence: `Diff scan: added at line ${line}. A skip marker turns a test off. ${unless}` }
        // The line is in the base file, so the finding carries none: reviewers and fixers read head lines.
        : { file, severity: 'major', scan: 'deleted', title: `test deleted: ${text}`,
          evidence: `Diff scan: removed at line ${line} of the base file and not added back under its name anywhere in the diff. ${unless}` }
    return [f]
  })
  return { findings, count: head ? Number(head[1]) : null }
}

/**
 * The first reviewer's Done-when verdicts; a MET line without evidence counts as UNCLEAR.
 * @param {unknown} list
 * @returns {DoneWhen[] | null} null when the reviewer gave no verdicts
 */
function readDoneWhen(list) {
  if (!Array.isArray(list)) return null
  return list.filter(d => d && typeof d.line === 'string').map(d => {
    const evidence = typeof d.evidence === 'string' ? d.evidence.trim() : ''
    const verdict = ['MET', 'NOT MET', 'UNCLEAR'].includes(d.verdict) ? d.verdict : 'UNCLEAR'
    return { item: typeof d.item === 'string' ? d.item : '', line: d.line, verdict: verdict === 'MET' && !evidence ? 'UNCLEAR' : verdict, evidence }
  })
}

/**
 * A NOT MET line as a major finding, at the first file:line of its evidence that names a file of the diff.
 * @param {DoneWhen} d
 * @param {string[]} paths the diff's files
 * @returns {Finding}
 */
function notMetFinding(d, paths) {
  const at = [...d.evidence.matchAll(/([\w./\\-]+):(\d+)/g)].map(m => [normPath(m[1]), m[2]])
    .find(([file]) => paths.some(p => p === file || p.endsWith(`/${file}`) || file.endsWith(`/${p}`)))
  const path = at && (paths.find(p => p === at[0] || p.endsWith(`/${at[0]}`) || at[0].endsWith(`/${p}`)) || at[0])
  return { file: path || 'Done when', ...(at ? { line: Number(at[1]) } : {}), severity: 'major',
    title: `Done when NOT MET${d.item ? ` (${d.item})` : ''}: ${d.line}`, evidence: d.evidence || 'the reviewer gave no evidence' }
}

let running = 0
/** @type {Array<() => void>} */
const waiting = []
/**
 * Runs `fn` once fewer than MAX_AGENTS_AT_ONCE limited calls are running. A finished call hands its slot
 * straight to the next waiting one, so the count never goes over the limit.
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function limited(fn) {
  if (running < MAX_AGENTS_AT_ONCE) running++
  else await new Promise(resolve => waiting.push(() => resolve(undefined)))
  try { return await fn() } finally {
    const next = waiting.shift()
    if (next) next(); else running--
  }
}

/**
 * Blocker/major votes. A missing vote (null: capped, API error) counts as upheld, never as refuted,
 * and a tie upholds: the fail-closed side for findings that matter.
 * @param {Finding} f
 * @param {Array<Verdict | null>} votes
 * @returns {Judged}
 */
function tally(f, votes) {
  const upheld = votes.filter(v => !v || !v.refuted).length
  return {
    ...f, votes: votes.length, upheld, missing: votes.filter(v => !v).length,
    confirmed: upheld * 2 >= votes.length,
    reasons: votes.map(v => (v ? `${v.refuted ? 'refuted' : 'upheld'}: ${v.reason}` : 'no answer (counted as upheld)')),
  }
}

/** @param {Array<Verdict | null>} votes */
const needsEscalation = votes => votes.some(v => !v) || new Set(votes.map(v => v && v.refuted)).size > 1

const A = readArgs(args)
const CWD = A.cwd, BASE = A.base, HEAD = A.head
const DONE_WHEN_RE = /done when:/i
const DONE_WHEN_HEADING = /^[\s#*_>-]*done when[\s*_]*$/i // no colon, but alone on its line
const DONE_WHEN_CUT = 1500
const DONE_WHEN_REST = ' ... (the rest is not shown)'
const depth = (/** @type {string} */ line) => /^ {0,3}(#{1,6})\s/.exec(line)?.[1].length ?? 0
const LIST_LINE = /^[ \t]*([-*+\u2022]|\d+[.)])[ \t]/

/**
 * The Done-when blocks of a task or of the context: the "Done when:" line and the list under it, with the indented lines a list line
 * wraps onto; blank lines do not end the list. An unindented line that is no list line ends it, since it can be the
 * author's free text. A block that is followed by more text (not by a new section), or is longer than DONE_WHEN_CUT
 * characters, says so (DONE_WHEN_REST) and is logged. Only these blocks reach reviewers and skeptics.
 * @param {string | undefined} text
 * @param {string} [id] the work item the text is the task of; it leads each block
 * @returns {string[]}
 */
function doneWhenBlocks(text, id) {
  /** @type {string[]} */
  const out = []
  /** @type {string[]} */
  let block = []
  let gap = false // a blank line is right above
  let level = 0 // of the heading that the block begins with; 0: no heading
  const of = id ? ` of ${id}` : ''
  const close = (/** @type {boolean} */ rest) => {
    const b = block.join('\n').trim(), long = b.length > DONE_WHEN_CUT
    if (b && long) log(`Done when${of}: cut at ${DONE_WHEN_CUT} characters for the reviewers`)
    else if (b && rest) log(`Done when${of}: the reviewers do not get the text after "${block[block.length - 1].trim().slice(0, 80)}"; make each criterion a list line`)
    if (b) out.push(`${id ? `(${id}) ` : ''}${long ? b.slice(0, DONE_WHEN_CUT) : b}${long || rest ? DONE_WHEN_REST : ''}`)
    block = []
  }
  for (const line of (text || '').split('\n')) {
    if (!line.trim()) { gap = true; continue }
    const heading = DONE_WHEN_HEADING.test(line)
    const at = heading ? 0 : line.search(DONE_WHEN_RE)
    if (block.length) {
      const inList = block.some(l => LIST_LINE.test(l)) || /:\W*$/.test(block[block.length - 1])
      const bare = /^done when:\W*$/i.test(block[0])
      const belongs = LIST_LINE.test(line) ? !gap || inList
        : /^[ \t]/.test(line) ? inList || bare
        : bare && block.length === 1 // under a bare "Done when:", a sentence is what it asks for
      if (belongs) { block.push(line); gap = false; continue }
    }
    // A heading under the block's own (### Docs below ## Done when), or like one that the block holds, is a part of it
    // that gets cut; any other starts a new section.
    const part = Math.min(...block.map(depth).filter(Boolean), level ? level + 1 : 7)
    close(at < 0 && !(depth(line) > 0 && depth(line) < part))
    if (at >= 0) {
      block = [heading ? 'Done when:' : line.slice(at)]
      level = depth(line)
    }
    gap = false
  }
  close(false)
  if (!out.length && /(?<!\b(?:was|were|been|got)\s)\bdone when\b/i.test(text || '')) log(`Done when${of}: no criteria found for the reviewers; write "Done when:" with a colon and a list under it`)
  return out
}
const DONE_BLOCKS = A.items ? A.items.flatMap(i => doneWhenBlocks(i.task, i.id)) : doneWhenBlocks(A.context)
const RANGE = `${BASE}...${HEAD}`

/** @type {ObjectSchema} */
const RAW_STAT = {
  type: 'object', required: ['mergeBase', 'head', 'diffPath', 'bytes', 'files', 'starts', 'lines'],
  properties: {
    mergeBase: { type: 'string' }, head: { type: 'string' }, diffPath: { type: 'string' }, bytes: { type: 'number' },
    files: { type: 'array', items: { type: 'object', required: ['path', 'added', 'removed'],
      properties: { path: { type: 'string' }, added: { type: 'number' }, removed: { type: 'number' } } } },
    starts: { type: 'array', items: { type: 'number' } }, lines: { type: 'number' },
    scan: { type: 'array', items: { type: 'string' } }, scanError: { type: 'string' }, parts: { type: 'array', items: { type: 'string' } },
    error: { type: 'string' },
  },
}
/** @type {ObjectSchema} */
const FINDINGS = {
  type: 'object', required: ['findings'],
  properties: { findings: { type: 'array', items: { type: 'object',
    required: ['file', 'severity', 'title', 'evidence'],
    properties: {
      file: { type: 'string' }, line: { type: 'number' }, endLine: { type: 'number' },
      severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
      title: { type: 'string' }, evidence: { type: 'string' },
    } } }, leftOut: { type: 'integer', minimum: 0 } },
}
/** @type {ObjectSchema} */
const FINDINGS_DONE_WHEN = {
  type: 'object', required: ['findings', 'doneWhen'],
  properties: { ...FINDINGS.properties, doneWhen: { type: 'array', items: { type: 'object', required: ['item', 'line', 'verdict', 'evidence'],
    properties: { item: { type: 'string' }, line: { type: 'string' }, verdict: { type: 'string', enum: ['MET', 'NOT MET', 'UNCLEAR'] },
      evidence: { type: 'string' } } } } },
}
/** @type {ObjectSchema} */
const VERDICT = {
  type: 'object', required: ['refuted', 'reason'],
  properties: { refuted: { type: 'boolean' }, reason: { type: 'string' } },
}
/** @type {ObjectSchema} */
const BATCH_VERDICTS = {
  type: 'object', required: ['verdicts'],
  properties: { verdicts: { type: 'array', items: { type: 'object', required: ['id', 'refuted', 'reason'],
    properties: { id: { type: 'string' }, refuted: { type: 'boolean' }, reason: { type: 'string' } } } } },
}

/** Remote names a ref may start with ("origin/main" or "refs/remotes/origin/main" -> "origin"); the runner fetches those
 * that `git remote` lists. Other refs/... refs (refs/heads/x, refs/tags/x) name no remote. */
const remoteOf = (/** @type {string} */ r) => r.startsWith('refs/remotes/') ? r.split('/')[2]
  : r.includes('/') && !r.startsWith('refs/') ? r.split('/')[0] : ''
const remotes = [...new Set([BASE, HEAD].map(remoteOf).filter(Boolean))]

// One line per phase reached, with its counts: the caller sets its status checklist from these when the run ends.
/** @type {string[]} */
const progress = []

phase('Size')
// The runner only measures: every agent reads the diff from the file, so no model copies it. The script cannot read
// files, so hunks reach the skeptics as line ranges of that file (the index), not inlined in their prompts.
// Each run writes a diff file of its own (mktemp), so two runs in one checkout never read each other's diff;
// files from runs over a day old are removed.
/** @type {RawStat | null} */
const raw = await agent(
  `In ${CWD}, in Bash, run these in order and report the results. Change nothing in the work tree.\n` +
  (remotes.length
    ? `0. For each of ${remotes.join(', ')} that \`git remote\` lists, run git fetch -q <remote> || true first, so a remote ref is current. ` +
      `This step is best effort: if a fetch fails or prints a warning, it is not an error; do not stop and do not report error, ` +
      `go on to step 1 with the local refs.\n`
    : '') +
  `1. git merge-base ${BASE} ${HEAD} && git rev-parse ${HEAD}   mergeBase: the first SHA printed; head: the second.\n` +
  `2. D="$(git rev-parse --absolute-git-dir)/lean-kit" && mkdir -p "$D" && { find "$D" -maxdepth 1 -name 'review.*' -mmin +1440 -delete 2>/dev/null; true; } && ` +
  `F="$(mktemp "$D/review.XXXXXX")" && git -c core.quotePath=false diff --no-color --no-ext-diff --no-renames --src-prefix=a/ --dst-prefix=b/ ${RANGE} > "$F" && echo "$F"\n` +
  `   diffPath: the printed path, with forward slashes.\n` +
  `3. wc -c < "<diffPath>"   bytes: the number.\n` +
  `4. git diff --numstat --no-renames ${RANGE}   files: one {path, added, removed} per line, in the order printed; a binary file shows "-": report 0.\n` +
  `5. grep -n '^diff --git ' "<diffPath>" | cut -d: -f1   starts: every number printed, in order.\n` +
  `6. wc -l < "<diffPath>"   lines: the number.\n` +
  `7. awk '${TEST_SCAN}' "<diffPath>"   scan: every printed line, verbatim, in order.\n` +
  `8. LC_ALL=C awk '${PART_SCAN}' "<diffPath>"   parts: every printed line, verbatim, in order; [] when it prints nothing.\n` +
  `If a command in steps 1-6 fails or prints an error, stop there: report error with that command and its output, and leave the fields you did not get empty ('', 0 or []). ` +
  `If step 7 fails, report scanError with its output instead; it is not an error. If step 8 fails, report parts [].`,
  { agentType: 'lean-kit:runner', model: 'haiku', schema: RAW_STAT, phase: 'Size', label: 'size' })
if (!raw) throw new Error(`review-verify: the Size stage returned nothing for ${RANGE} in ${CWD}`)
// Fail closed: no files is a clean review only when git measured the range and the diff really is empty.
// (The git text goes to the log, not into the error: callers match error text.)
if (raw.error) log(`Size stage error: ${raw.error}`)
if (raw.error || !FULL_SHA.test(String(raw.mergeBase).trim()) || !FULL_SHA.test(String(raw.head).trim()) || !raw.diffPath) {
  throw new Error(`review-verify: could not measure ${RANGE} in ${CWD}; nothing was reviewed (the Size stage's report is in the log)`)
}
const stat = diffStat(raw)
if ((stat.files > 0) !== (stat.tokens > 0)) {
  throw new Error(`review-verify: the Size stage's numbers disagree for ${RANGE} (${stat.files} files, ${raw.bytes} bytes of diff); nothing was reviewed`)
}
const tier = reviewTier(stat)
const hunks = hunkIndex(raw)
const reviewedHead = String(raw.head).trim().toLowerCase()
log(`head ${HEAD} resolved to ${reviewedHead}`)
log(`${RANGE}: ${stat.files} files, +${stat.added} -${stat.removed}, ~${stat.tokens} tokens${stat.docsOnly ? ', docs only' : ''}: tier ${tier}` +
  (stat.files && !hunks.size ? '; no hunk index (skeptics read the whole diff)' : ''))
progress.push(`Size: ${stat.files} files, +${stat.added} -${stat.removed}, tier ${tier}`)
const scan = scanFindings(raw.scan)
const scanned = scan.findings
// A scan without its count line did not run to the end (awk missing, a mistyped program): that is no clean scan.
const scanFailed = !!raw.scanError || scan.count === null
if (scanFailed) log(`test scan failed: ${raw.scanError || 'no count line in its output'}`)
const scanCut = scan.count !== null && scan.count > SCAN_MAX_LINES
if (!stat.files) {
  // The runtime runs the body inside an async function, so a top-level return is valid there.
  // @ts-ignore TS1108
  return { progress, tier, stat, reviewedHead, missingReviews: [], confirmed: [], unverified: [], rejected: [] }
}

// SHARED opens every reviewer and skeptic prompt: blind review, so no free context text from the session that wrote
// the change, only the plan, the ask (the person's own words) and the Done-when blocks. The fixer also gets the context.
const BASE_PARTS = [
  `Repository: ${CWD}. The change under review is \`git diff ${RANGE}\` (${stat.files} files, +${stat.added} -${stat.removed}).`,
  A.digest ? `Read ${A.digest} first; open full plan files only if it is not enough.` : '',
  A.docs ? `The plan is in: ${A.docs.join(', ')}. Open only the parts you need.` : '',
  A.ask ? `The person's ask, verbatim:\n"""\n${A.ask}\n"""` : '',
  DONE_BLOCKS.length ? `Done when (from the task):\n${DONE_BLOCKS.join('\n')}` : '',
  `The full diff is in ${stat.diffPath} (about ${stat.tokens} tokens). Read it from there, in parts if it is long; do not regenerate it.`,
].filter(Boolean)
const SHARED = [...BASE_PARTS, 'You get no notes from the author of the change: judge the diff against the ask, the plan, the Done-when lines and the code.'].join('\n')
const FIX_SHARED = [...BASE_PARTS, A.context ? `Context from the lead: ${A.context}` : ''].filter(Boolean).join('\n')

/**
 * Points a skeptic at the lines of the diff file that hold its file's diff; empty without an index entry.
 * @param {string} file
 */
function hunkNote(file) {
  const h = hunks.get(normPath(file))
  return h ? `The diff of ${file} is lines ${h.from}-${h.to} of ${stat.diffPath} (${h.to - h.from + 1} lines): read those lines, ` +
    'and other parts of the diff only if the finding depends on them.\n' : ''
}

/** @param {Scope[]} scopes */
const lensText = scopes => scopes.map(s => `${s.key}: ${s.focus}`).join('; ')
const docScopes = A.scopes.filter(s => !CODE_ONLY_LENS.test(s.key))
const design = A.scopes.find(s => s.key === DESIGN_KEY) || /** @type {Scope} */ (DEFAULT_SCOPES.find(s => s.key === DESIGN_KEY))
if (!A.scopes.includes(design) && !stat.docsOnly && stat.files) log(`scopes lack ${DESIGN_KEY}: added the default design lens`)
const first = A.scopes.find(s => s.key === 'correctness') || A.scopes[0]
/** @param {Scope[]} scopes */
const withDesign = scopes => (scopes.includes(design) ? scopes : [...scopes, design])
/** @typedef {{ scopes: Scope[], model: 'opus' | 'sonnet', part?: Part, name?: string }} Review */
/** @type {Review[]} */
const lenses =
  tier === 'S' && stat.docsOnly ? [{ scopes: docScopes.length ? docScopes : A.scopes, model: 'sonnet' }]
  : tier === 'S' ? [{ scopes: withDesign([first]), model: 'opus' }]
  : withDesign(tier === 'M' ? A.scopes.slice(0, 2) : A.scopes).map(s => ({ scopes: [s], model: /** @type {'opus'} */ ('opus') }))
const parts = diffParts(raw.parts, raw.lines)
const unsplit = !parts.length && stat.tokens > PART_TOKENS && stat.files > 1
const kTokens = (/** @type {number} */ n) => `~${Math.round(n / 1000)}k tokens`
const tooLarge = (parts.length ? parts.map((p, i) => ({ name: `part ${i + 1}`, tokens: p.tokens })) : [{ name: 'the diff', tokens: stat.tokens }])
  .filter(p => p.tokens > MAX_READ_TOKENS).map(p => `${p.name} (${kTokens(p.tokens)})`)
/** @type {Review[]} */
const reviews = parts.length
  ? lenses.flatMap(r => parts.map((part, i) => ({ ...r, part, name: `part ${i + 1} of ${parts.length}` })))
  : lenses
if (parts.length) log(`split into ${parts.length} parts: ${parts.map(p => `lines ${p.from}-${p.to}, ${p.files} files, ${kTokens(p.tokens)}`).join('; ')}`)
if (unsplit) log(`large diff not split: the Size stage's parts do not cover it (${JSON.stringify(raw.parts)})`)

phase('Review')
/** @param {Review} r */
const reviewKey = r => r.scopes.map(s => s.key).join('+') + (r.name ? `:${r.name}` : '')
/** @param {Review} r */
const partNote = r => (r.part ? `\nThe diff is large, so it is split by file. You are on ${r.name}: lines ${r.part.from}-${r.part.to} of ${stat.diffPath} ` +
  `(${r.part.files} files, ${r.part.first} to ${r.part.last}). Read those lines, not the whole diff; ` +
  'other reviewers read the other parts through your lens. Before you report that something is missing (a test, a caller, a doc), ' +
  'search the diff file and the repository for it.' : '')
// The first reviewer also judges the Done-when lines, one verdict each.
const DONE_WHEN = DONE_BLOCKS.length > 0 || (A.ask || '').split('\n').some(l => DONE_WHEN_RE.test(l) || DONE_WHEN_HEADING.test(l))
const DONE_WHEN_TASK = '\nThe prompt has "Done when" lines. Also give doneWhen: one entry per line (item: its work item id or "", line: the line), ' +
  'verdict MET only with evidence that shows it (a test that checks it, or file:line), NOT MET when the change does not do it, ' +
  'UNCLEAR when you cannot tell; evidence: the test, file:line or reason.' +
  (parts.length ? ' Judge these lines over the whole change: search the diff file for what each line names.' : '')
const reports = await parallel(reviews.map((r, i) => () => limited(() =>
  agent(`${SHARED}\n\nReview this change. Your lens: ${lensText(r.scopes)}. Report only findings within this lens and OWASP Top 10 holes.${partNote(r)}${DONE_WHEN && i === 0 ? DONE_WHEN_TASK : ''}`,
    { agentType: 'lean-kit:reviewer', model: r.model, schema: DONE_WHEN && i === 0 ? FINDINGS_DONE_WHEN : FINDINGS, phase: 'Review', label: `review:${reviewKey(r)}` }))))
// Fail closed: a lens whose reviewer returned nothing was not reviewed, which is not the same as "no findings".
const missingReviews = reviews.filter((r, i) => !reports[i]).map(reviewKey)
if (missingReviews.length === reviews.length) {
  throw new Error(`review-verify: no reviewer returned a report for ${RANGE} (lenses: ${missingReviews.join(', ')}); nothing was reviewed; progress: ${progress.join('; ')}`)
}
if (missingReviews.length) log(`not reviewed: ${missingReviews.join(', ')} (the reviewer returned nothing); see missingReviews in the result`)
/** @type {Finding[][]} */
const byReviewer = reports.map(r => (r && r.findings) || [])
// doneWhen: undefined without Done-when lines, null when the first reviewer gave no verdicts.
/** @type {DoneWhen[] | null | undefined} */
const doneWhen = DONE_WHEN ? readDoneWhen(reports[0] && reports[0].doneWhen) : undefined
if (doneWhen === null) log('Done when: the first reviewer gave no verdicts')
const diffPaths = (raw.files || []).map(f => normPath(f.path))
const groups = [scanned, ...byReviewer, (doneWhen || []).filter(d => d.verdict === 'NOT MET').map(d => notMetFinding(d, diffPaths))]
const found = groups.flat()
const findings = dedup(groups)
const leftOut = reports.reduce((n, r) => n + Math.max(0, Math.trunc(Number(r && r.leftOut) || 0)), 0)
log(`${found.length} findings, ${findings.length} after merging same-spot duplicates`)
/** @param {string} v */
const countOf = v => (doneWhen || []).filter(d => d.verdict === v).length
progress.push(`Review: ${reviews.length - missingReviews.length} of ${reviews.length} ${parts.length ? `reviews (${lenses.length} lenses, ${parts.length} parts)` : `lenses${unsplit ? ' (large diff, not split)' : ''}`}, ${findings.length} findings${leftOut ? `, ${leftOut} minors left out by the reviewer cap` : ''}` +
  `${scanned.length ? `, ${scanned.length} from the test scan` : ''}${scanFailed ? ', test scan failed' : scanCut ? `, test scan cut at ${SCAN_MAX_LINES} of ${scan.count}` : ''}` +
  `${doneWhen === null ? ', Done when: no verdicts' : doneWhen ? `, Done when: ${countOf('MET')} met, ${countOf('NOT MET')} not met, ${countOf('UNCLEAR')} unclear` : ''}` +
  `${tooLarge.length ? `; perhaps not read in full, too large for one reviewer: ${tooLarge.join(', ')}` : ''}`)

// Every lens asks "is it real?". A wrong severity is not a reason to refute.
const LENSES = ['is it reachable with real inputs', 'does it reproduce (write a test or command if you can)', 'is it already guarded upstream or covered by a test']
const ALSO_RULE = 'A finding with `also` holds other reports of the same spot: refute it only when none of them holds.'
const SKEPTIC_TASK = `Try to REFUTE the finding below. Set refuted only with concrete counter-evidence. ${ALSO_RULE}`
const BATCH_TASK = `Try to REFUTE each finding below, each on its own. Return one verdict per id; set refuted only with concrete counter-evidence. ${ALSO_RULE}`

/** @param {'sonnet' | 'opus'} model */
const effortOf = model => (model === 'opus' ? 'high' : 'medium')

/**
 * @param {Finding} f
 * @param {'sonnet' | 'opus'} model
 * @param {number} k vote index, picks the lens
 * @returns {Promise<Verdict | null>}
 */
function skeptic(f, model, k) {
  return limited(() => agent(`${SHARED}\n\n${SKEPTIC_TASK}\nLens: ${LENSES[k % LENSES.length]}\n${hunkNote(f.file)}Finding:\n${JSON.stringify(f, null, 2)}`,
    { agentType: 'lean-kit:skeptic', model, effort: effortOf(model), schema: VERDICT, phase: 'Verify', label: `verify:${f.file}:${f.line ?? '-'}:${k}:${model}` }))
}

/**
 * One skeptic judges several findings of one file: its verdict per finding, null where it gave none.
 * @param {string} file
 * @param {Finding[]} list
 * @param {'sonnet' | 'opus'} model
 * @param {'majors' | 'minors'} kind
 * @returns {Promise<Array<Verdict | null>>}
 */
async function batchVerdicts(file, list, model, kind) {
  const batch = list.map((f, i) => ({ id: `m${i + 1}`, ...f }))
  /** @type {{ verdicts: { id: string, refuted: boolean, reason: string }[] } | null} */
  const r = await limited(() => agent(`${SHARED}\n\n${BATCH_TASK}\nLens: ${LENSES[0]}\n${hunkNote(file)}Findings in ${file}:\n${JSON.stringify(batch, null, 2)}`,
    { agentType: 'lean-kit:skeptic', model, effort: effortOf(model), schema: BATCH_VERDICTS, phase: 'Verify', label: `verify-${kind}:${file}` }))
  return batch.map(({ id }) => {
    const v = r && r.verdicts.find(x => x.id === id)
    return v ? { refuted: v.refuted, reason: v.reason } : null
  })
}

/**
 * Blocker/major in S and L, one finding at a time: S code gets one opus skeptic, a docs file one sonnet,
 * L code sonnet + opus; a split or a missing vote adds one opus skeptic.
 * @param {Finding} f
 * @returns {Promise<Judged>}
 */
async function judgeMajor(f) {
  /** @type {Array<'sonnet' | 'opus'>} */
  const models = DOC_FILE.test(f.file) ? ['sonnet'] : tier === 'S' ? ['opus'] : ['sonnet', 'opus']
  let votes = await parallel(models.map((m, k) => () => skeptic(f, m, k)))
  if (needsEscalation(votes)) votes = [...votes, await skeptic(f, 'opus', votes.length)]
  return tally(f, votes)
}

/**
 * Blocker/major in M: one batched skeptic per file (opus for code, sonnet for a docs file) votes on all of
 * them; a finding it gave no verdict for gets one opus skeptic of its own, and the missing vote counts as upheld.
 * @param {string} file
 * @param {Finding[]} majors
 * @returns {Promise<Array<Judged | null>>}
 */
async function judgeMajorsOfFile(file, majors) {
  const first = await batchVerdicts(file, majors, DOC_FILE.test(file) ? 'sonnet' : 'opus', 'majors')
  return parallel(majors.map((f, i) => async () => {
    /** @type {Array<Verdict | null>} */
    let votes = [first[i]]
    if (needsEscalation(votes)) votes = [...votes, await skeptic(f, 'opus', 1)]
    return tally(f, votes)
  }))
}

/**
 * Minors of one file: one batched sonnet skeptic; a minor without a verdict stays unverified (not fixed).
 * A docs-only S review skips skeptics on minors.
 * @param {string} file
 * @param {Finding[]} minors
 * @returns {Promise<Judged[]>}
 */
async function judgeMinors(file, minors) {
  /** @param {Finding} f @returns {Judged} */
  const unverified = f => ({ ...f, votes: 0, upheld: 0, missing: 0, confirmed: false, unverified: true, reasons: [] })
  if (tier === 'S' && stat.docsOnly) return minors.map(unverified)
  const verdicts = await batchVerdicts(file, minors, 'sonnet', 'minors')
  return minors.map((f, i) => {
    const v = verdicts[i]
    if (!v) return unverified(f)
    return { ...f, votes: 1, upheld: v.refuted ? 0 : 1, missing: 0, confirmed: !v.refuted, reasons: [`${v.refuted ? 'refuted' : 'upheld'}: ${v.reason}`] }
  })
}

/**
 * @param {Finding[]} list
 * @returns {Array<[string, Finding[]]>}
 */
function byFile(list) {
  /** @type {Map<string, Finding[]>} */
  const m = new Map()
  for (const f of list) m.set(f.file, [...(m.get(f.file) || []), f])
  return [...m]
}

phase('Verify')
const majors = findings.filter(f => f.severity !== 'minor')
const judged = await parallel([
  ...(tier === 'M'
    ? byFile(majors).map(([file, list]) => () => judgeMajorsOfFile(file, list))
    : majors.map(f => async () => [await judgeMajor(f)])),
  ...byFile(findings.filter(f => f.severity === 'minor')).map(([file, minors]) => () => judgeMinors(file, minors)),
])
/** @type {Judged[]} */
const all = judged.flatMap(j => (j || []).filter(x => x !== null))
// A verify thunk that threw left its findings out of `all`: report them unverified, never drop them.
const lost = findings.filter(f => !all.some(j => j.file === f.file && j.title === f.title && j.line === f.line))
for (const f of lost) all.push({ ...f, votes: 0, upheld: 0, missing: 0, confirmed: f.severity !== 'minor', unverified: f.severity === 'minor', reasons: ['verification failed'] })

const confirmed = all.filter(f => f.confirmed)
const unverified = all.filter(f => f.unverified)
const rejected = all.filter(f => !f.confirmed && !f.unverified)
log(`${confirmed.length} confirmed, ${rejected.length} rejected, ${unverified.length} unverified; ${all.filter(f => f.missing).length} blocker/major with a missing vote counted as upheld`)
progress.push(`Verify: ${all.length} findings, ${confirmed.length} confirmed, ${rejected.length} rejected, ${unverified.length} unverified`)
if (!A.fix || !confirmed.length) {
  // @ts-ignore TS1108
  return { progress, tier, stat, reviewedHead, missingReviews, confirmed, unverified, rejected, doneWhen }
}

const PROBLEMS = { type: 'array', items: { type: 'string' } }
/** @type {ObjectSchema} */
const FIXED = {
  type: 'object', required: ['head', 'summary', 'problems', 'notes'],
  properties: { head: { type: 'string' }, summary: { type: 'string' }, problems: PROBLEMS, notes: PROBLEMS },
}
/** @type {ObjectSchema} */
const CHECK = {
  type: 'object', required: ['ok', 'head', 'tests', 'problems', 'notes'],
  properties: { ok: { type: 'boolean' }, failures: { type: 'string' }, head: { type: 'string' }, tests: { type: 'string', enum: ['ran', 'none ran', 'no test step'] }, problems: PROBLEMS, notes: PROBLEMS },
}
// The fixer and the Confirm runner report what in the environment got in the way, the same rule as build-wave's; the
// result lists them as `fix: <problem>`, `confirm:<round>: <problem>`, `repair:<round>: <problem>`.
const PROBLEMS_RULE = 'Report problems: only what in the environment got in the way (missing tool, refused command, a tool that failed without an error), one line each ([] if none). Report notes: each instruction you did not follow (a rule break of yours, never a problem), one line each ([] if none).'
/** @type {string[]} */
const problems = []
// Their own rule breaks go in notes, labelled the same way, so the lead logs them as rule breaks, not as environment trouble.
/** @type {string[]} */
const notes = []
/** @param {string} label @param {{ problems?: string[], notes?: string[] } | null} r */
const addReported = (label, r) => {
  if (r && Array.isArray(r.problems)) problems.push(...r.problems.map(p => `${label}: ${p}`))
  if (r && Array.isArray(r.notes)) notes.push(...r.notes.map(p => `${label}: ${p}`))
}
// A test command that exits 0 with no test run proves nothing: the check counts as failed ("0 tests ran"), and a
// repair would only weaken the command or add a dummy test, so none runs. The same rule as build-wave's.
const TESTS_RULE = 'Report tests: "ran" when at least one test ran; "none ran" when a test command ran 0 tests, even with exit code 0 ' +
  '(--passWithNoTests, a filter that matched nothing, cargo "running 0 tests" in every target, pytest "no tests ran"); "no test step" when the check only lints or builds.'
const ZERO_TESTS = '0 tests ran'
// A given command goes in backticks, so the sentence's own punctuation never reads as part of it.
const CHECK_CMD = A.check ? `\`${A.check}\`` : 'the project\'s fast check (find it in the README or build scripts)'
const ON_HEAD = HEAD === 'HEAD' ? 'on the checked-out branch' : `on branch ${HEAD} (check it out first)`
const FIX_RETURN = `Return head: the full SHA of your last commit; summary: per finding, fixed / not fixed (why) / disputed (with evidence). ${PROBLEMS_RULE}`

/**
 * Full SHAs, or one a prefix of the other (at least 7 characters).
 * @param {string | undefined} a
 * @param {string | undefined} b
 */
function sameCommit(a, b) {
  const x = (a || '').trim().toLowerCase(), y = (b || '').trim().toLowerCase()
  return x.length >= 7 && y.length >= 7 && (x.startsWith(y) || y.startsWith(x))
}

phase('Fix')
/** @type {FixResult | null} */
let fixed = await agent(`${FIX_SHARED}\n\nIn ${CWD}, ${ON_HEAD}, fix these verified findings:\n${JSON.stringify(confirmed, null, 2)}\nRun ${CHECK_CMD} and commit. ${FIX_RETURN}`,
  { agentType: 'lean-kit:fixer', model: 'opus', schema: FIXED, phase: 'Fix', label: 'fix' })
addReported('fix', fixed)
const fixReport = fixed ? fixed.summary : 'the fixer returned nothing'
const fixHead = fixed ? fixed.head : ''
log(`fix round done: ${fixReport.slice(0, 200)}`)
progress.push(`Fix: ${confirmed.length} findings, ${fixed ? `committed ${fixHead.slice(0, 7)}` : 'the fixer returned nothing'}${problems.length ? `, ${problems.length} problems reported` : ''}`)
const beforeConfirm = problems.length
if (!A.confirm) {
  // The caller runs its own check and compares fixHead with `git rev-parse` there (build-wave's Confirm).
  // @ts-ignore TS1108
  return { progress, tier, stat, reviewedHead, missingReviews, confirmed, unverified, rejected, doneWhen, fixReport, fixHead, problems, notes }
}

phase('Confirm')
/** @type {Check | null} */
let check = null
/** @type {{ reported: string, actual: string } | undefined} */
let headMismatch
let rounds = 0
for (let round = 0; round <= A.repairRounds; round++) {
  rounds = round + 1
  check = await agent(`In ${CWD}, ${ON_HEAD}, first run \`git rev-parse ${HEAD}\` and report its output as head. Then run: ${CHECK_CMD}. Report ok=false with the failing output if anything fails. ${TESTS_RULE} ${PROBLEMS_RULE}`,
    { agentType: 'lean-kit:runner', model: 'haiku', schema: CHECK, phase: 'Confirm', label: `confirm:${round}` })
  if (!check) break
  addReported(`confirm:${round}`, check)
  if (check.ok && check.tests === 'none ran') {
    check = { ...check, ok: false, failures: ZERO_TESTS }
    log(`${ZERO_TESTS}: ${CHECK_CMD} passed without running a test; no repair`)
  }
  if (!sameCommit(fixed ? fixed.head : undefined, check.head)) {
    headMismatch = { reported: fixed ? fixed.head : '', actual: check.head }
    log(`the fixer reported ${headMismatch.reported || 'no head'}, but ${HEAD} is at ${check.head}: checks not counted`)
    break
  }
  if (check.ok || round === A.repairRounds || check.failures === ZERO_TESTS) break
  fixed = await agent(`${FIX_SHARED}\n\nIn ${CWD}, ${ON_HEAD}, these checks fail after fixing review findings:\n${check.failures}\nFix the root cause, run ${CHECK_CMD}, commit. ${FIX_RETURN}`,
    { agentType: 'lean-kit:fixer', model: 'opus', schema: FIXED, phase: 'Confirm', label: `repair:${round}` })
  addReported(`repair:${round}`, fixed)
}
const checksGreen = !!(check && check.ok && !headMismatch)
// No check result: the runner returned nothing, so no check ran (not red).
progress.push(`Confirm: ${!check ? 'no result (the runner returned nothing)' : `checks ${checksGreen ? 'green' : headMismatch ? 'not counted (head mismatch)' : 'red'}${
  check.failures === ZERO_TESTS ? ` (${ZERO_TESTS})` : check.tests === 'no test step' ? ' (no test step)' : ''}`} after ${rounds} round(s)${
  problems.length > beforeConfirm ? `, ${problems.length - beforeConfirm} problems reported` : ''}`)

// @ts-ignore TS1108
return {
  progress, tier, stat, reviewedHead, missingReviews, confirmed, unverified, rejected, doneWhen,
  fixReport, fixHead, problems, notes, checksGreen, head: check ? check.head : undefined,
  lastFailures: check && !check.ok ? check.failures : undefined,
  headMismatch,
}
