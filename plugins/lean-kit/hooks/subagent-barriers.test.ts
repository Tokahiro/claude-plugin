import type { On } from 'claude-code'
import { expect, mock, test, type Engine } from 'claude-code/testing'

import { editsFiles, fenced, gitOnly, shipping } from './register'
import { contextAdvisory, contextCeiling, readyAfterPush, startNow, waitCap, wideAgent, writeFence } from './rules'

const where = { cwd: '/repo', output: undefined as string | undefined }
const ok = { result: {} as never }

/** The world beneath the plugin: tools answer at once, the session runs in `where.cwd`. */
function setup(on: On): void {
  where.cwd = '/repo'
  where.output = undefined
  on('tool.call', () => ({ ...ok, ...(where.output === undefined ? {} : { text: where.output }) }))
  on('session.cwd', () => ({ value: where.cwd }))
  on('classic.SubagentStart', () => ({}))
  on('turn.complete', ($, e) => ({ text: e.answer }))
}

/** One model response of agent `agentId` over a prompt of `tokens`. */
function stepOver($: Engine, on: On) {
  let size = 0
  on('turn.step', async function* (_$, e) {
    return {
      turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'tool_use' as const,
      usage: { model: 'opus', input_tokens: 1_000, output_tokens: 10, cache_read_input_tokens: size - 1_000, cache_creation_input_tokens: 0 },
    }
  })
  return async (agentId: string, tokens: number) => {
    size = tokens
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'opus', messageCount: 1, agentId }));
  }
}

/** Starts the builder `id`, as the Agent tool or a workflow does. */
const starts = ($: Engine, id: string) => $.classic.SubagentStart({ agent_id: id, agent_type: 'lean-kit:builder' })

const refused = (r: { deny?: string; text?: string; isError?: boolean }) => r.deny ?? (r.isError ? r.text : undefined)

test('a subagent past the advisory size is told once; past the ceiling only git and its result call run', async ($, on) => {
  setup(on)
  const step = stepOver($, on)
  const ls = () => $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1' })

  await step('a1', 10_000)
  await step('a1', 140_000)
  expect((await ls()).context ?? []).toEqual([])
  await step('a1', 170_000)
  // A step's parallel calls get the advisory once.
  const fan = await Promise.all([ls(), ls(), ls()])
  expect(fan.flatMap(r => r.context ?? [])).toEqual([contextAdvisory('170k')])
  expect((await ls()).context ?? []).toEqual([])
  await step('a1', 215_000)
  expect(refused(await ls())).toContain(contextCeiling('215k'))
  expect(refused(await $.tool.call({ tool: 'Read', file_path: '/repo/a', agentId: 'a1' }))).toContain('past the ceiling')
  expect(refused(await $.tool.call({ tool: 'Bash', command: 'git add -A && git commit -qm done', agentId: 'a1' }))).toBe(undefined)
  // The calls that hand the result back must pass, or the finished agent's work is lost.
  for (const tool of ['StructuredOutput', 'SubagentHandback']) expect(refused(await $.tool.call({ tool, agentId: 'a1' } as never))).toBe(undefined)
  // Another agent and the main loop are not judged by a1's size.
  expect(refused(await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a2' }))).toBe(undefined)
  expect(refused(await $.tool.call({ tool: 'Bash', command: 'ls' }))).toBe(undefined)
  // A resumed agent keeps its size after its turn's end.
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer', agentId: 'a1' })
  expect(refused(await ls())).toContain('past the ceiling')
})

test('an ordinary subagent is judged by its whole context, its start included', async ($, on) => {
  setup(on)
  const step = stepOver($, on)
  const ls = () => $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'w1' })
  await step('w1', 77_000)
  await step('w1', 205_000)
  expect(refused(await ls())).toContain(contextCeiling('205k'))
})

test('a fork is judged by its growth, not by the context it inherited', async ($, on) => {
  setup(on)
  const step = stepOver($, on)
  const ls = () => $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'f1' })

  await step('f1', 300_000)
  expect(refused(await ls())).toBe(undefined)
  expect((await ls()).context ?? []).toEqual([])
  await step('f1', 460_000)
  expect((await ls()).context ?? []).toEqual([contextAdvisory('460k')])
  await step('f1', 510_000)
  expect(refused(await ls())).toContain('past the ceiling')
})

