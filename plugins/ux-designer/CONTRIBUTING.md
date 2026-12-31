# Maintaining ux-designer

## Update from upstream

Copied from upstream commit `342ccb8` (2026-11-15). To update, copy `SKILL.md` and `references/` from upstream
into `skills/ux-designer/`, keep the two local additions and the corrections below, read the diff, and bump `version` in
`.claude-plugin/plugin.json`.

## Local addition: gamepad, handheld and TV

`references/26-gamepad-handheld-tv.md` is not in upstream. It covers UIs that a person operates with a game
controller (handheld gaming PCs, consoles, TV apps, launchers): focus navigation, the focus indicator, button hints,
text size per device, safe areas and text entry. Each rule names its source (Microsoft, Valve, Apple, Android TV,
Xbox Accessibility Guidelines, WCAG), and the file's last table gives each page's date; the pages were read on
2026-11-11 and 2026-11-12.

`SKILL.md` carries five local lines for it. An upstream update must keep the file and these lines:

| Where in `SKILL.md` | Search for |
|---|---|
| `description` in the frontmatter (three words; without them the skill does not load for controller prompts) | `gamepad/handheld/TV UI` |
| Reference routing, last row | `26-gamepad-handheld-tv.md](references` |
| Reference values, last two rows | `Handheld smallest text` and `Console text on a TV` |
| Anti-patterns, last line | `Lost or faint controller focus` |

## Local addition: references before a new screen

`SKILL.md` "Workflow: Building UI" step 1 has one local sub-line (search `3 to 5 shipped screens`): look at shipped
screens of the same pattern, note what to take over and name the source before a new screen with nothing to match. The idea is
from the "References before design" part of Griffin Wooldridge's guide (https://griffinwooldridge.com/guide, v1.0, read
2026-12-14): 3 to 5 screens instead of 5 to 10, and designtaste.wtf (a free gallery) instead of a paid reference library. An upstream update must keep it.

## Local corrections: command-line and terminal UIs

`26a-cli-design.md` and `26b-terminal-output-and-tui.md` come from upstream. (`26-gamepad-handheld-tv.md` is ours and not a part
of that pair.) Their facts were checked against primary sources on 2026-12-31: 245 claims. These 14 were wrong or out of date and
differ from upstream here. When upstream changes one of these lines, check it again and take upstream's text if it is right.

| File | Search for | Source |
|---|---|---|
| 26a | `tool:file:line: message` | [GNU Coding Standards, Errors](https://www.gnu.org/prep/standards/html_node/Errors.html) |
| 26a | `one unclear error` | [CHI 2021 paper](https://storage.googleapis.com/gweb-research2023-media/pubtools/6065.pdf) |
| 26a | `about 30,000 characters` | [Claude Code tools reference](https://code.claude.com/docs/en/tools-reference) |
| 26b | `GH_ACCESSIBLE_COLORS`, still a preview | [gh environment](https://cli.github.com/manual/gh_help_environment) |
| 26b | `build 14931` (2 places) | [24-bit color in the Windows Console](https://devblogs.microsoft.com/commandline/24-bit-color-in-the-windows-console/) |
| 26b | `12 developers who use screen readers`, `An HTML version` | the same CHI 2021 paper |
| 26b | `the default for most new users` | [Claude Code fullscreen](https://code.claude.com/docs/en/fullscreen#fullscreen-by-default) |
| 26b | `wheel-scroll a pane`, `only since 3.7` | tmux 3.7 [server-client.c](https://raw.githubusercontent.com/tmux/tmux/3.7/server-client.c), [CHANGES](https://raw.githubusercontent.com/tmux/tmux/3.7/CHANGES) |
| 26b | `discard and`, `per-panel action menus` | [lazygit keybindings](https://github.com/jesseduffield/lazygit/blob/master/docs/keybindings/Keybindings_en.md) |
| 26b | `htop's F-key footer` | [btop_draw.cpp](https://raw.githubusercontent.com/aristocratos/btop/main/src/btop_draw.cpp) |

## Evals

`evals/` holds a small `claude plugin eval` suite: three cases the skill should handle (a web form, a handheld
launcher screen and a terminal log viewer) and one it should leave alone.
It runs on demand, not in CI (it needs model credentials). From the repo root:

```bash
claude plugin eval ./plugins/ux-designer --no-publish
```

Each run compares the plugin with a no-plugin baseline (`Δ`). Results go to `evals/results/` (ignored by git).

Baseline (2026-11-11, Claude Code 2.1.322, 1 run per arm): reviews-signup-form 1.00 with, 0.50 without (only the
plugin cites WCAG criteria by number); ignores-backend 1.00 both, skill not fired.

reviews-handheld-launcher (2026-11-12, Claude Code 2.1.322, 3 runs per arm): 1.00 with, 0.33 without. Both arms find
most of the problems; only the plugin names the platform minimum for text (9 px, better 12 px, at 1280×800) with its
source. The `platform-minimum` grader wants the number and its source within 400 characters of each other.
On 2026-12-31 (Claude Code 2.1.358, Sonnet 5.6, 4 runs) it gave 0.75 with the plugin: some replies did not name the source.

reviews-terminal-ui (2026-12-31, Claude Code 2.1.358, Sonnet 5.6, 3 runs per arm): 1.00 with, 0.73 without. Both arms find
the key, column and colour problems. Only the plugin asks every time to restore the terminal after a crash and to give a
plain way to read the logs. A review of a 40-line picker script gave 0.67 in both arms, so it is not in the suite.

The `findings` judge of reviews-signup-form is noisy: on the same day it gave 0.50 to 0.83 with the plugin and 0.17
to 0.50 without. Compare several runs before you read a change into it.
