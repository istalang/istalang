---
status: done
---
PHASE p2c — done
SHIPPED:
- `struct X<S: {}> { ...S }` (§5.2): parser (`FieldSpread`, kept apart from `fields` as `spread?`, 2061 on a second), binder, formatter.
- Layouts merge `S`'s fields once `S` is known (`fieldsOf`/`fieldNamed`/`fieldNamesOf`). An open `X<S>` is known by its row (`{own…, [F in keyof(S)]: S[F]}`) through `knownOf`, as a type parameter is. One test, `isOpenStruct`, decides openness.
- Literal: items naming no own field give `S`, inferred from them by `namedItemsStruct` (one unit, shared with fresh `struct{…}`, listed in docs/reuse for R4n). Or, when `S` is decided, they are checked as `S`'s fields. Either way they join the literal's shape, so the existing item, missing-field and source paths run.
- Reads, writes, patterns (generic bodies too), update copies (generic too), equality, JSON, Sendable/held parts and variance.
- Diagnostics:
  - 5033: spread of a non-struct.
  - 5034: spread in a shared struct.
  - 5035: an instantiation's `S` names an own field.
  - 5036: a spreading struct gives its own fields no defaults.
- Spec §5.2 "Spread fields"; docs/reuse lines.
DEVIATED:
- Plan change from the lead: the `...s`-fills-context half moved to P2b.
- Fixed a pre-existing bug on main, as the lead chose (option a). An update copy of a struct known per instantiation (`struct{...t, x: 2}` under `T: {x: exactly Int}`) lost its other fields in lowering. Now a `rest` FieldSource, the flow make's `rest` part and lowering's `fieldsRead` fill them. Test: 08-generics-and-traits/06-shapes/update-copies-keep-fields.
- New rule 5036: no defaults on a struct that spreads a type. The fields function takes the struct's own fields only. Lifting it would need the named rest (R4n).
PLAN IMPACT:
- P2b's `Using{…}` can use `struct Using<S: {}> { ...S }` as is.
- `body(...self)` (spread filling a context) is P2b's.
- Lowering's `fieldsRead` reads a struct's fields by name (docs/reuse/lowering-and-ir).
- A spreading struct can't have own defaults (5036), which `Using` doesn't need.
DEFERRED:
- QUESTION FOR THE HUMAN (from reviewer and QA):
  - (1) Keep 5036 as a language rule, or lift it later (with R4n)? It narrows §5.2.
  - (2) Should an expected type decide `S` as a written one does? Today `fn f() -> Spread<Point>: Spread{x: 1, y: 2}` is a mismatch, because `S` is inferred `{x: Int, y: Int}`, an anonymous struct, not `Point`.
- An instantiation clash (5035) is noted for written and literal instantiations, not when a generic function instantiates `X<T>` with `T` naming an own field.
DEBT FILED: none
- Pre-existing on main, already filed by P1: biome noExcessiveLinesPerFunction in transients.ts.
- Pre-existing knip hits in examples/hosted-app.
QA: zahuro (r9)
- First run: "VERDICT: fail — §5.2 Spread fields: a struct spreading a concrete struct type (`...Point`) or an anonymous struct type (`...{a: Int}`) builds with no literal: the item's expected type is reported as an unreduced `Pt["x"]`. … E2E added: field-spreads-uses.test.ista. UNCOVERED: whether an expected return type counts as 'written' for `S`."
- After e951a8f02: "zahuro (r9) recorded approve on p2c."
REVIEW: lopiva (r7)
- First review: "VERDICT: changes required. (1) openSpreadOf is a side query every field reader must ask first; a pattern in a generic body already misses it. (2) The literal has a second checking path for spread items plus a synthetic given-index pun. (3) Duck-typed `in` checks. Correctness: a generic-body pattern gives 5212; a generic-body update copy gives 5100."
- Recheck 2cac17b45, c786831b1: "APPROVE. All findings resolved; generic pattern and copy probes check and run correctly." Nits (own fields via declared!==undefined; two predicates for openness) fixed in b3e29073a.
- Recheck b3e29073a: "APPROVE. Nits 2 and 3 are resolved." Recheck e951a8f02/c6cfd8346: "APPROVE. Local fix plus a good spread-use suite; no new findings. The 5036 spec question still stands for the human."
RISK:
- `isOpenStruct` routing: a future reader branching on `kind === 'nominal'` for "fields at positions" would miss open structs. docs/reuse names the rule.
- `rest` parts are skipped by the lifetimes analysis, as comprehension parts are.

# RECHECK: merge d77d16970 (P2a brought in) · VERDICT: approve

The merge takes P2a's commits in unchanged, and those are outside P2c's scope. The conflict resolution sits on the seams and is correct:
- **`fieldsRead`.** P2c's helper (read struct fields by name) and P2a's `taking` parameter for `rebuiltAs` meet in one unit. `fieldsRead` now takes `fields` plus `taking`, and `rebuiltAs` and `structMade` both call it, so no second helper appears.
- **`AnonymousStructType.origin`.** The resolution keeps both `FieldSpread` and `Parameter`.

No new findings.
