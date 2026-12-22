---
description: plan for Istalang's documentation — benchmark, agent skill, website, human docs, README; process, phases and acceptance — read before starting or examining a language-docs phase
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

**The benchmark comes before the skill, and the skill before the human docs.** Every skill edit is then
measured, and the mistakes models make tell the human docs which rules need explaining.

- **Order:** {P1 → P2} beside P3, then {P4a, P4b} in parallel, then P5.
- **Why P3 is parallel:** it shares no file with P1 or P2 except the root's workspace wiring, listed
  in `design.md § Shared files`.
- **Examiners:** a reviewer on every phase. QA on P1 (grading must be right), P3 (in a browser) and
  P4a (a cold reader follows the quickstart literally). P2's QA is the benchmark's held-out tasks. P4b
  and P5 skip QA: their examples are compiled by the suite, and the reviewer checks prose against the spec.
- **Merge review** last, over the whole branch.
- **Spending:** DeepSeek through OpenRouter, under $2 for the whole task, enforced in code. Claude runs
  through the local `claude` CLI, with a clean context.
- **Tests:** each phase runs what its diff can affect; the lead runs `verify` once before the merge.

## P1 · Benchmark

`benchmarks/skill/`: a tool that gives a model a skill and a task, and grades the program it writes.

- 14 tasks, 10 for tuning and 4 held out, as listed in `design.md § Tasks`; each has a prompt, a
  starting package, hidden tests and a reference solution.
- Two model clients behind one interface: OpenRouter (DeepSeek) and headless Claude.
- A baseline report for two setups: no skill, and today's `docs/guide.md`.

**Accepted when:**
1. Every reference solution passes its hidden tests, and every starting package fails them.
2. For each task, at least one plausible wrong solution is refused by the hidden tests.
3. A run that would take recorded OpenRouter spending past the cap stops before the request.
4. A Claude run sees only the benchmark's own system prompt: no CLAUDE.md, memory, skills or tools.
5. A program that never ends is stopped and graded as a failure.
6. The baseline report is committed, with both models on all 14 tasks.

## P2 · Agent skill

`skills/istalang/`: `SKILL.md`, enough on its own for daily work, and `references/` for the rest.

- Leads with what apps like `examples/hosted-app/ista/leave` use; the rest of the language follows, shorter.
- Iterates on the tuning tasks' failures only. The held-out tasks run at the start and the end.

**Accepted when:**
1. The root is at most 6,000 tokens, counted by the benchmark.
2. With the root skill, both models beat both baselines on first-try and final pass rates, on tuning and held-out tasks.
3. Claude's final pass rate is at least 90% on all 14 tasks; DeepSeek's is reported, with the causes of what still fails.
4. The root names every feature marked "root" in `research/leave-app-features.md`.
5. Every example in the skill is checked by the suite.
6. The skill holds nothing written for one task: no task's names, data or solution.

## P3 · Website

`website/`: Astro with Starlight, the landing page, and the machinery every docs page uses.

- The landing keeps the design's look and interactions, with new copy and code (`design.md § Landing`).
- Highlighting comes from the compiler, and an example marked as an error shows the compiler's own message.
- `llms.txt`, `llms-full.txt`, a Markdown twin of each page, and the skill, all from the same sources.
- The std reference pages are generated from the `.ista` sources.
- The sidebar holds `outline.md`'s sections, with one real page of each kind to prove the templates.

**Accepted when:**
1. `npm run build --workspace website` gives a static `dist/` that Cloudflare serves with no server code.
2. The build fails on an example that doesn't check, and on a broken internal link.
3. Colours match `semanticTokensOf` for every token of an example, fragments included.
4. No page mentions Wise Ventures, and no code on the site uses a form the compiler refuses, unless it is shown as an error.
5. Landing and docs work at 375 px and 1440 px, by keyboard, and with reduced motion; Lighthouse accessibility is at least 95.
6. Every public declaration of every public std module appears on its page.

## P4a · Docs: learn

Start, tutorials, concepts and "coming from" pages, as `outline.md` lists them.

**Accepted when:**
1. Every page in the outline's Learn half exists, and each answers the question the outline gives it.
2. A cold agent, following only the quickstart and one tutorial, ends with a working program and reports no missing step.
3. Every example checks, and each tutorial's finished program passes its own tests in the suite.

## P4b · Docs: look up

How-to guides, examples by feature, the language reference and the tools pages.

**Accepted when:**
1. Every page in the outline's Look up half exists.
2. Every section of spec chapters 2 to 18 is covered by a reference page or listed as deliberately internal, in a table the reviewer checks.
3. No reference page explains how the toolchain implements a feature.
4. Every example checks.

## P5 · README and the guide's end

- README: what the language is, its philosophy, what it solves, code, a comparison with sources, install, links.
- `docs/guide.md` is deleted, every reference to it repointed, and anything only it said moved to the page or skill that owns it.
- `docs/arch/architecture.md`, `docs/AGENTS.md` and `AGENTS.md` describe the new folders.

**Accepted when:**
1. Every claim about another product links to that product's own documentation.
2. The README's examples check.
3. Nothing in the repository names `docs/guide.md`, except archived work.
