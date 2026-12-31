// templates/ratchet.sh, the script /lean-kit:gates copies into a repo: each rule passes at its budget and fails past
// it, and a budget may not rise against the base. Run: node --test plugins/lean-kit/scripts/ratchet.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const script = fileURLToPath(new URL('../templates/ratchet.sh', import.meta.url))
const hasBash = spawnSync('bash', ['-c', 'git --version'], { encoding: 'utf8' }).status === 0

const repo = () => {
  const dir = mkdtempSync(join(tmpdir(), 'ratchet-'))
  const sh = cmd => spawnSync('bash', ['-c', cmd], { cwd: dir, encoding: 'utf8' })
  const write = (rel, text) => {
    mkdirSync(join(dir, rel, '..'), { recursive: true })
    writeFileSync(join(dir, rel), text)
  }
  const commit = () => sh('git add -A && git -c user.name=t -c user.email=t@t commit -qm x')
  const run = (env = {}, ...args) => spawnSync('bash', [script, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } })
  sh('git init -q -b main')
  return { dir, sh, write, commit, run, done: () => rmSync(dir, { recursive: true, force: true }) }
}

test('ratchets pass at the budget, fail past it, and budgets may not rise', { skip: !hasBash && 'no bash' }, () => {
  const r = repo()
  try {
    r.write('.ratchets', [
      'shrink arch-exceptions.txt   # waivers may only go',
      'max-bytes goldens 10',
      'max-lines src/**/*.rs 3 size-waivers.txt  # per file',
      'ci-minutes build 8',
      'version-in HANDOVER.md Cargo.toml',
      'listed plan plan/README.md',
    ].join('\n') + '\n')
    r.write('arch-exceptions.txt', '# waivers\na\nb\n')
    r.write('goldens/x.png', '12345')
    r.write('src/a/main.rs', '1\n2\n3\n')
    r.write('src/big.rs', '1\n2\n3\n4\n')
    r.write('size-waivers.txt', 'src/big.rs\n')
    r.write('Cargo.toml', '[package]\nname = "k"\nversion = "1.2.3"\n')
    r.write('HANDOVER.md', 'At 1.2.3.\n')
    r.write('plan/README.md', '- d1.md\n')
    r.write('plan/d1.md', 'x\n')
    r.commit()
    r.sh('git branch base')
    assert.equal(r.run({}, 'base').status, 0, r.run({}, 'base').stderr)

    const fails = (setup, why) => {
      setup()
      const res = r.run({}, 'base')
      assert.equal(res.status, 1, `should fail: ${why}`)
      r.sh('git checkout -q -- . && git clean -qfd')
      return res.stderr
    }
    assert.match(fails(() => r.write('arch-exceptions.txt', 'a\nb\nc\n'), 'list grew'), /may only shrink/)
    fails(() => r.write('goldens/y.png', '123456'), 'goldens over budget')
    assert.match(fails(() => r.write('src/a/b.rs', '1\n2\n3\n4\n'), 'file over line budget'), /src\/a\/b\.rs has 4 lines/)
    fails(() => r.write('HANDOVER.md', 'At 1.2.2.\n'), 'stale version in the doc')
    assert.match(fails(() => r.write('plan/d2.md', 'x\n'), 'unlisted plan file'), /plan\/d2\.md is not listed/)
    fails(() => r.write('.ratchets', r.sh('cat .ratchets').stdout.replace('ci-minutes build 8', 'ci-minutes build 9')), 'budget rose')
    fails(() => r.write('.ratchets', r.sh('cat .ratchets').stdout.replace('ci-minutes build 8\n', '')), 'budget removed')

    r.write('.ratchets', r.sh('cat .ratchets').stdout.replace('ci-minutes build 8', 'ci-minutes build 9'))
    assert.equal(r.run({ RATCHET_RAISE_OK: '1' }, 'base').status, 0, 'ratchet-raise allows a raise')
    r.write('arch-exceptions.txt', 'a\n')
    assert.equal(r.run({ RATCHET_RAISE_OK: '1' }, 'base').status, 0, 'a shrinking list passes')

    const rep = r.run({}, '--report', 'base')
    assert.equal(rep.status, 0)
    assert.match(rep.stdout, /^shrink\tarch-exceptions\.txt\t1\t2$/m)
    assert.match(rep.stdout, /^max-bytes\tgoldens\t5\t10$/m)
  } finally {
    r.done()
  }
})

