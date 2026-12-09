/**
 * The shape every instruction shares: a `kind`. Where it was lowered from is its entry's
 * (../tables/functions.ts `spans`), so the tables the run reads carry instructions with no source.
 */

import { z } from 'zod';

/** An instruction schema: `kind`, plus its own operands. */
export function defineInstruction<const Kind extends string, Shape extends z.ZodRawShape>(
  kind: Kind,
  shape: Shape,
) {
  return z.strictObject({ kind: z.literal(kind), ...shape });
}
