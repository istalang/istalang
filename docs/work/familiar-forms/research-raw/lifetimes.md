---
description: raw output of the research scout for proposal 6 rules 12, 18, 24 — deferred calls and blocks, explicit lifetimes, `op_call` — read before implementing those rules; probed on main at 4d93595d, verify against current code
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
tags: [proposal-6, research, familiar-forms, raw]
---

# Research scout: rules 12, 18, 24: deferred calls and blocks, explicit lifetimes, `op_call`

Unedited output of a research agent run while planning (model: opus). Its brief follows,
then its report. The digest is `../research.md`; Rule 12 is now proposal 20's
(`../../trailing-lambdas/research.md`). Where they disagree, the proposals win.

## Brief

Goal: estimate the implementation work for Rules 12 (deferred calls: `g expr` with any expression, every nested call deferred, block form `g { … }`, captured as a lambda, no `return` inside, `spawn`/`delegate`/`rt.call`/`runtime.run` following, `defer` replaced by `onExit`), 18 (explicit lifetimes: must-use at any depth, `_ = e` discards and errors on a disposable, `holder()`/`onExit`/`start` as std code, `drop` on variables only, removal of `hold let`/`hold const`/`hold(name)`/`hold _`/block labels/`defer`/`drop e`) and 24 (a struct value called as a function calls `op_call`; `Holder.it` renamed `op_call`) of `docs/proposals/6-familiar-forms.md` in the Istalang toolchain repo (/Users/arash/Projects/istalang). Read those rules, implementation note 6, their behaviour-table rows, spec-change lines and decisions (13, 20, 21, 30, 31, 36, 38, 39). The spec is `docs/spec/` (NOT yet edited). Orientation: `src/compiler/AGENTS.md`, `docs/arch/architecture.md` (outline with `rg -n '^#+ '` first), `docs/reuse/lowering-and-ir.md`, `docs/reuse/runtime-and-persistence.md` (outline first). Std today: `src/stdlib/lifetimes/` (Holder, its tests), `test/corpus/holders/`. Open findings: `docs/review/spec-review-2026-11-19.md` (Rule 12 `if ready { … }` parse trap, Rule 18 `holder<"ista">` error messages, Holder vs §9.1, Rule 24 field calls).

For EACH rule return evidence, not prose:
1. Current state: how deferred calls are parsed/checked/lowered today (error 5640 "a call is expected", how arguments are evaluated eagerly), how lambdas capture (`let` shared cells), how `hold` modifiers, `hold(name)`, block labels, `defer`, `drop` work through parser/binder/checker/lowering/runtime, must-use check (`rules/disposal/must-use.ts`, `types/properties/held.ts`), how a call on a non-function value is rejected today. Paths + symbols.
2. Touch points: every file that must change; count repo usages of each removed form in `.ista` files (std, tests, corpus, examples, spec) — `hold let`, `hold const`, `hold _`, `hold(`, `defer `, `drop `, `_ = ` on disposables, labels used by hold.
3. Machinery to reuse (lambda capture, closure lowering, Deferred disposable) so no second mechanism is built; duplication/missing seams passed.
4. Size: rough new+changed LOC, tag S/M/L/XL (<100/<400/<1200/>1200) and what dominates — separately for 12, 18-additions, 18-removals, 24. Also: how much code is DELETED by the removals.
5. Dependencies and ordering among 12, 18, 24 (e.g. `hold onExit { … }` needs 12's block form + 24's op_call; removals need replacements first to keep the corpus green), and with Rule 19 (`op_` names) and Rule 17.
6. Risks: anything making the text wrong or unimplementable, with evidence (e.g. `{` after a camelCase name vs `if ready {` and missing commas; durable persistence of captured lets in deferred functions passed to `runtime.delegate`; async block kinds). Probe current behaviour with `node dist/cli/main.js check <file>` on files under /private/tmp/claude-501/scratch-p6f/.

Read-only on the repo. Use `tsm` (ts-refactor skill) for TS queries, `rg` otherwise. Report under 1000 words.

## Report

I estimate about 1,000–1,150 changed source lines plus about 900 test lines across the three rules, with about 1,500 lines deleted (≈680 source). The biggest single job is not compiler code: it is rewriting about 500–550 lines of existing `.ista` code (std, tests, corpus, spec, examples) that use the removed forms. Probes were run against `dist` built at 18:38 today; scratch files are in `/private/tmp/claude-501/scratch-p6f/`.

## 1. How it works today

