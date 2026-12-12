/**
 * The type of the register a parameter's argument arrives in, for every entry that takes one:
 * its own, or, for a `&` parameter (§7.3), a reference to it, which the callee reads and writes
 * through.
 */

import type { TypeReference } from '../../../definition/tables/types.ts';
import type { ParameterSlot } from '../../checker/types/type/index.ts';
import type { TypeTable } from './type-table/index.ts';

/** A parameter as an entry takes it: its type, and how, a `&` one's as a reference. */
type TakenParameter = Pick<ParameterSlot, 'type' | 'passing'>;

/** The type `parameter`'s argument arrives in, as `types` refers to it. */
export function parameterTypeOf(
  types: TypeTable,
  { type, passing }: TakenParameter,
): TypeReference {
  const referred = types.reference(type);
  return passing.kind === 'reference' ? { kind: 'reference', to: referred } : referred;
}
