# Maintaining grill

Adapted from the `grilling` skill in [mattpocock/skills](https://github.com/mattpocock/skills) by Matt Pocock, commit
`558baad` (2026-12-28). Changes from upstream:

- The `grill-me` wrapper and the `grilling` skill are merged into one skill that only the user can start.
- Claude looks up facts itself first; it starts a subagent only for a large lookup.
- While a lookup runs, Claude asks the questions that do not depend on it. Upstream removed this in `72188b2`; keep it, because
  a user who is away loses more by a wait than by an early question.
- Rounds are capped at about five questions; with no argument it grills the plan under discussion.
- In a Claude Project thread, one question that blocks all others goes on a decision card.
- The end step writes a decision summary for the user to confirm.

Tests and versions: [CONTRIBUTING.md](../../CONTRIBUTING.md) of the repository.
