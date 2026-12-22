---
description: the final state language-docs builds — where each text lives, the benchmark, the skill, the website and their contracts — read before building or examining a language-docs phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [design, docs, skill, benchmark, website]
---

# Language docs: design

## Where each text lives

- `docs/spec/`: the exact rules, for toolchain work. Unchanged by this task.
- `skills/istalang/`: for agents writing Istalang.
- `website/src/content/docs/`: for people. The site, `llms.txt` and the Markdown twins are all made from it.
- `README.md`: the pitch, and links to the rest.
- `docs/guide.md`: goes away. It overlaps the skill and the site docs, and a third copy would drift.

**Every `ista` example is compiled by the root's tests.** `test/spec-examples.ts` lists the documents
whose fences it reads; the skill, the site's pages and the README join that list. Fences keep today's
words (`statements`, `fragment`). One is added: `error`, a module or statements that must be refused.

## Benchmark (`benchmarks/skill/`)

A private workspace package, run by hand. It is no part of `verify`, except that the reference
solutions pass their tests in the slow tier, so a language change can't silently break a task.

```
tasks/<name>/   prompt.md, start/ (a package), hidden/ (*.test.ista), solution/, wrong/
models/         one interface, two clients: OpenRouter and the claude CLI
grading/        writes the answer into a copy of start/, runs `ista check`, then the hidden tests
reports/        committed results, one file per run worth keeping
.runs/          gitignored: prompts, answers, tool output, the spending ledger
```

**One run** is a setup, a model and a set of tasks. A task goes:
1. The system prompt is the setup's text plus the answer format; the user prompt is the task and its package's files.
2. The model answers with whole files. Only paths inside the package are accepted, and never a hidden test's.
3. `ista check` runs. If it reports errors, its output goes back to the model, at most 3 times.
4. When it checks clean, the hidden tests grade it. A failed test ends the task: test output is never sent
   back, so hidden tests stay hidden.

**Setups:** `none`, `guide`, `root` (the root skill in the prompt), and `skill` (the root, with
`references/` readable on request). `root` is the one the skill is tuned on. App tasks add the kit
reference in every setup, `none` included, since no model can guess a library's API.

**Models:**
- `deepseek/deepseek-v4.1-flash-1214`, listed today at $0.034 in and $0.46 out per million tokens. My
  estimate is about $0.05 for one setup over all 14 tasks. The dated id keeps runs comparable.
- Claude through `claude -p --safe-mode --tools "" --no-session-persistence --system-prompt …
  --output-format json`. A probe with a one-line prompt counted 677 prompt tokens, so little beyond ours is sent.

**Spending cap:** each response's reported cost is added to a ledger. A request starts only if the
ledger, plus that request's worst case (prompt tokens and the output limit), stays under $2.

**Report, per model and setup:** first-try pass rate, final pass rate, repairs, tokens, cost, and the
error codes met, by count. That last list drives the skill's edits. Each report records the hashes of the skill
and the tasks, the model id and the sample count: 1 while tuning, 3 for a result we quote.

### Tasks

App tasks link the kit in `examples/hosted-app` by path, as `leave` does.

| Set | Task | Exercises |
| --- | --- | --- |
| tuning | app form | a view with state, fields, `computed`, a response |
| tuning | app approval | ask, follow, `select`, an outcome enum, changing a table |
| tuning | app list page | a query, role checks, a table drawn by a comprehension |
| tuning | app registration | an `App` as an indented value: roles, pages, services, a schedule |
| tuning | app rules | pure rules over `&T`: a decision with history, search, sort, paging |
| tuning | app change | a new status added to an existing app of several files |
| tuning | deadline | an approval on plain externs, with reminders and a deadline |
| tuning | JSON intake | decoding, validation, `Result` and `?` |
| tuning | generic container | generics, a trait, operators, a method taking a lambda |
| tuning | write the tests | a suite, graded by whether it passes a right module and fails seeded wrong ones |
| held out | app expense | form, approval and list in one small app |
| held out | app schedule | a yearly schedule and per-person rows |
| held out | fan-out | parallel calls, retries, cleaning up the losers |
| held out | expression parser | recursive enums, `match`, strings, errors |

