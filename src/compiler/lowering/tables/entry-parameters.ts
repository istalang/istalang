/**
 * How an entry takes its parameters, for every entry that takes them: their order and the type
 * each arrives in. The one home of both: an entry's header, every call of it, a function type's
 * entry in the type table and a wrapper all read them from here.
 *
 * - **Order (proposal 24):** a function's hidden `__context` first, then the others in the
 *   checker's order. The checker keeps `__context` last, after the written parameters, so what
 *   reads a signature as written never meets it. First in the entry, it stands where a call
 *   leaving trailing parameters out (a function named as a value of a shorter type,
 *   docs/arch/definition.md) still passes it.
 * - **Type:** its own, or, for a `&` parameter (§7.3), a reference to it, which the callee reads
 *   and writes through.
 */

import type { TypeReference } from '../../../definition/tables/types.ts';
import { plainValue } from '../../checker/types/type/functions/passing.ts';
import type { FunctionType, ParameterSlot } from '../../checker/types/type/index.ts';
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

/**
 * `items`, each standing for one of a function's parameters in the checker's order, in its entry's
 * order: the one at `context`, its hidden `__context`, first; as they are where it takes none (-1).
 */
export function inEntryOrder<Item>(items: readonly Item[], context: number): readonly Item[] {
  const hidden = items[context];
  return hidden === undefined
    ? items
    : [hidden, ...items.slice(0, context), ...items.slice(context + 1)];
}

/** The parameters a function of `type` takes, in its entry's order: its context's struct first. */
export function entryParametersOf(type: FunctionType): readonly ParameterSlot[] {
  const { context, parameters } = type;
  return context === undefined
    ? parameters
    : [{ type: context, passing: plainValue }, ...parameters];
}
