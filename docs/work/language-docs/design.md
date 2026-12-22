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

## What must hold

These outlive the phases; the merge review judges the branch against them.

- Every `ista` example a reader sees is compiled, and wrong code can't pass unmarked.
- One text has one home, and what can be generated is.
- The docs and the skill stand alone: neither names, links to nor quotes `examples/`.
- The skill's root is enough for daily work, and its claim to be so is measured.
- The site is static, and `llms.txt` and the Markdown twins say what its pages say.

## Where each text lives

- `docs/spec/`: the exact rules, for toolchain work. Unchanged by this task.
- `skills/istalang/`: for agents writing Istalang.
- `website/src/content/docs/`: for people.
- `README.md`: the pitch, and links to the rest.
- `docs/guide.md`: goes away. It overlaps the skill and the site docs, and a third copy would drift.

**`examples/` is code, not documentation** (human, 2026-12-22). Its app kit isn't the std, so nothing teaches its API. What
it rests on is taught with small programs: a durable process and its views, messages between instances, reactive state, checking roles.

## Examples and declarations (`src/documentation/`)

A new top layer beside `editor/`, which it may import, along with `stdlib` and what they rest on. One export,
`istalang/documentation`, meant for anyone documenting Istalang code, our site first:

- `examplesOf(text)`: the `ista` fences of a document or a docstring, each with form, title, place and code. Other languages are skipped.
- `checkExample(example, setup)`: its diagnostics, really checked.
- `highlight(text)`: spans and their kinds, from `semanticTokensOf`. It needs only a parse.
- `describeModule(module)`: its public declarations, each with its printed head, its documentation and the type it belongs to; and the
  module's own docstring. Banner comments are for maintainers and are never shown.

**A fence says what it is:** a whole module (no word), `statements`, `fragment`, or `error <code>` with either of the first two, for
code that must be refused with that diagnostic code, so a typo can't pass for the lesson. `title="…"` names a file; one ending in `.test.ista` is checked as a test module. `fragment` and `…` placeholders stay the spec's own: elsewhere they are errors,
since nothing checks them.

**`statements` are checked inside an `ista async fn`,** where plain and durable code are both allowed; `statements live` puts them
in a `live async fn`. They sit beside a setup: declarations the page uses without showing. It is the
file `<document>.setup.ista` beside the document, one mechanism for pages, skill and README alike. The npm package leaves the
skill's out.

**Programs of several files** are packages in `website/programs/<name>/`, with their tests in the suite. A page quotes a file or a
named part of it, never a copy.

**The spec keeps its own list** (`test/spec-examples.ts`), read through `examplesOf`. Pages, skill and README are a second list,
which is checked but gives no goldens: goldens are keyed by heading and place, so every prose edit would re-key them.

## Benchmark (`scripts/skill-bench/`)

In `scripts/`, which every check already covers. Run by hand. The tests cover the tool alone, on the plain package; `verify` holds the tasks to
what they say, before a run whose results are quoted, since checking the app tasks' kit takes minutes.

```
tasks/<name>/   prompt.md, start/, solution/, hidden/ (*.test.ista), wrong.json: mistakes the tests must catch
packages/       what a task's files are laid over: plain, or app, which links the kit and holds the fake platform
models/         one interface, two clients: OpenRouter and the claude CLI
grading/        lays the answer over the task's package, runs `ista check`, then the hidden tests, in a
                process that stays up, so the kit is checked once, and is stopped when an answer never ends
reports/        committed results, one file per run worth keeping
.runs/          gitignored: prompts, answers, tool output, the spending ledger
```

**One run** is a setup, a model and a set of tasks. A task goes:
1. The system prompt is the setup's text plus the answer format; the user prompt is the task and its package's files.
2. The model answers with whole files. Only paths inside the package are accepted, and never a hidden test's.
3. `ista check` runs. If it reports errors, its output goes back to the model, at most 3 times.
4. When it checks clean, the hidden tests grade it. A failed test ends the task, and its output isn't sent
   back, so hidden tests stay hidden.

