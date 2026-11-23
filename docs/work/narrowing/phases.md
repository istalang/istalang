---
description: WIP P19 phase briefs and verification cases. Use when settling acceptance and ownership for the narrowing plan.
owner: compiler
status: draft
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [proposal-19, narrowing, planning]
---

# Narrowing phase briefs

**Work in progress.** These briefs accompany the [plan](plan.md). Where a test depends on a language decision, the [open questions](design.md#open-questions) identify what still needs settling.

| Phase | Owner and scope | Evidence for acceptance |
| --- | --- | --- |
| N0 | Pattern walk, head selection and delayed reads. Resolve once and pass each handler the observations it consumes. Keep `Take`, coverage and runtime tests authoritative. | Compare positive, impossible, alternative, guarded and nested patterns across the baseline and candidate. Compare tests, binder types, matrix witnesses, diagnostics and ordered declaration reads. Run the cross-module [edit test](../../../src/compiler/checker/constructs/patterns/pattern-edits.test.ts) and the portable cases from the [shrink verification](../type-algebra-shrink/verification.md). |
| D1 | Bring in the already specified P6 Rule 11 as the sole cross-proposal implementation prerequisite. Own the optional arm of propagation, including return checks and concrete flow. | On an optional, postfix `?` projects presence or returns `none` from a compatible enclosing function. An incompatible return is an error. Check the operand runs once, including from inside a closure. Preserve existing Result success/error behavior. If this exact P6 change lands before the checkpoint, accept its verified commit and retire this row. |
| N1 | P19 Rule 4's optional operators. Own chain and coalescing checks, propagation/returns, their checked records, flow and diagnostics. Consume the D1 propagation entry. | `5 ?? fallback()` warns once and produces 5 without calling the fallback. Check a redundant chain's result type, evaluated arguments, flattening and copy behavior. Plain postfix `?` warns and returns the value. Optional `?` propagates `none` only into a permitted return, and postfix `?` applied to a `Result` still propagates its error. Check `None`, unions containing `None`, trait objects that admit it, and explicit `!` for spurious warnings. |
| N2a | P19 Rules 1–2 on plain names. Own the [fact contract](design.md#fact-contract), per-pass lexical reads, `is not`, simple branch and short-circuit outcomes, checked value projections, lowering and hover. | Parse and format `is not` at `is` precedence and refuse bindings. Compare execution with the equivalent `match` for an optional, literal, union, and trait object. Test `== none`, `!= none`, positive and negative outcomes of `not/and/or`, later `elif`, shadowed names and a postponed closure capturing a narrowed name. Opposite outcomes on one syntax site in different passes must stay distinct. |
| N2b | Normal completion and additional test regions. Own loop targets, reachable statement prefixes, match cases/guards and comprehension filters. | After a disjunctive early return both names are present. Include labelled break/continue, unconditional exit before the last written statement, panic, a user function returning `Never`, a nested closure return and multiple reachable predecessors. Check that a failed guard teaches only justified exclusions and a loop break does not imply a failed guard. |
| N2c | Path identity, stable member and position reads, and decided-test diagnostics. Extend the N2a checked-body read and existing flow protocol. Record the literal field name or tuple position from an eligible checked dot read. | A stored field or tuple dot-position narrows through parentheses and preserves its concrete value. Controls include a getter, context accessor, mutable root, reference, handle traversal and index. Exercise generic payload and storage-layout changes. Two instantiations with different physical offsets for the same record field must select the correct value. A record key spelled `"0"` and tuple position `0` must compare distinct in the key contract. Test 5421 and the safe final-`elif` suggestion, 5422 for an impossible subject and 5401 for prior coverage. |
| N3 | P19 Rule 3. Own tag evidence, read-only variant fields, substitution, flow and receiver-aware member lookup. Keep the parent's enum as the type of a value. | `Rejected(...) as r` exposes `r.by` and a stable subject's `d.by`. The other branch of a whole-tag test exposes the remaining tag only if unique. Guarded and partially tested variants remain possible. Check missing/private fields, attempted writes, field/method collisions, nested stable paths, generic payloads, runtime extraction and completion/hover before and after an imported enum changes. |

## Integration and verification

The pattern walk owns evidence from a test. Body checking owns the lexical region and checked read for a given use and pass. Instantiation owns concrete projections. Before parallel N2b/N2c work, pin the N2a API, its read-record substitution, and who reports impossible-subject versus prior-case coverage diagnostics. Each implementation fork receives the approved phase scope, candidate tree and test cases. The integrator owns overlapping registrations and independent merge examination.

- Compare equivalent `if` and `match` programs through evaluation, including delayed closures, labelled exits, guarded cases, and projections from generic and trait-object values. Pin operator evaluation counts, diagnostics, spans and code actions.
- Compare fresh, warm and edited snapshots after an imported enum or stored field changes. Check signatures, chosen calls, Definitions, hover and completion for the stdlib, spec examples and corpus. Classify the differences against the approved compatibility policy.
- Measure cold checking, single-file edits and peak memory against the baseline. Generate short-circuit diamonds at N and 2N with repeated stable reads. Agree on an acceptable work bound and timing tolerance before implementing the optimization.
- Update §§10.3–4, 11.1/3/4 and 12 and the cheat sheet, guide, reuse index and tracker for the accepted scope. Preserve §21’s future item on predicates returned by functions. Reconcile the proposal’s compatibility table, the source of warning 5421, and P6’s optional propagation assignment.
