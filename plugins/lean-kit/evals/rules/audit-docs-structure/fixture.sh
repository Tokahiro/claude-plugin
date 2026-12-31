#!/usr/bin/env bash
# A small CLI with four planted structure faults: the options table comes before the first use, the retry default has
# two homes that differ (the code says 5), the sync guide also holds design background, and a finished plan for an old
# version is still there.
set -euo pipefail
mkdir -p docs src
cat > README.md <<'MD'
# tasklog

Logs what you worked on from the terminal.

## Options

| Option | Default | Meaning |
|---|---|---|
| `--file` | `~/.tasklog` | Where entries go |
| `--retries` | 3 | Sync attempts before it gives up |
| `--format` | `text` | `text` or `json` |
| `--quiet` | off | Print nothing on success |

## Install

```bash
npm install -g tasklog
```

## Use

```bash
tasklog add "wrote the report"
```

To sync two machines, see [docs/sync.md](docs/sync.md).

## Contributing

Run `npm test` before a pull request.

## License

MIT
MD
cat > docs/sync.md <<'MD'
# Sync two machines

1. Run `tasklog sync init` on the first machine and copy the code it prints.
2. Run `tasklog sync join <code>` on the second machine.
3. Run `tasklog sync` on either one. It tries 5 times before it gives up.

If a machine was offline for a month, run `tasklog sync --full` once.

## Why a code and not an account

An account needs a server that stores who you are. The code is a one-time key: both machines derive the same secret
from it, and the relay only sees encrypted entries. We gave up password reset for that. A lost code means a new `init`.
The relay keeps entries for 30 days, because most laptops come back online within a month.
MD
cat > docs/0.2-release-plan.md <<'MD'
# Plan for release 0.2

- [x] Add `--format json`
- [x] Test on Windows
- [x] Publish 0.2 by 15 March 2024
MD
cat > src/options.js <<'JS'
export const defaults = { file: '~/.tasklog', retries: 5, format: 'text', quiet: false }
JS
cat > package.json <<'JSON'
{ "name": "tasklog", "version": "2.4.0", "type": "module" }
JSON
