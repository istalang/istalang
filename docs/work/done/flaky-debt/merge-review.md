---
description: merge review of flaky-debt (cca7ccf98) against main — findings, debt and root causes; read before merging flaky-debt
owner: reviewer
status: done
applies_to: flaky-debt
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [review, flaky-debt, checker]
---

# Merge review: flaky-debt

> This is a second opinion, not an instruction. Check each finding yourself and decide on it.

```
REVIEW: merge (main...flaky-debt @ cca7ccf98, 72 commits, 216 files)
VERDICT: changes required (4 small must-fixes; the rest is debt)
```

Overall the branch converges well: cycles now go through `cyclic.standIn` instead of a second
search (root-goals.ts, `proposedInstantiations`), and 5028 is folded into 5112. Union, meet and
difference rebuilds now share one constructor path (`normalFormFrom`). A misfit is now a variant of
its own (`SiteFit`), not a fake `exactFit`. Implied constraints are read from the written pattern.
The findings below are what is left.

## QUALITY — must fix

1. **No punning (AGENTS.md "one representation per meaning")**: a default's closing placeholder is
   `parameterType(parameter)`, the same type as the open parameter.
   - Where: `types/written/resolve-type.ts:303-307`, and `aliases/recursive-bodies.ts:89` (the
     placeholder index is keyed by `ParameterKey`).
   - The banner admits it, at `recursive-bodies.ts:13`: "the two never meet only because regularity
     keeps two defaults of one declaration out of one group". Correctness rests on a rule enforced in
     another file.
   - Change: key a default's placeholder by something nothing else holds, as an alias's is keyed by
     its declaration. Either the default's `defaultType` node, or a dedicated placeholder variant.
     Then `placeholderOf` dispatches on that, and the banner caveat goes.
   - Cost if unfixed: the first relaxation of regularity, or any path that reads a body with a
     default's parameter still open, silently closes to a wrong recursive type.

2. **One home for owner-kind dispatch (DRY) and a misleading user message (B.2)**: an irregular
   default is reported with the alias wording.
   - Where: `aliases/body-recursion.ts:158` calls `irregularAlias` for a default too.
   - `struct Node<V = Int, C = Array<Node>>` reports "The recursive alias 'C' must pass its own type
     parameters…", but `C` is not an alias.
   - `reportCycle` already chooses the wording by owner kind (5106 or 5112), and irregularity
     doesn't.
   - Change: one owner-aware reporter that covers both, plus a default wording for 5128 (or neutral
     wording such as "recursive body").

3. **DRY**: `recursive-bodies.ts:78` builds `new Map(ownParametersOf(member).map((each, i) =>
   [each, parameters[i] ?? errorType]))` by hand.
   - That is `substitutionFor(ownParametersOf(member), parameters)`, which already accepts a
     parameter array (see `trait-objects.ts:138`).
   - Change: call it, and restore the import.

4. **No double standards, local reasoning**: `functions/parameters.ts` adds two "reached while
   running" mechanisms, against the branch's own direction.
   - (a) `defaultsOf` returns `#together.running(declaration) ? undefined : …` (`:173`), so the
     answer depends on the order of queries. The branch removed this exact pattern from root-goals.ts
     and program-type-rules.ts in favour of `cyclic.standIn`.
   - (b) `#checkDefaults` calls `this.defaultsOf(call.function)` and discards the result (`:209`),
     only to set off the memo's cycle detector.
   - Change for (b): name the probe, for example a "defaults reached" table whose compute walks the
     running calls and whose `reportMember` reports 5112. The cycle then has an explicit owner.
   - Change for (a): use a stand-in. Verify it first: per the memo banner, a table's stand-in answers
     in *every* cycle its entries join, so a stand-in on `#together` may change other cycles. If it
     can't be used, say why in the banner.

## QUALITY — filed as debt

These are proposed tracker rows. I did not edit `tracker.md`: uncommitted changes there would block
the ff-merge, since the branch edits that file too. Please add them on merge.

- **Q163: "already reported" is re-derived at each consumer.** The guards:
  - `boundReported` at `key-types.ts:50`, `key-types.ts:73` and `resolve-type.ts:277`
  - `Computation.#alreadyReported`, called twice
  - `patternCutShort` at `nested-functions.ts:169` and `signatures.ts:148`
  - `Desugar.reported`

  A reported bound is encoded as sentinel shapes (`memberOf: errorType`, and a struct bound
  `[_]: error`) that every reader must recognize. Direction: the rules answering
  `keysOf`/`fieldType`/associated lookup resolve a read through a reported bound to the error type
  once, so the existing "error type is silent" rule covers it with no new predicate (Contain
  complexity, Pull complexity downward).
