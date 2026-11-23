---
description: Disjoint source ranges and implementation budgets behind the revised type-algebra shrink forecast. Read to verify estimates and attribute a phase's actual delta.
owner: compiler
status: active
applies_to: compiler
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [refactoring, estimate, type-algebra]
---

# Production line ledger

At `ce74b76a`, the core proposal covers **3,573** physical source lines across six phases. Allowing **2,229–2,919** lines for new logic, retained policies in those ranges, integration, documentation in code and imports gives **654–1,344** estimated net lines removed. The working estimate is **1,002**. The interval sums the individual engineering estimates. The endpoints come from replacement budgets for each candidate. A conditional trait-proof refactor has its own budget.

| Candidate in descending order of working saving | Phase | Old lines | New or retained | Net saving range | Working saving | Risk | Evidence for costing |
|---|---:|---:|---:|---:|---:|---|---|
| Record fields and key domains | 2 | 632 | 365–475 | 157–267 | 212 | High | model and finite projection |
| Resolved pattern heads | 3 | 557 | 372–463 | 94–185 | 140 | High | source analysis and existing helpers |
| Finite/cofinite primitive sets | 1 | 197 | 72–107 | 90–125 | 110 | Low | 16,256 differential cases |
| Structural comparison and union selection | 5 | 487 | 330–435 | 52–157 | 105 | High | relation census and source counterexamples |
| Concrete conversion decomposition | 6 | 455 | 304–426 | 29–151 | 90 | High | 34 decomposition comparisons |
| Closed and open trait proof | conditional | 320 | 207–282 | 38–113 | 75 | High | source discrepancy B189 |
| Substitution of checked facts | 6 | 251 | 155–205 | 46–96 | 70 | Medium | design estimate |
| Recursive identity refinement | 4 | 188 | 123–133 | 55–65 | 60 | High | formatted prototype |
| Declaration-field projections | 2 | 238 | 158–205 | 33–80 | 55 | Medium | source observations |
| Oriented bounds and propagation | 5 | 220 | 148–197 | 23–72 | 48 | Medium–high | direct bound-store probes |
| Prepare guarded and array rows | 3 | 101 | 47–64 | 37–54 | 46 | Medium | untyped differential prototype |
| Projection of constructor evidence | 3 | 94 | 42–72 | 22–52 | 38 | Medium | previous F3 forecast |
| Labelled alias graph | 4 | 73 | 51–58 | 15–22 | 18 | Medium | formatted prototype |
| One uncovered-row recurrence | 3 | 80 | 62–79 | 1–18 | 10 | Medium | untyped differential prototype |

## What the replacement budgets buy

- **Rows.** 105–135 lines for named entries, remainder and lookup, 125–155 for closed, mapped and constrained providers, 90–120 for evidence and entailment, and 45–65 for consumers. The separate 158–205 declaration-projection allowance includes source ordering, the lazy per-field index, the concrete mapper and six migrated readers. It also pays for the interface with the row providers.
- **Patterns.** 85–100 for the head resolved from either syntax, 110–140 for member classification, 122–155 for paths, certainty and diagnostic policies, and 55–68 for adapters. Guard/array preparation, the matrix recurrence, and the removal of the `Taken` bridge use separate ranges.
- **Relations.** 95–120 for head/slot and pack alignment, 85–110 for child-relation evaluators, 100–120 for union search strategies, 35–55 for selection and speculative state, and 15–30 for integration. Bound propagation adds 75–95 for ordered insertion/replay, 45–55 for linking and closed-bound adapters, and 28–47 for provenance, diagnostics and normalization.
- **Conversions.** 115–145 for concrete decomposition, 30–45 for recursive traversal, 22–38 for the witness/lifetime interpretation, 57–78 for constant forms, 70–95 for emission/layout, and 10–25 for contracts and imports. Body facts separately allow 35–55 for typed slots, 75–95 for fact definitions and 45–55 for re-resolution and adapters.
- **Identity.** The two formatted, in-memory implementations saved 73 and 27 lines. The landing estimates allow for comments, incremental sharing and order preservation.
- **Conditional witnesses.** 72–91 for requirements and sources, 47–62 for passing/pack binding, 45–57 for symbolic substitutions, 29–45 for ordering and proof assembly, and 14–27 for public contracts and diagnostics. The estimate assumes the direct and indirect boxing discrepancy has a decided contract.

