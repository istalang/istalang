---
description: kit-checker-gaps design, Any types (P1d, `checker/types`, `noted-checks`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Any types (P1d, `checker/types`, `noted-checks`)

- **A1.** Resolving `any Trait` notes an object-safety check rather than running it inline (it reads the
  trait's method results, which may be the signature being resolved: `resultOf(grow)` →
  `resolveAnyType` → `object-safety.ts` → `resultOf(grow)`). A new noted-check kind in `context.ts`,
  noted from `any-types.ts` `admitted`, run in `noted-checks/index.ts`, reports 5150 once the module's
  signatures settle — the rule `resolve-type.ts` states for type-argument conditions. An unsafe
  `any X` resolves to its `any` type plus 5150, not the error type. Verified with the check skipped:
  `Shape` clean, the 8 conformance files with 5150/5151 unchanged. `docs/reuse/types-and-fitting.md`
  updates its `objectUnsafety` and NotedCheck lines. [D §D2 fix]
- **K1 · B145 (D27; moved from wave 2, rests on proposal 29).** A type parameter meets a
  `DataKind` only where its own bounds imply it (§8.5's implication edge, extended by proposal 29): `lackedKind`'s reading of
  an unbounded parameter as simple aligns with `mayBeOfKind` (`types/traits/derived/data-kind.ts`,
  `rules/kinds/data-kinds.ts`). `h<U: Tag>(w: W<U>) -> Int: f(w)` is 5134, fixed by
  `U: Tag & DataKind<Never>` or a mark. **[spec] §9.2** says so. Breaks: generic code forwarding
  unbounded parameters into simple-kinded ones.
