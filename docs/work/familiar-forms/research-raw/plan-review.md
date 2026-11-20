---
description: raw report of the independent plan review of familiar-forms on 0a394947 — read with plan-review.md, which explains each finding and the proposed action
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [plan, review, proposal-6, familiar-forms, raw]
---

# Plan review: raw report

REVIEW: plan — familiar-forms (proposal 6), main @ 0a394947
VERDICT: changes required

Severity: HIGH = fix before any batch forks; MED = fix in the plan before its wave; LOW = cheap cleanup.

QUALITY — must fix

1. HIGH — Single source of truth: the proposal, decisions.md and research.md disagree, and no step reconciles them.
   - The proposal contradicts settled decisions:
     - Rule 7 says "a single index still panics" and "slice stays for negatives"; d1, d17 and d18 say otherwise.
     - Rule 12 says "a `&` argument stays a compile error"; d6 says it compiles.
     - Rule 23 says "only `\/`"; d14 also lets a `/` sit inside `[…]`.
     - Rule 2 has no futures aliases; d16 adds them.
     - Rule 3 covers integers only; d11 and d19 add fractional literal types.
     - Rule 14 doesn't say a docstring wins over a `"""` string; d15 does.
     - Named tuples and trailing-lambda parameter names (d21–26) are not in the proposal at all.
   - research.md's "Proposal text to fix" list has no owner.
   - The plan's only acceptance criterion is "every row of the proposal's behaviour table". No decision has a row, so much of batches 1, 3 and 7 has no acceptance criterion. Five developers would each reconcile three documents their own way.
   - Fix: add a step 0, owned by the tech-lead, before wave 1. Fold decisions.md and research's fixes into the proposal's rules and behaviour table. Then archive decisions.md as history, so the proposal is the one contract.

2. HIGH — Many decisions are assigned to no batch, and the sizes ignore them. Batch 7's 1.25k is exactly the research's rules 3 + 20, so every decision is outside the sizes.
   - Unassigned:
     - d4: the warning for `??`, `?.` and `x?` on a non-optional. Batch 1, which adds `x?`, or batch 4?
     - d5: the targeted error on `if`/`while`/`for` heads.
     - d6: allow `&` and delete 5643.
     - "`retry:` plus a block is an error".
     - d9: `==` against an integer literal.
     - d10: an operator taking a decimal literal as a `Decimal`.
     - d11 and d19: fractional literal types. This is a new literal kind: `FloatLiteral` keeps its digits and `0.5` parses as a type. It is not sized.
     - d17: `xs[-1]`, which changes the index path, not only `positions.ts` slices.
     - d18: `slice` under `@Warn`.
     - d20: the "always true, write `else:`" message.
     - d2: editing proposal 12.
     - futures' `some`/`every` and `WeakMap.includes`.
     - JSON reading any union with `None` as optional.
     - `t.0` narrowing, which needs batches 3 and 4.
     - a regex literal loading `regex`.
     - `export X from` not being visible inside its own module.
   - Fix: map every decision to a batch, and size the batches again.

3. HIGH — Decision 26 (a warning when tuple names disagree) is still open: A and B are both listed. Batch 3 can't start without its answer.

4. HIGH — Batch 3 changes a root type with no identity contract (stable dependencies; one representation per meaning; normalize at construction).
   - Named tuples add labels to `Type`'s tuple variant. Type identity has one home: `sameType` is typeKey equality, and per identity.ts's banner every map keyed by type uses that key. 58 files call it, and 17 call `tupleType`.
   - The decisions require four things at once:
     - labels never decide fitting;
     - overloads differing only in names clash;
     - labels survive substitution and printing;
     - a join keeps only agreeing labels.
   - Together these force labels out of `typeKey` and into the spelling, as alias spelling is (`spelledKey`).
   - The other two choices fail:
     - Labels in the key make `(x: Int)` and `(Int)` different types, so fitting needs a second notion of sameness.
     - Labels nowhere in the type let a memo keyed by `typeKey` hand back the first-seen labels for a differently labelled type. A trailing lambda then gets the wrong `it`/`acc`, and `t.x` resolves wrongly.
   - Fix: before batch 3, state in the plan:
     - the label field;
     - that `tupleType` takes the labels and rejects a duplicate name, at construction;
     - the key rule;
     - the join rule.
   - Batch 4 (`t.0` narrows) and batch 6 consume this contract. Does a `_` label on a named item follow `_`-field privacy? Decide it here.

