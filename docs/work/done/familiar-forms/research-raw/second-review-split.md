---
description: raw report of the review of the split of proposal 6 into proposals 6, 19 and 20 (2026-11-20, uncommitted tree on 0a394947) — read with ../second-review.md, which explains each finding and the action
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [review, proposal-6, proposal-19, proposal-20, raw]
---

# Review of the three-way split: raw report

REVIEW: doc split — proposal 6 → 6 (familiar forms), 19 (narrowing), 20 (trailing lambdas); working tree vs HEAD 0a394947
VERDICT: changes required (small; all doc edits)

## Nothing lost

I checked every HEAD item against the split:
- Proposal 6's 24 rules, all 59 behaviour rows, every spec-change line, implementation notes 1–7 and decisions 1–39.
- decisions.md Q1–26 and every "decided without asking" bullet.
- research.md's digest, its dependency list and its "Proposal text to fix" list.
- plan.md's batches, including batch 3's "parameters are one tuple" spec text.

Each item now sits in 6, 19 or 20, or in their work folders, and in the right one. Every moved decision has a stub in proposal 6 and a matching entry in 19 or 20. Every path cross-reference resolves. Proposal numbers 19 and 20 are free. Tracker F40 and F41 are new ids, and "next F42" is right.

Text that changed meaning on purpose (not a loss):
- Rule 16's "after the fields present" became "in declaration order". This is the raw research's correction (constants-and-fields.md, finding 1).
- `hold onExit { … }` became `hold onExit log(x)` in proposal 6. That is right, since proposal 6 now runs on today's §6.5, which already nests (`a b c(x)`).

## Findings, by severity

### MEDIUM

M1. A rule the human hasn't approved is in proposal 20's contract (B.1: no silent decision).
- Proposal 20, Rule 1, "What may start the operand", extends the `(`/`[`/`-` rule to `*`, `&`, `/`, `..`, `..=` and `not` before `in`.
- trailing-lambdas/decisions.md:130 says it is "New on 2026-11-20, not yet seen by the human". That file is `status: archived`.
- Proposal 20 has no Open questions section, and its Decisions list doesn't include this rule.
- Consequence: an implementer will treat the rule as decided, and the one note saying otherwise is in an archived file.
- Fix: add an "Open questions" item to proposal 20 until the human answers. Alternatively, get the answer and add a decision.

M2. Proposal 12 now contradicts itself (single source of truth).
- 12-variadic-tuples.md:317 was edited to say "An early exit teaches the rest of the block".
- Its Decision 7 (line 508) still says "facts end with their bindings".
- Fix: add a superseding decision to proposal 12 that cites proposal 19's decision 3.

M3. Nobody owns the one "where a test holds" region (DRY: one home).
- docs/review/proposal-issues-2026-11-19.md X1 settled on one region, computed once, that feeds both name narrowing and proposal 12's §7 facts, with "whichever lands second reuses it".
- The raw narrowing report says: "Rule 1 owns that unit and P12 §7 reuses it."
- That ownership appears nowhere in the split:
  - proposal 12's "Order" doesn't mention proposal 19;
  - proposal 19's notes and narrowing/research.md mention proposal 12 only as a text edit.
- X1 is still open and still cites "P6 Rule 1".
- Consequence: two implementations of the region, which proposal 12's own edit says must agree.
- Fix:
  - state the shared unit and its owner in proposal 19's implementation note 2 and in proposal 12's Order;
  - mark X1 resolved, pointing to proposal 19.

M4. Two proposals meet at aliases and named callback types, and neither covers it (integration).
- Proposal 6, Rule 2: an alias's signature must equal its target's in "parameter types, marks, type parameters; parameter names and defaults may differ". Its example writes the callback unnamed: `Fn<(T,), Bool, M>`.
- Proposal 20, Rules 3–5: callback parameter names live in the type's spelling, never in its identity, and the std names them (`M fn(it: T) -> Bool`).
- So an alias with `(x: T,)` or `(T,)` passes proposal 6's check against a target with `(it: T,)`.
- Then `xs.any { it > 0 }` and `xs.some { it > 0 }` see different names, or none, for the same function.
- Fix: whichever of the two lands second requires an alias's callback item names to equal its target's. One sentence in proposal 20, Rule 5, or in its notes.