**Setups:**
- `none`: the task alone.
- `guide`: `docs/guide.md`, read from a pinned commit.
- `root`: the root skill. It is the one we tune.
- `skill`: the root, and a model may answer `READ references/<file>` instead of files, at most 3 times. The tool sends the file and asks again.

**App tasks use a library the way a real project does.** They link `examples/hosted-app`'s kit, and their prompt holds the
declarations of the modules the task needs, from `describeModule`. It is the same text in every setup, so what is
measured is the language, not the kit. Its hash goes in the report.

**Models:**
- `deepseek/deepseek-v4.1-flash-1214`, listed today at $0.034 in and $0.46 out per million tokens. My
  estimate is about $0.05 for one setup over all 14 tasks, so about $0.60 for all four setups at 3 samples. The dated id keeps runs comparable. It is asked
  without reasoning, which even at low effort often passed the reply limit and answered nothing. So it is the weaker
  writer of the two, at about $0.001 an attempt.
- Claude through `claude -p --safe-mode --tools "" --no-session-persistence --system-prompt …
  --output-format json`, with no settings either. Beyond ours the CLI sends some 500
  tokens no flag drops: its own first line, a note on time estimates, the account's e-mail address, the machine and the date.

**Spending cap:** each response's reported cost is added to a ledger. A request starts only if the
ledger, plus that request's worst case (prompt tokens and the output limit), stays under $2.

**A kept attempt is named by the texts it came from,** so a run taken up again asks for what is missing or changed.

**Report, per model and setup:** first-try pass rate, final pass rate, repairs, tokens, cost, and the
error codes met, by count. That last list drives the skill's edits, so it and
the failures leave out the held-out tasks. Each report records the hashes of the skill
and the tasks, the model id and the sample count: 1 while tuning, 3 for a result we quote.

### Tasks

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

**An app is tested as people use it.** Its process runs in the test, on a fake platform written in Istalang
(`packages/app/hidden/`) that mocks the kit's externs and time and answers its tables from memory. The kit
runs the views as it always does; the test reads what each shows, fills an input by its label and presses a button by
its label. So an answer may name and lay out its views as it likes. A host's constant can't be mocked, so the
grading process is the host of the one the kit reads, the time zone, and a task's table is a plain constant.

`write the tests` has `mutants.json`, its module broken in one way each, in place of hidden tests. A mistake
is kept as an edit of the right file, never a copy.

## Skill (`skills/istalang/`)

```
SKILL.md                    everything for daily work, at most 6,000 tokens
references/apps.md          a durable process and its views, reactive state, context parameters, roles
references/types.md         generics, traits, conditions, computed types, unions
references/durability.md    segments, disposal, select, slots, inboxes, live code, hosts
references/std.md           std modules, each with its functions' heads (generated by `describeModule`)
references/testing.md       suites, mocks, fake time
references/packages.md      manifests, links, the CLI
```

**The root's order:**
1. What the language is, in two lines, and the check, format and test commands.
2. "Like X, but Y" lines, one per construct, each with the smallest example that shows it.
3. One complete small app, written for the skill, commented where it would surprise.
4. What you would wrongly assume: the mistakes the benchmark saw most, each as wrong and right.
5. How to learn a library you're given: read its declarations before calling it.
6. Which reference to open, and when.

**A line stays only if it earns its tokens:** it prevents a mistake seen in the benchmark, or teaches a
form marked "root" in the inventory. The npm package ships `skills/`, and the site serves the root at `/skill.md`.

## Website (`website/`)

A private workspace package: Astro with Starlight, built to static files for Cloudflare at `istalang.com`.
It imports the toolchain only as `istalang`.

**Code blocks.** Starlight draws code through Expressive Code, whose plugins may annotate ranges of a line. Ours gives
`ista` blocks the compiler's spans, keeping its frames, titles and copy button. P4's first step proves
this. If it can't work, a rehype step draws `ista` blocks itself. An `error` block shows the diagnostics
the compiler gives for it.

*Rejected: the VS Code grammar in Starlight's own highlighter.* It is incomplete (human, 2026-12-22), and it guesses from
patterns what the compiler knows.

**The sidebar comes from the folders,** and the site's own config holds the page list and its order, which
the build checks. P4 writes it from `outline.md`, which is history once the task ends.

