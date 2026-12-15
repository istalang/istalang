/**
 * The prelude's natives for arrays (§19.3, §10.2, §8.4, §11.3): the primitives, reading, `&self`
 * methods, indexing by position and range, and what an array pattern reads, which share their
 * positions' rules with strings (positions.ts). The methods written over them, searching, joining
 * and those taking a function, are the prelude's code (prelude.ista).
 *
 * An array is a value, so a method taking `&self` changes it through its context
 * (runtime/natives/), which changes it in place only when nothing else holds it. Elements compare
 * with the built-in `==`. What a slice makes costs fuel by its items (runtime/natives/costs.ts);
 * a change's own cost is its context's (run/externs.ts `changesOf`).
 */

import {
  knownTypeKey,
  type NativeKeys,
  parameterKey,
  referenceKey,
} from '../../definition/keys/native-keys.ts';
import { elementsOf } from '../../definition/values/kinds.ts';
import { operatorFunctions } from '../../foundation/language/well-known/implicit-calls.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { byContext, costs, fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import { atPosition, checkedIndex } from '../../runtime/natives/indexing.ts';
import { selected, selectionOf, sliced, splicesOf } from '../positions.ts';
import { rangeOf } from '../ranges.ts';
import { arrayOf, int, optionalInt } from '../values/arguments.ts';

const item = parameterKey('T');
const array = knownTypeKey(wellKnown.array, item);
const range = knownTypeKey(wellKnown.range);
const what = 'an array';

export const arrayNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  [keys.of('length', array)]: fixed(([xs]) => BigInt(elementsOf(xs).length)),
  [keys.of('slice', array, 'Int', knownTypeKey(wellKnown.optional, 'Int'))]: costs(
    { makes: true },
    ([xs, start, end], context) =>
      arrayOf(sliced(elementsOf(xs), int(start), optionalInt(context, end))),
  ),
  [keys.of(operatorFunctions.index, array, 'Int')]: fixed(([xs, index]) => {
    const elements = elementsOf(xs);
    return elements[checkedIndex(int(index), elements.length, what)] ?? null;
  }),
  [keys.of(operatorFunctions.index, array, range)]: costs(
    { makes: true },
    ([xs, span], context) => {
      const elements = elementsOf(xs);
      const selection = selectionOf(rangeOf(context, span), elements.length);
      return arrayOf(selected(elements, selection));
    },
  ),
  [keys.ofStatic(wellKnown.array.name, 'default')]: fixed(() => arrayOf([])),
  [keys.of('_positionOf', 'Int', 'Int')]: fixed(([index, length]) =>
    BigInt(atPosition(int(index), Number(int(length))) ?? -1),
  ),
  ...changingNatives(keys),
  ...patternNatives(keys),
});

/** The `&self` methods, changing the array through their context. */
const changingNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  [keys.of('push', referenceKey(array), item)]: byContext(([, element], context) => {
    context.changes(0).push([element ?? null]);
    return null;
  }),
  [keys.of('_popLast', referenceKey(array))]: byContext((_values, context) => {
    const popped = context.changes(0).pop();
    return popped === undefined ? unreachable('An empty array is popped.') : popped;
  }),
  [keys.of(operatorFunctions.setIndex, referenceKey(array), 'Int', item)]: byContext(
    ([xs, index, element], context) => {
      const position = checkedIndex(int(index), elementsOf(xs).length, what);
      context.changes(0).splice(position, 1, [element ?? null]);
      return null;
    },
  ),
  [keys.of(operatorFunctions.setIndex, referenceKey(array), range, array)]: byContext(
    ([xs, span, replacement], context) => {
      const selection = selectionOf(rangeOf(context, span), elementsOf(xs).length);
      const changes = context.changes(0);
      for (const { start, count, items } of splicesOf(selection, elementsOf(replacement))) {
        changes.splice(start, count, items);
      }
      return null;
    },
  ),
});

/** What an array pattern reads once its length test passed (§11.3). */
const patternNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  [keys.of('_patternItem', array, 'Int')]: fixed(([xs, offset]) => {
    const elements = elementsOf(xs);
    return elements[checkedIndex(int(offset), elements.length, what)] ?? null;
  }),
  [keys.of('_patternRest', array, 'Int', 'Int')]: costs({ makes: true }, ([xs, before, after]) => {
    const elements = elementsOf(xs);
    const rest = elements.slice(Number(int(before)), elements.length - Number(int(after)));
    return arrayOf(rest);
  }),
});
