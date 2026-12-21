---
description: debts the stable-persistence task made or found, each paid before the task is done
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [debts, persistence]
---

# Stable persistence: debts

- [x] P1's `functionKeys`, `typeKeys` and `dictionaryKeys` (64-bit digests) are embedded in a built module's run tables: about 62 KB raw of incompressible hashes in the supplier form's release module, which fails `src/live/release-size.slow.test.ts` (577,099 raw / 86,973 brotli against 508,000 / 53,100), on main since P1's release. Either derive the digests where a deploy needs them (P4's legend) instead of embedding them, or measure and move the budget. Paid: the budget moved, since digests don't compress (packed as base64 they take more brotli bytes, not fewer).
- [x] (P2 review) Built and synthesized entries key an unnamed kept register by its number (`#r<n>`, `code-entry.ts` `numbered`), and synthesized code keys by role alone: allocation order, which a toolchain change can reshuffle silently. These entries have no normalized code, so P3 must give them a fingerprint basis (e.g. their lowered code or the toolchain's version) or a restore across toolchains misreads their frames instead of refusing them.
- [x] (P2 QA) The slow sweep's `golden` check fails for `form-builder order` and `form-builder supplier` (`npx vitest run --project slow test/sweep -t "form-builder (order|supplier) golden"`): the `form.show` host-call payloads list a `Layout` variant's fields in name order (`children, errors, help, key…`) where the goldens have declaration order (`key, widget, parent…`), P1's "variant fields in name order". The goldens need regenerating, with the order change the only difference.
- [x] (found in P2) `src/compiler/checker/rules/flow/flow.sweep.test.ts` "holds what checking recorded of docs/spec/05-declarations/05-annotations.md:59" fails on main since P1's release (0592ac400): "no call of annotation at Call annotation<Column, S, K>()" — the prelude's two `annotation` overloads P1 found tied on their declared parameters are the likely cause. Paid: it fails before P1 too (0844f75ea). The flow computes an `annotation` call's answer instead of calling it, which the sweep now accounts for.
- [ ] (P1 review) A built module's run tables embed every key digest (`functionKeys`, `typeKeys`, `dictionaryKeys`): +62% brotli on the supplier form's release module (53,695 → 86,957), for keys no browser-side code reads. P4 decides who reads them: if only deploy and restore (the store's legend) need them, a built module carries the program hash over the full tables (keys included) and the legend, written at build, rather than the digests in its run tables; then restore the release-size budget. Moving the budget was right for P1, not as the final state.
- [x] (found in P3) `npm run cohesion` failed on P2's `keepsAt`, exported from `definition/analysis/kept.ts` yet used only by `src/runtime/host/instances/snapshot/`: moved to its `format.ts`. The run's other hits (`declared-witness.ts` and `alias-uses.ts`, 11 exports each; `entry-parameters.ts`, an entry deciding nothing) are main's.
- [ ] (P3 review) A fingerprint lists by hand each fact lowering reads from outside a function's text; three rounds each found missing ones (inferred results, captures in cells, `dispose`, a callee's context), and a missed one restores a value as another type silently. P4 closes the class where it already compares keeps: the legend's keep carries its register's type by key (or its instance's, for a shared entry) beside the keep's key, and a differing one refuses the restore like a missing keep.
