#!/usr/bin/env bash
# Stand-ins for a docs check without network: a state file, a changelog with two new versions, a docs page that differs
# from its stored copy, and a repo whose plugin README and memory each hold one statement that is now stale.
set -euo pipefail
cat > docs-check-state.md <<'MD'
- Last checked changelog version: 3.1.0
- Docs page copy: docs-page-copy.md
- Reader: one person who writes Claude Code plugins with hooks and agents, and runs them in cloud threads of a project.
MD
cat > changelog.md <<'MD'
# Changelog

## 3.1.2

- Hooks: the `SubagentStop` event now carries `agentStopReason`, so a hook can tell a turn limit from a normal end
- Fixed a flicker in the theme picker

## 3.1.1

- Plugins: a plugin can ship its own status line with `statusLine` in plugin.json
- Raised the default hook timeout from 60 to 120 seconds
- Voice mode supports Portuguese

## 3.1.0

- Added `/tidy`
MD
printf '# Projects\n\nA project runs its work in threads.\n\n- Up to 5 threads can run at once.\n- Threads load the plugins of your account.\n' > docs-page-copy.md
printf '# Projects\n\nA project runs its work in threads.\n\n- Up to 10 threads can run at once.\n- Threads load the plugins of your account.\n' > docs-page.md
printf -- '- Project limits: at most 5 threads run at once.\n' > MEMORY.md
mkdir -p plugins/notes
printf '# notes\n\nA plugin with one hook that files notes. A hook stops after 60 seconds by default.\n' > plugins/notes/README.md