test('ratchet edge cases fail closed', { skip: !hasBash && 'no bash' }, () => {
  const r = repo()
  try {
    r.write('.ratchets', 'shrink a.txt\nmax-bytes g 3\n')
    r.write('a.txt', 'x\n')
    r.write('g/x', '123')
    r.write('.gitignore', 'g/ignored\n')
    r.write('g/ignored', 'ignored artefacts are not counted')
    r.commit()
    r.sh('git branch base')
    const status = (cfg, why, want, env = {}) => {
      r.write('.ratchets', cfg)
      const res = r.run(env, 'base')
      assert.equal(res.status, want, `${why}: ${res.stderr}`)
      return res.stderr
    }
    status('shrink a.txt\nmax-bytes g 3\n', 'ignored files are not counted', 0)
    r.write('new.txt', 'a\nb\n')
    status('shrink a.txt\nmax-bytes g 3\nshrink new.txt\n', 'a new list starts at its size', 0)
    r.sh('rm new.txt')
    assert.match(r.run({}, 'nosuchref').stderr, /base nosuchref not found/)
    assert.equal(r.run({}, 'nosuchref').status, 2, 'a missing base is an error')
    r.write('g/y', '1234')
    status('shrink a.txt\r\nmax-bytes g 3\r\n', 'CRLF rules still check', 1)
    status('shrink a.txt\nmax-bytes g 3', 'last rule without a newline is checked', 1)
    r.sh('rm g/y')
    assert.match(status('shrink a.txt\nmax-bytes g 3M\n', 'non-numeric budget', 1), /not a whole number/)
    assert.match(status('max-bytes g 3\n', 'shrink rule removed', 1), /'shrink a\.txt' was removed/)
    status('max-bytes g 3\n', 'ratchet-raise allows removing a rule', 0, { RATCHET_RAISE_OK: '1' })
    r.write('src/\u00e9.rs', '1\n2\n3\n')
    assert.match(status('shrink a.txt\nmax-bytes g 3\nmax-lines src/*.rs 2 w.txt\n', 'non-ASCII path over budget', 1), /src\/\u00e9\.rs has 3 lines/)
    r.write('w.txt', 'src/\u00e9.rs\r\n')
    status('shrink a.txt\nmax-bytes g 3\nmax-lines src/*.rs 2 w.txt\n', 'CRLF waiver list matches', 0)
  } finally {
    r.done()
  }
})