**Deferred calls (Rule 12)**
- **Parsing:** `src/compiler/parser/grammar/expressions/deferred-calls.ts` (`deferredCallParselet`, `startsDeferredCall`). A deferred call only starts when an identifier follows the taker on its line. It already parses at prefix `await`'s level.
- **Checking:** `src/compiler/checker/desugaring/deferred-calls.ts` (271 lines). It rewrites `g f(args)` into a `Call` whose `given` is a lambda over constants. `hoisted`, `argumentHoisted`, `computesNothing` and `constant` compute the arguments now. Error 5640 (`deferredNeedsCall`) is reported when what follows isn't a call.
- **Lowering:** nothing specific. Lowering only ever sees the rewritten call plus lambda.
- **Lambda captures:** `constructs/closures/functions.ts` already puts a captured `let` in a shared cell. Probed: assigning a captured `let` inside a lambda compiles, and a durable `retry` closure mutating a `let` runs correctly (`q6.ista` gives 303).

**Holding today (Rule 18)**
- `VariableDeclaration.hold` and the `Hold` node, `LabelledBlock` and `Drop` live in `src/compiler/syntax/statements/index.ts`.
- `hold(name)` is resolved in `checker/constructs/statements/loops.ts` (`checkHoldScope`, `checkLabelledBlock`), with records in `body-context.ts` and `LabelResolution.heldUntil` / `isHoldScope` in `surface/checked-body.ts`.
- The flow IR has a `keep` op (`surface/flow-ir.ts`, `rules/flow/build/scopes.ts`). `_` is a `keep` too (`parts.ts`, `bind`/`keep`).
- Lowering keeps held values in `lowering/flow/hold-lists.ts` (`HoldLists`), `operations.ts` (`keep`), `writer.ts` and `flow-end.ts`.
- The runtime and Definition have nothing hold-specific.

**Other pieces**
- **Must-use:** `rules/disposal/must-use.ts` (`mustUseAs`, which reads `heldType`) already checks at any depth. `drop e` is `checkDrop` / `droppedName`.
- **`defer`:** already a std function, `defer` returning `Deferred&lt;M&gt;` (`prelude.ista` around line 763).
- **`Holder`:** exists in `src/stdlib/lifetimes/lifetimes.ista`, with its method named `it`. Review row 68 calls it `invoke`; that row is stale.
- **Calling a struct value:** `constructs/closures/value-calls.ts`, `checkValueCall`, gives 5506. Probed: `b(2)` gives 5506, and `fn op_call` gives 4013 (camelCase rule).

## 2. What must change, and how much code uses the removed forms

Lines in `.ista` files (std / test / examples), then code embedded in TS tests, then spec and guide:

| Form | std | test | examples | TS tests | spec |
|---|---|---|---|---|---|
| `hold let/const/_/(name)` | 21 | 36 | 37 | 72 | 19 |
| `hold(name)` alone | 8 in total | | | | |
| `_ =` (excluding `hold _`) | ~12 | ~152 | ~22 | ~100 | ~7 |
| `drop &lt;expression&gt;` (non-variable) | ~40 in total, out of 103 `drop` lines | | | | |
| `defer` | 7 | 34 | 0 | 19 | 10 |
| block labels | `test/corpus/holders/hold-scopes.ista`, `invalid-labels.ista` | | | | |
| `hold.it` | 7 | 5 | | | |

- Most `_ =` lines hold disposables: `mock` 48+25, `defer` 33, `s.put` 14, `sleeper` 11.
- About 40 TS test files touch these forms. Spec fences are run as tests (`test/corpus/spec-examples.ts`), so spec edits are gated too.
- `spawn` is used as a deferred call 73 times in `.ista` and 49 in TS. Any of these passing a `let` now fails, for example `test/corpus/concurrency/spawn-isolation.ista` (`let cart` then `spawn grow(cart)`).

## 3. What to reuse (no second mechanism)

- **Rule 12:** the core stays `Call.given` plus a lambda (binding's `isDeferred`). Lambda capture and cells, lambda kind inference (`lambdaAccepts`), `ReturnScope` in `returns.ts` (which already refuses `return`/`?` in bodies that aren't functions), and the `wording` table for the missing-comma message are all reusable.
- **Rule 24:** record a `ResolvedCall` with `receiver` set to the callee. `callFlow`/`prepared` in `rules/flow/build/calls.ts` already pass a receiver first, so flow and lowering need nothing.
- **Rule 18:** `_ =` should reuse `mustUseAs`, split into a "holds a disposable" predicate. Don't add a second check. `onExit` is `defer` renamed.
- **Gaps that need new code:**
  - A deferred lambda doesn't become async when its body awaits. Probed: `takes(fn(): await a())` gives 5022; `async fn():` works.
  - Rule 12 says a deferred call "is a lambda" yet keeps `&amp;` an error, while `run(fn(): bump(&amp;x))` compiles today. That is a double standard; dropping the restriction also deletes 5643.

