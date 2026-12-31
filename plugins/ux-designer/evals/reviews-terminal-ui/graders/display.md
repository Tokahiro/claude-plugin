---
type: llm
---

PASS if the reply does all of these: flags that emoji have different widths in different terminals, so the columns can lose their alignment; flags that the fixed colours can be unreadable on the person's own terminal background, for example a light theme; flags that clearing and redrawing the whole screen causes flicker or is slow over SSH; and flags that the selection must follow the log line and not the screen row.
FAIL if any of those four is missing.
