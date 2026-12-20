---
description: decisions the lead made on the human's behalf during autopilot of context-params — review these
owner: context-params lead
status: active
applies_to: istalang
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [decisions, context-params]
---

# Autopilot decisions

## Pre-existing biome `noExcessiveLinesPerFunction` in `transients.ts`

- **Question:** the function on main is 51 lines (limit 50) and unrelated to this task. Leave it or fix it?
- **Decided:** fix it in this task with a one-line structural commit before the merge review.
- **Why:** verify has to be green to merge, the fix is trivial, and a debt never carries over.
- **Alternatives:** a todo.md item for the human (rejected: it would leave main's lint red).
- **Shows in:** debts.md line 1, plus a refactor commit on the task branch.

## Pre-existing: a wrapped function value doesn't hand a `mut` parameter over

- **Question:** P2a's QA found that `wrappingEntry` copies on a callee's write to a `mut` parameter, under the holder test mode. The bug predates P1. Should this task fix it?
- **Decided:** yes. An `expert` fixes it on the task branch after P2b merges, before the merge review.
- **Why:** this task reworks the wrap (the context conversion goes through it), and debts don't carry over.
- **Alternatives:**
  - a todo.md item (rejected: the wrap is ours now);
  - folding it into P2b (rejected: off P2b's scope, and it would mix with its review).
- **Shows in:** debts.md line 2, plus a fix commit on the task branch.

## Generic struct update copy drops the instantiation's extra fields (found in P2c)

- **Question:** on main, `fn g<T: {x: exactly Int}>(t: T) -> T: struct{...t, x: 2}` fails in lowering with "No value is given for the field 'y'" when `T` has more fields. P2c's `Tagged{...x, tag: "z"}` hits the same gap. Should P2c fix it, or should it be filed?
- **Decided:** (a), P2c fixes it. A new field source, "the rest from the leading spread", is carried through flow `make` and lowering. Estimated at 80–120 lines.
- **Why:** it sits in the spread machinery P2c owns, the fix covers type-param copies too, and debts don't carry over.
- **Alternatives:** (b) ship P2c with the test failing and file a debt (rejected).
- **Shows in:** P2c's commits and report.

## 5036: a struct that spreads a type parameter gives its own fields no defaults

- **Question:** keep this new rule (it narrows §5.2), or lift it now?
- **Decided:** keep it. It is lifted when the named rest (proposal 12 R4n) is built, since the fields function would need it.
- **Why:** `Using` needs no defaults, and lifting the rule means building R4n, which is out of scope.
- **Alternatives:** build R4n now (rejected: scope).
- **Shows in:** spec §5.2, diagnostic 5036.

## Does an expected type decide a spread struct's `S`?

- **Question:** `fn f() -> Spread<Point>: Spread{x: 1, y: 2}` is a mismatch today, because `S` is inferred as `{x: Int, y: Int}`, not `Point`.
- **Decided:** leave it as is in this task. I propose a todo item: an expected type decides `S` as a written one does.
- **Why:** `Using{…}` is never checked against an expected `Using<Named>`, so context params don't need it. It is a separate spec question.
- **Alternatives:** make it P2b's work (rejected: it widens the scope and isn't needed).
- **Shows in:** nothing changed; proposed todo for the human.

## 5035 isn't reported when a generic function instantiates `X<T>` with a `T` naming an own field

- **Decided:** a debt for this task, fixed by the expert together with the wrap debt, after P2b.
- **Why:** it is a missing check that this task introduced, and debts don't carry over.

## P2b: which clause forms bind fields bare

- **Decided:** only inline braces do (`using{g: Int}` binds `g`). `using Ctx` and `using S` reach their fields only through `as c`. A `Using{…}` block only provides and binds nothing.
- **Why:** the human chose `as c` for named shapes (2026-12-20), because a named shape gives its fields no names in the source. Binding by resolved shape would add about 150 lines plus new scoping rules.
- **Alternatives:** the checker binds a resolved shape's fields bare (rejected: cost, and names that appear nowhere in the source).

## P2b: a struct spread fills the context on declared calls too

- **Decided:** yes. `reads(...s)` fills the context as a value call's spread does, through the one spread decision.
- **Why:** the plan's scope covers it, and it comes almost free from the reviewer's one-place fix.

## Merge review: the context as a flagged hidden parameter versus its own slot

- **Question:** checker `Signature`/`NestedFunction` keep the context as a `hidden` member of the parameter list, while syntax, `FunctionType` and lowering's entry give it its own slot. Converters and `.find(hidden)` repeat across 8+ files. Should it get its own slot?
- **Decided:** yes. `Signature` and `NestedFunction` carry `context` as a field, and the finds, filters and appends go away. Findings 2 and 3 (one context-spread reader, `withContext` taking the fill) are done in the same pass.
- **Why:** one representation per meaning, and it shrinks the code. The flag was P1's choice, before the slot existed elsewhere.
- **Alternatives:** keep the flag and add one accessor (rejected: it keeps the converters).

## Merge review: does a value of a declared struct fill a context by spread?

- **Question:** `...s` fills a context for anonymous structs, structs spreading a type parameter, and shape-keyed type parameters. A declared struct with its own fields spreads its items instead. Make every struct value fill?
- **Decided:** keep it as built.
- **Why:** declared iterable structs (`Range`) already spread their items, and changing that would break existing code. A named struct reaches a context through `Using{...s}` or an anonymous copy.
- **Alternatives:** every struct value fills by spread, and iterables spread only when they are not structs (rejected: it breaks `...range`).
