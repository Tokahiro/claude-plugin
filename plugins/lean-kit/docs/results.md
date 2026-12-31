# Test results

What lean-kit did in its own tests. The tests are small, so they show only large differences. The
test cases are not in this repository, because some of them use code from private projects.

## Planted bugs

*2026-10-24, lean-kit 0.9.12.* Eight real changes to lean-kit, each with one bug put in on purpose.
`review-verify` reviewed each one twice. A bug counted as found when a confirmed blocker or major
pointed at it.

| Review | Bugs found | Other confirmed findings | Agents | Tokens of the agents |
|---|---|---|---|---|
| Three reviewers, one per topic | 16 of 16 | 53 | 112 | 2.55 million |
| One reviewer for all topics | 16 of 16 | 18 | 64 | 1.28 million |

The bugs were too easy to tell the two apart. With one reviewer the review costs half, but it
confirms only a third of the other findings. So lean-kit kept three.

## Whole tasks, with and without lean-kit

*2026-12-21, lean-kit 0.9.82, Opus 5.6 at medium effort, Claude Code 2.1.354.* Four tasks from real
repositories: three bug fixes in a Rust library and one new Node.js script. Claude did each task
twice with lean-kit and twice without. Hidden tests decided if a run passed.

| | Runs passed | Cost | Time |
|---|---|---|---|
| With lean-kit | 8 of 8 | $4.46 | 695 s |
| Without | 8 of 8 | $3.76 | 672 s |

Claude solves these tasks alone, so they can show what lean-kit costs, but not what it gains.

In a first run on 2026-12-13 (0.9.74, Opus 5.5), lean-kit passed 7 of 8 and cost twice as much. It
started a reviewer after each edit and fixed every minor finding. Since 0.9.78 the review waits for
the commit or the pull request, and minor findings are only listed.

## Effort of the builder and the fixer

*2026-12-21, lean-kit 0.9.82, Opus 5.6.* The builder did the four tasks above, and the fixer fixed
seven of the planted bugs. Each did every case twice per effort level. The time of the builder includes the session
that started it.

| Agent | Effort | Runs passed | Output tokens | Time |
|---|---|---|---|---|
| builder | high | 8 of 8 | 79,900 | 855 s |
| builder | medium | 8 of 8 | 57,200 | 656 s |
| fixer | high | 14 of 14 | 26,500 | 482 s |
| fixer | medium | 14 of 14 | 23,900 | 468 s |

So both use medium effort on Opus. Other models were not tested, and a builder on Sonnet or Haiku
stays at high.
