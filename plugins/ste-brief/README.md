# ste-brief

An output style for Claude Code: short replies in plain sentences, in the language you write. It
follows the ideas of Simplified Technical English (ASD-STE100), a controlled English for technical
manuals.

![Three questions, each with a part of the reply in both styles. The last pair, about race conditions. Default: "Race conditions are hard to debug because adding logging or a debugger changes the timing and can make the bug disappear." ste-brief: "Logging or a debugger can change the timing and hide the bug."](../../docs/images/ste-brief.png)

*Parts of real replies, from Sonnet 5.6 in December 2026.*

## Features

- One instruction per sentence, active voice, and one word for one meaning, so a reply is easy to
  read in a second language
- The answer comes first, without an introduction or a summary at the end
- Errors, warnings, confirmations and the explanations that you ask for keep their full length

Claude works on code as before. Only its replies change.

Claude Code's own `Concise` style (`/output-style concise`) cuts more words and needs no plugin, but
its sentences get longer:

| Style | Words in seven replies | Average sentence | Longest sentence |
|---|---|---|---|
| Default | 1,705 | 12 words | 29 words |
| ste-brief | 1,267 (26% fewer) | 9 words | 20 words |
| Concise | 759 (55% fewer) | 15 words | 39 words |

*The same seven questions, one run each with Sonnet 5.6 and Claude Code 2.1.358, on 2026-12-31. The
sentence columns leave out code and tables.*

With [lean-kit](../lean-kit/README.md) you do not need ste-brief: its rules ask for this style
already.

## Installation

1. Install the plugin:

   ```bash
   claude plugin install ste-brief --marketplace Tokahiro/claude-plugin
   ```

2. Start a new session, and switch the style on for this project:

   ```
   /output-style ste-brief:ste-brief
   ```

## Usage

- **For all projects, or in the desktop app:** put `"outputStyle": "ste-brief:ste-brief"` in
  `~/.claude/settings.json`. Write it exactly like this. With a capital letter or a wrong name, the
  style stays off without an error.
- **Off again:** type `/output-style default`, or remove the setting.

The style is [one page](output-styles/ste-brief.md) of about 1 KB, sent with every request. It does
not apply to subagents. From the web or the mobile app through Remote Control you can pick only
built-in styles ([docs](https://code.claude.com/docs/en/output-styles#change-your-output-style),
read on 2026-12-31). It is not tested in Claude Projects.

## License

[MIT](LICENSE). ASD-STE100 is a trademark of ASD, Brussels. ste-brief is not affiliated with
ASD, and its replies are not checked against the standard.
