---
description: raw output of the research scout for proposal 6 rules 1, 10, 11 — `is not` and narrowing, variant facts, `?` on optionals — read before implementing those rules; probed on main at 4d93595d, verify against current code
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
tags: [proposal-6, research, familiar-forms, raw]
---

# Research scout: rules 1, 10, 11: `is not` and narrowing, variant facts, `?` on optionals

Unedited output of a research agent run while planning (model: opus). Its brief follows,
then its report. Rules 1 and 10 are now proposal 19's (`../research.md` is their digest), and Rule 11
stays proposal 6's (`../../familiar-forms/research.md`). Where they disagree, the proposals win.

## Brief

Goal: estimate the implementation work for Rules 1 (`is not` and narrowing after a test), 10 (variant facts) and 11 (`?` on optionals) of `docs/proposals/6-familiar-forms.md` in the Istalang toolchain repo (/Users/arash/Projects/istalang). Read those rules, their implementation notes (1, 2), their behaviour-table rows, spec-change lines and decisions. The spec is `docs/spec/` (NOT yet edited for the proposal). Orientation: `src/compiler/AGENTS.md`, `docs/arch/architecture.md` (outline with `rg -n '^#+ '` first; read checker sections), `docs/reuse/types-and-fitting.md` (outline first). Open findings: `docs/review/proposal-issues-2026-11-19.md` (X1: proposal 12 §7 defines a second, conflicting "where a test holds" region — read `docs/proposals/12-variadic-tuples.md` §7), `docs/review/spec-review-2026-11-19.md` (Rule 1: narrowing through `not`, `or` early exits; P12 `t.0`).

Note: the implementation note paths `checker/rules/flow/forward.ts` and `checker/rules/annotations.ts` are stale; find the current homes.

For EACH rule return evidence, not prose:
1. Current state: where `is` bindings' regions are decided today (binder `module/flow.ts`? checker flow?), how a name's type is looked up in a body, how pattern member selection (`constructs/patterns/walk/members.ts`) and remaining members (`exhaustiveness/remaining.ts`) work, how `?` on `Result` is checked and lowered, how a variant's fields are read in `match`. Paths + symbols.
2. The design gap: is there any existing per-region type environment / flow-sensitive typing in the checker, or must one be built? How do bodies get checked (single pass? memoized expression types keyed by node?) — narrowing means one name has different types at different nodes; say what in the checker's state model allows or blocks that (cache keys, "derive never mirror", `CheckedBody`). How do LSP hover/inlay hints read a name's type (`checker/lookup/`)?
3. Touch points: every file that must change, incl. parser for `is not`, lowering, LSP, spec, tests.
4. Size: rough new+changed LOC, tag S/M/L/XL (<100/<400/<1200/>1200) and what dominates.
5. Dependencies: shared units between 1, 10, 11 and with Rule 15 (pattern over constant), Rule 20 (const literal types — narrowing literal types?), and proposal 12 §7. Which should be built first.
6. Risks: anything making the text wrong or unimplementable, with evidence. Probe current behaviour with `node dist/cli/main.js check <file>` on files you write under /private/tmp/claude-501/scratch-p6c/.

Read-only on the repo. Use `tsm` (ts-refactor skill) for TS queries, `rg` otherwise. Report under 900 words.

## Report

I've estimated all three rules. My recommendation is to build Rule 11 (`?` on optionals) any time, then Rule 1 (narrowing), then Rule 10 (variant facts). Proposal 12 §7 should reuse Rule 1's fact store when it lands. Two of the proposal's implementation notes are wrong (details under Risks).

## 1. Current state
- **`is` binding regions** are decided by the binder alone: `binder/module/flow.ts` (`bindCondition`, `underCondition`). `and` passes bindings on, `or` hides them, and nothing survives an early exit.
- **The checker has no narrowing at all.** `checkIs` (`constructs/expressions/control/match.ts`) declares the binders and returns `Bool`. `decided-conditions.ts` says outright "Nothing narrows".
- **A name's type** comes from `entityValueType` → `variableType` in `access/names.ts`, which calls `context.variables.typeOf(entity)`. That type is per entity, not per use.
- **What a pattern selects:** `memberTaken` and `leftOf` in `walk/members.ts` give a binder its type, recorded as `ValuePart.narrowedFrom`. `remainingType` (`exhaustiveness/remaining.ts`) narrows only union members; for an enum or any non-union subject it returns the subject unchanged.
- **`?`** is checked in `control/propagate.ts` (Result only, error 5403) with `ReturnScope.propagate` / `checkPropagation` in `closures/returns.ts`. It is turned into control flow by `propagate()` in `rules/flow/build/control.ts`.
- **A variant's fields** are reachable only through pattern parts (a `variantField` step, read in `lowering/flow/parts.ts`). `FieldRead` (`surface/checked-field.ts`) has no variant kind, so `r.by` fails with 5013.
- **Probes** (scratch files in `/private/tmp/claude-501/scratch-p6c/`) match every "Today" cell of the behaviour table: 2001 on `is not`, 5016 on `x != none` and `x is Int`, 5013 on `r.by`, 5403 on `xs.at(0)?`.

## 2. The design gap
- **Nothing per-region exists; it must be built.**
  - Checking is a single syntax-directed pass with bidirectional types.
  - Types are recorded per node and per field-loop pass (`#record` in `body-checker.ts`). One name having different types at different nodes is therefore fine for `CheckedBody`.
  - What's missing is a store of facts by region, consulted by `variableType` and by field paths in `member-access.ts`.
