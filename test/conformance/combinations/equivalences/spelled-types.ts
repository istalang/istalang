/**
 * Spellings the spec gives one meaning that the other equivalence files leave out: an async
 * function type beside its future-giving twin (§6.4), a one-element tuple beside its element
 * (§4.5) and a function alias beside its target (§5.5).
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // §6.4: `ista async fn(A) -> R` is another spelling of `ista fn(A) -> Future<R, Ista>`.
    name: 'asyncFunctionTypeSpellings',
    type: 'Int',
    outcome: '9',
    declarations: [
      'ista async fn spelledLater(x: Int) -> Int: x * 2',
      'ista async fn spelledTakesAsync(f: ista async fn(Int) -> Int) -> Int: await f(4) + 1',
      'ista async fn spelledTakesFuture(f: ista fn(Int) -> Future<Int, Ista>) -> Int: await f(4) + 1',
      'ista async fn spelledTakesFn(f: Fn<(Int,), Future<Int, Ista>, Ista>) -> Int: await f(4) + 1',
    ],
    members: {
      sugar: 'await spelledTakesAsync(spelledLater)',
      future: 'await spelledTakesFuture(spelledLater)',
      fn: 'await spelledTakesFn(spelledLater)',
      plainFunction: 'await spelledTakesAsync(fn(x): x * 2)',
      plainToFuture: 'await spelledTakesFuture(fn(x): x * 2)',
    },
  },
  {
    // §4.5: a `(T,)` fits where a `T` is expected, and a `T` where a `(T,)` is.
    name: 'oneElementTuple',
    type: 'String',
    outcome: '"5,6"',
    declarations: [
      'fn pointedInt(n: Int) -> String: `${n},${n + 1}`',
      'fn pointedTuple(t: (Int,)) -> String: `${t.0},${t.0 + 1}`',
    ],
    members: {
      element: 'pointedInt(5)',
      tupleWhereElement: 'pointedInt((5,))',
      tuple: 'pointedTuple((5,))',
      elementWhereTuple: 'pointedTuple(5)',
    },
  },
  {
    // §5.5: an alias is called as its target is, with its own labels, and the target's defaults.
    name: 'functionAlias',
    type: 'Int',
    outcome: '42',
    declarations: [
      'fn spelledNext(n: Int, step: Int = 1) -> Int: n + step',
      '@AliasFor{"spelledNext"} fn spelledAdvance(value: Int, by: Int) -> Int',
      'fn spelledViaValue(f: fn(Int, Int) -> Int) -> Int: f(40, 2)',
    ],
    members: {
      target: 'spelledNext(n: 41)',
      alias: 'spelledAdvance(value: 41)',
      positional: 'spelledAdvance(41, 1)',
      targetValue: 'spelledViaValue(spelledNext)',
      aliasValue: 'spelledViaValue(spelledAdvance)',
    },
  },
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // §5.5: an alias to a missing name, to an alias or to an overloaded target is 5916.
    name: 'aliasTargetRefused',
    codes: [5916],
    members: {
      missing: ['@AliasFor{"nothing"} fn here(a: Int) -> Int'],
      toAlias: [
        'fn real(a: Int) -> Int: a',
        '@AliasFor{"real"} fn first(a: Int) -> Int',
        '@AliasFor{"first"} fn second(a: Int) -> Int',
      ],
      overloaded: [
        'fn many(a: Int) -> Int: a',
        'fn many(a: String) -> String: a',
        '@AliasFor{"many"} fn other(a: Int) -> Int',
      ],
    },
  },
];
