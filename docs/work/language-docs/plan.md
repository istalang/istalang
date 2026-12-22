---
description: plan for Istalang's documentation — shared tooling, benchmark, agent skill, website, human docs, README; process, phases and acceptance — read before starting or examining a language-docs phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [plan, docs, skill, benchmark, website]
---

# Language docs: plan

The final state is `design.md`; the docs' page list is `outline.md`. What the skill must teach first is
`research/leave-app-features.md`; what the visual design gets wrong is `research/design-source.md`.

## Process

**What everything shares is built first, then the benchmark before the skill, and the website before the
human docs.** Every skill edit is measured. The docs' pages need the website's page list, link checks and error examples, but nothing
of the skill: the mistakes models make reach them from P2's baseline report, through the lead's brief.

- **Order:** P1 → {P1b, P2, P4}; P3 after P1b and P2; {P5a, P5b, P5c} after P4; P6 after all. At most three run at once.
- **Examiners:** a reviewer on every phase. QA on P1 (wrong examples must be refused), P2 (grading must be
  right), P4 (in a browser), and P5a and P5c (a cold reader follows pages literally). P3's QA is the benchmark's held-out
  tasks. P1b and P5b skip QA: P1b changes only text, and P5b's examples are compiled and its reviewer checks the rules against the spec.
- **After the last phase**, the lead builds the site, checks its links, runs `verify`, and has a cold reader follow
  the quickstart on the built site. Then the merge review, over the whole branch.
- **Spending:** DeepSeek through OpenRouter, under $2 for the whole task, enforced in code. Claude runs
  through the local `claude` CLI, with a clean context.
- **Each phase** updates `docs/arch/architecture.md`, `docs/reuse/` and `AGENTS.md` for the folders and units it adds,
  and wires its folder into every check (`design.md § Wiring`).

## P1 · Examples and declarations

`src/documentation/`, exported as `istalang/documentation`: reading a document's `ista` examples, checking them,
highlighting text, and describing a module's public declarations. `test/spec-examples.ts` reads through it.

**Accepted when:**
1. A misspelled name inside a `statements` example of a page is refused, as is an `error` example that checks clean or fails with another code than the one it names.
2. A fence in another language is skipped, and a title on an `ista` fence is read. `statements` calling plain, `ista` and
   `live` functions are each accepted under the rule in `design.md`.
3. The spec's examples are read as before: no test over them changes its result.
4. For every example of the spec, `highlight` gives the same spans as `semanticTokensOf`.
5. `describeModule` lists every public declaration of every public std module, with its head and documentation, groups
   those of a built-in type by that type, and gives the module's own docstring.
6. `scripts/rewrite` rewrites the examples of a page and its setup file.

## P1b · Std docstrings

The std says what it offers, in its own source, for the site, the skill's `references/std.md` and the editor's hover alike.
Today no std module has a docstring, and many functions say nothing.

**Accepted when:**
1. Every public module opens with a docstring for its users: what it is for, and a small example. Its banner comment stays the maintainers'.
2. Every public declaration says what it does, and what surprises: a panic, a cost, an edge. Operators and aliases need nothing
   unless they surprise. A test lists what is missing.
3. That text names no spec section, no toolchain file and no native.
4. No behaviour changes: the std's tests pass unedited, and goldens change only in std source positions.
5. Every example in a docstring checks.

## P2 · Benchmark

`scripts/skill-bench/`: a tool that gives a model a text and a task, and grades the program it writes.

- 14 tasks, 10 for tuning and 4 held out, as listed in `design.md § Tasks`.
- Two model clients behind one interface: OpenRouter (DeepSeek) and headless Claude.
- A baseline report for `none` and `guide`, 3 samples each.

**Accepted when:**
1. Every reference solution passes its hidden tests; every starting package and every listed wrong solution fails them.
2. A request whose worst case would take OpenRouter spending past the cap is never sent.
3. A Claude run sees only the benchmark's own system prompt: no CLAUDE.md, memory, skills or tools.
4. A program that never ends is stopped and graded as a failure.
5. The baseline report is committed, with both models on all 14 tasks.

## P3 · Agent skill

