# README and docs audit

Use this when the argument is pages that people read, not text that Claude loads. It replaces steps 2, 3 and 5 of SKILL.md. Its step 4 (why is it there?) applies before MOVE OUT, CUT and RETIRE, and also looks in the project's memory for a decision to keep it. A report over 15 lines still goes in a file, and step 6 (no edit until the person picks) still applies.

- One page (`README.md`): audit that page. Read the other pages only to compare facts and links; report a fault there only when it touches this page.
- `docs`, or `docs <folder>`: audit all pages of the repo or that folder as one set: README, `docs/`, CONTRIBUTING; of a CHANGELOG or license only that it exists. In a repo with several packages, the root pages are one set and each package is one. A README in another folder belongs to the nearest set above it. Between sets, compare only the facts that repeat, such as install steps. For a folder without a README, also read the README above it, for links and duplicate facts.

1. Measure the words outside code blocks of each page, and of each section of the README. Say so when a README is over about 1,500 words (3 in 4 good READMEs are under it).
2. Check what the README lacks:
   - The sections of [Standard Readme](https://github.com/RichardLitt/standard-readme/blob/main/spec.md): title, a short description under 120 characters on its own line, install, usage with a command, contributing, license last.
   - What the project does not do, or who should take something else, near the top. A list of parts that are not there says for each one when you need it and where to add it.
   - A warning beside a command that can lose data, cost money or open the machine to others.
   - A picture or a sample of the output, when the result is something to see. Its alt text says what it shows.
3. Check the structure:
   - **Order:** a README answers in this order: what it is (what the reader gets, not its example app; a short Features list belongs here), install, first command, common tasks, then links. A template shows its example app after the steps that start a project from it. A full parts table, an options table or design background before the first use is in the wrong place.
   - **Headings:** the plain words of other projects (Features, Goals, Getting started, Usage, Documentation, License), no slogan and no question ("What you get", "Is it for you?").
   - **Features:** the list holds the reasons to choose this project, not all that it can do. Ask of each point: without it, would a reader take another tool? It fails when a reader expects it after the intro or an earlier point (a mail program that sends attachments), when most tools of this kind have it, or when you are not sure (then say so). Points about one thing become one, without the parts that a reader then expects; do not join the texts. Use the reader's words, not the developer's. A plain fact (languages, tested devices) is a sentence below the list. Then go through the docs, the settings and the CHANGELOG for what sets the project apart and is not in the list, such as plugins.
   - **Goals:** a principle (no tracking, no load while idle, official interfaces only) is not a feature. Count the principles, not the points: two or more go in a short Goals section after the features, a single one in a sentence below the list. Each has a measured number or its limit beside it: what does not hold yet, or the page that lists the exceptions.
   - **One need per page** ([Diátaxis](https://www.diataxis.fr/start-here/)): a guide (how do I do X), reference (all parts and settings), design (why it is built this way), CONTRIBUTING (how do I change it). Name the need of each page, and the pages that mix them.
   - **One home per fact:** the same default, command, limit or version on two pages. When they differ, check the code and say which is right.
   - **Old pages:** a finished plan or study, or a page about a past version. A record of a choice and its reasons, or of dated results, stays, with its date and status at the top.
   - **Links:** a broken link, or a page that no other page links to.
4. Check the claims: each statement that can be wrong, such as a command, path, default, limit or number, a word like "only", "never" or "the smallest", a reason, and what another tool does or cannot do. A sentence or a table row counts as one claim.
   - About this project: compare it with the code. Where you may run commands, also follow the install steps, the first command and each list of steps. Each page gets a clean start, which shows a step that it forgot (steps that it links to count as its own): a fresh copy outside the repo and an empty `HOME` that also takes global installs and settings. Read each command first, and run only what stays inside these two and costs nothing. In a repo that is not the person's, ask before you run any.
   - About another tool: its current documentation or source, with the link.
   - A measured number needs its date, versions and method. A preference needs no source when the text calls it one.
   - Start agents for this step only when this session wrote the pages, because the author misses more: `lean-kit:reader` (sonnet) for the code, `lean-kit:researcher` (sonnet) for other tools. Otherwise do it inline.
   - Too many for one run: commands, safety and limits first. What you or your tools could not check is "not checked" in the report.
5. Give each passage or page one verdict:
   - **MOVE OUT**: release history to a CHANGELOG, build and maintainer detail to CONTRIBUTING. To a page in `docs/`: a README section that a new reader does not need for the first result (setup in detail, removing parts, all settings, the list of missing parts), when it has over about 150 words or the README over about 1,500. One to three lines and the link stay. From a README under about 500 words, nothing moves to `docs/`.
   - **REORDER**: right page, wrong place; name the section it goes after.
   - **SPLIT**: a page with two needs, when the second part has another reader, or with over about 150 words of old dated results beside the current ones; name the new page. The README of a repo or package gets MOVE OUT instead.
   - **MERGE**: a fact with two homes; name the page that keeps it, the other links to it. Or feature points about one thing; give the new point.
   - **FIX**: a broken link, a page still in use that nothing links to (add the link), a statement that the code, a run or the tool's documentation contradicts: give the right one and the source.
   - **NARROW**: true only in part, or without a source; give the version that holds, or cut it.
   - **REWORD**: a first sentence or heading that fails step 3, or a word that a reader can take in two ways ("client": the program or the customer?); give the new text.
   - **RETIRE**: an old page; say what still uses it, and whether to delete it (git keeps it) or mark its date and status at the top.
   - **SHORTEN**: several words or claims for one fact ("no cloud, no servers, zero network calls"), or a feature point longer than two lines.
   - **CUT**: obvious or expected behaviour, a feature point that fails step 3, internals the user never touches, and notes the author kept for themselves (source, who asked, study numbers).
   - **KEEP**: anything else.
6. Report: the size and what is missing; one section per verdict except KEEP, structure first, each passage as `file:line`, quoted in 12 words or fewer, with the reason in one line; KEEP as a count; claims: checked X of N (in a set, for each page), then only what you did not check or run; words before and after. When the order or length of the README changes, add its proposed headings, one line each. A feature list has its own part instead of the verdict sections: one line per point, also for a kept or a new one, with its verdict and why; then the whole new list and the Goals section. For a set, add the proposed pages, one line each: the page and the question it answers. When the structure is right, say so in one line.
