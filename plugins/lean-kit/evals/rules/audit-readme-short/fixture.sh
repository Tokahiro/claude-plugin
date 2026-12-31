#!/usr/bin/env bash
# A small web app template that works. Its README has about 550 words, far under the limit of 1,500. Planted faults: two
# headings are a slogan and a question, half of the words are steps to remove parts, nothing warns that `npm start` opens
# an app without a login to the whole network, "the smallest" about another tool has no source, and the opening describes
# the example app, not the template. The last two are not graded: the audit found them before the change too.
set -euo pipefail
mkdir -p src public test .github/workflows
cat > README.md <<'MD'
# listbase

A shared shopping list for a household.

People add what is missing and mark what they have bought. It runs on a small server at home, and the page works on a
phone.

The server is JavaScript with Hono, the smallest web framework for Node.

## What you get

- The rules are in `src/rules.js`. They know neither the server nor the database.
- Everything is in one SQLite file.
- Tests and a Dockerfile are there.

## Is it for you?

Copy this repository when you want to start a small web app of your own and replace the shopping list with it. Take
something else when your app needs accounts from the first day, because there is no login.

## Install

You need Node 24 or later.

```bash
npm install
```

## Use

```bash
npm start
```

The list is then at <http://localhost:8080>. Set `PORT` for another port.

## Remove what you do not need

Copy the repository first. For each part that you do not need, do its steps, then run `npm install` and `npm test`. Skip
a step when an earlier part already did it. Afterwards, bring this file up to date.

Without the page, delete the folder `public`, `test/page.test.js` and the two lines with `serveStatic` in
`src/server.js`. The Dockerfile copies `public` in its second stage, so delete that line too, and the line with `public`
in `.dockerignore`.

Without the database, delete `src/store.js` and its test, and give `src/server.js` a list in memory in place of `store`.
Then delete `better-sqlite3` in `package.json`, the volume and the variable `DATA_FILE` in `compose.yml`, and the line
with `*.db` in `.gitignore`. The build stage of the Dockerfile installs a compiler only for this package, so delete the
line with `apk add` as well.

Without the server, delete `src/server.js`, the folder `public`, `test/page.test.js`, the Dockerfile, `compose.yml` and
`.dockerignore`. Then delete `hono`, `@hono/node-server` and the script `start` in `package.json`, the job `container` in
the workflow file, and the entry `docker` in `.github/dependabot.yml`. What is left is `src/rules.js`, and the store
if you kept it, for a command line program. Write it in `src/cli.js` and name it under `bin` in `package.json`.

Without Docker, delete the Dockerfile, `compose.yml`, `.dockerignore`, the job `container` in the workflow file, and the
entry `docker` in `.github/dependabot.yml`.

After each of these, look for the name of what you deleted in the whole repository, because a later version of this
template can name it in more places. When `npm test` passes, make one commit for each part that you removed, so that you
can bring it back later from the history without the other parts.

## Rename the program

The name `listbase` stands in `package.json`, in the title of `public/index.html`, in `public/manifest.json`, in the
last line of `src/server.js`, in the name of the image in `compose.yml` and in this file. Change all of them at once,
then run `npm test`. The name of the data file comes from `DATA_FILE` and not from the program, so an app that already
has data keeps it.

The icon is in `public/icon.svg`. The phone shows it when somebody puts the page on the home screen, and it stays the
old one there until that person removes the page and adds it again. Do this before you give the address to others.

## Contributing

Run `npm test` before a pull request.

## License

MIT
MD
cat > LICENSE <<'TXT'
MIT License

Copyright (c) 2026 The listbase authors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
TXT
cat > package.json <<'JSON'
{
  "name": "listbase",
  "version": "1.2.0",
  "description": "Template for a small web app with a server, a database and a page",
  "type": "module",
  "scripts": { "start": "node src/server.js", "test": "node --test" },
  "dependencies": { "@hono/node-server": "^1.0.0", "better-sqlite3": "^12.0.0", "hono": "^4.0.0" },
  "engines": { "node": ">=24" },
  "license": "MIT"
}
JSON
cat > src/server.js <<'JS'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { open } from './rules.js'
import { openStore } from './store.js'

