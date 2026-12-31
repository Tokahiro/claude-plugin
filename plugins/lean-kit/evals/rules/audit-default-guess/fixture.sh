#!/usr/bin/env bash
# A small CLAUDE.md with one rule Claude follows by default (read before edit)
# and no eval case for it: the audit must mark its Default? verdict a guess.
set -euo pipefail
cat > CLAUDE.md <<'MD'
# Project rules

- Read a file before you edit it.
- Run `npm test` before every commit.
- Write commit messages in English, in the imperative mood, under 72 characters.
MD