No line from the original **402** has been added to the revised total. Primitive sets and the constructor bridge already correspond to F1/F3. The larger proposals subsume or overlap portions of F2, F4, F7, F9, F10, F11 and F12. Other original findings, including requirement-origin and answer-policy cleanup, remain useful stand-alone candidates. Their possible savings are uncredited here. The direct remaining-member query is also uncredited. In a 20,000-fixture comparison it preserved coverage and reduced signature reads from 227,900 to 33,522. It changes incremental read dependencies and still requires cold, warm and edited-program parity.

## Measured phase results

Each phase is measured against its own parent using the production TypeScript filter in verification.md. The forecast above remains the original comparison point.

| Phase | Commit | Added | Deleted | Net removed | Forecast |
|---|---|---:|---:|---:|---:|
| 1. Primitive domains | `be32bab22` | 57 | 165 | 108 | 110 |
| 2. Record rows | `69f19fee1` | 726 | 777 | 51 | 267 |
| 3. Patterns | `f80768bf1` | 1,043 | 1,069 | 26 | 234 |
| 4. Recursive types | `f42d937fb` | 223 | 293 | 70 | 78 |
| 5. Matching and inference | `c5d5f7ae7` | 605 | 656 | 51 | 153 |
| 6. Instantiation and conversion | `b203a47fc` | 782 | 885 | 103 | 160 |

The six phase commits removed 409 lines. Sharing exact-match rule construction during integration saved another 11. The full diff against `ce74b76a` adds 3,458 production lines and deletes 3,878, reducing production TypeScript from 132,420 to **132,000 lines**. The **420-line reduction** is below the forecast of 654–1,344. Rows retained distinct field origins and ordering. Patterns retained source-specific diagnostics and eager witness construction. Both cost more than forecast.

### Recursive type performance

At 320 aliases, retained heap on a linked chain of recursive groups measured 4,788 KiB against 4,750 KiB on the baseline. Median classifier CPU rose from 89 to 138 ms on a ring and from 108 to 139 ms on a wide mutual group. A full source check on a 45-alias cycle improved from 47 to 34 ms with the same 217 MiB peak. The per-root component traversal trades repeated work on large cycles for bounded retained state and correct incremental dependency tracking.

### Matching and inference

Against phase parent `be32bab22`, matching and inference reduced production TypeScript from 132,312 to 132,261 physical lines, with 605 additions and 656 deletions (51 removed, 153 forecast). The role-carrying pairing accounts for both fixed slots and pack suffixes. The two projections of function slots share their order with type traversal. Preserving rejected reference and witness diagnostics requires collecting partial bindings within the candidate. Trait candidate search and consumer-specific interpretations of each position also remain. Phase 6 can consume the ordered pairs of concrete functions and their variance after it refits the selected conversion.

### Instantiation and conversion

Against `7a8304746`, the conversion and instantiation work removes 103 net production TypeScript lines (782 added, 885 removed), taking the tree from 132,210 to 132,107. The working forecast was 160. Lowering retains recursive entries and layout decisions. Constant forms select one active member and can refuse a runtime-only conversion. Generic lifetime analysis retains unknown witness obligations. Settling and instantiation share the typed fact slots and choose their own treatment of expression types, field reads and refitted steps.

## Counted ranges

All paths below are relative to `src/compiler/checker/`, except `../lowering/` which resolves into `src/compiler/lowering/`. Ranges are inclusive at the baseline. Each line belongs to at most one candidate, including the conditional one. Whole-file accounting for the primitive domain charges the replacement for everything retained. Candidate estimates include edits beyond their listed ranges as replacement costs. Source counts include comments and blanks. The phase acceptance measure is the full net change across production under `src/`, as specified in [verification](verification.md).