test('a subagent may not wait in the foreground past the cache; the main loop and background runs may', async ($, on) => {
  setup(on)
  const bash = (timeout: number, extra: object = {}) => $.tool.call({ tool: 'Bash', command: 'cargo test', timeout, ...extra })

  expect(refused(await bash(600_000, { agentId: 'a1' }))).toContain(waitCap(270))
  // A background run is killed at its timeout too, so the way out names one.
  expect(waitCap(270)).toContain('run_in_background and timeout: 7200000')
  expect(refused(await bash(290_000, { agentId: 'a1' }))).toBe(undefined)
  expect(refused(await bash(600_000, { agentId: 'a1', run_in_background: true }))).toBe(undefined)
  expect(refused(await bash(600_000))).toBe(undefined)
  const powershell = (extra: object) => $.tool.call({ tool: 'PowerShell', command: 'cargo test', timeout: 600_000, ...extra } as never)
  expect(refused(await powershell({ agentId: 'a1' }))).toContain(waitCap(270))
  expect(refused(await powershell({ agentId: 'a1', run_in_background: true }))).toBe(undefined)
  expect(refused(await powershell({}))).toBe(undefined)
})

test('past the ceiling git runs through PowerShell too', async ($, on) => {
  setup(on)
  const step = stepOver($, on)
  const powershell = (command: string) => $.tool.call({ tool: 'PowerShell', command, agentId: 'a1' } as never)
  await step('a1', 10_000)
  await step('a1', 215_000)
  expect(refused(await powershell("git add src\\a.rs; git commit -m 'it''s done'"))).toBe(undefined)
  expect(refused(await powershell('Get-Content a.rs'))).toContain(contextCeiling('215k'))
})

test('a worktree agent writes only inside its worktree', async ($, on) => {
  setup(on)
  where.cwd = '/repo/.claude/worktrees/w1'
  const write = (file_path: string, agentId: string | null = 'a1') =>
    $.tool.call({ tool: 'Write', file_path, content: 'x', ...(agentId ? { agentId } : {}) })

  expect(refused(await write('/repo/.claude/worktrees/w1/src/a.ts'))).toBe(undefined)
  expect(refused(await write('src/a.ts'))).toBe(undefined)
  expect(refused(await write('/repo/src/a.ts'))).toContain(writeFence('/repo/src/a.ts', '/repo/.claude/worktrees/w1'))
  expect(refused(await write('../../../src/a.ts'))).toContain('outside your worktree')
  expect(refused(await write('/repo/.claude/worktrees/w2/a.ts'))).toContain('outside your worktree')
  expect(refused(await $.tool.call({ tool: 'Edit', file_path: '/repo/a.ts', old_string: 'a', new_string: 'b', agentId: 'a1' }))).toContain('outside your worktree')
  // Outside the repo (a scratch folder) and the main loop pass.
  expect(refused(await write('/tmp/notes.md'))).toBe(undefined)
  expect(refused(await write('/repo/src/a.ts', null))).toBe(undefined)
  // An agent in the main checkout is not fenced.
  where.cwd = '/repo'
  expect(refused(await write('/repo/src/a.ts'))).toBe(undefined)
})

test('the fence reads Windows paths', () => {
  const cwd = 'C:\\nh\\wt\\app\\.claude\\worktrees\\w1'
  expect(fenced('C:\\nh\\wt\\app\\src\\main.rs', cwd)).toContain('outside your worktree')
  expect(fenced('c:/nh/wt/app/.claude/worktrees/w1/src/main.rs', cwd)).toBe(undefined)
  expect(fenced('src\\main.rs', cwd)).toBe(undefined)
})

