#!/usr/bin/env bash
# Copy the committed plugin into another repository as a project plugin, for users who do not have lean-kit on their
# claude.ai account (cloud sessions load the plugins of that account and the repo's .claude/skills/).
#   scripts/sync-to.sh <path-to-repo-or-worktree>
# Deletes <repo>/.claude/skills/lean-kit/, then writes it from HEAD:plugins/lean-kit (uncommitted changes are not copied).
set -euo pipefail
dest_repo="${1:?usage: scripts/sync-to.sh <path-to-repo>}"
root="$(git -C "$(dirname "$0")/.." rev-parse --show-toplevel)"
dest="$dest_repo/.claude/skills/lean-kit"
rm -rf "$dest" && mkdir -p "$dest"
git -C "$root" archive HEAD:plugins/lean-kit | tar -x -C "$dest"
version="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$dest/.claude-plugin/plugin.json")"
echo "lean-kit $version ($(git -C "$root" rev-parse --short HEAD)) -> $dest"
