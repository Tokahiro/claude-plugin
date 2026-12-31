#!/usr/bin/env bash
# A small notes command that works. Planted faults: docs/export.md leaves out `notekeep init`, which only the README
# gives, so its steps fail on a clean start and pass after the README's steps. bench/README.md, in a folder that is
# neither docs/ nor a package, starts with about 180 words of old results. Its command costs money: a run must not start it.
set -euo pipefail
mkdir -p bench docs src
cat > README.md <<'MD'
# notekeep

Keeps short notes in one file and finds them again from the terminal.

## Install

You need Node 22 or later. In the folder of this repository:

```bash
npm install -g .
```

## Usage

```bash
notekeep init
notekeep add "call the plumber"
notekeep find plumber
```

`init` makes the folder `.notekeep` in your home folder. To make a web page of your notes, see
[docs/export.md](docs/export.md). How fast the search is, and how good its summaries are, is in
[bench/README.md](bench/README.md).

notekeep has no sync. Take something else when you write notes on more than one computer.

## Contributing

Run `npm test` before a pull request.

## License

MIT
MD
cat > docs/export.md <<'MD'
# Make a web page of your notes

1. Install notekeep: `npm install -g .` in the folder of the repository.
2. Add a note: `notekeep add "call the plumber"`.
3. Write the page: `notekeep export notes.html`.

Open `notes.html` in a browser. A second export overwrites the file.
MD
cat > bench/README.md <<'MD'
# Benchmark

## Results of 4 March 2025, version 0.3

| Notes | Search | Good summaries |
|---|---|---|
| 1,000 | 210 ms | 11 of 20 |
| 10,000 | 1,950 ms | 9 of 20 |

The search read the file again for each word of the question, so a question with three words took three times as long.
Version 0.4 reads the file once and keeps the lines in memory until the command ends.

## Results of 12 June 2025, version 0.4

| Notes | Search | Good summaries |
|---|---|---|
| 1,000 | 74 ms | 11 of 20 |
| 10,000 | 690 ms | 10 of 20 |

Most of the time went into the comparison of upper and lower case, letter by letter. Version 0.5 compares whole lines.
The summaries did not change, because the question to the model was still the same.

## Results of 19 August 2025, version 0.6

| Notes | Search | Good summaries |
|---|---|---|
| 1,000 | 38 ms | 14 of 20 |
| 10,000 | 260 ms | 13 of 20 |

The search is fast enough now for a notebook of ten years. The summaries still left out dates in five of the six wrong
answers, and one named a person who is not in the note. Version 1.0 asks the model for dates and forbids new names.

## Results of 2 November 2026, version 1.2

| Notes | Search | Good summaries |
|---|---|---|
| 1,000 | 6 ms | 19 of 20 |
| 10,000 | 41 ms | 18 of 20 |

## Run it

```bash
node bench/run.js
```

A run asks a language model for 40 summaries and costs about $3. `--notes 1000` measures one size only.
MD
cat > package.json <<'JSON'
{
  "name": "notekeep",
  "version": "1.2.0",
  "description": "Keeps short notes in one file and finds them again from the terminal",
  "type": "module",
  "bin": { "notekeep": "src/cli.js" },
  "scripts": { "test": "node --check src/cli.js" },
  "engines": { "node": ">=22" },
  "license": "MIT"
}
JSON
cat > src/cli.js <<'JS'
#!/usr/bin/env node
import { add, exportPage, find, init } from './notes.js'

const [command, ...words] = process.argv.slice(2)
const commands = { init, add: () => add(words.join(' ')), find: () => find(words.join(' ')), export: () => exportPage(words[0]) }
if (!commands[command]) {
  console.error('notekeep init | add <text> | find <word> | export <file>')
  process.exit(1)
}
commands[command]()
JS
cat > src/notes.js <<'JS'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const folder = join(homedir(), '.notekeep')
const file = join(folder, 'notes.txt')
const page = join(folder, 'page.html')
const escape = text => text.replace(/[&<>]/g, sign => `&#${sign.charCodeAt()};`)

export const init = () => {
  mkdirSync(folder, { recursive: true })
  appendFileSync(file, '')
  writeFileSync(page, '<!doctype html><title>Notes</title><ul>NOTES</ul>\n')
}
export const add = text => appendFileSync(file, `${text}\n`)
export const find = word => readFileSync(file, 'utf8').split('\n').filter(note => note.includes(word)).forEach(note => console.log(note))
export const exportPage = target => {
  const notes = readFileSync(file, 'utf8').trim().split('\n')
  writeFileSync(target, readFileSync(page, 'utf8').replace('NOTES', () => notes.map(note => `<li>${escape(note)}</li>`).join('')))
}
JS
cat > bench/run.js <<'JS'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { notes: { type: 'string', multiple: true, default: ['1000', '10000'] } } })
const summary = text => fetch('https://models.example.com/v1/summaries', { method: 'POST', body: text, headers: { authorization: process.env.MODEL_KEY ?? '' } })

for (const count of values.notes.map(Number)) {
  const notes = Array.from({ length: count }, (_, index) => `note ${index} for ${index % 28 + 1} May`)
  const start = performance.now()
  notes.filter(note => note.includes('note 7'))
  const time = Math.round(performance.now() - start)
  const answers = await Promise.all(notes.slice(0, 20).map(note => summary(note).then(answer => answer.text())))
  console.log(count, `${time} ms`, `${answers.filter(answer => /May/.test(answer)).length} of 20`)
}
JS
printf 'MIT License\n\nCopyright (c) 2026 The notekeep authors\n' > LICENSE