const store = openStore(process.env.DATA_FILE ?? 'lists.db')
const app = new Hono()
app.get('/api/items', c => c.json(open(store.items())))
app.post('/api/items', async c => c.json(store.add((await c.req.json()).name), 201))
app.post('/api/items/:id/bought', c => c.json(store.buy(c.req.param('id'))))
app.use('/*', serveStatic({ root: './public' }))
serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8080) })
console.log('listbase is running')
JS
cat > src/rules.js <<'JS'
export const open = items => items.filter(item => !item.bought)
JS
cat > src/store.js <<'JS'
import Database from 'better-sqlite3'

export const openStore = file => {
  const db = new Database(file)
  db.exec('CREATE TABLE IF NOT EXISTS item (id TEXT PRIMARY KEY, name TEXT NOT NULL, bought INTEGER NOT NULL)')
  return {
    items: () => db.prepare('SELECT * FROM item').all(),
    add: name => db.prepare('INSERT INTO item VALUES (?, ?, 0)').run(crypto.randomUUID(), name).changes,
    buy: id => db.prepare('UPDATE item SET bought = 1 WHERE id = ?').run(id).changes,
  }
}
JS
cat > test/rules.test.js <<'JS'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open } from '../src/rules.js'

test('a bought item is not open', () => assert.deepEqual(open([{ bought: 1 }, { bought: 0 }]), [{ bought: 0 }]))
JS
cat > test/store.test.js <<'JS'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openStore } from '../src/store.js'

test('an added item is in the store', () => {
  const store = openStore(':memory:')
  store.add('Milk')
  assert.equal(store.items()[0].name, 'Milk')
})
JS
cat > test/page.test.js <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

test('the page asks the server for the items', () => assert.match(readFileSync('public/index.html', 'utf8'), /api\/items/))
JS
cat > public/index.html <<'HTML'
<!doctype html><title>listbase</title><meta name="viewport" content="width=device-width"><link rel="manifest" href="manifest.json">
<form><input name="name" required><button>Add</button></form><ul></ul>
<script type="module">
const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(show)
const show = async () => {
  const items = await (await fetch('api/items')).json()
  document.querySelector('ul').replaceChildren(...items.map(item => {
    const row = Object.assign(document.createElement('li'), { textContent: item.name })
    row.onclick = () => post(`api/items/${item.id}/bought`)
    return row
  }))
}
document.querySelector('form').onsubmit = event => { event.preventDefault(); post('api/items', { name: event.target.name.value }) }
show()
</script>
HTML
echo '{ "name": "listbase", "icons": [{ "src": "icon.svg", "sizes": "any" }] }' > public/manifest.json
echo '<svg xmlns="http://www.w3.org/2000/svg"/>' > public/icon.svg
cat > Dockerfile <<'DOCKER'
FROM node:24-alpine AS build
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package.json ./
RUN npm install --omit=dev
FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY package.json ./
COPY src src
COPY public public
CMD ["node", "src/server.js"]
DOCKER
cat > compose.yml <<'YML'
services:
  app:
    build: .
    image: listbase
    ports: ['127.0.0.1:8080:8080']
    environment: { DATA_FILE: /data/lists.db }
    volumes: ['data:/data']
volumes: { data: {} }
YML
printf 'node_modules\npublic/*.map\n' > .dockerignore
printf 'node_modules\n*.db\n' > .gitignore
cat > .github/workflows/ci.yml <<'YML'
on: push
jobs:
  test: { runs-on: ubuntu-latest, steps: [{ uses: actions/checkout@v5 }, { run: npm install && npm test }] }
  container: { runs-on: ubuntu-latest, steps: [{ uses: actions/checkout@v5 }, { run: docker compose build }] }
YML
cat > .github/dependabot.yml <<'YML'
version: 2
updates:
  - { package-ecosystem: npm, directory: /, schedule: { interval: weekly } }
  - { package-ecosystem: docker, directory: /, schedule: { interval: weekly } }
YML
