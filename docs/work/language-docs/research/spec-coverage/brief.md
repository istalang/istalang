# Spec coverage review: the brief

Why: Ista's human docs are about to be written, page by page, by separate agents, each from its block of one outline. A rule the outline doesn't name won't reach the docs. This review finds what the spec has and the outline lacks, before any page is written.

**Read**
1. `docs/work/language-docs/outline.md`, whole (~26K words): the rules, the vocabulary, the terms table, then every page's block. It is what the docs will hold.
2. The four finished pages, when your topics touch them, under `website/src/content/docs/` (find them by slug): `start/what-is-ista`, `concepts/awaits-and-commits`, `tutorials/approval`, `reference/select`.
3. Your spec files (`docs/spec/`), every line.

**For each rule or feature in your spec files**, find where the outline covers it. Judge by whether a writer who has only the page's block would write it, not by whether the word appears.

- `covered`: named, with the fact right.
- `thin`: the topic is there, the rule isn't; a writer would likely miss it.
- `missing`: nowhere.
- `wrong`: the outline says otherwise than the spec. When they differ, probe the compiler: a small package in your own folder under the scratch path you were given, `<worktree>/node_modules/.bin/ista check` run from inside it.
- `not for users`: how the compiler works, a rejected design, future work. Say why in a few words.

Weigh each gap: **must** (a user writing ordinary programs meets it, or is surprised without it), **should** (a user of that feature meets it), **skip** (so rare that the error message is enough).

**Write** to the report file you were given:
- a table with a row per rule, in spec order: spec section, the rule in a few words, verdict, the outline page (slug and section), weight for a gap;
- then `## Gaps`: for every must and should, the page slug and section it belongs to, and the exact sentence(s) to add there or the correction, in the outline's own style, with a short code example when the form is not obvious. Every fact and example compiled first.

**Rules**: change nothing but your report and your scratch folder. No test suites, no builds. Don't touch the main checkout, don't commit, don't start other agents.

**Answer** with: the counts per verdict, then the must gaps and the wrongs, one line each.