test('only plain git statements count as git-only', () => {
  expect(gitOnly('git status')).toBe(true)
  expect(gitOnly('git add -A && git commit -qm x; git push -u origin b')).toBe(true)
  expect(gitOnly('git log --oneline -3 | git status')).toBe(true)
  expect(gitOnly('git commit -m "fix(ui): a" 2>&1')).toBe(true)
  expect(gitOnly("git commit -qm 'done; really' >/dev/null")).toBe(true)
  expect(gitOnly("git commit -m \"$(cat <<'EOF'\nfix(ui): a $HOME `x`\n\nbody\nEOF\n)\"")).toBe(true)
  expect(gitOnly('ls && git status')).toBe(false)
  expect(gitOnly('git status & cargo build')).toBe(false)
  expect(gitOnly('git -c alias.x="!cargo build" x')).toBe(false)
  expect(gitOnly('git commit -m "$(cat msg)"')).toBe(false)
  expect(gitOnly('git commit -m "`rm -rf x`"')).toBe(false)
  expect(gitOnly("git commit -m \"$(cat <<EOF\n$(rm x)\nEOF\n)\"")).toBe(false)
  expect(gitOnly('git log > out.txt')).toBe(false)
  expect(gitOnly("git -C ../w status && git commit -qm \"it's done\" && git push -u origin b")).toBe(true)
  expect(gitOnly("git commit -m \"$(cat <<'EOF'\r\nmsg\r\nEOF\r\n)\"")).toBe(true)
  expect(gitOnly('git push origin HEAD 2>&1 | tail -5 && git log --oneline --color=never | head -n 3')).toBe(true)
  // Bypasses a reviewer found: a quote inside the other kind, a delimiter line before the last, subcommands that run programs.
  expect(gitOnly('git commit -m "it\'s" ; cargo build ; echo "\'"')).toBe(false)
  expect(gitOnly("git commit -m \"$(cat <<'EOF'\nmsg\nEOF\ncargo build\nEOF\n)\"")).toBe(false)
  for (const run of ['git bisect run cargo test', "git rebase --exec 'cargo build' HEAD~1", 'git submodule foreach cargo build',
    "git config alias.b '!cargo build' && git b", 'git diff --ext-diff', 'git push --receive-pack=evil',
    "git fetch --upload-pac='echo x; git-upload-pack' ../bare", "git push --rece='echo x' ../bare HEAD", 'git diff --ext-dif',
    "git log -1 --format='#!/bin/sh' --output=.git/hooks/pre-commit", 'git log --outp=x', 'git log | cat',
    // The one-letter prefix, and options in double quotes, whole, in part or behind an empty expansion.
    "git push --e='echo x' ../bare HEAD", 'git log "--output=x"', 'git push "--receive-pack=evil"', 'git fetch --"upload-pack"=evil',
    'git "-c" alias.x=y x', 'git log "--out\\\nput=x"', 'git log "$X--output=x"', 'git log "-$X-output=x"', 'git log "${X:---output=x}"',
    "git log \"$(cat <<'EOF'\n--output=x\nEOF\n)\"", "git log \"$(cat <<'EOF'\n--output\n\nEOF\n)\" x",
    'git status -- - ; git log "$_-output=x"', 'git status -- - ; git log "${_}-output=x"', `git log "$${'a'.repeat(250)}--output=x"`,
    // An apostrophe in a comment hid the line below it.
    "git log # it's\ntouch x\ngit log # it's"]) {
    expect(gitOnly(run)).toBe(false)
  }
  // Double-quoted words that are no such option still pass.
  for (const run of ['git commit -m "say \\"hi\\" for $5, a \\ b"', 'git log "--format=%h %s" -- "a b.txt"', 'git push "origin" "HEAD"', 'git -C "${DIR}" log "$BASE...HEAD"', 'git commit -m "fix #5" pr#5', 'git log "--grep=--output"']) {
    expect(gitOnly(run)).toBe(true)
  }
  expect(gitOnly('gitk')).toBe(false)
})

test('PowerShell reads quotes in its own way: only what both shells read alike counts as git-only', () => {
  const only = (command: string) => gitOnly(command, 'PowerShell')
  for (const run of ['git status', 'git add -A && git commit -m "a; b"', "git commit -m 'it''s; done'", 'git -C C:\\r\\w status; git log -3',
    "git commit -m @'\r\nfix: $HOME `x`\r\n\r\nit's \"b\"\r\n'@\r\ngit push -u origin b 2>&1", 'git commit -m @"\nfix: a\n"@', 'git commit -m "say ""hi"" - ok"']) {
    expect(only(run)).toBe(true)
  }
  // Each one ran the second program, or gave git the option, in PowerShell 7.5.5 (the last one, and `\"`, in 5.1's way to pass arguments, not run).
  for (const run of ['git commit -m "a\\" ; touch x #"', 'git commit -m "a\u201d ; touch x ; echo \u201cb"', 'git log --% "\ntouch x\ngit log "', 'git log a\rtouch x',
    'git log "$env:NONE--output=x"', "git log 'a'\"--output=x\"", 'git log "a \\" "b --output=x"', 'git log ]--output=x', 'git log -x[', 'git log a,"b --output=x"', "git log 'a\" --output=x \"b'"]) {
    expect(only(run)).toBe(false)
  }
  for (const run of ['git status; cargo build', 'git commit -m "$(cargo build)"', 'git log > out.txt', 'git log | Out-File x', 'git log --output=x', '& git status']) expect(only(run)).toBe(false)
})