- **The proposal's "flow rules" can't decide regions.** The flow IR (`rules/flow/build/`, `solve.ts`) is built from a `CheckedBody` after checking; `named()` reads `builder.body.typeOf(read)`. Regions must be derived from the syntax tree inside the checker.
- **A push/pop stack of facts would break.**
  - An `if` with an `else` opens a constraint scope (`scope-protocol.ts`).
  - Lambdas in branch tails are postponed and checked at `scopes.whenSolved(check)` (`postponed.ts:243`), after the branch has finished.
  - Robust option: derive facts at a read by walking its ancestors (if/elif/else, while, the sides of `and`/`or`, earlier leaving `if`s in the block), from test results recorded on each `Is` node. That follows "derive, never mirror".
- **One condition walk for both.** `decidedValue` already composes `not`/`and`/`or`; the facts walk should share that shape rather than duplicate it.
- **Tools:**
  - Hover is free: `lookup/denotations/named.ts` reads `body.typeOf(site.name)`.
  - Inlay hints only cover declarations (`inlay-hints.ts`), so they don't change.
  - Member completion in `lookup/members.ts` is type-based, so Rule 10 needs a variant fact recorded per receiver node.

## 3. Touch points
- **Rule 1:**
  - `syntax/expressions/index.ts` (`Is` gains `negated`)
  - `isParselet` in `parser/.../operators.ts`
  - `formatter/expressions/index.ts` and `clarifying-parentheses.ts`
  - `binder/module/flow.ts`
  - `checkIs`; `decided-conditions.ts`; a new narrowing unit beside it in `BodyContext`
  - `access/names.ts`, `member-access.ts`
  - `surface/checked-body.ts`, `wiring/body/facts/instantiation.ts`
  - flow build `expressions.ts` (`named`: emit a `read` with a `member` step) and `isFlow`
  - diagnostics; spec §10.3 `03-precedence.md`, §11.1 `01-conditionals-and-loops.md`, §11.3 `03-patterns.md`, §21, cheat sheet
- **Rule 10:**
  - `FieldRead` gains `variantField`; its consumers `rules/flow/build/places.ts` (refuse writes) and `instantiation.ts`
  - `member-access.ts`, `remaining.ts` (enum variants left), `lookup/members.ts`, spec §5.3
- **Rule 11:** `propagate.ts`, `returns.ts` (`Propagation` gains a kind), `control.ts` `propagate` (reusing `presentOr` and `presentType`), three diagnostics, spec §12.

## 4. Size

| Rule | Size | New + changed LOC | What dominates |
| --- | --- | --- | --- |
| 1 | L | ~1000–1200 (~550 code, ~450 tests, ~50 spec) | deriving regions, the narrowed-read record plus its instantiation, the property test "narrowing agrees with `match`" |
| 10 | M | ~400 (once Rule 1 exists) | the `FieldRead` kind and enum-variant remaining |
| 11 | M (small) | ~230 | tests and diagnostics |

## 5. Dependencies
- Rule 10 needs Rule 1's fact store and regions.
- Rule 11 is independent; it shares only `presentType` (`types/unions/unions.ts`) with `x != none` narrowing.
- **One shared unit:** facts derived from the pattern walk's `tests` by path. Member tests serve Rule 1, variant tests Rule 10, and shape facts proposal 12 §7. Per X1, Rule 1 owns that unit and P12 §7 reuses it.
- **Rule 15** is binder-only and independent, but `x is not limit` would raise two errors (Rule 15 and "`is not` binds nothing"); pick one.
- **Rule 20:** nothing shared. Narrowing to literal members, as with Rule 20's literal-typed consts, makes more conditions decided, so more branches go unchecked.

## 6. Risks
- **Implementation note 2's "Lowering needs nothing" is wrong.**
  - An optional is a union whose value is an enum variant (`lowering/values/members/holdings.ts`; `insideOptional` calls `outOfUnion`).
  - A name read is a `copy` that aliases the variable's register (`copied` in `lowering/flow/operations.ts`).
  - So a narrowed read needs a `member` step (`readAlong`), as pattern binders already get. `lowering/` itself is unchanged; the flow builder is not.
- **Note 2's "`rules/flow/forward.ts`" is stale and misleading.** The forward rules are now in `rules/flow/solve.ts`, and they run only after checking.
- **Narrowing breaks code that compiles today**, and the "Lost" list doesn't say so. After `if x is None: return 0`, a later `x ?? 0` or `x?.f` becomes error 5406: `c.ista` shows `'??' works on an optional, but this is Int`. A later `case None` gets warning 5422, and `x is None` becomes decided.
- **The region rules disagree with each other:**
  - The binder also reaches comprehension filters and case guards, which Rule 1's list omits.
  - Rule 10 narrows `case` on a subject `x`, but Rule 1 lists no `match` regions.
  - `not` and `or` early exits are unspecified (spec review).
  - The X1 conflict over early exits with P12 §7 is still open.
- **Rule 10 on a failed test** (`d is not Approved` → `d.by`) needs variant-level remaining, which `remaining.ts` doesn't compute.
- **Tuple paths:** whether `t.0` counts as a stored-field path is still open (P12 `t.0` vs Rule 1).
- **Context constants** are accessor calls (`contextConstantRead`), so the "what narrows" check must exclude them even though they read like a `const`.
