# Quality ratchets

Rules that live only as text drift; rules a tool checks hold. CI can get slower every week while every check stays
green. A ratchet turns such a number into a CI failure: it may stay or go down, and going up needs a visible reason.
Ratchets cost zero tokens once installed.

`/lean-kit:gates` installs the recipes below into a repo (one PR, once per repo). `/lean-kit:sweep` measures them
weekly and asks for a fix only when a number got worse.

## The script

[`templates/ratchet.sh`](../templates/ratchet.sh) is copied to `scripts/ratchet.sh` in the repo. It is plain bash
(GitHub runners on every OS, Git Bash on Windows) and reads one rule per line from `.ratchets`:

```
# rule        target                    budget  extra
shrink        arch-exceptions.txt                         # entries may not grow against main
max-bytes     tests/goldens             41943040           # total bytes
max-lines     src/**/*.rs               400     size-waivers.txt   # per file; the waiver list is itself a shrink rule
ci-minutes    build                     8                  # also the job's timeout-minutes
version-in    plan/HANDOVER.md          Cargo.toml         # the doc names the current version
listed        plan                      plan/README.md     # every plan file is linked from the index
max-count     src/**/*.rs               12      suppressions       # lines that silence a lint or skip a test
touches       ui/**/*.slint             docs/screens.md    # a change to the first needs a change to the second
```

`bash scripts/ratchet.sh origin/main` checks; it exits 1 and names each breach. `--report` prints
`rule, target, value, budget` for the sweep. The rules in `.ratchets` are themselves ratcheted: raising a budget
or removing any rule fails unless `RATCHET_RAISE_OK=1`, which CI sets only for a PR labelled `ratchet-raise`. The PR
body then says why. Lowering a budget is always allowed, and the sweep proposes it when there is room.

## The recipes

1. **Exception lists may only shrink.** Every allow list, waiver file or `#[allow]` inventory gets a `shrink` rule.
   A PR that needs a new waiver removes another or takes the `ratchet-raise` route. Counted against the base
   branch, so no stored count can go stale.
2. **WARN is the failing cap.** A check with separate warn and fail levels warns where nobody looks. Set the fail
   level to today's warn level (or today's value, if that is already over), and delete the warn level. The same
   for "soft" budgets in scripts: a budget that only prints is not a budget.
3. **A CI minute budget per job.** Each job gets `timeout-minutes:` equal to its `ci-minutes` budget: about the
   slowest of the last 10 green runs plus 20%, rounded up. The timeout is the failing check; the `.ratchets` line
   keeps it from being quietly raised. The sweep records actual minutes per job, so a job creeping toward its cap
   shows up before it fails.
4. **Golden and file-size budgets against latest main, right before merge.** A PR that was green against last
   week's main can still push the total over once merged. CI on `pull_request` checks the merge with main at the
   time of the run; on GitHub Free private repos nothing forces a re-run, so the session that merges runs the check
   once more against fresh main (the line `/lean-kit:gates` adds to the repo's CLAUDE.md):
   ```bash
   (git diff --quiet HEAD || { echo 'commit or stash first' >&2; exit 1; }; git fetch -q origin main && git merge -q --no-commit --no-ff origin/main && bash scripts/ratchet.sh origin/main; s=$?; git merge --abort 2>/dev/null; exit $s)
   ```
5. **Doc fact tests.** A doc that names a fact the code owns (the version from `Cargo.toml` or `package.json`, a
   crate slug, a command) gets a `version-in` rule or a small test that reads both. A folder of decisions or plans
   gets a `listed` rule, so an unlisted file fails instead of becoming an orphan. The root CLAUDE.md and the entry
   doc get a `max-bytes` rule at today's size: every session loads them, and a guide that cannot grow stays read.
6. **Suppressions only go down.** `max-count <glob> <n> suppressions` counts lines that silence a lint or skip a
   test (`#[allow(`, `#[expect(`, `cfg_attr(..., allow(`, `#[ignore]`, `eslint-disable`, `@ts-ignore`,
   `# type: ignore`, `# noqa`, a test's `.skip(`, `//nolint`). A file of extended regexes, one per line, in place of
   `suppressions` counts other patterns; removing a pattern the base has needs `ratchet-raise`. An agent that hits a
   lint error may silence it on that line, and the silenced line can be where the bug is.
7. **Change obligations.** `touches <glob> <glob>`: a change to a file the first glob names fails unless a file the
   second names changed too (a screen and its doc, a schema and its migration). Add one only for a pair that broke
   once; it is a reminder that a script keeps, not a guess about what might drift.
8. **Copy-paste gate (optional).** A CI step `npx jscpd@4 --min-lines 10 --threshold <today's %> --gitignore .`
   fails when duplicated code grows. It costs a CI minute or two; add it only where the design lens keeps finding
   copies.

Before the PR, break each new rule once, also spelled another way (a path as `./x`), and check that it fails: a
gate an agent can step around by spelling is no gate.

## CI step

GitHub Actions, in the existing check job (needs the base branch, hence the fetch depth). The label is read from
the event, so the workflow must also run on `labeled` (a re-run keeps the old labels). With Git LFS goldens, add
`lfs: true` to the checkout, or `max-bytes` measures the pointers:

```yaml
on:
  pull_request:
    types: [opened, synchronize, reopened, labeled, unlabeled]
...
    timeout-minutes: 8            # = the job's ci-minutes budget
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - name: Ratchets
        shell: bash
        env:
          RATCHET_RAISE_OK: ${{ contains(github.event.pull_request.labels.*.name, 'ratchet-raise') && '1' || '0' }}
        run: bash scripts/ratchet.sh origin/${{ github.base_ref || 'main' }}
```

Other CI systems: run the same command with the base branch fetched. A repo without CI runs it in its test command.

## What the ratchets do not cover

"Is there already an owner for this" needs judgment, so it stays with the review before merge (`design` lens);
recipe 8 only counts verbatim copies. Spikes past their verdict and a stale entry doc are measured by the sweep, not
failed in CI, because the fix is a decision, not a revert.