## 4. Size

| Part | Source new/changed | Tests | Tag | Dominated by |
|---|---|---|---|---|
| 12 | ~300 (parser starts, block form, `if x {` message ~130; desugar rewritten 271→~90; return/`?`/async/sendable wording ~60; formatter and editor ~30) | ~450 rewritten (`deferred-calls.test.ts` 324, `deferred-call-cores.test.ts` 135, parser tests 87, corpus 124) | M source, L with tests | rewriting tests |
| 18 additions | ~150 (`_ =` error, `drop` on variables only, `holder&lt;"ista"&gt;` message, `start`/`onExit` std) | ~150 | M | must-use split |
| 18 removals | ~500 deleted from parser, syntax, binder, checker labels, flow `keep`, `HoldLists`, diagnostics 5707/5708/5710, formatter, editor, VS Code grammar | ~400 TS deleted | M deletion | — |
| 18 migration | ~500–550 lines across ~150 files (each `hold` needs a `holder()` at the right scope, `&lt;"ista"&gt;` in ista code) | | L | judgment per site |
| 24 | ~180 (struct callee → `op_call` with receiver, field-held struct and its ambiguity, naming, hover) | ~170 | M | resolution and tests |

Total deleted: about 680 source lines, about 450 TS test lines, and corpus files (`hold-scopes.ista`, `invalid-labels.ista`, `defer.ista`, `invalid-defer.ista`, ~134 lines), so roughly 1,500.

## 5. Ordering

1. **Rule 19's naming exception first.** Rule 24 needs `op_call` to be a legal name (4013 today).
2. **Rule 12.** It stands alone, but its migration has to put `const` copies before `spawn`/`delegate` calls that pass a `let`.
3. **Rule 18 removals can come before 24.** `const hold = holder()` with `hold.it e` works today, and eager or lazy arguments give the same result since the holder calls at once. 24 then becomes a mechanical `hold.it ` → `hold ` rename.
4. **What needs 12 or 24 first:**
   - `hold onExit { … }` needs 12's block form and 24.
   - `hold start { await … }` needs 12's async-from-`await`.
   - The `_ =` error must land after the `_ =` migration.
5. **Rule 17 is not blocking.** But `Holder.kept` and `Deferred.run` should become `_` fields once 17 lands, so user code can't touch them.

## 6. Risks (probed)

- **The `{` parse trap.** `if ready { … }`, `while running {`, `for x in xs {`, `if check(x) {` and missing commas (`[a b]`) all become deferred blocks; today `if ready {` is 5012. A header message is needed.
- **"Any expression" isn't literally true.** `later (x)` is a call (5001), `later -x` is subtraction (5016), `later [x]` is an index (5016). `later 1`, `later "s"` and `later match` are parse errors today. A `not` start clashes with `not in`. The spec has to name which tokens can start the expression.
- **`g:` plus an indented block.** Today it is a `LabelledBlock` (`retry:` warns 5711). Rule 12 says it "stays a label", but Rule 18 removes block labels, and §11.1 puts loop labels on the loop's line (review row 73). The proposal leaves it with no meaning.
  - **Possible simplification:** make `g:` plus an indented block the deferred block form. That drops the camelCase-`{` rule and the `if ready {` trap.
- **`spawn` with a `let` gives a poor message.** You get 5001 "Expected sendable ista async fn() -&gt; Never, found inert …", with no "put it in a `const` first" hint; it needs rewording. Durable persistence is not at risk: sendability refuses cells for `spawn`, `delegate`, `call` and `run`, and durable `retry` with a cell runs.
- **`onExit` with a non-`Unit` expression is refused.** Probed: `defer f()` with `f() -&gt; Int` gives 5001 "Expected Unit". This contradicts "computes `e`", and a `Result` returned by cleanup would be silently discarded.
- **`holder()` in ista code** gives 5616 and 5607 with no hint toward `holder&lt;"ista"&gt;()`.
- **"`_` never holds, wherever it stands as a target"** is unclear for `fn(_)`, `for _ in futures` and `case _`.
- **Every `let` a deferred call reads becomes a cell.** That changes frame layout in durable functions; it is not a correctness problem.
