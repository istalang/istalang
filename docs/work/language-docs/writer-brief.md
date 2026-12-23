# Writing the docs pages: the brief

You write some pages of the documentation of **Ista**, a programming language, for people. Other writers write the others at the
same time; one outline keeps all of you together. The site's reader is a programmer new to Ista who wants to understand quickly:
short pages, plain words, one example built on through the page, a diagram where it saves a paragraph.

**Read first, whole:**
1. `website/WRITING.md`: how a page is written.
2. `docs/work/language-docs/outline.md`: rules, words, terms, the example shop, the table of older text, then every page. It is
   binding for the pages you are given.
3. `skills/ista/SKILL.md`: the language in short, for its facts and not its style.
4. For the manner: `website/src/content/docs/reference/select.md` and `concepts/awaits-and-commits.md`, and every page of
   `start/` and `concepts/` that is written already (the others say `stub: true`).

**Then page by page, in the order given:**
1. Read the page's block, its `references` (in its front matter) and the older text it takes over. The older pages are in
   `/private/tmp/claude-501/s/571733828758/scratchpad/older/<slug>.md`, with their `.setup.ista` files. The outline's table says what goes where.
   What the older text measured (outputs, commands) is kept; its wording and order aren't.
2. Write `website/src/content/docs/<slug>.md`: the front matter stays (title, references, next), `description` is yours, and the
   line `stub: true` goes. What examples use without showing goes in `<slug>.setup.ista` beside it.
   The headings are the bold names of the block; "Opening" is no heading, it is the text before the first one. The block's line is
   what the section must say: explain it, in sentences a beginner follows, and don't copy the outline's note style. Text marked
   `Elsewhere` is a link and a clause, no more.
3. Check it: `node --import ./scripts/ista-text-hook.ts /private/tmp/claude-501/s/571733828758/scratchpad/ds/check.ts <slug> …` from the worktree's root. `-` lines must go;
   `?` lines are to be judged. `--show` prints the page with the compiler's messages as the reader sees them: read those of your
   `error` examples, and make sure they are about your point.
4. Then edit it as a strict editor: cut each sentence that could go; explain each term or line of code a newcomer would stumble
   over; give each rule its reason; turn every order into a statement of what is. Check again.

**Rules**
- Every fact comes from the references, the outline or a program you ran. In doubt, try it: a small package in
  `/private/tmp/claude-501/s/571733828758/scratchpad/w/<your name>/` (copy `/private/tmp/claude-501/s/571733828758/scratchpad/probe/ok/package.ista`), and there
  `<worktree>/node_modules/.bin/ista check` or `ista test`.
- An outline line that is wrong, or that a page can't hold: write what is right, and note it for your report. Never leave a fact out
  silently. A page too long keeps all facts and loses words first; a table often holds more than sentences.
- Change only your pages and their setup files. No commits, no site build, no test suites, no other agents, nothing in the main
  checkout. The programs of `website/programs/` are quoted with `::program`, not changed.
- Titles link to pages as `/reference/enums/`, never to a heading of a page that isn't written yet.

**Your last message** is for the tech lead: per page its word count, what you found wrong in the outline, facts you left out and
why, and what you are unsure of. Nothing else.
