# Polish

Small rendering and interaction details for the Details and Motion passes. Where this file and [tokens.md](tokens.md) or SKILL.md differ, they win: easing, durations, press scale, stagger, icon size and stroke, the list of properties that may animate, and color roles all come from there. Write each fix in the project's own styling system, Tailwind in a Tailwind project, plain CSS in a CSS project.

## Type

- Headings and short titles get `text-wrap: balance` (`text-balance`). Browsers balance only short blocks, about six lines.
- Paragraphs, captions, list items and card text get `text-wrap: pretty` (`text-pretty`), so the last line is not one word. Leave long text of ten lines or more, code and preformatted text at the default.
- Set `-webkit-font-smoothing: antialiased` once on the root (`antialiased` in Tailwind), never per element. Only macOS uses it.
- Tabular figures go on numbers that change or sit in columns: counters, timers, prices, tables, dashboards. Not on phone numbers, postcodes or version strings.

## Surfaces

- Nested radius: outer radius = inner radius + padding, and the inner radius never below 4. When the padding is more than 24px, the layers read as separate surfaces, so pick each radius on its own.
- A button with text and an icon gets 2px less padding on the icon side, like 16px on the text side and 14px on the icon side.
- A play triangle sits 1 to 2px right of its geometric center. Other lopsided icons, like stars and carets, get fixed in the SVG, or with a 1px margin as a fallback.
- Images get a 1px inset outline: `outline: 1px solid oklch(0 0 0 / 0.1); outline-offset: -1px` on light themes, `oklch(1 0 0 / 0.1)` on dark. Pure black or white only, never a tinted neutral or the accent, because a tint reads as dirt on the edge.
- On light themes, a card or button whose border only fakes depth can take a ring shadow instead: a 1px ring in the hairline color from the tokens plus the light depth token. On dark themes keep the hairline and surface steps from the Color pass. Dividers, table lines and input outlines stay borders.

## Hit areas

- Touch targets are at least 44 by 44px, dense desktop controls at least 40 by 40px. When the visible control is smaller, like a 20px checkbox, grow the target with an absolutely placed `::after`, not with padding.
- Two hit areas never overlap. Where they would, shrink the pseudo-element until they do not.

## Icons

- One SVG per icon drawn with `currentColor`. Hover, selected and disabled come from CSS color and opacity, never from separate files. Remove hardcoded `fill` and `stroke` colors when you import an icon.
- Outline is the default. The fill variant marks the active state only, like the current tab or a saved item.
- Check every icon at the smallest size it renders, often 16px.

## Feedback

- A save button keeps its size while it saves, so nothing next to it moves: put both labels in one grid cell and show one, and the longer one sets the width.
- `Copied` and the check icon appear only after the write to the clipboard worked. When it fails, say so and keep the text selectable.
- A closed menu or panel takes no keyboard focus. `opacity: 0` alone leaves its controls in the tab order, so unmount it or set `inert` while it is closed.
- Actions that show only on hover are hidden only on devices with hover, under `@media (hover: hover) and (pointer: fine)`. Focus inside the row shows them too, and their space stays reserved.

## Motion

- State changes, like hover, toggle and open or close, use CSS transitions, because a transition reverses from where it is when the user changes their mind. Keyframes are for sequences that run once, like an entrance or a loader.
- An exit is shorter and smaller than its enter: a fade and a rise of a few pixels, the short end of the token range for its kind, never below 120ms. When motion adds nothing, or the action repeats often, remove the element at once.
- An icon that swaps on a state change, like copy to check, cross-fades: the old one goes to `scale(0.25)` and `opacity: 0` while the new one comes back to 1 and 1, on the token curve. Without a motion library, keep both icons in the DOM, one absolutely placed over the other.
- A menu or popover opens from its trigger: when it scales, `transform-origin` sits on the side of the trigger, also when the menu flips above it.
- No entrance on first render of something already on screen. With `AnimatePresence`, set `initial={false}`.
- Frequent actions, like row hover, typing and tab changes, get no custom animation, only an instant change or a short color or opacity fade.
- Motion is never the only feedback. Every animated state change also has a static cue, like color, an icon or a label.
- `will-change` only on `transform` or `opacity`, only on an element that stutters on its first frame, and never `will-change: all`.
- To check motion, replay it at 10% speed in the browser's Animations panel and walk hover, focus, active, loading and empty.

---

Adapted from make-interfaces-feel-better by Jakub Krehel (MIT), upstream commit `120bddc`. License text in [NOTICE.md](../../../NOTICE.md).
