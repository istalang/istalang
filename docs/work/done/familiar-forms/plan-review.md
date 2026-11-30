---
description: the independent plan review of proposal 6 (familiar forms), finding by finding — what it found, an example, what was decided, and the one choice still open; read before approving or changing the plan
owner: tech-lead
status: archived
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-23
tags: [plan, review, proposal-6, familiar-forms]
---

# Familiar forms — plan review

Historical review of the 2026-11-20 plan. Use the [post-P21 revalidation](revalidation.md) and [current batch plan](plan.md) for implementation.

An independent reviewer read the plan, the decisions, the research and the code. It asked for
changes, with 12 findings. Each one below says what it found and what was decided. Its full text is
in `research-raw/plan-review.md`.

Since the review, the human moved narrowing into proposal 19 and deferred calls, trailing lambdas
and named tuples into proposal 20. The review's findings on them went with them, into
`../narrowing/decisions.md` and `../trailing-lambdas/decisions.md`: the rule for named tuples'
identity, the migration of deferred calls, and the correctness notes on deferred calls. What
follows is proposal 6's.

**Since then:** a second review, with its findings and actions in `second-review.md`.

## 1. The proposal and the decisions disagreed

**Found.** The proposal still said what the answers had changed: for example, that `xs[-1]`
panics and that only `\/` is a slash inside a regex. The plan's only acceptance test was "the
proposal's behaviour table", which had no row for any decision. Each developer would have had to
reconcile three documents their own way.

**Done.** Each decision went into its rule with a row in the behaviour table, and the research's
corrections to the proposal's text were applied. The proposal is the one contract;
`decisions.md` is archived as history.

## 2. Many decisions were in no batch

**Found.** About twenty decisions weren't given to any batch, and the sizes didn't count them. For
example, fractional literal types (`const p = 12.50` keeping its digits) need a new kind of literal
type, and they weren't sized.

**Approved.** Every decision has a batch:

| Batch | Decisions it takes on |
|---|---|
| Quick wins, standard library | a negative range bound counts from the end; `xs[-1]` is the last item |
| Quick wins, compiler | `x?` on a non-optional is the error `??` gives; `slice` warns "write `xs[a..b]`"; `Map.set`'s warning gets its corrected reason |
| Lifetimes | where `_` refuses a disposable; `onExit` keeps refusing a non-`Unit` value |
| Fields | JSON treats any union with `None` as optional |
| Literal types | `x == 1` compares with `1.0`; `price + 1.5` takes `1.5` as a `Decimal`; fractional literal types; a constant deciding a test keeps its warning; a `const`'s literal type widens only without an annotation |
| Home modules and literals | `/` in brackets follows `-`'s rule; `/` inside a regex's `[…]`; a body that is only `"""…"""` is a docstring; `export X from` doesn't bind `X` locally; a regex literal loads `regex` |
| Aliases | `any`/`all` and `some`/`every` on both arrays and futures; `WeakMap.includes`; when an alias matches its target exactly |

The new sizes are in `plan.md`.

## 3. The name-mismatch warning was shown as open

**Done.** The answer (warn) is recorded. That question moved to proposal 20 with named tuples.

## 4. Moved: named tuples' identity

Proposal 20's: `../trailing-lambdas/decisions.md`, "Named tuples need a rule for type identity".

## 5. More could run at once

**Found.**

- **The `op_` rename touches every std module and many tests**, about 390 places. Every other
  batch edits the same std files and would rebase over all of it. Landing it alone first avoids
  that. It is mechanical, so it needs a reviewer but no tester.
- **Most of lifetimes didn't need what it waited for.** Removing `hold let`, `hold(name)` and block
  labels, and migrating about 500 lines of `.ista`, works on today's `hold.it e`. The reviewer
  suggested starting that migration early, with `op_call` (which turns `hold.it e` into `hold e`)
  after it, at the cost of rewriting `hold.it e` sites twice.
  The human asked: isn't this order better? `op-renames -> op_call impl -> hold(...) refactors`.
  **Answer: yes, adopted.** `op_call` needs only the rename and is small, so the migration then
  writes `hold e` once, and nothing is rewritten twice. The block forms, `hold onExit { … }` and
  `start { await … }`, come with proposal 20 and need no code here.
- **Fields and home modules wait for nothing.** Fields depends on no other batch, and home modules
  needs only the compiler quick wins' escapes.