const LOG = '/mnt/project-files/.lean-kit/barriers/s1.log'

/** A Project session's shared folder in memory; `failing` makes each write throw, `hanging` never answer. */
function logWorld(on: On, env: Record<string, string> = { CLAUDE_CODE_PROJECTS_SESSION: '1' }) {
  const files = new Map<string, string>()
  const world = { files, failing: false, hanging: false, writes: 0 }
  mock.env(on, env)
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 13, 15, 0, 0) })
  on('session.id', () => ({ value: 's1' }))
  on('fs.read', () => { throw new Error('no read expected') })
  on('fs.write', async (_$, e) => {
    world.writes++
    if (world.hanging) await new Promise(() => {})
    if (world.failing) throw new Error(`EIO: ${e.path}`)
    files.set(e.path, e.text)
    return { value: undefined }
  })
  return { world, clock }
}

const lines = (world: { files: Map<string, string> }, path = LOG) => (world.files.get(path) ?? '').split('\n').filter(Boolean)
const AT = '2026-12-13T15:00:00.000Z'
const waitCall = (extra: object = { agentId: 'a1' }) => ({ tool: 'Bash' as const, command: 'cargo test', timeout: 600_000, ...extra })

test('a builder that has read much and changed nothing is told once to start', async ($, on) => {
  setup(on)
  const { world } = logWorld(on)
  const step = stepOver($, on)
  await starts($, 'a1')
  const read = (agentId = 'a1') => $.tool.call({ tool: 'Read', file_path: '/repo/a', agentId })
  await step('a1', 12_000)
  await step('a1', 90_000)
  expect(refused(await read())).toBe(undefined)
  await step('a1', 95_000)
  // A build that runs, a push or a commit is no read.
  expect(refused(await $.tool.call({ tool: 'Bash', command: 'cargo test -q', agentId: 'a1' }))).toBe(undefined)
  expect(refused(await $.tool.call({ tool: 'Bash', command: 'cd /repo && cat src/a.rs', agentId: 'a1' }))).toContain(startNow('95k'))
  expect(refused(await read())).toBe(undefined)
  expect(lines(world)).toEqual([`${AT} | start-now | Bash | lean-kit:builder`])
  // An agent of another type reads as it likes.
  await step('a2', 12_000)
  await step('a2', 120_000)
  expect(refused(await read('a2'))).toBe(undefined)
})

test('a builder that made an edit or a commit is not told to start', async ($, on) => {
  setup(on)
  const step = stepOver($, on)
  const read = (agentId: string) => $.tool.call({ tool: 'Read', file_path: '/repo/a', agentId })
  const edits = [
    { tool: 'Edit', file_path: '/repo/a', old_string: 'a', new_string: 'b' },
    { tool: 'Bash', command: 'git -C /repo add -A && git -C /repo commit -qm "a"' },
    { tool: 'Bash', command: "sed -i 's/a/b/' src/a.rs" },
    { tool: 'Bash', command: "cat > src/b.rs <<'E'\nfn b() {}\nE" },
    { tool: 'Bash', command: "python3 - <<'E'\nopen('src/a.rs', 'w').write('x')\nE" },
  ] as const
  for (const [i, edit] of edits.entries()) {
    const id = `b${i}`
    await starts($, id)
    await step(id, 12_000)
    await step(id, 130_000)
    expect(refused(await $.tool.call({ ...edit, agentId: id }))).toBe(undefined)
    expect(refused(await read(id))).toBe(undefined)
  }
})

