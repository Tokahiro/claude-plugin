import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkVersionBump, compareVersions } from './check-version-bump.mjs';

const manifest = (v) => JSON.stringify({ name: 'p', version: v });
const files = (map) => (p) => (p in map ? map[p] : null);
const M = 'plugins/p/.claude-plugin/plugin.json';
const C = 'plugins/p/CHANGELOG.md';

test('a changed plugin with the same or a lower version fails', () => {
  const same = checkVersionBump(['plugins/p/skills/a.md'], files({ [M]: manifest('1.0.0') }), files({ [M]: manifest('1.0.0') }));
  assert.match(same[0], /1\.0\.0 is not above 1\.0\.0/);
  const lower = checkVersionBump([M], files({ [M]: manifest('1.0.1') }), files({ [M]: manifest('1.0.0') }));
  assert.match(lower[0], /1\.0\.0 is not above 1\.0\.1/);
});

test('every file under the plugin needs a bump, the CHANGELOG and tests included', () => {
  const errors = checkVersionBump([C], files({ [M]: manifest('1.0.0'), [C]: '## 1.0.0\n' }), files({ [M]: manifest('1.0.0'), [C]: '## 1.0.0\n' }));
  assert.equal(errors.length, 1);
});

test('a bumped plugin without a CHANGELOG passes', () => {
  assert.deepEqual(checkVersionBump(['plugins/p/a.md', M], files({ [M]: manifest('1.0.0') }), files({ [M]: manifest('1.0.1') })), []);
});

test('a bumped plugin with a CHANGELOG needs the new entry, and may not delete the file', () => {
  const base = files({ [M]: manifest('1.0.0'), [C]: '## 1.0.0\n' });
  assert.match(checkVersionBump([M], base, files({ [M]: manifest('1.0.1'), [C]: '## 1.0.0\n' }))[0], /no "## 1\.0\.1" entry/);
  assert.deepEqual(checkVersionBump([M], base, files({ [M]: manifest('1.0.1'), [C]: '## 1.0.1\n\n- x\n## 1.0.0\n' })), []);
  assert.match(checkVersionBump([M, C], base, files({ [M]: manifest('1.0.1') }))[0], /deletes CHANGELOG/);
  const plus = files({ [M]: manifest('1.0.1+b'), [C]: '## 1.0.1+b\n' });
  assert.deepEqual(checkVersionBump([M], base, plus), []);
});

test('a missing version or bad JSON is an error line, not a crash; a broken base can be fixed', () => {
  assert.match(checkVersionBump([M], files({}), files({ [M]: '{"name":"p"}', [C]: '' }))[0], /no "version" string/);
  assert.match(checkVersionBump([M], files({}), files({ [M]: '{bad' }))[0], /invalid JSON/);
  assert.deepEqual(checkVersionBump([M], files({ [M]: '{bad' }), files({ [M]: manifest('1.0.0') })), []);
});

test('a new plugin passes, a removed plugin is skipped, other paths are ignored', () => {
  assert.deepEqual(checkVersionBump([M], files({}), files({ [M]: manifest('1.0.0') })), []);
  assert.deepEqual(checkVersionBump([M], files({ [M]: manifest('1.0.0') }), files({})), []);
  assert.deepEqual(checkVersionBump(['README.md', 'eval/x.json'], files({}), files({})), []);
});

test('versions compare by number, not by text', () => {
  assert.equal(compareVersions('0.9.10', '0.9.9'), 1);
  assert.equal(compareVersions('1.0', '1.0.0'), 0);
  assert.equal(compareVersions('1.0.0', '1.0.1'), -1);
});
