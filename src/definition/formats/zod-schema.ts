/**
 * How this folder reads a zod schema's own definition, whichever format it derives: Avro types
 * (avro/), a JSON writer (json-writer.ts), a union's branches (branches.ts).
 */

import type { z } from 'zod';

/** A zod schema of any kind, as a walk reads it. */
export type ZodSchema = z.core.$ZodType;

/** The value of a literal of one value; throws for one of several, which no derived form takes. */
export function onlyLiteral(values: readonly unknown[]): unknown {
  const [only] = values;
  if (values.length !== 1) {
    throw new TypeError('Only a zod literal of one value is told apart from others.');
  }
  return only;
}

/** Whether an object may leave out a field of `type`. */
export function mayBeAbsent(type: ZodSchema): boolean {
  return type._zod.optin === 'optional' || type._zod.def.type === 'unknown';
}
