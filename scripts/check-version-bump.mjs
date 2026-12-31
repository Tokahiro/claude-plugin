#!/usr/bin/env node
// Fails when a PR changes a plugin but does not raise its version, or adds no CHANGELOG entry for the new version.
// Every file under plugins/<name>/ counts, docs and tests too: each change ships as a release (project rule).
// Usage: node scripts/check-version-bump.mjs [base-ref]   (default: origin/main)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// -1, 0 or 1; compares the numeric dot parts of the release (before any - or +).
export function compareVersions(a, b) {
  const parts = (v) => v.split(/[-+]/)[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function version(text, where, errors) {
  try {
    const v = JSON.parse(text).version;
    if (typeof v === 'string' && v) return v;
    errors.push(`${where}: no "version" string.`);
  } catch (e) {
    errors.push(`${where}: invalid JSON (${e.message}).`);
  }
  return null;
}

// changed: repo-relative paths changed since the merge base.
// readBase(path) / readHead(path): file text at the merge base / at HEAD, or null when missing.
export function checkVersionBump(changed, readBase, readHead) {
  const errors = [];
  const plugins = new Set();
  for (const f of changed) {
    const m = /^plugins\/([^/]+)\//.exec(f);
    if (m) plugins.add(m[1]);
  }
  for (const name of [...plugins].sort()) {
    const manifest = `plugins/${name}/.claude-plugin/plugin.json`;
    const head = readHead(manifest);
    if (head === null) continue; // plugin removed
    const headVersion = version(head, `${name} (this PR)`, errors);
    if (headVersion === null) continue;
    const base = readBase(manifest);
    if (base !== null) {
      // A base that does not parse is being fixed by this PR: only the new version is checked.
      const baseVersion = version(base, 'ignored', []);
      if (baseVersion !== null && compareVersions(headVersion, baseVersion) <= 0) {
        errors.push(`${name}: files changed but version ${headVersion} is not above ${baseVersion}. Raise it in ${manifest}.`);
        continue;
      }
    }
    const changelogPath = `plugins/${name}/CHANGELOG.md`;
    const changelog = readHead(changelogPath);
    if (changelog === null) {
      if (readBase(changelogPath) !== null) errors.push(`${name}: this PR deletes CHANGELOG.md.`);
      continue;
    }
    if (!new RegExp(`^## ${escape(headVersion)}\\s*$`, 'm').test(changelog)) {
      errors.push(`${name}: CHANGELOG.md has no "## ${headVersion}" entry.`);
    }
  }
  return errors;
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  const base = process.argv[2] ?? 'origin/main';
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  const mergeBase = git('merge-base', base, 'HEAD').trim();
  const changed = git('diff', '-z', '--name-only', mergeBase, 'HEAD').split('\0').filter(Boolean);
  const readBase = (p) => {
    try {
      return execFileSync('git', ['show', `${mergeBase}:${p}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      return null;
    }
  };
  const readHead = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null);
  const errors = checkVersionBump(changed, readBase, readHead);
  for (const e of errors) console.error(`::error::${e}`);
  if (errors.length) process.exit(1);
  console.log(`Version check passed (${changed.length} files changed since ${mergeBase.slice(0, 7)}).`);
}
