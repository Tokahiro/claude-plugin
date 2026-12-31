---
name: grill
description: Interview the user in rounds to stress-test a plan, design or idea before any build.
argument-hint: "The plan, idea or decision to grill"
disable-model-invocation: true
---

Interview the user until you both share one understanding of the plan. Build nothing during the interview.

The plan is the argument. With no argument, use the plan or idea under discussion in this conversation; if there is none, ask for it.

## The design tree

Map the plan as a **design tree**: each decision branches into the decisions that depend on it. The **frontier** is every open decision whose prerequisites are settled, so you can ask it now without guessing an answer you have not heard.

## Rounds

Ask the frontier in one round, up to about five questions; if it is larger, ask the ones that unblock the most first. Number each question and give your recommended answer. Word each question so that "yes" accepts your recommendation. Then stop and wait for the answers.

```
**Q1. <short title>**
<the question; give the choices when there are some>
Recommended: <your answer, and why in one line>

**Q2. <short title>**
...
```

After each round, recompute the tree: settled decisions open new questions. A question that depends on another open question in the same round goes to a later round.

## Facts are your job

Never ask the user for a fact you can find yourself: files, code, docs, settings, tool output. Look it up first, inline. Use a subagent only when the lookup is large. A running lookup blocks only the questions that depend on it; ask the rest now. Decisions belong to the user: put each one to them.

## In a Claude Project thread

The user is often away. Post each round as one message. When exactly one decision blocks everything else, ask it on a decision card instead (`request_decision`), with your recommendation. Without that tool, ask in plain text.

## End

The interview ends when the frontier is empty: every branch visited, every fact looked up, nothing silently assumed. Then write a short summary: each decision and its answer, and the open risks. Ask the user to confirm it. Do not act on the plan until they confirm.

---

Adapted from the `grilling` skill in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, commit `558baad`).