**Look:** the design's dark palette, type and spacing as CSS variables over Starlight's. The icon
and wordmark are Istalang's own. Nothing refers to Wise Ventures.

### Landing

It keeps the design's sections and interactions; each claim and program is rewritten against today's language.

- Hero: durable workflows as ordinary code, the tangle of services beside one function, `npm i -D istalang`.
- Why Istalang: the reasons below, one line each, linking to `start/why-istalang`.
- How it works: the snapshot animation on a real program.
- The language: a few ideas with a "coming from" switch.
- Capabilities: `select`, cleanup with `hold`, and errors at compile time, with real compiler output.
- Where it fits: approvals first, as an app with its screens, then payments, agents and rollouts.
- Testing: five days in a test, on a fake clock.
- Docs and the skill for agents.

**Left out:** the design's Playground page and its links. Nobody has shown the compiler running in a browser.

### Why Istalang

One argument, told at three lengths: a line each on the landing page, a short list in the README, and in full on
`start/why-istalang` (human, 2026-12-22). `start/what-is-istalang` links to it and doesn't repeat it. Each reason names the pain
in a general-purpose language, shows the answer in code, and states its limit.

1. **Waiting is part of the program.** A function waits days for a person or a timer, in the middle of a loop or a `match`, and
   carries on after a restart or a crash. No state table, queue or cron. It resumes from a saved snapshot and doesn't replay its history, so there
   is no rule against reading the clock or a random number. *Limit:* an outside call can run again after a crash. Called directly by durable code, an extern gets an effect key that makes a repeat recognizable;
   a delegated job's calls get none, so its safe form passes an id of its own.
2. **The app and its workflow are one program.** Screens, state and the long process share types and functions, so a view shows what
   the process really waits for, and an app isn't confined to the forms a BPM suite offers. *Limit:* the host draws the screen.
3. **Code reaches only what you give it.** The language has no files, network or environment variables: every
   outside call is an `extern` the host chose to supply. The host can also bound each step's work (fuel) and the size of what
   it saves, so generated or customer-written code can't stall it. *Limit:* it's a boundary of the language, not an operating-system sandbox; budgets
   are off until the host sets them, and memory within a step is the host's to limit.
4. **Mistakes show before anything runs.** Static types, exhaustive `match`, errors as values, and marks that keep in-memory
   data out of saved state. For a coding agent that is a fast loop: write, `ista check`, fix. *Limit:* a type can't tell that a rule is the wrong rule.
5. **Weeks are tested in milliseconds.** A fake clock, replaced externs and a crash at every `await`, in ordinary tests.
6. **What waits is cleaned up.** A timer, request or message that loses a race is withdrawn when its block ends, with nothing to remember.
7. **Deploys don't break running work.** An instance finishes on the version it started with; a panic freezes it at its last
   commit, to be inspected, retried or ended.
8. **It lives in your stack.** One npm package that compiles to JavaScript, runs in Node or a browser and keeps
   instances in a store you choose. A waiting instance costs only its snapshot.

**When not to use it** is on the same page: heavy computation, a service that never waits, a need for a large library ecosystem inside the program, or
a team that can't take on a young language. The writer checks each reason against the spec, and cuts or narrows one that doesn't hold.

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

The VS Code extension installs only from a folder of this repository today. The editors page teaches `ista lsp`, which works in
any editor, and names the extension once the human has published it.

## Wiring

A folder outside `src`, `test`, `scripts` and `examples` is checked by nothing until it is listed. P4 lists `website/` in
the root's workspaces, `vitest.config.ts`, the `typecheck`, `lint` and `cohesion` scripts, `knip.jsonc`, `.dependency-cruiser.mjs` and `tsm.json`.
**The rewrite tool** (`scripts/rewrite`) updates our Istalang sources after a language change, so it must find every new one: P1 adds the
documents' second list and the setup files, P2 the benchmark's packages, P4 `website/programs/`.

P1 lists `src/documentation` in `dependency-layers.mjs`, `tsdown.config.ts` and the package's exports.

**Shared while phases run in parallel:** `package.json` and its lock. P2 adds a tokenizer, P4 its workspace; the later merge rebases.
