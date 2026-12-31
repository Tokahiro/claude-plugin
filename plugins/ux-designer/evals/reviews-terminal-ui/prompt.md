---
description: A review of a full-screen log viewer spec finds the terminal faults (keys that a terminal cannot tell apart, mouse capture, emoji columns, fixed colours, no way out for scripts and screen readers).
max_turns: 12
allowed_tools: [Read, Glob, Grep, Skill]
---

Please review the UX of this spec for `logview`, our full-screen terminal log viewer, before we build it. Our support team will use it over SSH and in tmux.

- `logview` opens full screen on the alternate screen and follows the log live. It is the only way to read these logs.
- Tab moves between the service list and the log. Ctrl-I shows the details of the selected line. Ctrl-F filters this service, Ctrl-Shift-F filters all services.
- The filter is a text field in the top row. `q` quits from everywhere.
- The mouse is on: a click selects a line, the wheel scrolls.
- Each line shows an emoji for the level (🔴 error, ⚠️ warning, 🟢 info), then the time, the service and the message, in aligned columns.
- Our brand theme is fixed: light grey text (#D0D4DA), service names in #5B6470, the selected line in #FFFFFF.
- When new lines arrive, the whole screen is cleared and drawn again. The selection stays on the same row of the screen.
