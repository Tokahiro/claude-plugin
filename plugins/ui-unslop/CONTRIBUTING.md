# Maintaining ui-unslop

## Changes from upstream

Based on upstream commit `86c7e48` (2026-12-26):

- The skill is renamed from `unslop` to `ui-unslop`, so it does not clash with the `unslop` writing skill.
- Its description is narrowed to web UI, names what it is not for, and is cut to about 360 bytes (it loads every turn).
- The Codex file `agents/openai.yaml`, the repo's `examples/` and `test/` are left out. `references/refs.md` says where its example is.
- Local additions (1.0.5), from two MIT projects, credited in [NOTICE.md](NOTICE.md):
  - `references/polish.md`, with links from the Details and Motion passes in `SKILL.md` (search "polish.md").
  - The "Page shape" group in `references/signs.md`.
- Local addition (1.0.6), from an MIT project, credited in [NOTICE.md](NOTICE.md): `references/web-floor.md` (web floor, friction, app or site, text on the page), linked from the audit step, step 3 and the Checklist in `SKILL.md`, plus the kit-defaults line in the "Template look" group of `references/signs.md`.
- Local addition (1.0.7): the "Default looks" group in `references/signs.md`, with a check in the Direction section and the checklist. Adapted from the `frontend-design` skill in [anthropics/skills](https://github.com/anthropics/skills/tree/main/skills/frontend-design) (Apache-2.0, license text in `LICENSE-APACHE`, read 2026-12-01).
- Local addition (1.0.8): the "Detector signs" group in `references/signs.md` and the optional `npx impeccable detect` line in step 6 of `SKILL.md`. Adapted from [pbakaus/impeccable](https://github.com/pbakaus/impeccable) detector rules (Apache-2.0, credited in [NOTICE.md](NOTICE.md)).
- Local changes (1.0.15) in `scripts/snapshot.mjs` (search "Local change"). Upstream's guard for local files drops more stylesheets than it must, without a word. Our copy keeps `blob:` and `data:` sheets, keeps the CSS of a local page that changes its own address (still only from the folder of the input file), and warns about each sheet of a local page that is left out, like `../css/site.css`. So upstream's test "the snapshot only includes CSS from approved stylesheet locations" fails on `data-style` here.
- Local change (1.0.15): the "Fake looking data" line in `references/signs.md` does not apply to proof slots. Upstream asks for plausible numbers there, against its own Copy rule in `SKILL.md`.

## Update from upstream

To update, copy `skills/unslop/` from upstream into `skills/ui-unslop/`, apply the changes above, keep the local additions, read the diff, and bump `version` in `.claude-plugin/plugin.json`.

## Evals

`evals/` holds a small `claude plugin eval` suite: one case the skill should handle and one it should leave alone.
It runs on demand, not in CI (it needs model credentials). From the repo root:

```bash
claude plugin eval ./plugins/ui-unslop --no-publish
```

Each run compares the plugin with a no-plugin baseline (`Δ`). Results go to `evals/results/` (ignored by git).

Baseline (2026-11-11, Claude Code 2.1.322, 2 runs per arm): audits-slop-hero 1.00 with, 0.50 without (only the plugin
stops for the go-ahead before it rewrites); ignores-prose 1.00 both, skill not fired (1 run).
