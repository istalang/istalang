---
description: P6 design: a type `match` binding Fn's parameters as one tuple (D36, F39), and /std/testing's Mock holding its calls typed, deleting the _metCalls transient (B910)
status: active
last_updated: 2026-12-19
---
# P6 · Function parameters in a type match

Research: `research/f39-options.md` (current code, checker paths, costs). Decision: D36.

## Final state

- **Pattern.** In a type `match` case, a `...infer V` at `Fn`'s `Args` slot, or written as a function
  type's rest `fn(...infer V) -> R`, is a pack binder, marked by `...` as every pack binder is; `Fn<infer V, …>` stays 5690 and `...infer` elsewhere is reported. It binds the subject's whole parameter list as
  one tuple, keeping each item's words (`mut`, `esc`); `()` for none. Against a subject whose `Args` is
  a pack, it binds that pack, so the case reduces in a generic body. A subject with a `&` parameter
  matches no such case (falls through). Fixed-arity patterns (`fn(infer A) -> Bool`) keep their
  arity rule. The bare-`fn` spelling fixes `Mark`/`Send` like any `fn` type does, so naming an `ista fn`'s
  parameters needs the `Fn<…>` spelling.
- **One pairing rule.** A pattern pack pairs with the subject's parameters by the same alignment call
  inference uses for a pack (`'bindPack'`), never by a second implementation; it applies to
  matching only, not to join or fit.
- **`/std/testing`.** `Mock<F>` holds `_calls: Shared<Array<ArgsOf<F>>>` with a private `ArgsOf`;
  `mock` builds it from the `recorded` cell; `calls<F>(self: Mock<F>) -> Array<ArgsOf<F>>` reads it.
  `_offer`, `fill`, `offer`, `_metCalls` and the banner paragraph explaining them are gone.
- **Spec.** §4.6 states the binder (one bullet), §6.4 lets `Args` be an `infer` in a pattern, §8.1
  names an `infer` pack; §18's `Mock<F>` text stands.
- **Tracker and docs.** B910's case checks as its spec says (no `known-bug`); tracker rows F39 and
  B910 deleted; `debts.md` B910 line ticked; `docs/reuse/stdlib-and-natives.md` drops the
  per-signature transient recipe.
