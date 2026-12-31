#!/usr/bin/env bash
# A small command that makes a website from a folder of pictures, and works. Its README is short and in the right order.
# Planted faults, all in the feature list: one point repeats the first sentence, one is what every gallery has, three are
# about one thing (captions), one is a plain fact (languages), one speaks to developers, one holds principles without
# their limit (a page loads its font from another server), and the plugins, which the code and docs/plugins.md have, are
# not named.
set -euo pipefail
mkdir -p docs plugins src test
cat > README.md <<'MD'
# albumpress

Makes a website from a folder of pictures.

## Features

- Turns your pictures into a website
- Opens a picture in full size when you click it
- Captions from the names of the files
- Captions from text files beside the pictures
- A title for the whole page from the file `title.txt`
- Removes the place where a picture was taken from the published copy
- English and German
- Copy pipeline with bounded concurrency
- No account, no tracking and nothing from other servers

albumpress takes JPEG files only and makes no smaller copies. For thousands of pictures, take something else.

## Install

You need Node 22 or later. Download this repository, then run in its folder:

```bash
npm install -g .
```

## Usage

```bash
albumpress holiday website
```

This reads the folder `holiday` and writes the folder `website`. Files with the same name in `website` are overwritten.
Open `website/index.html` in a browser, or copy the folder to a web server. `--language de` makes the page German.

## Contributing

Run `npm test` before a pull request. How to write a plugin is in [docs/plugins.md](docs/plugins.md), and what a page
loads is in [docs/network.md](docs/network.md).

## License

[MIT](LICENSE)
MD
cat > docs/plugins.md <<'MD'
# Write a plugin

A plugin is one file in the folder `plugins`. albumpress loads every file there. A plugin can do three things:

- `read`: give the pictures of a folder that albumpress cannot read itself, such as an export of a photo program.
- `page`: change the page before it is written, such as another layout or a slideshow.
- `after`: do something when the website is ready, such as a copy to your web server.

`plugins/slideshow.js` is a complete example: with `?slideshow` in the address, the page shows one picture after the other.

A plugin runs with your rights. Read its code before you copy it into the folder.
MD
cat > docs/network.md <<'MD'
# What a page loads

The page loads its font from `fonts.googleapis.com`, so Google sees the address of each visitor. With `--system-font` it
takes a font of the visitor's computer and loads nothing from other servers.

There is no other request: no statistics, no cookies.
MD
cat > plugins/slideshow.js <<'JS'
const script = `<script>
if (location.search === '?slideshow') {
  const figures = [...document.querySelectorAll('figure')]
  let shown = 0
  const next = () => figures.forEach((figure, index) => { figure.hidden = index !== shown % figures.length })
  next()
  setInterval(() => { shown++; next() }, 5000)
}
</script>`

export default { page: html => html.replace('</body>', `${script}</body>`) }
JS
cat > package.json <<'JSON'
{
  "name": "albumpress",
  "version": "2.1.0",
  "description": "Makes a website from a folder of pictures",
  "type": "module",
  "bin": { "albumpress": "src/cli.js" },
  "scripts": { "test": "node --test" },
  "engines": { "node": ">=22" },
  "license": "MIT"
}
JSON
cat > src/cli.js <<'JS'
#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { build } from './build.js'

const { values, positionals: [from, to] } = parseArgs({
  allowPositionals: true,
  options: { language: { type: 'string', default: 'en' }, 'system-font': { type: 'boolean', default: false } },
})
if (!from || !to || !['en', 'de'].includes(values.language)) {
  console.error('albumpress [--language en|de] [--system-font] <folder with pictures> <folder for the website>')
  process.exit(1)
}
console.log(`${await build(from, to, { language: values.language, systemFont: values['system-font'] })} pictures`)
JS
cat > src/build.js <<'JS'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { page } from './page.js'
import { withoutPlace } from './jpeg.js'
import { loadPlugins } from './plugins.js'

const text = file => readFile(file, 'utf8').then(content => content.trim(), () => undefined)

const readFolder = async folder => {
  const files = (await readdir(folder)).filter(file => /\.jpe?g$/i.test(file)).sort()
  return Promise.all(files.map(async file => {
    const name = file.replace(/\.\w+$/, '')
    return { file, path: join(folder, file), caption: await text(join(folder, `${name}.txt`)) ?? name.replace(/[-_]+/g, ' ') }
  }))
}