5. MED — The waves serialize work that needs no serializing; the critical path is longer than it has to be.
   a. Fork point:
      - Batch 2's rename (~500 mechanical lines, ~390 sites in every std module and many tests) runs alongside batch 1 (math, prelude, ranges, `none`, `unique`/`set`) and batch 3 (every std callback signature, `reduce`). Both then rebase over 390 sites.
      - Batch 5 waits for the rename alone.
      - Fix: land the rename by itself first. It is structural and needs no tester. Fork wave 1 from it, and leave batch 2 as `%`, `//` and `div`/`floorDiv`/`mod`. This also ends the "all but the rename" tester ambiguity, since today batch 2 is half behaviour.
   b. Batch 5 waits for all of batches 2 and 3. Yet research-raw/lifetimes.md §5 says Rule 18's removals and the ~500-line `.ista` migration can land first on today's `hold.it e`. That migration is the L, judgment-per-site part.
      - Only `op_call`, `hold.it`→`hold`, `onExit { … }` and `start { await … }` need batches 2 and 3.
      - Fix: split 5a (removals, `_ =`, `drop` on variables, migration, d8; wave 1) from 5b (`op_call` and the block forms; after the rename and 3a).
   c. Batch 3 bundles two independent features:
      - 3a: deferred calls and the block form (Rule 12, d5, d6). This is what 5b needs.
      - 3b: named tuples and parameter names (d21–26, std naming, the `reduce` overload).
      - Split them. 3b needs 3a's block form only for a trailing lambda's scope, at its end.
   d. Batches 4, 6 and 8 have no stated predecessor.
      - Batch 6 fits in wave 1. Batch 8 needs only batch 1's escapes, so it fits in wave 2, which puts batch 9 in wave 3: three waves, not four.
      - "Batch 7 needs batch 4, which edits the same name reads" names a shared file, which is no dependency. The real one is semantic: d20, narrowing combined with literal consts deciding a test. State that one.
      - If the waves cap concurrency for merge or attention, say so.

6. MED — Batch 1's process contradicts itself, and its partition has no contract.
   - "Two developers in parallel" against "one developer in its own worktree": one merge or two? One reviewer or two?
   - The split isn't clean by layer: "`none` prints as `None`" (std half) changes the checker's error 5060 (`checker/desugaring/templates.ts`) and `"a" + x` on an optional.
   - d18's `slice` warning (std half) needs `@Warn` (compiler half).
   - Fix: give each item an owner, and name the one cross-partition contract: the `Warn` struct in the prelude and its message field, owned by the compiler half. The std half stubs it until then.

7. MED — No closing integration step. Nine batches merge themselves, with no merge review across the proposal and no proposal-wide acceptance run on main. No one owns the interactions between batches:
   - d20 (batch 4 × batch 7);
   - d4's warnings × batch 1's `x?`;
   - `?` on optionals × batch 3's refusal of "a `?` that would return" in a deferred block, both in `closures/returns.ts`. The refusal must count optional `?` as returning;
   - named items × `_` privacy;
   - the cheat sheet and §19.3, edited by five batches.
   - Fix: add a final tech-lead step:
     - merge review;
     - every behaviour-table row on main;
     - proposal status set to implemented, and proposal 12 updated (d2);
     - decisions.md archived.

8. MED — The architecture changes are unplanned, and some cross layers.
   - Batch 8:
     - It checks regex patterns at compile time, but `compiler/checker` may import only foundation, syntax, program and binder, and the compiler has no re2js. Research's "a module the checker may import" means either a new layer edge with a vendor dependency in the checker, or a validator passed in at the composition root (DIP). Pick one in the plan.
     - The scanner stops being context-free (its banner and architecture's phase contract).
     - Primitives leave the binder's outermost scope for their home modules (`foundation/language`'s vocabulary).
   - Batch 9: the formatter may import no checker. Renames must come in as data, composed in `cli/fmt` and the LSP, plus a new code-action provider in `lsp/providers`.
   - Batch 6: a run-time "omitted" argument changes the Definition schema (`definition/`, codegen, `docs/arch/definition.md`), a persisted format.
   - Fix: give batches 6, 8 and 9 "architecture.md, definition.md and .dependency-cruiser.mjs left true" as acceptance.

9. MED — Batch 3 doesn't count its migration. Rule 12 changes what every existing deferred call means: nested calls are deferred, and `let` captures are shared.
   - Research counts 73 `spawn` deferred calls in `.ista`, more embedded in TS, plus `retry` and `delegate`.
   - A `spawn` capturing a `let` becomes a sendability error. It needs a `const` copy and a reworded 5001, which research flags.
   - Every `let` a deferred call reads becomes a cell, which changes durable frame layout and needs snapshot tests.
   - None of this is in batch 3's scope or its 2.2k.

10. LOW — No path for a contract that changes mid-flight. When a decision proves wrong inside a batch (fractional literals, the `{` trap), the developer should stop and raise it. The tech-lead updates the proposal and tells the batches affected.

11. LOW — An unowned follow-up between two batches of one wave. "`Holder.kept` and `Deferred.run` become `_` fields once 17 lands" (batches 5 and 6) has no owner. Give it to whichever merges second.

12. LOW — Doc hygiene (D).
    - decisions.md says `last_updated: 2026-11-19` but holds content from 2026-11-20 (21–26).
    - Its intro is still a questionnaire ("Reply `defaults`"). A decided item is marked only by its deleted options, so a reader has to infer the answer.
    - The plan names no tracker.md entries.

QUALITY — filed as debt
none. Every finding belongs in the plan before forking.

CORRECTNESS
- A deferred block's refusal of `?` must cover optional `?` once Rule 11 lands (see 7).
- Research's "any expression" caveat (`later (x)`, `later -x`, `later [x]`, `not` against `not in`) is settled only for `(`, `[` and `-`. The tokens that can start a deferred operand still need to go into §6.5 (batch 3).

ARCHITECTURE DOC
- Needs a named owner and an update per batch:
  - B3: the tuple type's labels and their place in type identity versus spelling.
  - B6: the Definition omitted-argument kind.
  - B8: the scanner context for `/`, primitives in home modules, `export … from` in the binder, and the regex seam.
  - B9: the formatter taking renames, and the LSP code actions.
- Everything else stays accurate.
