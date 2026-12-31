# lean-kit

Saved workflows and agents for Claude Code: reviews, builds and research. The agents read code and
sources in their own contexts, so your session stays small and gets only the results. For Windows,
macOS and Linux.

![Your change goes to three reviewers. Skeptics try to refute what they found, and your session fixes what holds up.](../../docs/images/lean-kit.png)

## Features

- Reviews in which other agents try to refute the findings, so you fix the ones that hold up
- Builds with several parts at the same time, each in its own git worktree, then merged and reviewed
  as one change
- Research over several repositories and websites, with the key claims checked by two more agents
  each
- A band above the prompt with your plan usage and the size of the session, and a handover file that
  continues a long session in a fresh one
- Rules that ask Claude for short, plain replies and for a review before each commit, and hooks that
  refuse [a few wasteful calls](docs/parts.md#the-mod)
- Audits of instruction files and READMEs, and weekly checks of a repository's quality numbers

lean-kit is for long sessions, large changes and work in several parts. It does not make Claude
better at small tasks: in a test with four of them, each done twice, Claude solved all of them with
and without lean-kit, and with it they cost 1.19 times as much
([December 2026](docs/results.md#whole-tasks-with-and-without-lean-kit)). If you want a workflow for every task, use
Claude Code's own ultracode.

## Goals

- A session that stays small. The review [below](#usage) added about 14,000 tokens to the session, a
  twentieth of what its agents used.
- Bugs found before the merge. In October 2026, the review found 8 of 8 planted bugs in each of two
  rounds. They were easy ones, so this does not show how it does with hard ones
  ([results](docs/results.md#planted-bugs)).
- No surprise workflows. Claude Code asks you first, unless your permission mode or your settings
  already allow it ([approval](docs/ultra.md)).
- No tokens while Claude waits for CI. A background command waits instead.
- Little text in every session: about 5,600 tokens of rules and descriptions (0.9.102, December
  2026).

## Installation

1. Install the plugin. For cloud sessions and Projects, see
   [Installation](../../README.md#installation) in the main README.

   ```bash
   claude plugin install lean-kit --marketplace Tokahiro/claude-plugin
   ```

2. On a Pro plan, turn on "Dynamic workflows" in `/config`.
3. Start a new session. The band shows that lean-kit runs:

   ```
   lean-ultra off  5h 11% · 7d 4% · ctx 28k
   ```

lean-kit asks Claude to log your corrections in `~/.claude/lean-kit/`
([files that it writes](docs/parts.md#files-that-lean-kit-writes)). It needs Claude Code v2.1.293 or later and git. A few commands also need `gh` or Node.js
([list](docs/usage.md#requirements)).

> [!WARNING]
> A workflow can use a large part of your usage limit. The small review below used 265,000 tokens,
> cache reads included. Larger changes cost much more: in October 2026, on version 0.7.0, a review
> or a research run used about 2 million on average. The review before a code commit uses an agent on
> Opus, also when you never start a workflow.

## Usage

Talk to Claude as before, and start a workflow when you want one:

```
/lean-kit:review-verify
```

![A terminal with the result: 6 of 6 findings confirmed, 2 of them blockers, each with its file and line. Below is the band.](../../docs/images/lean-kit-review.png)

*A real review of a change of 94 lines, shortened. It took 68 seconds and eight agents: one measured
the change, one reviewed it, and six tried to refute its six findings. A larger change gets more
reviewers.*

| When | Type |
|---|---|
| You wait for CI | `/lean-kit:ci-watch` |
| A session gets long | `/lean-kit:handover` |
| You want to know where the tokens went | `/lean-kit:usage` |
| Claude should start workflows on its own | `/lean-kit:ultra on` |

[Usage](docs/usage.md) has a prompt for each of the other tasks, such as builds and research.

## Documentation

- [Usage](docs/usage.md)
- [Workflows without asking: lean-ultra](docs/ultra.md)
- [All agents, workflows, skills and hooks](docs/parts.md)
- [Which work runs where](docs/vehicles.md)
- [Quality checks for a repository](docs/quality.md)
- [Use in Claude Code Projects](docs/projects.md)
- [A copy for people without the plugin](docs/repo-copy.md)
- [Test results](docs/results.md)
- [Building, testing and evals](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE). The token patterns in `scripts/gitleaks-rules.mjs` are from
[gitleaks](https://github.com/gitleaks/gitleaks) by Zachary Rice (MIT). Some rules use ideas from
[ravenseat](https://github.com/vegardjorg/ravenseat),
[i-have-adhd](https://github.com/ayghri/i-have-adhd) and
[cc-side-context](https://github.com/bcanozgur/cc-side-context).
