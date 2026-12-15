/**
 * The `decimal` module's natives (decimal.ista): a Decimal's canonical form, normalized at construction
 * with the same rule as a compile-time literal. The payload is that form, its units and scale, so `==` and
 * a snapshot compare and keep exactly it; a snapshot round trip may give a safe int back as a
 * number, which reads as the same int.
 */

import type { NativeKeys } from '../../definition/keys/native-keys.ts';
import { tupleValue } from '../../definition/values/builders.ts';
import type { Value } from '../../definition/values/values.ts';
import { decimalPayload } from '../../foundation/language/values/decimal.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import { externPayloadOf, int } from '../values/arguments.ts';
import { resultExtern } from '../values/results.ts';
import { decimalParts } from './parts.ts';

export const decimalNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  [keys.of('_decimal', 'Int', 'Int')]: fixed(([units, scale], context) => {
    const parts = decimalParts(int(units), -int(scale));
    return resultExtern(context, decimalPayload(parts));
  }),
  [keys.of('_parts', keys.type('Decimal'))]: fixed(([value]) => tupleValue(partsOf(value))),
});

/** The units and the scale a Decimal's payload holds. */
function partsOf(value: Value | undefined): bigint[] {
  const payload = externPayloadOf(value);
  if (!Array.isArray(payload)) {
    unreachable('A Decimal holds its units and scale.');
  }
  return payload.map((part: unknown) =>
    typeof part === 'bigint' ? part : unreachable('A Decimal holds ints.'),
  );
}
