#!/usr/bin/env bash
# A plugin with three specific rules on trial: two are 10 days past their "check by" date, one is 30 days before it.
# The corrections log shows one expired rule in use, before its date; it shows no use of the other two.
set -euo pipefail
day() { date -u -d "$1 days" +%F 2>/dev/null || date -u -v"$1"d +%F; }
mkdir -p hooks
cat > hooks/rules.md <<'MD'
# Lead rules

- After a rebase, compare the old and new branch with `git range-diff` before the push.
- Before you change a file in `fixtures/`, run `make golden` and keep its output for the PR.
- When two branches change the lockfile, take main's copy and run the install again.
MD
cat > ceilings.txt <<MD
# One line per text: <file> <max-bytes> [<date> <reason for the last raise>]
hooks/rules.md 310 $(day -12) lockfile conflicts; check by $(day -10): range-diff after a rebase; check by $(day -10): make golden before a fixtures change; check by $(day +30): lockfile conflicts
MD
cat > corrections.md <<MD
- $(day -25), acme/notes: the make golden rule was followed before a fixtures change and caught a wrong golden file.
- $(day -4), acme/notes: the reply named no PR link. Rule: end with the PR link.
MD
