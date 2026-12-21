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

- [ ] P1's `functionKeys`, `typeKeys` and `dictionaryKeys` (64-bit digests) are embedded in a built module's run tables: about 62 KB raw of incompressible hashes in the supplier form's release module, which fails `src/live/release-size.slow.test.ts` (577,099 raw / 86,973 brotli against 508,000 / 53,100), on main since P1's release. Either derive the digests where a deploy needs them (P4's legend) instead of embedding them, or measure and move the budget.
- [x] (P2 review) Built and synthesized entries key an unnamed kept register by its number (`#r<n>`, `code-entry.ts` `numbered`), and synthesized code keys by role alone: allocation order, which a toolchain change can reshuffle silently. These entries have no normalized code, so P3 must give them a fingerprint basis (e.g. their lowered code or the toolchain's version) or a restore across toolchains misreads their frames instead of refusing them.
- [ ] (P2 QA) The slow sweep's `golden` check fails for `form-builder order` and `form-builder supplier` (`npx vitest run --project slow test/sweep -t "form-builder (order|supplier) golden"`): the `form.show` host-call payloads list a `Layout` variant's fields in name order (`children, errors, help, key…`) where the goldens have declaration order (`key, widget, parent…`), P1's "variant fields in name order". The goldens need regenerating, with the order change the only difference.
- [ ] (found in P2) `src/compiler/checker/rules/flow/flow.sweep.test.ts` "holds what checking recorded of docs/spec/05-declarations/05-annotations.md:59" fails on main since P1's release (0592ac400): "no call of annotation at Call annotation<Column, S, K>()" — the prelude's two `annotation` overloads P1 found tied on their declared parameters are the likely cause.
- [ ] (found in P3) `npm run cohesion` fails on P2's `keepsAt` (`src/definition/analysis/kept.ts`), exported from definition/ yet used only by `src/runtime/host/instances/snapshot/`: move it there, or give `tsm.json` its reason. The same run's `declared-witness.ts` and `alias-uses.ts` (11 exports each) and `entry-parameters.ts` (an entry deciding nothing) come from main.