test('a command that writes, moves or removes a file counts as a change; one that reads or fills a scratch file does not', () => {
  for (const change of ['git mv a.rs b.rs', 'cp a.rs b.rs', 'cd /repo && mv a.rs src/', "printf 'x\\n' | tee -a src/a.rs", 'echo x >> src/a.rs', 'gen > "src/a b.rs"', "perl -pi -e 's/a/b/' a.rs",
    'python3 -c "from pathlib import Path; Path(\'a\').write_text(\'x\')"', "node -e \"require('fs').writeFileSync('a', 'x')\"", "cd /repo\npython3 - <<'E'\nwith open('a', mode='a') as f: f.write('x')\nE",
    'Set-Content -Path a.rs -Value x', "bash -lc 'cp a.rs b.rs'", 'rm src/a.rs', 'cat>src/a.rs <<E\nx\nE', 'echo x>a.rs', 'rg -l foo src | xargs -n 1 rm', "find . -name '*.bak' -exec rm {} \\;",
    'if [ -f a ]; then mv a b; fi', 'D=$(mktemp -d) && cp $D/a.rs src/a.rs', 'timeout 5 cp a b', 'env A=1 cp a b', 'cat a | xargs -I{} mv {} src/']) {
    expect(`${change}: ${editsFiles(change)}`).toBe(`${change}: true`)
  }
  for (const read of ['cat a.rs', 'cargo test 2>&1 | tail -5', 'cargo test > /tmp/t.txt 2>&1', 'cargo test >/dev/null', 'cargo test > build.log', 'cp a.rs /tmp/a.rs', 'cat a.rs > "$TMPDIR/a"',
    "python3 -c \"print(open('a').read())\"", "python3 - <<'E'\nimport sys\nsys.stdout.write(open('a').read())\nE", "rg 'a => b' src", "grep -rn 'cp a b' docs", "awk '$1 > 5' a.txt", 'git checkout -b x', 'git log --format=%h', 'Get-Content a.rs', '# then cp a b\nls',
    'grep -rn mv src', 'rg patch src', "grep '>' a.html", "rg 'a>b' src", 'git log --grep patch src', 'which cp mv', 'git ls-files | xargs grep -n mv', 'D=/tmp/tmp.x; git diff > $D/x', 'D=`mktemp -d`; git diff > $D/x', "rg 'x|mv y' src", 'node a.mjs 2>err', 'awk $1>=5 a', 'D=$(mktemp -d) && git diff > $D/x && cp a.rs "${D}/a.rs"']) {
    expect(`${read}: ${editsFiles(read)}`).toBe(`${read}: false`)
  }
})

test('of the parallel reads of one step, a builder loses one', async ($, on) => {
  setup(on)
  const step = stepOver($, on)
  await starts($, 'a1')
  await step('a1', 12_000)
  await step('a1', 95_000)
  const fan = await Promise.all(['a', 'b', 'c'].map(f => $.tool.call({ tool: 'Read', file_path: `/repo/${f}`, agentId: 'a1' })))
  expect(fan.map(refused).filter(Boolean).length).toBe(1)
})

test('a push and a ready mark count where the command runs them, not where it writes about them', () => {
  const both = { pushes: true, ready: true }
  const none = { pushes: false, ready: false }
  expect(shipping('git -C /r push -q && gh -R o/r pr ready 7')).toEqual(both)
  expect(shipping('out="$(git push 2>&1)"; gh --repo=o/r pr ready 7')).toEqual(both)
  expect(shipping('gh api repos/o/r/issues/7/comments -f body="use ccr/ready_for_review" && git push')).toEqual({ pushes: true, ready: false })
  expect(shipping("cat > pr.md <<'END-X'\nccr/ready_for_review\nEND-X\ngit push && gh api -X PATCH repos/o/r/pulls/7 -F body=@pr.md")).toEqual({ pushes: true, ready: false })
  expect(shipping('git --no-pager push; gh api -X POST "repos/o/r/pulls/7/ccr/ready_for_review"')).toEqual(both)
  expect(shipping("git commit -m 'docs: gh pr ready after git push'")).toEqual(none)
  expect(shipping("grep -rn 'gh pr ready\\|git push' docs")).toEqual(none)
  expect(shipping("cat > n.md <<'X'\ngh pr ready\ngit push\nX\nls")).toEqual(none)
  expect(shipping("cat > n.md <<'X' && git push\ngh pr ready\nX")).toEqual({ pushes: true, ready: false })
  expect(shipping(`git commit -qm "$(cat <<'EOF'\nfix: don't gh pr ready\nEOF\n)" && git push -q`)).toEqual({ pushes: true, ready: false })
  // Text that a shell gets runs; an apostrophe in a comment opens no quote.
  for (const run of ["bash -lc 'git push -q && gh pr ready 5'", 'bash -euo pipefail -c "git push; gh pr ready 5"', "timeout 60 /bin/sh -c 'git push\ngh pr ready'", 'eval "git push && gh pr ready"',
    "bash <<'E'\ngit push\ngh pr ready 5\nE", "# it's the last step\ngit push -q\n# don't wait\ngh pr ready 5", "git push # it's in\ngh pr ready 5 # it's done", 'bash -c "bash -c \\"git push && gh pr ready\\""', "bash -c $'git push\\ngh pr ready 5'",
    "cat <<'E' | bash\ngit push && gh pr ready 5\nE"]) {
    expect(shipping(run)).toEqual(both)
  }
  for (const quiet of ['# git push && gh pr ready 5\nls', "cat > run.sh <<'E'\ngit push\ngh pr ready\nE", 'echo "bash -c" \'git push now\'', "cat <<'E' | bash scripts/post.sh\nNext: git push, then gh pr ready 5\nE"]) expect(shipping(quiet)).toEqual(none)
  expect(shipping('echo "a # b\'s" && git push -q')).toEqual({ pushes: true, ready: false })
  for (const quiet of ['git stash push', 'git push --dry-run', 'git log --grep push', 'gh pr ready 7 --undo']) expect(shipping(quiet)).toEqual(none)
})

