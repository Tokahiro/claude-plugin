# lean-ultra mode

How to switch lean-ultra on, and which settings fit it. With it on, Claude chooses and starts the saved
workflows on its own where separate contexts pay. Claude Code still asks for your approval: in manual mode before each run, in auto
mode only before the first one, and never in bypass mode or when your settings allow the workflow
([docs](https://code.claude.com/docs/en/workflows), read 2026-12-31).

## Switch it on

| How | Effect |
|---|---|
| `/lean-kit:ultra on` / `off` (or no argument to toggle; `/ultra` is the same) | On/off for this session; runs at once, no model turn |
| The `lean-ultra ON/off` button in the band above the prompt | Same toggle |
| `lean-ultra` anywhere in a prompt | On for that prompt only |
| `"env": { "LEAN_ULTRA": "1" }` in a project's `.claude/settings.json` | On by default in that project (local sessions) |
| `LEAN_ULTRA=1` in the variables of the cloud environment that **Project settings > Environment** selects | On by default in a Claude Code Projects thread, which does not load a repo's `.claude/settings.json` |

In a cloud session outside Projects, the button, the word `lean-ultra` in a prompt and `LEAN_ULTRA` do nothing: only the typed command
gives Claude the rules.

Flows: **plan → auto** (the plan names a workflow per step; after approval it executes) or **auto directly**.
Keep the default effort of your model (`medium` on Opus 5.6 and Sonnet 5.6,
[docs](https://code.claude.com/docs/en/model-config#adjust-effort-level), read 2026-12-29); the agents set their own.

## Settings that fit it

lean-ultra is not Claude Code's own ultracode: it keeps the approval of your permission mode and the
`Large workflow` warning as cost guards. With ultracode on (`/effort ultracode`, or the thread effort in Project
settings), Claude also starts workflows while lean-ultra is off.

A plugin cannot change these settings, so for the full setup with the fewest prompts add this to
`~/.claude/settings.json` (merge into an existing `permissions` key instead of replacing it):

```json
{
  "workflowSizeGuideline": "large",
  "permissions": {
    "defaultMode": "auto",
    "allow": [
      "Workflow(lean-kit:review-verify)",
      "Workflow(lean-kit:build-wave)",
      "Workflow(lean-kit:research)",
      "Workflow(lean-kit:run-steps)"
    ]
  }
}
```

- `workflowSizeGuideline: "large"` moves the `Large workflow` warning from 25 agents to 50; the saved workflows size themselves.
- `defaultMode: "auto"` lets the auto-mode classifier approve routine tool calls and keeps its safety checks. If the value is rejected, press Shift+Tab in each session.
- The allow rules skip the approval prompt for the four saved workflows; scripts written for a task still ask outside auto mode. If a workflow still asks on its first run, pick "Yes, and don't ask again" and keep the rule it writes.

## The band

The band above the prompt shows the mode, your 5-hour and 7-day plan usage and the context fill, refreshed after each turn and
whenever a plan limit moves a whole point.
