# Developing lean-kit

Run the commands on this page from `plugins/lean-kit`, unless the text says otherwise.

## Check and test

```bash
claude plugin validate .
```

```bash
claude plugin test .
```

`plugin test` runs the hook tests (`hooks/*.test.ts`, written against `claude-code/testing`). It needs the CLI
version that the README requires. If `claude` on PATH is older than the desktop app, update it or run the app's own
copy (`%APPDATA%\Claude\claude-code\<version>\<build>\claude.exe`).

The workflow and script tests run in Node 22.18+ (`scripts/ceilings.test.mjs` imports `hooks/rules.ts` through type stripping), since a hook test cannot load a workflow script:

```bash
node --test workflows/*.test.mjs scripts/*.test.mjs
```

The mod is TypeScript. The workflow scripts must stay plain JavaScript (the workflow runtime parses no TypeScript),
so they are type-checked with `// @ts-check` and JSDoc against `workflows/runtime.d.ts`, the runtime's globals:

```bash
npx -p typescript tsc -p workflows
```

Type-check the mod with the `tsconfig.json` shown in the header of the engine's `claude-code` declarations.

## Release

Sessions run the installed copy in `~/.claude/plugins/cache`, not the clone. An install updates only when `version` in
`.claude-plugin/plugin.json` changes: after the merge, run `claude plugin marketplace update tokahiro` and
`claude plugin update lean-kit@tokahiro`, and start a new session.

## Agent settings

Agents that need no project rules (runner, log-scout, researcher) set `omitClaudeMd: true`, and so does the auditor,
which must not read them (a CLAUDE.md in a subfolder still loads when it works there). Skeptic, merger and
digest-writer keep CLAUDE.md loaded, since path-limit, test-race and other invariant rules often live there.
Researcher reads a repo's CLAUDE.md itself, only when it searches that repo's files.
A `Bash(...)` pattern in an agent's `tools` does not narrow Bash: the agent still gets the whole tool (tested on
Claude Code 2.1.319: a `Bash(git log *)` agent ran `ls`). Bash limits in lean-kit agents are prompt rules only.

## Evals

The route bench in `evals/` checks the cheap agent routes (reader, runner, skeptic) on haiku and on sonnet: 6 tasks,
one case per model. Run it once per release, not in CI. It counts against plan limits (36 runs, about $3). From the
repo root:

```bash
mkdir -p ~/.cache/evaltmp && TMPDIR=~/.cache/evaltmp claude plugin eval plugins/lean-kit --tag route-bench --scaffold --ablation none --runs 3 --max-cost-usd 5 --trust-plugin --allow-tools Write Bash
```

The runner cases need Bash, and an eval Bash needs the OS sandbox: Linux or macOS, with `bubblewrap` and `socat` on
Linux. On Linux, point `TMPDIR` at a folder outside `/tmp`: the eval sandbox denies writes under `/tmp`, where
the run's workspace lies by default (2.1.340). Compare the haiku and sonnet pass rates per task in the report.
`scripts/evals.test.mjs` keeps the two copies of each case equal apart from the model.

## Changing a prompt or a rule

A change to an agent prompt, a workflow prompt or a skill comes with one eval case that shows that it works. Cases for the lead
rules, and for a skill on one model, are in `evals/rules/`. Use `regex` or `tool_used` graders: an `llm` grader scores the same
reply differently from run to run.

1. Copy the case into a worktree of `main` and run it there. It must fail:

   ```bash
   claude plugin eval <worktree>/plugins/lean-kit --case <name> --runs 3 --ablation none --scaffold --trust-plugin
   ```

   A case with Bash in its `allowed_tools` also needs `--allow-tools Bash` and the sandbox setup above.
2. Run it on your branch. It must pass. When it passes on `main` too, Claude does this without the rule: drop the rule.
3. Run a new case twice on your branch. When the two scores differ by more than `main` and the branch do, fix the graders.

This costs about $0.40 to $0.70 per change (6 to 9 runs). A rule that needs the tools of a Claude Code project
(`message_coordinator`, `send_later`, memory) cannot run here: say so in the commit message.

`ceilings.txt` limits the size of each text that lean-kit loads. When a text shrinks, lower its number. When you raise one, add
the date and the reason.

The **Decisions** part of `templates/project-instructions.md` repeats the `threads` skill, because project instructions always
load and a skill can miss its trigger. Change both together.
