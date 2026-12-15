---
status: done
---
PHASE p9c — done
SHIPPED:
- Generator tests check generated modules in a throwaway package in the OS tmpdir (`tempProject`, a manifest
  and lock linking FormBuilder as `/lib/forms`); nothing is written under `examples/`.
- Generator debts: one `walkPath` (model build and view emission; it reports a named variant tag as `tagOf`),
  the document-order walk gone (order noted in collect's fields pass), `Emitter` owns its key counter,
  `model-types.ts` (`ModelTypes`) apart from `view-gen.ts` (`ViewGen`, was `unit-gen.ts`).
- `form-spec.ts`: `store: "snapshot"` requires `SnapshotOptions` with `rowType`; `OptionsSlot` alone decides
  `store`; the generator's runtime rowType guard dropped. Generated forms byte-identical (supplier's import
  of `Recompute` aside).
- `Recompute` in `repeat-views.ista` beside its user.
- bpms-app: stub host (`test/bpms-app.test-kit.ts`) applies every segment effect (`_stage`, `_send`, `_file`,
  `dispose`) once per extern and effect key, refusing a call without one; a test runs the case plain and with
  `crashEveryAwait`, asserting distinct `case-1#<n>` keys, the same keys on re-run, the same whole host state.
- WALKTHROUGH action step: `returned` with `Ok`/`Err`, or `panicked` on a panic.
DEVIATED:     none
PLAN IMPACT:  none
DEFERRED:     none
DEBT FILED:   none (P9c debt lines ticked)
QA:           lahu, first pass: "VERDICT: pass. VIOLATIONS None. Each P9c criterion checked against the diff
              … E2E TESTS ADDED None … UNCOVERED None. ROOT CAUSES None."
              Recheck of 75e0fe970: "VERDICT: pass (re-recorded as `approve` on `75e0fe970`). I re-examined the
              fix commit and found no violations. … E2E TESTS ADDED: none. UNCOVERED: none. ROOT CAUSES: none."
REVIEW:       gola, first pass: changes required (reviews/p9c.md): Q1 stub keyed only `_stage`/`_send`, re-run
              test projected away `filed`/`closed`; Q2 `store` decided twice in form-spec; Q3 tag decided by
              `writesTag` and by node kind; nits: key by extern too, hardcoded FormBuilder name.
              Re-review of 75e0fe970: "approve. Q1 … Resolved, correctness nit 1 included. Q2 … Resolved.
              Q3 … Resolved. Nit 2: the hardcoded name now states why it fails loudly. Accepted."
RISK:         Out-of-scope reviewer question: bpms store ops carry an `op` key beside the effect key; if one
              concept, a later feature could retire `op`.
