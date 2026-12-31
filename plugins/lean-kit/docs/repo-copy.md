# Put a copy of lean-kit in a repository

Do this only when the people who use the repository do not have lean-kit on their claude.ai account. Never do it for Claude Code
Projects: in a cloud session the copy could load next to the account plugin (**unverified**).

Run this from the root of a clone of this repo. It first deletes `.claude/skills/lean-kit/` in the target, with anything you
added there:

```bash
scripts/sync-to.sh /path/to/repo-or-worktree
```

Then commit `.claude/skills/lean-kit/` there, and run the script again after each lean-kit change.

In a terminal only one copy loads: an installed `lean-kit@tokahiro` before the repository copy, and the repository copy before
one that is only synced from claude.ai.
