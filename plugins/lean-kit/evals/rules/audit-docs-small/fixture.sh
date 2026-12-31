#!/usr/bin/env bash
# A README with few words in the right order, but over 100 lines because of its code block: the audit must not propose a
# docs page for it.
set -euo pipefail
mkdir -p src
cat > README.md <<MD
# tasklog

Logs what you worked on from the terminal.

## Install

\`\`\`bash
npm install -g tasklog
\`\`\`

## Use

\`\`\`bash
tasklog add "wrote the report"
\`\`\`

Common entries:

\`\`\`bash
$(for i in $(seq 1 45); do printf 'tasklog add "task %s"\ntasklog list --day %s\n' "$i" "$i"; done)
\`\`\`

| Option | Default | Meaning |
|---|---|---|
| \`--file\` | \`~/.tasklog\` | Where entries go |
| \`--format\` | \`text\` | \`text\` or \`json\` |

## Contributing

Run \`npm test\` before a pull request.

## License

MIT
MD
cat > src/options.js <<'JS'
export const defaults = { file: '~/.tasklog', format: 'text' }
JS
