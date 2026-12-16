/**
 * §8.1: inferring a type argument doesn't depend on the order its arguments come in. Three
 * arguments of one parameter type `T`, in every order, infer one `T` or report one thing: an
 * `Int?` and `none` join an `Int` (§4.1's implicit wrap), and nothing joins a `String` to an `Int`,
 * so the call can't infer `T`.
 *
 * Each set is three of the arguments, its members their orders, generated, never listed by hand.
 */

import { checkerDiagnostics } from '../../../../src/compiler/checker/diagnostics/index.ts';
import type { CheckedEquivalence } from '../equivalences.ts';

/** Arguments of different types, some fitting each other only by the implicit wrap. */
const argumentTexts = ['1', 'maybe', '2', '"x"', 'none'];

/** Each way to choose `count` of `items`, in their order. */
function choices<Item>(items: readonly Item[], count: number): readonly (readonly Item[])[] {
  if (count === 0) {
    return [[]];
  }
  return items.flatMap((item, at) =>
    choices(items.slice(at + 1), count - 1).map((rest) => [item, ...rest]),
  );
}

/** Every order of `items`. */
function orders<Item>(items: readonly Item[]): readonly (readonly Item[])[] {
  return items.length <= 1
    ? [items]
    : items.flatMap((item, at) => orders(items.toSpliced(at, 1)).map((rest) => [item, ...rest]));
}

export const checkedSets: readonly CheckedEquivalence[] = choices(argumentTexts, 3).map(
  (chosen, at) => ({
    name: `inferenceOrder${at}`,
    codes: chosen.includes('"x"') ? [checkerDiagnostics.cannotInfer.code] : [],
    declarations: ['fn same<T>(a: T, b: T, c: T) -> T: a'],
    members: Object.fromEntries(
      orders(chosen).map((order) => [
        order.join(' '),
        [
          'fn subject():',
          '  const maybe = 3 as Int?',
          `  const result = same(${order.join(', ')})`,
        ],
      ]),
    ),
  }),
);