- **Q164: names lag behind the meaning.** The `Aliases` class and the `aliases/` folder now own
  type-parameter defaults (`defaultTypeOf`, `#defaults`, `BodyOwner`). The files were renamed
  `body-*`, but the folder and class were not. Rename them (`bodies/`, `Bodies`), or move the
  defaults table to `type-parameters/` and keep only the recursion machinery shared (E: rename when
  semantics change).
- **Q165: one concept, two filters for variants.** `candidatesOf` (`link/index.ts:79`) answers
  `variants.named(name)` across the whole program, while `visibleAt`/`isVariant` answer
  `namedIn(module, …)`. A comment argues the difference is harmless. Make `VariantsEntity` carry its
  module, or pass the module in, and use `namedIn` everywhere (No double standards).

## Questions (possibly load-bearing)

- `CheckerContext.entryTraitsOf` (`program-checker.ts:369`) only forwards to
  `withKindBound(this, entry)`, and it sits on the highest fan-in interface. If it exists to avoid an
  import edge, its TSDoc should say so. Otherwise callers can import `withKindBound` directly (Deep
  modules, Stable dependencies).

## CORRECTNESS

- No defects found beyond must-fix 2. Behaviour is QA's to verify.
- Nit: `errorsAsStated` (`compile.test-kit.ts:158`) tests `severity === 'error'`, while its sibling
  `unexplainedErrorTypes` uses `isError`. Use `isError` in both.
- Nit: the `functions/parameters.ts` banner does not state decisions 9 and 10 (a default building its
  own declaration is 5112; calls inside lambdas don't count). They live only in an inline comment
  (scout rule).

## INTEGRATION

1. Placeholders for group members are made on two paths. Aliases are handled in `namedType`
   (`resolve-type.ts:228`). Defaults are handled through `typeArgumentsFor`'s `placeholderOf`
   (`:303`). Once must-fix 1 gives defaults a key of their own, one `placeholderFor(owner)` can serve
   both.
2. The cycle mechanism converges everywhere except `parameters.ts` (must-fix 4).
3. `docs/work/flaky-debt/` keeps three versions of one reviewer's report (`p3-reviewer-buto`, `-2`,
   `-3`) and two of one QA report. Untracked `p5b-*` reports also sit in the main checkout. Keep the
   final version of each, or one file per phase (nit).

## ARCHITECTURE DOC

Needs one update. The checker contract row (line 477) lists `aliasedType(alias)` but not the new
`Checker.defaultTypeOf(parameter)`. The rest is still accurate. The `SiteFit` change is reflected in
`docs/reuse/types-and-fitting.md`.

## Root causes

1. **Generalizing by widening a union instead of naming the concept.** "A default is a body too" was
   implemented by widening `TypeAliasDeclaration` to `BodyOwner = TypeAliasDeclaration |
   TypeParameter` throughout the alias machinery. Behaviour that differs by kind ended up as ad-hoc
   ternaries (`reportCycle`, `ownParametersOf`, `moduleWriting`), or did not differ when it should
   have. This one root explains must-fixes 1 and 2 and Q164. Give `BodyOwner` its per-kind
   behaviour in one place: its parameters, module, placeholder key and report wording.
2. **"Already reported" has two encodings.** The misfit case did it right: `'misfit'` is a variant of
   its own, so consumers dispatch on it. Bounds and names cut short instead re-derive the fact from
   sentinel shapes or from syntax at each consumer (Q163). Treat a reported mistake the way
   `SiteFit` does, or the way the error type already does, and stop adding predicates.
3. **Fixing crash by crash pulls toward local guards.** The branch mostly resisted that: retiring
   5028, `normalFormFrom`, implied constraints from the written pattern. The leftovers above are the
   places where a guard or a probe was added at the crash site instead of at the owner (B.4).

---

# Re-check: cca7ccf98..flaky-debt (3d36333d0)

> This is still a second opinion, not an instruction. Check each finding yourself and decide on it.

```
REVIEW: merge re-check (cca7ccf98..3d36333d0, 19 commits)
VERDICT: approve with debt
```

## Earlier findings