`skills/istalang/`: `SKILL.md`, enough on its own for daily work, and `references/` for the rest.

- Leads with the forms apps like leave use; the rest of the language follows, shorter.
- Tunes on the tuning tasks only. The held-out tasks run once, at the end.

**Accepted when** (3 samples per task; the lead confirms criterion 2's margin once P2 reports the baselines):
1. The root is at most 6,000 tokens by the `o200k_base` tokenizer.
2. Over all 14 tasks, each model's final pass rate with `root` is at least 20 points above `none` and no lower than `guide`.
3. On the held-out tasks, each model with `root` does no worse than with `guide`. If it does, the lead decides, and
   new held-out tasks are written before any more tuning.
4. Claude's final pass rate with `root` is at least 90%. DeepSeek's is reported, with the causes of what still fails.
5. `skill` does no worse than `root`, within one task, so the references don't mislead.
6. The root names every feature marked "root" in `research/leave-app-features.md`, but for a type parameter's default and the manifest's `links`, which the references teach: adding them after the final run would
   leave the scores describing another text (lead, 2026-12-22).
7. Every example is checked. Nothing in the skill comes from a task, or names the repository's `examples/`.

## P4 · Website

`website/`: Astro with Starlight, the landing page, and the machinery every docs page uses.

- The landing keeps the design's look and interactions, with new copy and code (`design.md § Landing`).
- Every page of `outline.md` exists as a stub at its slug, so later phases can link to each other. One real
  page of each kind proves the templates.
- Generated std pages, `llms.txt`, `llms-full.txt`, a Markdown twin of each page, and the skill at `/skill.md`.

**Accepted when:**
1. `npm run build --workspace website` gives a static `dist/` that Cloudflare serves with no server code.
2. The build fails on an example that doesn't check, a broken internal link, and a page missing from the site's page list.
3. Examples are coloured by `highlight`, and an `error` example shows the compiler's own message.
4. No page mentions Wise Ventures, or shows code the compiler refuses unless as an error.
5. Landing and docs work at 375 px and 1440 px, by keyboard, and with reduced motion; Lighthouse accessibility is at least 95.

## P5a · Docs: learn

The outline's Learn half: Start, Tutorials, Concepts and Coming from.

**Accepted when:**
1. Every page of it answers the question the outline gives it, and none is a stub.
2. A cold agent, following only the quickstart and one tutorial, ends with a working program and reports no missing step.
3. Every example checks, and each tutorial's finished program passes its own tests in the suite.
4. `start/why-istalang` gives every reason of `design.md § Why Istalang`, each with code and its limit, and says when not to use the language.

## P5b · Docs: reference

The outline's reference pages and the glossary.

**Accepted when:**
1. Every rule a developer can meet in the spec sections the outline gives a page is on that page, or listed in the
   report as internal, with why.
2. No page explains how the toolchain implements a feature.
3. Every page opens with a program, and every example checks.

## P5c · Docs: how-to and tools

**Accepted when:**
1. Every page of it answers its question, and none is a stub.
2. A cold agent follows `node-host`, `deliver-events` and `fix-frozen` literally, and each works.
3. Every example checks, and the tools pages cover every command and every export the outline lists.
4. Every rule a host's author can meet in 17.3 is on one of its pages or on `reference/externs`, or listed as internal, with why.

## P6 · README and the guide's end

- README: what the language is, its philosophy, what it solves, why a language (`design.md § Why Istalang`), code, a comparison, install, links to the site and skill.
- Pays the docs' own open debts: a page's later examples see what its earlier ones declare, so setups copy nothing; and every example
  that names work to run (`runtime.run("order-17") …`) in the std's docstrings, the reference and the glossary is safe to run twice, or says it isn't.
- `docs/guide.md` is deleted, references to it repointed, and anything only it said moved to the page or skill that owns it.

**Accepted when:**
1. Every claim about another product links to that product's own documentation.
2. The README's examples check, and it doesn't lean on `examples/` to explain the language.
3. Nothing names `docs/guide.md` outside `docs/work/`, `docs/audit/`, `docs/review/` and `docs/proposals/`, except the
   benchmark, which reads it from a pinned commit.