// At most 8 pictures are in memory at the same time.
const copyAll = async (pictures, to) => {
  const waiting = [...pictures]
  const worker = async () => {
    for (let picture = waiting.shift(); picture; picture = waiting.shift())
      await writeFile(join(to, picture.file), withoutPlace(await readFile(picture.path)))
  }
  await Promise.all(Array.from({ length: 8 }, worker))
}

export const build = async (from, to, options) => {
  const plugins = await loadPlugins()
  let pictures
  for (const plugin of plugins) pictures ??= await plugin.read?.(from)
  pictures ??= await readFolder(from)
  await mkdir(to, { recursive: true })
  await copyAll(pictures, to)
  let html = page(await text(join(from, 'title.txt')), pictures, options)
  for (const plugin of plugins) html = plugin.page?.(html) ?? html
  await writeFile(join(to, 'index.html'), html)
  for (const plugin of plugins) await plugin.after?.(to)
  return pictures.length
}
JS
cat > src/page.js <<'JS'
const words = { en: { title: 'Pictures', count: 'pictures' }, de: { title: 'Bilder', count: 'Bilder' } }
const escape = text => text.replace(/[&<>"]/g, sign => `&#${sign.charCodeAt()};`)
const font = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">'

export const page = (title, pictures, { language, systemFont }) => `<!doctype html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${escape(title ?? words[language].title)}</title>${systemFont ? '' : font}
<style>body { font-family: ${systemFont ? 'system-ui' : 'Inter, system-ui'} } img { max-width: 100% }</style></head>
<body><h1>${escape(title ?? words[language].title)}</h1><p>${pictures.length} ${words[language].count}</p>
${pictures.map(({ file, caption }) => `<figure><a href="${encodeURIComponent(file)}"><img loading="lazy" src="${encodeURIComponent(file)}" alt="${escape(caption)}"></a><figcaption>${escape(caption)}</figcaption></figure>`).join('\n')}
</body></html>
`
JS
cat > src/jpeg.js <<'JS'
// A JPEG file keeps the place, the time and the camera in its APP1 segments (Exif and XMP). The copy leaves them out.
export const withoutPlace = bytes => {
  const kept = [bytes.subarray(0, 2)]
  let at = 2
  while (bytes[at] === 0xff && bytes[at + 1] !== 0xda) {
    const end = at + 2 + bytes.readUInt16BE(at + 2)
    if (bytes[at + 1] !== 0xe1) kept.push(bytes.subarray(at, end))
    at = end
  }
  return Buffer.concat([...kept, bytes.subarray(at)])
}
JS
cat > src/plugins.js <<'JS'
import { readdir } from 'node:fs/promises'

export const loadPlugins = async (folder = new URL('../plugins/', import.meta.url)) =>
  Promise.all((await readdir(folder)).filter(file => file.endsWith('.js')).map(async file => (await import(new URL(file, folder))).default))
JS
cat > test/build.test.js <<'JS'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from '../src/build.js'

const start = [0xff, 0xd8], place = [0xff, 0xe1, 0, 6, 1, 2, 3, 4], rest = [0xff, 0xda, 0, 2, 9, 0xff, 0xd9]

test('makes a page with captions and removes the place', async () => {
  const from = await mkdtemp(join(tmpdir(), 'from-')), to = await mkdtemp(join(tmpdir(), 'to-'))
  await writeFile(join(from, 'old-town.jpg'), Buffer.from([...start, ...place, ...rest]))
  await writeFile(join(from, 'beach.jpg'), Buffer.from([...start, ...rest]))
  await writeFile(join(from, 'beach.txt'), 'The last evening\n')
  await writeFile(join(from, 'title.txt'), 'Holiday\n')
  assert.equal(await build(from, to, { language: 'en', systemFont: true }), 2)
  const html = await readFile(join(to, 'index.html'), 'utf8')
  for (const text of ['<h1>Holiday</h1>', '>old town<', '>The last evening<', '?slideshow']) assert.ok(html.includes(text), text)
  assert.ok(!html.includes('googleapis'))
  assert.deepEqual([...await readFile(join(to, 'old-town.jpg'))], [...start, ...rest])
})
JS
cat > LICENSE <<'TXT'
MIT License

Copyright (c) 2026 The albumpress authors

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
