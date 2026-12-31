// Byte ceilings for the text lean-kit loads into sessions and for its README, read from ../ceilings.txt. A ceiling only goes down:
// over it fails, and so does a ceiling more than SLACK bytes above the text (lower it to the size). A raise needs a
// date and a reason on its line. Run: node --test plugins/lean-kit/scripts/ceilings.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SLACK = 100
const root = new URL('../', import.meta.url)
const rules = await import(new URL('hooks/rules.ts', root).href)

/** `<target> <max-bytes> [<YYYY-MM-DD> <reason for the last raise>[; check by <YYYY-MM-DD>: <rule>]...]`; `#` starts a comment line. */
const parse = text =>
  new Map(
    text
      .split(/\r?\n/)
      .filter(line => line.trim() && !line.startsWith('#'))
      .map(line => {
        const [target, max, ...why] = line.trim().split(/\s+/)
        assert.match(max ?? '', /^[1-9]\d*$/, `ceilings.txt: '${line}' needs a whole number of bytes`)
        return [target, { max: Number(max), why: why.join(' ') }]
      }),
  )

const ceilings = parse(readFileSync(new URL('ceilings.txt', root), 'utf8'))

/** A file path under the plugin root, or `rules:<EXPORT>` for a text in hooks/rules.ts. */
const size = target => {
  if (target.startsWith('rules:')) {
    const text = rules[target.slice('rules:'.length)]
    assert.equal(typeof text, 'string', `${target}: no such string export in hooks/rules.ts`)
    return Buffer.byteLength(text)
  }
  return readFileSync(new URL(target, root)).length
}

test('the README and every skill, agent and session-wide rule text have a ceiling', () => {
  const dirs = readdirSync(new URL('skills/', root)).map(name => `skills/${name}/SKILL.md`)
  const agents = readdirSync(new URL('agents/', root)).map(name => `agents/${name}`)
  const texts = ['LEAN_RULES', 'LEAD_RULES', 'PROJECTS_LEAD_RULES', 'PROGRESS_RULES', 'ULTRA_RULES', 'PROJECTS_ULTRA_RULES', 'ULTRA_REMINDER'].map(name => `rules:${name}`)
  const missing = ['README.md', ...dirs, ...agents, ...texts].filter(target => !ceilings.has(target))
  assert.deepEqual(missing, [], 'add a line to ceilings.txt at the current size')
})

test('each text is at or under its ceiling, and the ceiling sits close to it', () => {
  const wrong = []
  for (const [target, { max }] of ceilings) {
    const now = size(target)
    if (now > max) wrong.push(`${target}: ${now} bytes, over its ceiling ${max}; trim it, or raise the ceiling with a date and reason`)
    else if (max - now > SLACK) wrong.push(`${target}: ${now} bytes, ceiling ${max}; lower the ceiling to ${now}`)
  }
  assert.deepEqual(wrong, [])
})

test('a ceiling raised against main carries a date and a reason', t => {
  const git = (...args) => execFileSync('git', args, { cwd: fileURLToPath(root), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const exists = (...args) => {
    try {
      git(...args)
      return true
    } catch {
      return false
    }
  }
  if (!exists('cat-file', '-e', 'origin/main:./ceilings.txt')) {
    assert.ok(exists('rev-parse', '-q', '--verify', 'origin/main^{commit}'), 'origin/main not found; fetch it')
    t.skip('origin/main has no ceilings.txt yet')
    return
  }
  const base = parse(git('show', 'origin/main:./ceilings.txt'))
  // An added `; check by <date>: <rule>` part is no new reason.
  const reason = why => why.split('; check by ')[0]
  const raised = [...ceilings].filter(([target, { max, why }]) => {
    const old = base.get(target)
    return old && max > old.max && (!/^\d{4}-\d{2}-\d{2} \S/.test(why) || reason(why) === reason(old.why))
  })
  assert.deepEqual(raised.map(([target]) => target), [], 'a raised line needs a new "<YYYY-MM-DD> <reason>"')
})
