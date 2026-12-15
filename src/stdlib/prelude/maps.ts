/**
 * The prelude's natives for maps (§19.3, §10.2, §8.4): the primitives the rest of a map's methods are
 * written over in prelude.ista, finding a key, reading and writing its entry, and the entry at a
 * position. Keys are found by the built-in `==` (definition/values/equality.ts). A map is a value,
 * so a method taking `&self` changes it through its context, in place only when nothing else holds
 * it.
 */

import {
  knownTypeKey,
  type NativeKeys,
  parameterKey,
  referenceKey,
} from '../../definition/keys/native-keys.ts';
import { mapValue, tupleValue } from '../../definition/values/builders.ts';
import { mapValueOf } from '../../definition/values/kinds.ts';
import type { Value } from '../../definition/values/values.ts';
import { operatorFunctions } from '../../foundation/language/well-known/implicit-calls.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import { byContext, fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import { checkedEntry, checkedIndex } from '../../runtime/natives/indexing.ts';
import { int } from '../values/arguments.ts';

const keyType = parameterKey('K');
const valueType = parameterKey('V');
const map = knownTypeKey(wellKnown.map, keyType, valueType);

/** An entry as the `(key, value)` tuple a program sees. */
const entryTuple = ([key, value]: readonly [Value, Value]): Value => tupleValue([key, value]);

export const mapNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  [keys.of('size', map)]: fixed(([m]) => BigInt(mapValueOf(m).entries.length)),
  [keys.of('_find', map, keyType)]: byContext(([m, k], { values }) =>
    BigInt(values.entryPosition(mapValueOf(m), k ?? null) ?? -1),
  ),
  [keys.of('_valueAt', map, 'Int')]: fixed(([m, position]) => {
    const { entries } = mapValueOf(m);
    return (entries[checkedIndex(int(position), entries.length, 'a map')] ?? [null, null])[1];
  }),
  [keys.of('has', map, keyType)]: byContext(
    ([m, k], { values }) => values.entryPosition(mapValueOf(m), k ?? null) !== undefined,
  ),
  [keys.of('delete', referenceKey(map), keyType)]: byContext(([, k], context) =>
    context.changes(0).deleteEntry(k ?? null),
  ),
  [keys.of(operatorFunctions.index, map, keyType)]: byContext(([m, k], { values }) => {
    const found = mapValueOf(m);
    return found.entries[checkedEntry(values, found, k ?? null)]?.[1] ?? null;
  }),
  [keys.of(operatorFunctions.setIndex, referenceKey(map), keyType, valueType)]: byContext(
    ([, k, v], context) => {
      context.changes(0).setEntry(k ?? null, v ?? null);
      return null;
    },
  ),
  [keys.of('_entryAt', map, 'Int')]: fixed(([m, position]) => {
    const { entries } = mapValueOf(m);
    return entryTuple(
      entries[checkedIndex(int(position), entries.length, 'a map')] ?? [null, null],
    );
  }),
  [keys.ofStatic(wellKnown.map.name, 'default')]: fixed(() => mapValue([])),
});
