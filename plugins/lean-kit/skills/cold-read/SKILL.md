---
name: cold-read
description: A fresh sonnet reader checks a long text Claude wrote (doc, report, README, PR body), then Claude fixes what it misread. Optional file path.
disable-model-invocation: true
---

# Cold read

The session that wrote a text knows what it meant, so it cannot read the text cold. A fresh reader sees only what the person will see.

1. **Text:** the file named in the argument; with none, the last doc, report, README or PR body you wrote in this session for the person to read.
2. **Reader:** spawn one `lean-kit:reader` with model `sonnet`. Its prompt holds only:
   - the text, pasted (never a path: the reader would search around the file);
   - one line on who reads it;
   - one line on what that reader already knows (project terms, earlier picks, names).

   Nothing else: no claims about the text, no aim, no summary, no notes of yours or of a builder. Ask it to answer, quoting the text:
   1. What does the text claim?
   2. What should the reader do next?
   3. Where did you get lost? Quote each span.
   4. Which part would you skip?
3. **Judge:** compare the answers with what the text is meant to say. A real defect is a claim or a next step it read differently from what is meant, a span it got lost in, or a part it would skip that the person needs. A flag on a term that the second line says the reader knows is a false flag: ignore it.
4. **Fix** the real defects, then recheck the new text with a new reader (steps 2 and 3). Max 2 reads in all. No real defect: skip to step 5.
5. **Deliver** the text. Add one line: what the cold read changed, and each flag you kept as it was, with the reason.