- **"Literal types needs narrowing" was no dependency.** The plan's reason was "they edit the same
  name reads", which is a shared file, not an order; narrowing is now proposal 19. What links them is
  the "always true" warning both trigger, which reads the same: whichever lands second matches the
  other.

**How many batches run at once. Answered: no fixed number.** Batches run together only where
research shows them genuinely separate; that research is still to be done.

## 6. The quick wins' two halves overlapped

**Found.** The plan said both "two developers" and "one developer per batch". The halves weren't
cleanly separated either: "`none` prints as `None`" (standard library half) changes a checker error
about templates, and `slice`'s warning (standard library half) needs `@Warn` (compiler half).

**Approved.** Two developers, each with its own reviewer and tester, each merging itself. The two
crossing items moved to the compiler half, so neither half needs the other:

- Standard library: slices clamp and count from the end, `xs[-1]`, rounding, open ranges.
- Compiler: `?` on optionals (on a non-optional, the `??` error), enum constants, a pattern over a
  constant, escapes, `@Warn` with `unique`, `Map.set` and `slice`, `none` printing as `None`.

## 7. No closing step

**Found.** Each batch merges itself, and nothing checks the feature as a whole. Some things belong
to no single batch: the cheat sheet, edited by several, and the points where two batches meet.

**Approved.** A last step of the tech-lead's own:

- a review of the whole feature against `main`;
- every behaviour-table row run on `main`;
- the proposal marked implemented;
- the tracker updated.

Where two batches running at once meet, the one landing second owns the meeting point: making
`Holder.kept` and `Deferred.run` `_` fields goes to whichever of lifetimes and fields lands second.
Where proposal 6 meets proposals 19 and 20, the same rule holds, and their documents say so: the
"always true" message (literal types and narrowing), and `?` refused inside a deferred call
counting an optional's `?` (compiler quick wins and proposal 20).

## 8. Architecture changes nobody planned

**Found.** Four batches change the architecture, and the plan didn't say so.

- **Regex literals are checked at compile time** (home modules and literals), as the proposal
  promises: `/a(/` is a compile error. The regex engine, re2js, is used only by `stdlib/regex`, and
  the layer rules (`.dependency-cruiser.mjs`) let the checker import only `foundation`, syntax,
  program and binder.
- **The scanner stops being context-free.** Today every token is decided by its characters alone.
  `/` would be decided by the token before it: after a value (`x /`, `) /`, `2 /`) it divides, and
  elsewhere (`(/`, `, /`, `= /`) it starts a regex, as in JavaScript. This changes the scanner's
  stated design, and the VS Code grammar, which sees no previous token, can only approximate it.
- **`String`, `Int` and `Float` stop being built-in names** and become declarations in `strings` and
  `math`, which the prelude re-exports.
- **JSON defaults change the compiled program format** (fields). When a struct literal leaves a
  field out, the compiler knows that at compile time: the program passes "omitted" for it, and the
  struct's entry computes the default. A JSON decoder only learns at run time which keys are
  missing. So the compiled program format (`definition/`, which is persisted and versioned) needs a
  way to say "maybe missing, decided at run time".
- **The formatter needs renames** (aliases). `ista fmt` rewriting `xs.any(f)` to `xs.some(f)` must
  know that this `any` is the alias, which takes the checker. The formatter may not import the
  checker. So the CLI and the language server run the checker and give the formatter the renames as
  plain data.

**Approved.** Each of those batches lists these as acceptance checks: `architecture.md` and
`definition.md` describe the new state, and any layer-rule change is made on purpose and stated.

**How a regex pattern is checked at compile time. Answered: passed in.** Whoever builds the
compiler (the CLI, the language server, tests) hands the checker a "check this pattern" function.
re2js keeps one home in `stdlib/regex`, and the checker stays free of the standard library.

## 9. Moved: the deferred calls' migration

Proposal 20's: `../trailing-lambdas/decisions.md`, "The migration wasn't counted".

## 10–12. Small ones

- **When a decision proves wrong mid-batch.** The developer stops and tells the tech-lead, who gets
  the human's approval, updates the proposal and tells the running batches. `plan.md` says so.
- **Doc hygiene.** `decisions.md` now states each answer and is archived.
- **Tracker.** What the plan leaves out is in `docs/work/tracker.md`: F40 (a named rest through a
  function value) and F41 (re-exporting proposal 18's internal modules).