P1 confirms how views and processes are tested: views by mounting them as `uikit/kit/mount.test.ista`
does, processes by mocking externs and time.

## Skill (`skills/istalang/`)

```
SKILL.md                    everything for daily work, at most 6,000 tokens
references/hosted-apps.md   the app kit: processes, views, inputs, tables, pages, schedules
references/types.md         generics, traits, conditions, computed types, unions
references/durability.md    segments, disposal, select, slots, inboxes, live code
references/std.md           std modules, each with its functions' signatures
references/testing.md       suites, mocks, fake time
references/packages.md      manifests, links, the CLI
```

**The root's order:**
1. What the language is, in two lines, and the check, format and test commands.
2. "Like X, but Y" lines, one per construct, each with the smallest example that shows it.
3. One complete small app, commented where it would surprise.
4. What you would wrongly assume: the mistakes the benchmark saw most, each as wrong and right.
5. Which reference to open, and when.

**A line stays only if it earns its tokens:** it prevents a mistake seen in the benchmark, or teaches a
form marked "root" in the inventory. `references/std.md` is generated by the same reader as the
site's std pages. The npm package ships `skills/`, and the site serves it at `/skill.md`.

## Website (`website/`)

A private workspace package: Astro with Starlight, built to static files for Cloudflare at `istalang.com`.
It imports the toolchain only as `istalang`, as the examples do.

**What the toolchain exports for it,** each a thin entry over code the editor already has:
- `istalang/highlight`: a text to its spans and their kinds, from `semanticTokensOf`. It needs only a
  parse, so fragments are coloured too.
- `istalang/module-docs`: a module to its public declarations, each with its printed head and its comment.
  It also serves `references/std.md`.

**Code blocks.** Starlight draws code through Expressive Code, whose plugins may annotate ranges of a line. Ours gives
`ista` blocks the compiler's spans, keeping its frames, titles and copy button. P3's first step proves
this. If it can't work, a rehype step draws `ista` blocks itself. An `error` block shows the diagnostics
the compiler gives for it. The VS Code grammar isn't used.

**Look:** the design's dark palette, type and spacing as CSS variables over Starlight's. The icon
and wordmark are Istalang's own. Nothing refers to Wise Ventures.

### Landing

It keeps the design's sections and interactions; each claim and program is rewritten against today's language.

- Hero: durable workflows as ordinary code, the tangle of services beside one function, `npm i -D istalang`.
- How it works: the snapshot animation on a real program.
- The language: a few ideas with a "coming from" switch.
- Capabilities: `select`, cleanup with `hold`, and errors at compile time, with real compiler output.
- Where it fits: approvals first, as an app with its screens, then payments, agents and rollouts.
- Testing: five days in a test, on a fake clock.
- Docs and the skill for agents.

**Left out:** the design's Playground page and its links. Nobody has shown the compiler running in a browser.

### For agents

`/llms.txt` lists the pages with descriptions, `/llms-full.txt` holds them all, `/<page>.md` is one page's
source, and `/skill.md` is the skill.

## Install

The docs say `npm i -D istalang`. The package is private and unpublished today; publishing it is the
human's step, before the site goes live. This task makes the package ready: `skills/` in `files` and a description.
Until then the site isn't deployed.

**License:** Apache-2.0 with Swift's runtime library exception (`LICENSE`), copyright Arash Shakery (human,
2026-12-22). The compiler puts the runtime and std into users' builds, so they need its patent grant, and
the exception frees compiled programs from carrying the notice.

## Shared files

- `package.json` (workspaces, exports) and `tsdown.config.ts`: P1 adds its workspace, P3 its own and the two
  exports. The later merge rebases.
- `test/spec-examples.ts`: P2 adds the skill and the `error` word; P3 adds the site's pages.
- `biome.jsonc`, `knip.jsonc`, `.dependency-cruiser.mjs`, `tsm.json`: each phase adds its own folder's lines.
