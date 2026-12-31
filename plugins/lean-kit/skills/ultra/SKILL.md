---
name: ultra
description: Switch lean-ultra mode on or off for this session (/lean-kit:ultra on, /lean-kit:ultra off, or no argument to toggle).
disable-model-invocation: true
---

# lean-kit:ultra

The lean-kit mod answers this command itself, without a model turn. If you are reading this, the mod did not take it (the plugin's hooks are not loaded in this session).

Do not try to switch the mode yourself and do not start a workflow because of this command. Reply in one line, through the tool that reaches the user (in a Claude Project thread plain text is never shown, so call `mcp__hearthbot__post_message`; never end the turn silent): lean-ultra could not be switched because the lean-kit mod is not loaded here; start a new session (or run /reload-plugins), then use /lean-kit:ultra again.
