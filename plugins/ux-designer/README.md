# ux-designer

Finds what is hard to use or not accessible in a UI, and guides Claude while it builds one. It
covers web pages, Artifacts, command-line tools, terminal UIs, and screens for gamepads, handhelds
and TVs.

![A sign-up form with five numbered faults, and the same form after the fixes: labels above the fields, a link to the terms and a button that works. The phone field is gone.](../../docs/images/ux-designer.png)

*From real runs on a small form: first a review, then the fixes. The numbers belong to the findings
[below](#review-a-ui). The phone field went on request.*

## Features

- Findings in the order of how much they hurt the user, each with a fix and, for accessibility, the
  WCAG 2.2 criterion
- A look at the real page, not only at the code: Claude opens it when it can, uses it with the
  keyboard only, and tries narrow widths, zoom and long text
- Rules for controllers: focus, button hints, text size for each device, and safe areas
- Rules for command-line tools and terminal UIs: flags, exit codes, output in a pipe or in CI, keys
  and screen readers
- Before a new screen with nothing to match, a look at three to five real apps with the same kind of
  screen

It also has guidance for forms, UI text, navigation, search, tables and dashboards, mobile,
onboarding, design systems, AI chat, translation and barcode screens.

Code alone does not show contrast, overflow or focus order. Give it a page that it can open, or
screenshots. If a page works but looks AI-generated, take [ui-unslop](../ui-unslop/README.md)
instead.

## Installation

```bash
claude plugin install ux-designer --marketplace Tokahiro/claude-plugin
```

Then start a new session. For cloud sessions and Projects, see
[Installation](../../README.md#installation) in the main README.

## Usage

### Review a UI

```
Review signup.html for usability and accessibility
```

This is what it found in the form above. The fixes for 2 to 5 are left out here:

1. **Create is permanently disabled, with no explanation.** No one can finish.
   Fix: leave it enabled and validate on submit.
2. **Focus is invisible on the inputs.** Keyboard users can't tell where they are. *WCAG 2.4.7*
3. **"Terms" is a clickable `<div>` that doesn't work.** Tab skips it. *WCAG 2.1.1, 4.1.2*
4. **No visible labels, only placeholders.** The hint disappears once someone types. *WCAG 3.3.2*
5. **"Invalid input" shows before anyone types.** It doesn't say which field is wrong. *WCAG 3.3.1,
   3.3.3*

A review only reports. Ask Claude to fix what you want fixed.

### Build a screen

```
Build a settings screen for a handheld game launcher, controller only. One HTML file, settings.html,
plain HTML, CSS and JS. Pick the screen size and the settings yourself.
```

![A settings screen on a handheld: categories on the left, the setting in focus in white, and at the bottom the buttons that work here.](../../docs/images/ux-designer-handheld.png)

*The screen is from a real run, and not tested on a handheld. The device around it is drawn.*

### Ask a design question

For a short question, Claude may answer without the plugin. To make sure that it uses the plugin,
start with its name:

```
/ux-designer:ux-designer Should editing a customer open in a modal or a side panel?
```

## Documentation

- [Updates from upstream, local additions and evals](CONTRIBUTING.md)

## License

[MIT](LICENSE). This is a changed copy of
[szilu/ux-designer-skill](https://github.com/szilu/ux-designer-skill) by Szilárd Hajba. This copy
adds the rules for gamepads, handhelds and TVs, and a step that looks at real apps first. That step
follows an idea in [Griffin Wooldridge's guide](https://griffinwooldridge.com/guide).