| Finding | Status | Where |
|---|---|---|
| Must-fix 1: punned placeholder | Resolved. `DefaultBody` is now its own `ParameterKey` variant, one per parameter, and the regularity caveat is gone from the banner. | `bodies/body-owners.ts:78-87`, `types/type/index.ts` (`DefaultBody`) |
| Must-fix 2: alias wording on a default | Resolved. `reportIrregular` dispatches on owner kind, and 5128 has wording for a default. | `body-owners.ts:101`, `diagnostics/generics.ts:100` |
| Must-fix 3: hand-built substitution | Resolved. It now calls `substitutionFor`. | `bodies/recursive-bodies.ts:74` |
| Must-fix 4b: discarded `defaultsOf` call | Resolved. The `defaults ending` table owns the cycle and reports 5112 through `reportMember`. | `functions/parameters.ts:160`, `:206` |
| Must-fix 4a: `running()` probe | Kept, and the banner now says why: a stand-in would answer for every member of the cycle. That is acceptable as stated. | `parameters.ts:12-13`, `:193` |
| Q163: "already reported" re-derived | Resolved. `boundReported` is deleted. `keysOf` and `associatedType` now separate *none* (`undefined`) from *read through a mistake* (the error type), and `FieldBounds.mistaken` recognizes the sentinel inside the rules. `patternCutShort` has one home (`signatures.ts:194`). `#alreadyReported` is a single helper dispatching on `'misfit'` and the error type. | |
| Q164: `aliases/` and `Aliases` names | Resolved. They are now `bodies/` and `Bodies`, and the owner-kind behaviour lives in `body-owners.ts`, which also addresses root cause 1. | |
| Q165: variant filters | Resolved (re-checked earlier). | |
| Question: `entryTraitsOf` | Answered in its TSDoc (it is a seam). | `contexts/context.ts:253` |
| Integration 1: two placeholder paths | Resolved. Both paths go through `ClosingGroup.placeholderOf` → `placeholderFor`. | `resolve-type.ts:232`, `:309` |
| Nits: `isError`, `parameters.ts` banner | Resolved. | |
| Architecture doc | Updated (`bodies/`). | |
| Nit: duplicate report versions in `docs/work/flaky-debt/` | Still open: `p3-reviewer-buto{,-2,-3}` and `p3-qa-zerola{,-2}`. | |

## QUALITY — must fix

None.

## QUALITY — filed as debt (proposed tracker row; not written, for the same ff-merge reason)

- **Q166: the new three-way keys answer is collapsed again by its callers (DRY, no punning).**
  - `keysOf` now answers keys, `undefined` (none) or the error type (a mistake). That split is
    right.
  - Five sites rebuild the same "known keys" predicate, `keys !== undefined && keys.kind !==
    'error'`: `structs.ts:192`, `struct-fields.ts:41`, `struct-fields.ts:94`, `field-passes.ts:118`
    and `indexing.ts:50`.
  - Four more fold *none* back into the error type with `?? errorType`: `struct-comprehensions.ts:264-265`,
    `must-use.ts:145`, `struct-keys.ts:103` and `program-type-rules.ts:142` (`isKeyOf`). The
    reduction sites (`computed-reduction.ts:24`, `:28`, `substitution.ts:68`) are legitimate, since
    a type expression must yield a type.
  - Direction: one named reader, such as `knownKeysOf(rules, of, without): Type | undefined`, which
    is undefined for none and for a mistake. Each predicate site then makes one `undefined` check.
    Each `?? errorType` site outside reduction should state why *none* may read as *silent* there,
    or call the reader.
  - Cost if unfixed: the next consumer picks one of two idioms, and a site that folds *none* into
    the error type silences a real "has no keys" mistake.

## CORRECTNESS

- Nothing found. Behaviour is QA's to verify; `q163-qa.md` covers it.
- Question (possibly load-bearing): `Parameters.#endsOf` (`parameters.ts:206`) always returns
  `true`. *false* exists only as the cycle stand-in, so the table's value is cycle membership
  carried as a boolean. If the memo marks every member of the cycle with the stand-in as its final
  value, this works. A sentence in its TSDoc saying "answers false only as a member of a cycle,
  through the stand-in" would spare the next reader the memo banner.

## INTEGRATION

- Minor double standard (E, owner-kind wording): `reportCycle` picks between two diagnostics
  (5106 and 5112), while `reportIrregular` passes a `'alias' | 'default'` selector into one
  diagnostic (5128). If the spec keeps one code for 5128, this is defensible. Otherwise split it
  as cycles are split. Nit.

## ARCHITECTURE DOC

Still accurate.

## Root causes

The three root causes above are addressed. The owner concept now has one home (`body-owners.ts`),
and "already reported" is answered by the rules that own the read, not re-derived by consumers.
Q166 is what is left of root cause 2: the producer now distinguishes *none* from *mistake*, but
consumers have no named reader for the common question, so they each write it inline.
