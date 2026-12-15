/**
 * One rule broken through each spelling the spec gives one meaning reports the same errors
 * (research/bug-history.md, P4: two spellings got different verdicts). Each set breaks the rule
 * once per member: a shorthand beside the form it stands for, a sugar beside its call.
 */

import type { CheckedEquivalence } from '../equivalences.ts';

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // §4.1: `T?`, `T | None` and `Optional<T>` refuse the same argument.
    name: 'optionalSpellingsRefuse',
    codes: [5001],
    members: {
      sugar: ['fn takes(x: Int?) -> Int: x ?? 0', 'fn subject() -> Int: takes("s")'],
      union: ['fn takes(x: Int | None) -> Int: x ?? 0', 'fn subject() -> Int: takes("s")'],
      named: ['fn takes(x: Optional<Int>) -> Int: x ?? 0', 'fn subject() -> Int: takes("s")'],
    },
  },
  {
    // §6.4: `fn(A) -> R` and `Fn<(A,), R>` refuse the same function.
    name: 'functionSpellingsRefuse',
    codes: [5001],
    members: {
      sugar: [
        'fn applied(f: fn(Int) -> Int) -> Int: f(1)',
        'fn subject() -> Int: applied(fn(s: String): 1)',
      ],
      fn: [
        'fn applied(f: Fn<(Int,), Int>) -> Int: f(1)',
        'fn subject() -> Int: applied(fn(s: String): 1)',
      ],
    },
  },
  {
    // §5.2: a field shorthand naming nothing in scope is the spelled-out field's error.
    name: 'fieldShorthandUndeclared',
    codes: [4000],
    declarations: ['struct Couple { first: Int }'],
    members: {
      shorthand: ['fn subject() -> Couple: Couple{first}'],
      spelledOut: ['fn subject() -> Couple: Couple{first: first}'],
    },
  },
  {
    // §6.5: a lambda's body is checked alike in every trailing form.
    name: 'trailingFormsRefuse',
    codes: [5013],
    members: {
      block: ['fn subject() -> Array<Int>: [1].map { it.missing }'],
      declared: ['fn subject() -> Array<Int>: [1].map fn(x): x.missing'],
      argument: ['fn subject() -> Array<Int>: [1].map(fn(x): x.missing)'],
    },
  },
  {
    // §5.2, §10.2: a struct indexed by no key of it is refused alike read and written.
    name: 'indexMissing',
    codes: [5001],
    declarations: ['struct Sealed { n: Int }'],
    members: {
      indexed: ['fn subject(s: Sealed) -> Int: s[0]'],
      compound: ['fn subject(s: Sealed) -> Int:', '  let t = s', '  t[0] += 1', '  0'],
    },
  },
  {
    // §8.4: `T(x)` refuses what `T.from(x)` refuses.
    name: 'conversionRefused',
    codes: [5001],
    declarations: ['struct Kelvin { k: Int }', 'fn Kelvin.from(k: Int) -> Kelvin: Kelvin{k}'],
    members: {
      call: ['fn subject() -> Kelvin: Kelvin("x")'],
      from: ['fn subject() -> Kelvin: Kelvin.from("x")'],
    },
  },
  {
    // §7.1: a literal outside a literal union is refused however the literal is bound first.
    name: 'boundLiteralRefused',
    codes: [5001],
    declarations: ['type Stage = "draft" | "sent"', 'fn staged(s: Stage) -> Stage: s'],
    members: {
      literal: ['fn subject() -> Stage: staged("lost")'],
      constant: ['fn subject() -> Stage:', '  const s = "lost"', '  staged(s)'],
      annotated: ['fn subject() -> Stage:', '  const s: String = "lost"', '  staged(s)'],
    },
  },
  {
    // §6.1: a rest parameter refuses an item as its array parameter does.
    name: 'restItemRefused',
    codes: [5001],
    members: {
      rest: [
        'fn summed(...xs: Array<Int>) -> Int: xs.length()',
        'fn subject() -> Int: summed(1, "x")',
      ],
      array: [
        'fn summed(xs: Array<Int>) -> Int: xs.length()',
        'fn subject() -> Int: summed([1, "x"])',
      ],
    },
  },
  {
    // §8.1: a misfit at a generic call is the misfit at its instance, inferred or given.
    name: 'genericMisfit',
    codes: [5001],
    declarations: ['fn firstOf<T>(xs: Array<T>, fallback: T) -> T: xs.at(0) ?? fallback'],
    members: {
      given: ['fn subject() -> Int: firstOf<Int>([1], "x")'],
      substituted: [
        'fn firstOfInt(xs: Array<Int>, fallback: Int) -> Int: xs.at(0) ?? fallback',
        'fn subject() -> Int: firstOfInt([1], "x")',
      ],
    },
  },
];
