# grill

Asks you the open questions of a plan, in rounds, until no decision is left. Claude builds nothing
until you confirm the summary.

![Two questions about a plan, each with a recommended answer. The reply ends with "15 no, everybody gets it at once". Beside it is the summary: the decision follows that answer, and its risk is noted.](../../docs/images/grill.png)

*From a real session, shortened: 15 questions in three rounds, then 15 decisions.*

## Features

- About five questions a round at most, each with a recommended answer that you accept with "yes"
- The questions come in the order in which they depend on each other, so your answers open the next
  round
- Claude looks up facts in your files and the docs, and asks you only for decisions
- The summary names each decision and the open risks

The plan does not have to be about code. Skip grill when you can already say exactly what you want.

Use it before Claude Code's plan mode. There, Claude writes a plan and you approve it. grill first
asks what the plan has to decide.

## Installation

```bash
claude plugin install grill --marketplace Tokahiro/claude-plugin
```

Then start a new session. For cloud sessions and Projects, see
[Installation](../../README.md#installation) in the main README.

## Usage

Type `/grill` and your plan, or only `/grill` for the plan that you are talking about. It starts
only when you type it. When another command has the same name, type `/grill:grill`.

```
/grill Add offline mode to our notes app: keep all notes in IndexedDB and sync when the user is back online
```

Answer by number, in your own words. A "no" with your own choice changes the plan:

```
11 yes. 12 yes. 13 yes. 14 yes. 15 no, everybody gets it at once
```

To end early, say so. Then Claude sums up what is decided and what is still open.

## Documentation

- [Changes from upstream](CONTRIBUTING.md)

## License

[MIT](LICENSE). grill builds on the `grilling` skill in
[mattpocock/skills](https://github.com/mattpocock/skills) by Matt Pocock.
