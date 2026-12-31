// The route bench in ../evals (rules/ holds the fail-before cases): each task has one case per model, and the copies must differ only in the model.
// A copy that drifts would compare two different tasks. Run: node --test plugins/lean-kit/scripts/evals.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const evals = new URL('../evals/', import.meta.url)
const MODELS = ['haiku', 'sonnet']
const read = (dir, file) => readFileSync(new URL(`${dir}/${file}`, evals), 'utf8').replace(/\r\n/g, '\n')
const cases = readdirSync(evals, { withFileTypes: true })
  .filter(d => d.isDirectory() && !['results', 'rules'].includes(d.name) && !d.name.startsWith('outcome-'))
  .map(d => d.name)
const tasks = [...new Set(cases.map(c => c.replace(/-(haiku|sonnet)$/, '')))]

test('every case name ends in a bench model', () => {
  for (const c of cases) assert.match(c, /-(haiku|sonnet)$/, c)
})

for (const task of tasks) {
  test(`${task}: one copy per model, same fixture, same case apart from the model`, () => {
    for (const m of MODELS) assert.ok(cases.includes(`${task}-${m}`), `${task}-${m} missing`)
    const [base, ...rest] = MODELS
    for (const m of rest) {
      assert.equal(read(`${task}-${m}`, 'fixture.sh'), read(`${task}-${base}`, 'fixture.sh'))
      assert.equal(read(`${task}-${m}`, 'case.yaml'), read(`${task}-${base}`, 'case.yaml').replaceAll(base, m))
    }
  })

  for (const m of MODELS) {
    test(`${task}-${m}: names its model in the prompt and checks it in the trace`, () => {
      const yaml = read(`${task}-${m}`, 'case.yaml')
      assert.match(yaml, new RegExp(`^name: ${task}-${m}$`, 'm'))
      assert.match(yaml, new RegExp(`with the Agent tool and model "${m}"`))
      assert.ok(yaml.includes(`'"model":"claude-${m}-5-[0-9]+".*"parent_tool_use_id":"toolu_`), 'ran-on-model grader')
      assert.equal(yaml.match(/haiku|sonnet|opus/g).filter(x => x !== m).length, 0, 'another model named')
    })
  }
}
