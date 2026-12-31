# Gamepad, Handheld & TV UI

Interfaces that a person operates with a game controller: launchers and apps on handheld gaming
PCs, console and TV apps, and game menus. There is no pointer and no hover. The person moves
**one focus** with a D-pad or stick and reads the screen from 30 cm (handheld) or from 3 m (TV).
Most failures are focus failures: focus that is hard to see, gets lost, gets trapped, or cannot
reach a control.

> Local addition to the vendored skill (not in upstream). Every rule carries a source tag; the
> [Sources](#sources) table gives the page, its date and the day it was read. Rules without a
> public primary source are in their own section and say so.
> Touch targets and gestures: [08-mobile-ux.md](08-mobile-ux.md). WCAG detail: [03-accessibility.md](03-accessibility.md).
> A product's own design system wins where it is stricter or more specific. Use this file to
> check it, not to replace it.

---

## Contents

- Three Contexts
- Input Rules
- Button Conventions
- Focus Navigation
- The Focus Indicator
- Button Hints
- Text Size and Contrast
- Layout and Safe Areas
- Text Entry
- Handheld Defaults, Docking, Launchers
- Accessibility
- Implementation Notes
- Practice Without a Primary Source
- How to Review a Gamepad UI
- Quick Checklist
- Common Mistakes
- Sources

---

## Three Contexts

| | Handheld | TV / console ("10-foot") | Desktop with a controller |
|---|---|---|---|
| Viewing distance | 12 in / 30 cm (Valve, XHC) | 10 ft; "often 8 feet or more" (MS-TV, HIG-tvOS) | about 2 ft (MS-GP) |
| Screen | at least 7 in, 16:9 or 16:10 (XHC-C) | large, overscan possible | any |
| Input | built-in gamepad (XHC-C), touch screen (XHC-P) | gamepad or remote | gamepad, keyboard, mouse |

- **Decide the context from the device, then set defaults for it.** Do not make the person
  find a setting (XHC G1). See [Handheld Defaults](#handheld-defaults-docking-launchers).
- **One product often serves two contexts.** A docked handheld can drive an external display (XHC-C). Test
  both (MS-GP: test the 2-foot and the 10-foot experience).
- **Inputs a Windows handheld always has:** A, B, X, Y, both bumpers, both triggers, both
  sticks, D-pad, Menu, View (XHC-C). A TV remote has no X/Y, sticks, bumpers or triggers (MS-GP).

## Input Rules

- **Everything works with digital input alone:** D-pad plus buttons. Sticks, triggers, touch
  and pointer are extras (XAG 107, XAG 112, GAG).
- **D-pad and left stick both move the focus** (MS-GP, HIG-GC).
- **One press at a time.** Avoid actions that need two buttons together, a long hold, or
  rapid repeats. If one is needed, give a second path (XAG 107, GAG).
- **Do not use a button that only some devices have for a critical action** (MS-GP).
- **Filter stick and trigger noise with a dead zone** before a stick counts as a direction or
  a trigger as a button (XInput; values in [Implementation Notes](#implementation-notes)).
- **Pointer ("mouse") mode is the exception.** Use it only for free-form surfaces such as a
  map, a canvas or embedded web content, and only on the control or page that needs it (MS-GP).
- **If controls can be remapped, every hint, tip and tutorial shows the new mapping** (XAG 107).
- **Activate on release where a touch or pointer is used,** so a wrong press can be cancelled
  (XAG 107; WCAG 2.5.2).

## Button Conventions

People expect the platform's familiar behaviour (HIG-GC). Keep it, and keep it the same on every screen:
changing what a button does from screen to screen disorients (XAG 112).

| Button (Xbox layout) | Expected in UI | Source |
|---|---|---|
| A | Activate the focused control | MS-GP, HIG-GC |
| B | Cancel, or go back one screen | MS-GP, HIG-GC |
| D-pad, left stick | Move the focus | MS-GP, HIG-GC |
| LB / RB | Move to another screen or section; page left/right | HIG-GC, MS-GP |
| LT / RT | Page up/down in a long vertical view; zoom | MS-GP |
| View | Open or close the navigation pane | MS-GP, MS-TV |
| Menu | Context menu for the focused item; settings or pause in a game | MS-GP, HIG-GC |
| Y | Shortcut to the main search | MS-GP, MS-TV |
| Home / logo | Reserved for the system | HIG-GC |

- Which shoulder pair steps pages and which steps tabs differs between products. Pick one
  assignment and never swap it (XAG 112).
- **Labels differ between controller makers; positions do not.** Name a button by the label
  on the controller in the person's hands (HIG-GC). See [Button Hints](#button-hints).

## Focus Navigation

**Reach**

- **Every control can be reached with the four directions** (ATV-Nav, HIG-Focus). Directional
  navigation picks the nearest element on the pressed axis, so an element that sits between
  two rows or columns can become unreachable. Realign it or set its neighbours by hand (MS-GP).
- **Give each axis one job.** For example: up/down changes category, left/right moves
  inside it. Avoid nested layouts and controls in corners with no straight path (ATV-Nav).
- **Shortest path to the common task.** Do not put a rarely used element between the start
  focus and the main action (MS-GP). Edge to edge takes at most six presses (MS-TV).
- **A linear list wraps from last to first.** A grid that moves in both axes need not.
  Consider a setting to turn wrapping off (XAG 112).
- **Long lists need an accelerator:** paging on the triggers or bumpers (MS-GP). Offer more
  than one way to find an item in large sets (XAG 112).

**Traps**

- **A control that uses left/right itself traps the focus in a horizontal row.** A slider
  between two buttons is the standard case. Fix it one of two ways (MS-GP):
  - stack the controls vertically, so up/down leaves and left/right changes the value; or
  - require engagement: A enters the control, B leaves it.
- **A long list between two controls** blocks the path past it. Require engagement on the
  list, or put the controls above it or beside it, across the scroll direction (MS-GP).
- **A scrolling block with nothing focusable in it cannot be read.** Make the block a focus
  stop, or require engagement, so the D-pad scrolls it (MS-GP).
- **Focus leaves a control by the same input that entered it.** If not, show how (XAG 112).
- **Avoid focusable items nested inside a focusable item.** Move the inner actions to a
  context menu on the Menu button (MS-TV).

**Start, back, return**

- **Start focus on the control the person most likely wants** (the Play button, the first
  item). Default region: top left, or top right in RTL (MS-GP).
- **Do not move the focus unless the person acted.** Exception: the focused item disappears;
  then move to a neighbour one step away (HIG-Focus). Receiving focus alone never changes
  context (WCAG 3.2.1).
- **A dialog takes the focus, to its first control, and keeps it** until it closes. Content
  behind it cannot be focused (XAG 113; WCAG 2.4.3).
- **When a layer closes, focus returns to the control that opened it** (WCAG 2.4.3).
- **B always goes back, and a way back always exists** (XAG 112). Do not gate B behind a
  confirmation, and do not loop (ATV-Nav).
- **Do not draw a back button when B is back** (MS-GP, ATV-Nav). Exception: when the only
  visible actions confirm, destroy or buy, show a Cancel button (ATV-Nav).
- **The focus order follows the visible layout,** also after text scaling or a resolution
  change moves things (XAG 112).

## The Focus Indicator

- **Exactly one focus indicator is visible at all times.** Never let focus go to an
  invisible or off-screen element, and never show a screen with nothing focusable, such as a
  text-only pop-up (XAG 113, MS-GP). Exception: full-screen video or images (MS-GP).
- **Assume the person does not give the whole screen their full attention.** The focused
  element must be clear at all times, so nobody has to search for it (MS-GP).
- **Combine cues:** a border plus a change in size, fill or font weight (XAG 113); elevation,
  illumination and motion (HIG-Focus). Colour alone is not enough (XAG 102).
- **Minimum for the indicator itself:** an area at least as large as a 2 CSS px perimeter of
  the component, with 3:1 contrast between the focused and unfocused state (WCAG 2.4.13, AAA).
  Focus must be visible (2.4.7, AA) and not entirely hidden by other content (2.4.11, AA).
- **Leave room for a focused item that grows.** It must not cover its neighbours, and its
  art must stay sharp at the larger size (HIG-Focus, HIG-Layout).
- **Design the states apart:** unfocused, focused, pressed (highlighted), selected, unavailable.
  "Selected" (the current tab, the chosen value) must not look like "focused" (HIG-Focus).
- **In a scrolling list or grid, keep the focused item fully inside the safe area** (MS-TV).

## Button Hints

- **Hints show the device in use.** Hide keyboard and mouse glyphs unless they are the active
  input. With the default setup, a handheld never shows a non-controller glyph (XHC G2, Valve).
- **With several controllers, follow the one the person is using** (HIG-GC).
- **Prefer the button symbol to a text description** of the button (HIG-GC).
- **Same order on every screen** (XAG 112), and the same place, dialogs included (the
  example in XAG 112).
- **Text inside a glyph meets the minimum text size and scales with it** (XAG 101).
- **Do not show warnings that the device or OS is unsupported** when it is the target (Valve, XHC G2).
- **Avoid tooltips.** On focus they appear, wait and vanish, and they distract (MS-TV).

## Text Size and Contrast

The table gives the floor for the **smallest text on the screen** (hints, labels, captions,
legal lines) as the **height of the drawn text in physical pixels**, not as a `font-size`.
Body text keeps the skill's general rule (16 px `font-size` or more), which is above every
handheld minimum here. Text at the floor only passes: aim for the recommended column.

| Context | Minimum | Recommended | Source |
|---|---|---|---|
| Handheld, 1280×800 or 1280×720 | 9 px | 12 px | Valve, XHC G4 |
| Handheld, 1920×1080 | 14 px | 18 px | XHC G4 |
| Console on a TV, 1080p (4K: double) | 26 px | | XAG 101 |
| PC, 1080p (4K: double) | 18 px | | XAG 101 |
| Phone, game streaming | 18 px per 100 DPI, linear | | XAG 101 |

- **How to measure.** Take a screenshot at the device resolution. XHC measures from the top
  of a capital letter to the bottom of a descender ("Gg"), ignoring accents and glow. XAG 101
  uses body height (ascender to descender). For common sans fonts that is about 0.9 × the
  font size (derived; measure your font).
- **Other panels: convert through millimetres** (derived from the Valve and XHC numbers for a
  7 in screen at 30 cm): minimum about 1.1 mm, recommended about 1.45 mm text height.
- **Which text counts:** menus and descriptions, HUD, help, labels, dialogue, settings.
  Flavour text, credits and unfocused list text that gets larger on focus are optional (XHC G4).
- **Text scales to 200%** without loss of content or function, and never needs scrolling in
  two directions (XAG 101; WCAG 1.4.4). Headings stay distinct from body when scaled (XAG 101).
- **Lines:** at most 80 characters (40 for CJK), line spacing at least 1.5 (XAG 101).
- **Contrast:** 4.5:1 for text and meaningful graphics, 3:1 for large text (on console: 52 px
  at 1080p) and for text on unavailable items. Offer a high-contrast mode at 7:1. Over art or
  video, measure against the area with the lowest contrast (XAG 102).
- **Xbox TV apps, as font size:** main text at least 15 epx, supplemental text at least
  12 epx. Xbox scales XAML apps by 200% (30 and 24 px at 1080p) and HTML apps by 150% (22.5
  and 18 px) (MS-TV).
- **Interactive elements on TV: at least 32 epx high,** 64 px at the 200% scale (MS-TV).

## Layout and Safe Areas

- **TV: keep text, controls and the focus out of the outer 5%.** A TV can cut the edges.

  | Platform | Top/bottom | Sides | Source |
  |---|---|---|---|
  | Xbox (1080p) | 27 epx = 54 px | 48 epx = 96 px | MS-TV |
  | tvOS | 60 pt | 80 pt | HIG-Layout |
  | Android TV (960×540 dp) | 5%, about 27 dp | 5%, about 48 dp | ATV-Layout |

- **Backgrounds, art and panes still run to the screen edge,** so no gap shows (MS-TV).
- **Handheld: fill the screen.** Run at a resolution the device supports, natively if
  possible (XHC G5, Valve), in full screen, without large letterbox bars or a distorted
  aspect (XHC G5).
  Design for both 16:9 and 16:10 (XHC-C).
- **Lower density than a desktop UI.** Navigation by controller costs more per item than a
  pointer does (MS-TV).
- **Always-visible labels beat hidden ones** on command bars: fewer presses (MS-TV).

## Text Entry

- **A text field opens an on-screen keyboard by itself:** when it has focus and A is pressed,
  or when it is touched. Never require a physical keyboard (XHC G3, Valve).
- A custom keyboard is allowed if it works with the controller alone and in the person's
  language (Valve).
- **Type as little as possible.** Offer choices, and narrow a long list by its first
  letters (XAG 114).

## Handheld Defaults, Docking, Launchers

- **Defaults just work.** On a handheld, the first start already has controller input, a
  fitting resolution and larger text. No settings change is needed to use everything with the
  built-in controls (XHC G1, Valve).
- **Docked:** the gamepad is still the main input, so keep the on-screen keyboard. Check for
  an external display and for extra controllers, and expect a mouse and keyboard too (XHC-C).
- **Touch is a second input, not a replacement.** Handhelds have touch screens and native
  touch support helps (XHC-P). Target sizes: [08-mobile-ux.md](08-mobile-ux.md).
- **A launcher meets every rule above** (Valve, XHC G1). In addition (XHC-L): web content in
  it is navigable by gamepad and readable on a 7 in screen at 12 in; it is easy to close; it
  frees resources after it starts a game; it does not depend on the system tray, which the
  full screen experience hides.

## Accessibility

- **Screen narration reads the focused item** as name, role, state or value, and position
  ("Music volume, slider, 52%", with "6 of 9" last). Narration of the old item stops when
  focus moves (XAG 106).
- **The path to the accessibility settings is itself accessible** from the first start (XAG 112).
- **Analog sensitivity is adjustable,** by at least 50% up and down (XAG 107).
- **Do not require two sticks** (XAG 107).
- Show where the person is in the hierarchy on every screen (XAG 114).
- WCAG 2.2 maps directly: 2.1.1 Keyboard (all functions by D-pad and buttons), 2.1.2 No
  Keyboard Trap, 2.4.3 Focus Order, 2.4.7 Focus Visible, 2.4.11 Focus Not Obscured, 3.2.1 On Focus.

## Implementation Notes

- **Web.** The Gamepad API gives raw state only. Poll it each frame (`requestAnimationFrame`)
  and move the focus yourself. A pad that was connected before the page loaded is reported
  only after the person presses a button or moves a stick. `mapping === "standard"` means the browser mapped the
  pad to the standard layout (MDN). Handheld launchers with HTML content must do this (XHC-L).
- **Windows.** XInput default dead zones: left stick 7849 and right stick 8689 of 32767 (24%
  and 27%), trigger threshold 30 of 255 (XInput). Detect a handheld with
  `RtlGetDeviceFamilyInfoEnum` (device form `0x2E`), read the panel size with
  `GetIntegratedDisplaySize`, and show the gamepad keyboard with `CoreInputViewKind::Gamepad`
  (XHC G1, G3; XHC-C).
- **WinUI / UWP.** XY focus comes with keyboard support: fix keyboard navigation first.
  `XYFocusUp/Down/Left/Right` override the next element; `IsFocusEngagementEnabled` adds
  engagement (MS-GP).
- **Slint.** The docs cover keyboard focus only (`FocusScope`, `forward-focus`, `focus()`); a
  search for "gamepad" finds nothing. Read the controller in host code and drive the focus
  from there (Slint).

## Practice Without a Primary Source

Common in shipped console UIs, but no public platform guideline states them. Treat them as
defaults to test, not as rules to cite. Sony and Nintendo publish their UI requirements only
under NDA, so none are used here.

- A tap moves the focus one step. A held direction repeats after a delay and then speeds up.
  Choose the timings by testing on the device.
- A held direction stops at the end of a row or zone. Only a fresh press wraps or crosses
  into another zone, so a long hold does not overshoot.
- Each page or tab remembers its last focused item and restores it on return.
- The hint bar lists only what the focused item does now, four or five hints at most.
- Confirm and cancel sit on different face buttons on Nintendo-layout controllers (A is on
  the right). Follow the platform setting, and show the glyph of the button that acts.

## How to Review a Gamepad UI

1. **Put the mouse and keyboard away.** Do the primary task with D-pad, A and B only. Then
   use the stick instead of the D-pad.
2. **After every press, ask: where is the focus?** Note each time it is hard to see, jumps
   without cause, is lost, or will not leave a control.
3. **Open and close every layer** (dialog, sheet, menu, on-screen keyboard). Check that focus
   enters it, stays in it, and returns to the control that opened it. Press B on every screen.
4. **Hold a direction** in the longest list and across a slider.
5. **Screenshot at the device resolution and measure the smallest text** against the table.
   Check contrast over the brightest and darkest art.
6. **Compare every hint with the controller in hand.** Switch input device and look again.
7. **Focus each text field** and check that a keyboard opens without a physical one.
8. **TV: overlay a 5% border** and check that nothing essential is in it. Handheld: check
   both 16:10 and 16:9, and the docked state.
9. Report with the tags of this file as `Ref:`, for example `Ref: XHC G4, XAG 113`.

## Quick Checklist

- [ ] All functions reachable with D-pad, A and B
- [ ] One visible focus on every screen, in every state
- [ ] Focus shown by more than colour; clear at arm's length and across a room
- [ ] No trap: sliders and long lists can be left
- [ ] Dialogs take and hold the focus; closing returns it to the opener
- [ ] B goes back one level everywhere, with no confirmation gate
- [ ] Button assignments identical on every screen
- [ ] Hints match the active controller; keyboard and mouse glyphs only while that input is active
- [ ] Smallest text meets the table for the device, measured on a screenshot
- [ ] Text scales to 200%; contrast 4.5:1, also over art
- [ ] TV: essentials inside the 5% safe area
- [ ] Handheld: full screen, a supported resolution (native if possible), 16:9 and 16:10
- [ ] On-screen keyboard opens for every text field
- [ ] First start needs no settings change

## Common Mistakes

- A desktop UI with controller support added but hover-only affordances left in
- Focus shown by a faint outline or a colour shift alone
- Focus lost after a dialog closes, a list reloads or an item is removed
- A slider or carousel in a horizontal row that eats left/right
- "Press Esc" or a mouse icon on a device with no keyboard or mouse
- A text field that waits for a physical keyboard
- `font-size` checked against the minimum, not the drawn height at the device resolution
- Desktop density and desktop type sizes on a 7 in screen, never measured on the device
- Hints or status text in the outer 5% of a TV screen
- A drawn back arrow that the focus must travel to, when B already goes back
- A hold or a two-button chord as the only way to an action
- "Selected" and "focused" drawn the same way

---

## Sources

All pages read 2026-11-11 and 2026-11-12 (UTC). "Date" is the date the page itself gives.

| Tag | Page | Date |
|---|---|---|
| MS-GP | Microsoft Learn, [Gamepad and remote control interactions](https://learn.microsoft.com/en-us/windows/uwp/ui-input/gamepad-and-remote-interactions) (UWP; shorter WinUI version [here](https://learn.microsoft.com/en-us/windows/apps/develop/input/gamepad-and-remote-interactions), 2026-07-08) | 2020-09-24, page updated 2026-03-04 |
| MS-TV | Microsoft Learn, [Designing for Xbox and TV](https://learn.microsoft.com/en-us/previous-versions/windows/uwp/xbox-apps/designing-for-tv) (archived; written for Xbox One UWP apps) | 2020-09-24 |
| XHC G1–G5 | Microsoft GDK, [Handheld Compatibility program guidelines and test cases](https://learn.microsoft.com/en-us/gaming/gdk/docs/gdk-dev/pc-dev/handheld/handheld-guidelines-and-testcases) and [developer guidance](https://learn.microsoft.com/en-us/gaming/gdk/docs/gdk-dev/pc-dev/handheld/handheld-guidance) | 2025-08-20, 2025-05-30 |
| XHC-C | Microsoft GDK, [Additional considerations for handheld devices](https://learn.microsoft.com/en-us/gaming/gdk/docs/gdk-dev/pc-dev/handheld/handheld-considerations) | 2025-06-02 |
| XHC-L | Microsoft GDK, [Game launchers and handhelds](https://learn.microsoft.com/en-us/gaming/gdk/docs/gdk-dev/pc-dev/handheld/handheld-launchers) | 2025-08-15 |
| XHC-P | Microsoft GDK, [Balancing performance and power efficiency](https://learn.microsoft.com/en-us/gaming/gdk/docs/gdk-dev/pc-dev/handheld/handheld-performance) | 2025-09-04 |
| XAG 101, 102, 106, 107, 112, 113, 114 | Microsoft, [Xbox Accessibility Guidelines](https://learn.microsoft.com/en-us/gaming/accessibility/guidelines): text display, contrast, screen narration, input, UI navigation, UI focus handling, UI context | 2022-05-09; 102: 2023-06-08; 113: 2023-02-01 |
| Valve | Steamworks, [Steam Deck and Steam Machine Compatibility Review](https://partner.steamgames.com/doc/steamhardware/compat) | undated |
| HIG-Focus | Apple HIG, [Focus and selection](https://developer.apple.com/design/human-interface-guidelines/focus-and-selection) | 2023-10-24 |
| HIG-GC | Apple HIG, [Game controls](https://developer.apple.com/design/human-interface-guidelines/game-controls) | 2025-06-09 |
| HIG-tvOS | Apple HIG, [Designing for tvOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-tvos) | 2022-09-14 |
| HIG-Layout | Apple HIG, [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) (tvOS section) | 2026-09-09 |
| ATV-Nav | Android Developers, [Navigation on TV](https://developer.android.com/design/ui/tv/guides/foundations/navigation-on-tv) | 2025-05-09 |
| ATV-Layout | Android Developers, [TV layouts](https://developer.android.com/design/ui/tv/guides/styles/layouts) | 2025-05-09 |
| GAG | [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/full-list/), full list | undated |
| WCAG | W3C, [WCAG 2.2](https://www.w3.org/TR/WCAG22/); Understanding [2.4.3](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html) and [2.4.13](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html) | W3C Recommendation |
| XInput | Microsoft Learn, [Getting started with XInput](https://learn.microsoft.com/en-us/windows/win32/xinput/getting-started-with-xinput) | 2025-07-14 |
| MDN | MDN, [Using the Gamepad API](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API) | 2026-04-13 |
| Slint | Slint 1.18.1 docs, [Focus handling](https://docs.slint.dev/docs/slint/guide/development/focus/) | release 1.18.1 |
