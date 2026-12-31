---
name: docs-check
description: Weekly check of the Claude Code changelog and docs against this project's setup, with a blind second pass. Optional owner/name.
---

# Claude docs check

Finds new Claude features worth using and stale facts in memory or plugin READMEs. Read only: open no PR, make no commits, change no repo files. Argument: the repos (`owner/name` each) whose plugin READMEs to compare, or this one.

**State:** the memory file `docs-check-state` (in a Claude Project, the project memory; elsewhere, auto memory), with one line in `MEMORY.md`. It holds facts only: the last checked changelog version, the path of the stored docs page copy (in a Project `/mnt/project-files/docs-check/claude-projects.md`, elsewhere `~/.claude/lean-kit/docs-check/claude-projects.md`), one reader line (who uses this project: surfaces, plugins), and `Blind pass dropped <date>: <item> | <reason with source>` lines. Keep no list of items not reported. No reader line: stop and say "run /lean-kit:weekly <owner/name> first, or give me the reader line".

Sources: changelog `https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md`; docs page `https://code.claude.com/docs/en/claude-projects.md` (find it by search if it moved). Record the date and URL of each.

1. Read `docs-check-state`, and from it only the version, the copy path and the reader line.
2. **Own pass:** read the sources yourself, then the memory (`MEMORY.md` and the files it lists) and each repo's plugin READMEs on main (`plugins/*/README.md`, else `README.md`).
3. Compare. **New features worth using:** one line each: feature, version, why it helps this setup, which plugin or setting it touches. **Stale facts:** a statement in memory or a README that the current docs contradict: file, the stale statement, the current fact, source. Write this own list to a scratch file and change it no more.
4. **Blind pass,** only when that file is written: an agent's report reaches you as soon as it ends, so one started earlier can shape your own list. Spawn one `lean-kit:researcher` (model sonnet). Its prompt is this text, with the values filled in, and nothing else: "Reader: <reader line>. Read the Claude Code changelog entries newer than <version> (<changelog URL>) and diff <docs page URL> against <copy path>. List every change this reader could use or that breaks something they rely on: one line each, version or section, what changed, why it matters. At most 15 lines, most useful first. Read only these sources and that copy: no other file, no memory, no notes." No version yet: "the last 5 versions"; no copy yet: "read the page in full".
5. Merge the blind list. Each blind item is on your own list, added now, or dropped with a one-line reason that cites a source, written to the state as a `Blind pass dropped` line. Never drop one only because memory or an earlier run judged it unimportant.
6. Reply (in a Project, `post_message`): at most 10 lines under the two headings, most valuable first, blind items marked "(blind)", then `Blind pass: <n> items, <m> not on my own list, <d> dropped`. Nothing new and nothing stale: one line, `Docs check <date>: no changes since <version>.`, plus the blind-pass line.
7. Update the state: today's changelog version and docs page date, and write the page's current text to the copy path.

A source, a repo or memory not reachable, or the researcher cannot run: say exactly what is missing and stop. Do not guess.
