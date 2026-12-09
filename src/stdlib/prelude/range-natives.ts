/**
 * The prelude's natives for ranges (§19.3, §10.2): what iterating a `Range` and `in` read of one,
 * through the one reading of its values (stdlib/ranges.ts).
 */

import { knownTypeKey, type NativeKeys } from '../../definition/keys/native-keys.ts';
import { tupleValue } from '../../definition/values/builders.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import { bounded, countOf, firstOf, rangeOf, reaches } from '../ranges.ts';
import { int } from '../values/arguments.ts';

const range = knownTypeKey(wellKnown.range);

export const rangeNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  [keys.of('_first', range)]: ([value], context) => firstOf(rangeOf(context, value), 'Iterating'),
  [keys.of('_boundedSteps', range)]: ([value], context) => {
    const span = bounded(rangeOf(context, value), 'Iterating');
    return tupleValue([span.start, countOf(span)]);
  },
  [keys.of('includes', range, 'Int')]: ([value, item], context) =>
    reaches(rangeOf(context, value), int(item)),
});
