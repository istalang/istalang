---
description: review of P9c (FormBuilder generator split, tmpdir generator tests, bpms-app effect-key test) — read before fixing P9c findings or re-reviewing P9c
owner: hosted-apps
status: active
applies_to: examples/FormBuilder, test/bpms-app
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [review, hosted-apps, p9c]
---

REVIEW: phase p9c (68e9704fa..cf5199ee9)
VERDICT: changes required

This is a second opinion, not an instruction. Check each finding yourself and decide.

What landed well: one path walk (`walkPath` + `PathSteps`), and the third walk (`documentOrder`) is gone.
Order is now noted during the fields pass, and supplier.gen.ista is unchanged apart from imports. The keys
counter moved into `Emitter`. `ModelTypes` is split from `ViewGen`. `rowType` became a type rule, so dropping
the runtime guard is safe because `schemaErrors` checks against form-spec.ts. `Recompute` sits beside its
user. Generator tests no longer write under `examples/`.

## QUALITY — must fix

1. **One rule per extern contract (No double standards / DRY).** The stub's effect-keying covers only half of
   the effectful externs, in `test/bpms-app.test-kit.ts`.
   - `_stage` and `_send` go through `effectOnce`.
   - `_file` and `dispose` push unconditionally and never record their `HostCall.effect`.
   - The re-run test (`bpms-app.test.ts`, "keys every effect…") compares only
     `seen = { stages, notices, rows }`. It leaves out `filed` and `closed`, which are exactly the two
     unkeyed ones.
   - The kit's banner says every segment effect is applied once per key. That is untrue for two of the
     four effectful externs.
   - Either the re-run files twice and the projection hides it, or it doesn't and the exclusion is
     unexplained.
   - Direction (simpler, less code): one `keyed(into, fn)` wrapper that every effectful extern goes
     through. It records the key and applies once. Then compare the whole host state
     (`filed`, `closed` included) with no projection.
   - Cost if unfixed: the §9 effect-key acceptance (Integration 3) is asserted for half the surface. A
     regression in `_file` keying, the case's most visible effect, passes.

2. **One home per rule (DRY).** Which `store` a field may take is now decided in two places in
   `schema/form-spec.ts`:
   - `FieldData<T, S>`'s `S` (`options extends 'none' ? 'value'|'none' : Store`, line ~359);
   - the new `store` discriminant in `OptionsSlot` (line ~375).
   - `OptionsPolicy` is binary (`'none' | 'required'`). So `OptionsSlot`'s `none` branch can carry
     `store?: 'value' | 'none'`, and `FieldData` can drop its `S` parameter. That leaves one statement of
     "snapshot needs an options widget, an optionable type and a `rowType`".
   - Cost if unfixed: the next store kind has to be added in two type positions that must agree.

3. **One representation per meaning (AGENTS "no punning") — low.** "This field path writes a variant's tag"
   is decided two ways:
   - `model.ts` uses `Resolved.writesTag`, and then re-checks `&& f.k === 'variant'`.
   - `view-gen.ts` (field case) uses `node?.k === 'variant'`. That is sound only because `collect` already
     rejected a path ending on the variant itself, an invariant held in another file (local reasoning).
   - Both go through `walkPath`'s `tag` step, so let the walk say it once. For example, `PathSteps.tag`'s
     result carries the mark in both `At` types, or `walkPath` reports it. Then `view-gen` reads that
     instead of the node kind.

## QUALITY — filed as debt

none (everything above is cheap enough to pay in this phase).

## CORRECTNESS

1. `test/bpms-app.test-kit.ts` `effectOnce` is a nit. It keys by the effect key alone. `HostCall.effect`'s
   contract says a host is idempotent by the key *together with the extern and its arguments*, because a
   re-run with other host answers may make another call at the same key. The scenario is deterministic, so
   this is harmless here. A stub that models the contract would key by `(extern, effect)` at least. Folding
   this into finding 1's single wrapper costs nothing.
2. `generate.test.ts` is a nit. `formBuilderName` and `'0.1.0'` copy FormBuilder's `package.ista`. If the
   loader rejects a lock that disagrees with the linked manifest, this fails loudly on a bump, which is
   acceptable. Otherwise, read them from the manifest.

## ARCHITECTURE DOC

Still accurate. The change is confined to examples and tests.

## ROOT CAUSES

- **The test was fitted to the stub, not the stub to the contract.** Each extern in the stub chose its own
  idempotency: a store op key, an effect key, or none. When the re-run test met the unkeyed ones, the
  assertion was narrowed (`seen`) instead of making the stub follow one rule. One rule per contract keeps
  the stub smaller *and* the test stronger.
- **Additions without subtractions.** form-spec gained a `store` discriminant but kept the older gate.
  `model.ts` gained `writesTag` while `view-gen` kept deciding by node kind. Each fix introduced the new
  home and left the old one standing.
- Question, out of scope: bpms store ops carry their own `op` idempotency key beside the runtime's effect
  key. The stub's shared `once` map makes them look like one mechanism. If they are one concept, a later
  feature could retire `op`.

## RE-REVIEW (75e0fe970) — approve

- Q1: every effectful extern (`_stage`, `_send`, `_file`, `dispose`) goes through one `keyed` wrapper keyed by
  extern and effect key; the re-run test compares the whole host state (`stateOf`), no projection. Resolved,
  correctness nit 1 included.
- Q2: `FieldData` lost `S`; `OptionsSlot` alone decides `store` (`ValueStore` vs `snapshot`). Resolved.
- Q3: `walkPath` returns `Reached<At>` with `tagOf`; `model.ts` and `view-gen.ts` both read it. Resolved.
- Nit 2: the hardcoded name now states why it fails loudly. Accepted.