test('a pull request is not marked ready with a push or right after one', async ($, on) => {
  setup(on)
  const { world, clock } = logWorld(on)
  await starts($, 'a1')
  const bash = (command: string, extra: object = {}) => $.tool.call({ tool: 'Bash', command, ...extra })
  const api = 'gh api -X POST repos/o/r/pulls/7/ccr/ready_for_review'
  expect(refused(await bash(api))).toBe(undefined)
  expect(refused(await bash(`git push -q && ${api}`))).toContain(readyAfterPush(60))
  // The refused command did not push.
  expect(refused(await bash('gh pr ready 7'))).toBe(undefined)
  expect(refused(await bash('git -C /repo push -u origin b 2>&1 | tail -1'))).toBe(undefined)
  expect(refused(await bash('gh pr ready 7', { agentId: 'a1' }))).toContain(readyAfterPush(60))
  expect(refused(await bash('gh pr ready 7 --undo'))).toBe(undefined)
  await clock.advance(20_000)
  expect(refused(await bash('sleep 60 && gh pr ready 7'))).toContain(readyAfterPush(40))
  await clock.advance(41_000)
  expect(refused(await bash(api))).toBe(undefined)
  // A push that another barrier refused did not run.
  expect(refused(await bash('cargo test && git push', { agentId: 'a1', timeout: 600_000 }))).toContain(waitCap(270))
  expect(refused(await bash(api))).toBe(undefined)
  expect(lines(world)).toEqual([
    `${AT} | ready-push | Bash | main`,
    `${AT} | ready-push | Bash | lean-kit:builder`,
    '2026-12-13T15:00:20.000Z | ready-push | Bash | main',
    '2026-12-13T15:01:01.000Z | wait-cap | Bash | lean-kit:builder',
  ])
})

test('a push that git refused starts no wait; one that may have worked does', async ($, on) => {
  setup(on)
  logWorld(on)
  const bash = async (command: string, output?: string) => {
    where.output = output
    return refused(await $.tool.call({ tool: 'Bash', command }))
  }
  const rejected = 'To github.com:o/r.git\n ! [rejected]        b -> b (fetch first)\nerror: failed to push some refs to \'github.com:o/r.git\''
  for (const push of ['git push', 'cd /r && git push -u origin b 2>&1 | tail -3', `git commit -qm "$(cat <<'E'\na; b\nE\n)" && git push -q`]) {
    for (const output of [rejected, 'fatal: The current branch b has no upstream branch.', 'Everything up-to-date']) {
      await bash(push, output)
      expect(`${push}: ${await bash('gh pr ready 7')}`).toBe(`${push}: undefined`)
    }
  }
  for (const [command, output] of [['git push -q', ''], ['git push || (git pull --rebase && git push)', rejected], ['for i in 1 2; do git push && break; done', rejected],
    // Another command's "fatal:", and one branch rejected while another went through.
    ['git push -q; git log --oneline nope..HEAD', "fatal: ambiguous argument 'nope..HEAD'"], ['git push -q && git log nope', "fatal: ambiguous argument 'nope'"], ['git fetch origin gone; git push -q', "fatal: couldn't find remote ref gone"],
    ['git push origin b c', rejected], ['git push -q --all', rejected], ['git push', `   1a2b3c4..5d6e7f8  c -> c\n${rejected}`], ['git push', ` + 1a2b3c4...5d6e7f8 c -> c (forced update)\n${rejected}`]] as const) {
    await bash(command, output)
    expect(await bash('gh pr ready 7')).toContain(readyAfterPush(60))
    // A refused push after it does not end the wait.
    await bash('git push', rejected)
    expect(await bash('gh pr ready 7')).toContain(readyAfterPush(60))
  }
})