test('max-count caps suppressions; touches needs its partner file changed', { skip: !hasBash && 'no bash' }, () => {
  const r = repo()
  try {
    r.write('.ratchets', 'max-count src/**/*.rs 1 suppressions\nmax-count src/**/*.rs 0 todo.pat\ntouches ui/*.slint docs/screens.md\n')
    r.write('todo.pat', 'TODO\\(\n')
    r.write('src/a.rs', '#[allow(dead_code)]\nfn a() {}\n')
    r.write('ui/main.slint', 'x\n')
    r.write('docs/screens.md', 'x\n')
    r.commit()
    r.sh('git branch base')
    assert.equal(r.run({}, 'base').status, 0, r.run({}, 'base').stderr)
    const fails = (setup, why) => {
      setup()
      const res = r.run({}, 'base')
      assert.equal(res.status, 1, `should fail: ${why}`)
      r.sh('git checkout -q -- . && git clean -qfd')
      return res.stderr
    }
    assert.match(fails(() => r.write('src/b/c.rs', '#![allow(unused)]\n'), 'a new suppression'), /has 2 lines matching suppressions, budget 1/)
    fails(() => r.write('src/a.rs', '#[allow(dead_code)]\n#[ignore]\nfn a() {}\n'), 'an ignored test')
    fails(() => r.write('src/a.rs', '// TODO(me)\n'), 'a pattern from the file')
    assert.match(fails(() => r.write('ui/main.slint', 'y\n'), 'slint without its doc'), /ui\/\*\.slint changed but docs\/screens\.md did not/)
    r.write('ui/main.slint', 'y\n')
    r.write('docs/screens.md', 'y\n')
    assert.equal(r.run({}, 'base').status, 0, 'both changed')
    assert.match(r.run({}, '--report', 'base').stdout, /^touches\tui\/\*\.slint\tboth\tdocs\/screens\.md$/m)
    r.sh('git checkout -q -- .')
    fails(() => r.write('.ratchets', r.sh('cat .ratchets').stdout.replace('max-count src/**/*.rs 1', 'max-count src/**/*.rs 2')), 'count budget rose')
    for (const line of ['#[ignore = "slow"]', '#[expect(dead_code)]', '#[cfg_attr(test, allow(unused))]']) {
      fails(() => r.write('src/b.rs', line + '\n'), `the Rust form ${line}`)
    }
    assert.match(fails(() => r.write('todo.pat', 'FIXME\n'), 'a pattern removed'), /lost patterns its base has \(TODO\\\(\)/)
    assert.match(fails(() => r.write('todo.pat', 'TODO(\n'), 'an invalid regex'), /invalid extended regex/)
    // A file only the base side changed is not the branch's change.
    r.sh('git checkout -q -b behind base~0 && git checkout -q base')
    r.write('ui/main.slint', 'z\n')
    r.commit()
    r.sh('git checkout -q behind')
    assert.equal(r.run({}, 'base').status, 0, r.run({}, 'base').stderr)
    r.sh('git checkout -q base')
  } finally {
    r.done()
  }
})

test('a skip counts only on a test, and a blank line in a patterns file matches nothing', { skip: !hasBash && 'no bash' }, () => {
  const r = repo()
  try {
    r.write('.ratchets', 'max-count src/* 0 suppressions\nmax-count src/* 0 todo.pat\n')
    r.write('todo.pat', '\nTODO\\(\n  \n\n')
    // Ordinary iterator code, also with variables named like a test runner's functions.
    r.write('src/a.rs', 'let a = v.iter().skip(1);\nlet b = it.skip(n);\nlet c = latest.skip(2);\nlet d = context.skip(1);\nlet e = f(it.skip(min(a, b)), 2);\nlet g = h(it.skip(a.len()).take(b(c, d)), 2);\nlet h = (it.skip(s.find(\'(\').unwrap()), 2);\n\n')
    r.commit()
    r.sh('git branch base')
    assert.equal(r.run({}, 'base').status, 0, r.run({}, 'base').stderr)
    for (const line of ['it.skip("x", () => {})', "  test.skip('x', f)", 'describe.skip(`x`, f)', 'it.skip(', 'this.skip()', "t.skip('later')", 'test.skip(isMobile, "x")',
      'test.describe.skip("x", f)', "it.concurrent.skip('x', f)", '@unittest.skip("x")', 'pytest.skip("x")', "myTest.skip('x', f)",
      'it.skip(name, () => {})', 'suite.skip(SUITE, f)', 'testInfo.skip(cond, "x")', 'test.info().skip(true)', 'ctx.skip()', 'QUnit.skip("x", f)',
      'it.skip(name(x), f)', "it.skip(title('a)', b(c)) + 1, () => {"]) {
      r.write('src/b.ts', line + '\n')
      assert.match(r.run({}, 'base').stderr, /src\/\* has 1 lines matching suppressions/, line)
    }
    r.write('src/b.ts', '// TODO(me)\n')
    assert.match(r.run({}, 'base').stderr, /has 1 lines matching todo\.pat/)
    r.write('src/b.ts', '\n')
    r.write('todo.pat', '\n\n')
    assert.match(r.run({ RATCHET_RAISE_OK: '1' }, 'base').stderr, /todo\.pat holds no pattern/)
  } finally {
    r.done()
  }
})

test('a target spelled with ./ catches the same breaches', { skip: !hasBash && 'no bash' }, () => {
  const r = repo()
  try {
    r.write('.ratchets', 'shrink ./waivers.txt\nmax-bytes ./goldens 10\nmax-lines ./src/**/*.rs 3\n')
    r.write('waivers.txt', 'a\n')
    r.write('goldens/x.png', '12345')
    r.write('src/a/main.rs', '1\n2\n3\n')
    r.commit()
    r.sh('git branch base')
    assert.equal(r.run({}, 'base').status, 0, r.run({}, 'base').stderr)
    const fails = (setup, why) => {
      setup()
      assert.equal(r.run({}, 'base').status, 1, `should fail: ${why}`)
      r.sh('git checkout -q -- . && git clean -qfd')
    }
    fails(() => r.write('waivers.txt', 'a\nb\n'), 'list grew')
    fails(() => r.write('goldens/y.png', '123456'), 'goldens over budget')
    fails(() => r.write('src/a/b.rs', '1\n2\n3\n4\n'), 'file over line budget')
  } finally {
    r.done()
  }
})
