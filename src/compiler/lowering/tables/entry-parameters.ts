/**
 * How an entry takes its parameters, for every entry that takes them: their order and the type
 * each arrives in. The one home of both: an entry's header, every call of it, a function type's
 * entry in the type table and a wrapper all read them from here.
 *
 * - **Order (proposal 24):** a function's hidden `__context` first, then the others in the
 *   checker's order; no caller places it itself. First in the entry, it stands where a call
 *   leaving trailing parameters out (a function named as a value of a shorter type,
 *   docs/arch/definition.md) still passes it. The checker keeps it last instead: what binding,
 *   defaults and every written-parameter reader number (a receiver as parameter 0, a trailing
 *   lambda as the last one reached, a default seeing those before it) then keep their numbers,
 *   and the hidden one, after them all, is skipped by being last.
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
 * What an entry takes, in its order, of `written`, the written parameters or arguments in the
 * checker's order, and `context`, its `__context`'s, where it takes one.
 */
export function entryOrdered<Item>(
  written: readonly Item[],
  context: Item | undefined,
): readonly Item[] {
  return context === undefined ? written : [context, ...written];
}

/**
 * `parameters`, an entry's in its order, taken apart: its `__context`'s, where it `takesContext`,
 * and the written ones in the checker's order.
 */
export function entryTakenApart<Item>(
  parameters: readonly Item[],
  takesContext: boolean,
): { readonly context: Item | undefined; readonly written: readonly Item[] } {
  return takesContext
    ? { context: parameters[0], written: parameters.slice(1) }
    : { context: undefined, written: parameters };
}

/** The parameters a function of `type` takes, in its entry's order: its context's struct first. */
export function entryParametersOf(type: FunctionType): readonly ParameterSlot[] {
  const { context, parameters } = type;
  return entryOrdered(
    parameters,
    context === undefined ? undefined : { type: context, passing: plainValue },
  );
}