test("each barrier writes one line to the session's barrier log", async ($, on) => {
  setup(on)
  const { world } = logWorld(on)
  const step = stepOver($, on)
  await starts($, 'a1')
  where.cwd = '/repo/.claude/worktrees/w1'

  expect(refused(await $.tool.call({ tool: 'Agent', description: 'map', prompt: 'map', subagent_type: 'Explore' }))).toContain(wideAgent('Explore'))
  expect(refused(await $.tool.call(waitCall()))).toContain(waitCap(270))
  expect(refused(await $.tool.call({ tool: 'Write', file_path: '/repo/a.ts', content: 'x', agentId: 'a1' }))).toContain('outside your worktree')
  await step('a9', 10_000)
  await step('a9', 215_000)
  expect(refused(await $.tool.call({ tool: 'Read', file_path: '/repo/a', agentId: 'a9' }))).toContain(contextCeiling('215k'))
  expect(lines(world)).toEqual([
    `${AT} | wide-agent | Agent | main`,
    `${AT} | wait-cap | Bash | lean-kit:builder`,
    `${AT} | write-fence | Write | lean-kit:builder`,
    // An agent the list does not name is logged as an agent.
    `${AT} | context-ceiling | Read | agent`,
  ])
})

test('a fan-out refused in one message logs every call', async ($, on) => {
  setup(on)
  const { world } = logWorld(on)
  await starts($, 'a1')
  await Promise.all([$.tool.call(waitCall()), $.tool.call(waitCall()), $.tool.call(waitCall())])
  expect(lines(world).length).toBe(3)
})

test('a failed write keeps the deny, and the next refusal writes the line it lost', async ($, on) => {
  setup(on)
  const { world } = logWorld(on)
  await starts($, 'a1')
  world.failing = true
  expect(refused(await $.tool.call(waitCall()))).toContain(waitCap(270))
  expect(world.writes).toBe(1)
  expect(lines(world)).toEqual([])
  world.failing = false
  expect(refused(await $.tool.call(waitCall()))).toContain(waitCap(270))
  expect(lines(world).length).toBe(2)
})

test('a hung write keeps the deny on time and does not hold the next one', async ($, on) => {
  setup(on)
  const { world, clock } = logWorld(on)
  await starts($, 'a1')
  world.hanging = true
  const first = $.tool.call(waitCall())
  await clock.advance(2_000)
  expect(refused(await first)).toContain(waitCap(270))
  const second = $.tool.call(waitCall())
  await clock.advance(2_000)
  expect(refused(await second)).toContain(waitCap(270))
})

test('a call that is allowed writes nothing', async ($, on) => {
  setup(on)
  const { world } = logWorld(on)
  await starts($, 'a1')
  expect(refused(await $.tool.call({ tool: 'Bash', command: 'ls', agentId: 'a1' }))).toBe(undefined)
  expect(refused(await $.tool.call(waitCall({})))).toBe(undefined)
  expect(refused(await $.tool.call({ tool: 'Agent', description: 'map', prompt: 'map', subagent_type: 'lean-kit:reader' }))).toBe(undefined)
  expect(world.writes).toBe(0)
})

test('outside a Project the log sits beside the local corrections log', async ($, on) => {
  setup(on)
  const { world } = logWorld(on, { USERPROFILE: '/users/u/', HOME: '/c/msys/home' })
  await starts($, 'a1')
  await $.tool.call(waitCall())
  expect([...world.files.keys()]).toEqual(['/users/u/.claude/lean-kit/barriers/s1.log'])
})

test('a cloud session outside a Project writes no barrier log', async ($, on) => {
  setup(on)
  const { world } = logWorld(on, { CLAUDE_CODE_REMOTE: 'true', HOME: '/root' })
  await starts($, 'a1')
  expect(refused(await $.tool.call(waitCall()))).toContain(waitCap(270))
  expect(world.writes).toBe(0)
})