M5. Proposal 19's "Lost" statement is false.
- It says: "Nothing that compiles today stops compiling."
- Under Rule 2, `let y = x` inside `if x != none:` gives `y` the type `Int`. Today it is `Int?`.
- So a later `y = none` compiles today and fails after.
- The same applies to an inferred `[x]` followed by `.push(none)`, and to an overload choice made on `x`. Those change meaning.
- Fix: list these in "Lost", as TypeScript users already know them.

### LOW

L1. Decision numbers that moved don't resolve.
- familiar-forms/decisions.md:18 says moved questions keep their numbers "so references hold".
- narrowing/decisions.md and trailing-lambdas/decisions.md dropped the numbers.
- The raw plan review they point to uses d2, d4, d5, d6, d20 and d21–26.
- Fix: keep "(was Q4)"-style tags on the moved entries.

L2. The `?` meeting point is missing from plan.md (plan-review.md finding 7).
- plan-review.md:129–131 says proposal 6's documents state both meeting points with proposals 19 and 20.
- plan.md:72–73 states only the "always true" one. It is missing "`?` refused inside a deferred call counts an optional's `?`" (compiler quick wins × proposal 20, owned by whichever lands second).

L3. Proposal 6's Rule 15 and proposal 19's Rule 1 meet at `x is not limit`.
- `x is not limit`, with `limit` a top-level const, triggers both Rule 15's error and "`is not` binds nothing".
- The raw narrowing report says "pick one". Now that the rules are in two proposals, neither owns the choice.
- Fix: pick one in proposal 19.

L4. Proposal 20's "Lost" list is incomplete. Today a deferred call's arguments run now, so `retry f(load()?)` and `retry f(await x)` compile.
- After proposal 20, the `?` is refused.
- The `await` makes the lambda async, which changes what `g` must take.
- Only `return` and a `spawn` of a `let` are listed.

L5. A std-callback rule was weakened without a note.
- At HEAD it was decided that "A std callback parameter named like a prelude function is an error at its declaration".
- Proposal 20 (Rule 5, note 6) now has "No std callback names one" plus a test.
- If the weakening is intended, record it in trailing-lambdas/decisions.md.

### PRE-EXISTING (moved with narrowing; proposal 19 now owns them)

P1. Risks in the raw narrowing report that are in neither proposal 19 nor its digest (narrowing/research.md):
- the binder's regions also cover comprehension filters and case guards, which Rule 2's list leaves out;
- `match` case regions narrowing the subject (only variant facts mention `case`);
- variant facts after a failed test (`d is not Approved` → `d.by`) need variant-level remaining types;
- context constants are accessor calls, so they must be excluded from "what narrows".

Proposal 19 says its design is "almost final". These belong in its rules or in an Open questions section before planning.

### NIT

- Proposal 6, "Lost":
  - "`Map.set` warn": `Map.set` doesn't compile today (5214), so nothing is lost;
  - `defer` is listed twice.
- Proposal 6, decision 56: the list of moved decisions leaves out decision 20's "`g expr` takes any expression", which also moved.
- Proposal 19, note 6, says inlay hints show the narrowed type at the use. Its raw report says inlay hints cover declarations only.
- Proposal 19's behaviour table has no `?.`-on-a-non-optional row, though Rule 4 changes it.
- narrowing/research-raw/narrowing.md still has the description "proposal 6 rules 1, 10, 11" and `tags: [proposal-6, …familiar-forms…]`, so the doc index files it under proposal 6.
- trailing-lambdas/decisions.md dropped Q26's rejected option B ("no warning, as C#"). The "why" record should keep the alternative it rejected.
- plan.md states "at most four at once" as settled. plan-review.md:23 marks it open.

## Process

- I filed no tracker items: every finding is a doc edit cheaper to make in this change.
- tracker.md has uncommitted edits, so I left it alone.

## Architecture doc

Not touched by this change. The architecture.md work for proposal 20's named-tuple identity is planned in proposal 20's note 2, as approved.
