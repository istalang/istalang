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
- [ ] (P2 review) Built and synthesized entries key an unnamed kept register by its number (`#r<n>`, `code-entry.ts` `numbered`), and synthesized code keys by role alone: allocation order, which a toolchain change can reshuffle silently. These entries have no normalized code, so P3 must give them a fingerprint basis (e.g. their lowered code or the toolchain's version) or a restore across toolchains misreads their frames instead of refusing them.