- **Record fields and key domains (632).** `types/traits/fields/field-types.ts 35–196`, `types/traits/fields/field-reads.ts 121–152, 168–195`, `types/traits/known-constraints.ts 156–200, 227–284`, `types/traits/struct-keys.ts 68–83, 138–155, 180–204`, `resolution/conformance/shortfalls/index.ts 68–181, 216–311`, `constructs/loops/field-passes.ts 103–140`.
- **Resolved pattern heads (557).** `constructs/patterns/walk/covers.ts 58–166`, `constructs/patterns/walk/members.ts 57–164, 240–294`, `constructs/patterns/walk/named-members.ts 31–67`, `constructs/patterns/walk/selections.ts 58–94, 168–253`, `types/written/pattern-types.ts 96–141, 205–232, 432–444`, `types/written/pattern-forms.ts 113–150`.
- **Finite/cofinite primitive sets (197).** `types/algebra/basic-sets.ts 1–197`.
- **Structural comparison and union selection (487).** `types/inference/equal.ts 125–168, 170–192, 286–291`, `resolution/type-matches/type-match-patterns.ts 189–252, 257–300`, `types/fitting/fit/parts.ts 48–88, 126–191`, `types/inference/relate.ts 179–258`, `types/type/function-types.ts 158–223`, `types/fitting/fit/index.ts 281–295, 409–420, 459–484`.
- **Concrete conversion decomposition (455).** `types/fitting/part-pairs.ts 41–73, 87–167`, `../lowering/functions/fits/parts.ts 79–168, 198–242, 255–259, 328–329, 336–349`, `rules/computation/forms.ts 126–230`, `rules/lifetimes/dispatch.ts 138–197`, `../lowering/functions/fits/index.ts 134–153`.
- **Closed and open trait proof (320).** `resolution/conformance/met-instantiations/witness-bindings.ts 22–47, 88–97, 99–184`, `resolution/conformance/met-instantiations/index.ts 241–271, 274–290, 292–296, 304–325`, `resolution/conformance/declared-witness.ts 85–101, 159–172, 185–196`, `resolution/conformance/conformance.ts 389–442`, `resolution/conformance/meetings.ts 65–90`.
- **Substitution of checked facts (251).** `wiring/body/facts/instantiation.ts 99–155, 174–193, 257–414`, `wiring/body/facts/record-settling.ts 35–50`.
- **Recursive identity refinement (188).** `types/identity/term-signatures.ts 14–134`, `types/identity/recursive-terms.ts 65–66, 160–174, 186–202, 204–226, 265–274`.
- **Declaration-field projections (238).** `constructs/declarations/layout/index.ts 122–143, 145–171, 173–191, 207–246, 310–345`, `wiring/program/program-type-rules.ts 281–299`, `types/properties/value-walk.ts 106–125, 133–138`, `rules/expansion/types.ts 236–245`, `resolution/type-matches/reduction-requirements.ts 179–196`, `../lowering/declared-types.ts 158–178`.
- **Oriented bounds and propagation (220).** `types/inference/bounds.ts 152–174, 176–209, 211–255, 266–296, 311–339, 428–441`, `types/inference/system/uses.ts 30–37`, `types/inference/variable-bounds.ts 95–104, 122–129`, `types/inference/settled-bounds.ts 58–75`.
- **Prepare guarded and array rows (101).** `constructs/patterns/exhaustiveness/shape-forms.ts 128–176`, `constructs/patterns/exhaustiveness/exhaustiveness.ts 136–187`.
- **Projection of constructor evidence (94).** `types/algebra/constructors-of.ts 90–155`, `constructs/patterns/exhaustiveness/shapes.ts 115–138`, `constructs/patterns/walk/takes.ts 134–136`, `constructs/patterns/exhaustiveness/outside-values.ts 57`.
- **Labelled alias graph (73).** `constructs/declarations/aliases/alias-recursion.ts 101–120, 165–197, 220–239`.
- **One uncovered-row recurrence (80).** `constructs/patterns/exhaustiveness/exhaustiveness.ts 206–285`.
