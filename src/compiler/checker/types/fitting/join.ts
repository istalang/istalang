/**
 * The one join (proposal 21, Rule 5; §4.2): the type several values agree on where none is
 * expected, what an `if`'s or a `match`'s branches, a collection's items, `??`'s two sides, a
 * body's tail and its `return`s, and a type parameter's lower bounds settle on.
 *
 * It is taken over all the types at once, so their order never matters (B125): the type every other
 * one is below or converts into (fit/index.ts), from the given types, else from their widenings
 * (../parts/widening.ts, as values converted into the join). A given type is kept as it is spelled:
 * `Status` for a `Status` and a `"draft"`, `MaybeInt` for a `MaybeInt` and an `Int`. Of types
 * converting into each other the least wrapped in one-element tuples wins, since a conversion applies
 * once: `Int` and `(Int,)` join to `Int`, and `Int`, `(Int,)` and `((Int,),)` to `(Int,)`. Ordered
 * positions, a mark or a sendability, join by their order, as fitting orders them.
 *
 * A join builds no new union but §4.2's `None`: values that may be `none` join to the optional of
 * what they hold beside it, so `1` and `none` join to `Int?`, while `1` and `"a"` have no join.
 * `Never`, the type of a producer that leaves, joins anything.
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { optionalOf } from '../algebra/index.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { typeKeys } from '../identity/type-keys.ts';
import { widened } from '../parts/widening.ts';
import type { Type } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { type Fitting, fitOf } from './fit/index.ts';
import { singleElement } from './fit/one-element-tuples.ts';
import { heldBesideNone } from './unwrapped.ts';

/** What joining asks of the program: how a type fits another, and how types are built. */
export type Joining = Pick<CheckerContext, 'fitOf' | 'typeRules' | 'fitting'>;

/** How joining reads `fitting`: what fits by it, and the rules it holds. */
export function joiningOf(fitting: Fitting): Joining {
  return {
    fitOf: (found, expected) => fitOf(found, expected, fitting),
    typeRules: fitting,
    fitting,
  };
}

/** The type `types` join to (the banner); undefined when they have none. */
export function joinOf(types: readonly Type[], joining: Joining): Type | undefined {
  const valued = distinctForms(types.filter((type) => !isPrimitive(type, 'Never')));
  return valued.length === 0
    ? undefined
    : (presentJoin(valued, joining) ?? optionalJoin(valued, joining));
}

/** Whether a value of each of `types` fits `holder`. */
export function holdsEach(holder: Type, types: readonly Type[], joining: Joining): boolean {
  return types.every((type) => fitOf(type, holder, joining.fitting) !== undefined);
}

/**
 * The least wrapped of `types` holding them all, else of their widenings holding them all;
 * undefined when none does.
 */
function presentJoin(types: readonly Type[], joining: Joining): Type | undefined {
  const widenings = distinctForms(types.map((type) => widened(type, 'joined', joining.typeRules)));
  return leastWrappedHolder(types, joining) ?? leastWrappedHolder(widenings, joining);
}

/**
 * The first of `types` holding them all, of those the least wrapped in one-element tuples (the
 * banner).
 */
function leastWrappedHolder(types: readonly Type[], joining: Joining): Type | undefined {
  const holders = types.filter((candidate) => holdsEach(candidate, types, joining));
  const least = Math.min(...holders.map(wrapping));
  return holders.find((holder) => wrapping(holder) === least);
}

/**
 * `types`, the first of each normal form, as it is spelled: a type holds what another of its form
 * holds, so a long literal of items of one type asks one question, not one per pair of items.
 */
function distinctForms(types: readonly Type[]): readonly Type[] {
  return distinctItems(types, sameNormalForm, typeKeys.typeKey);
}

/** How many one-element tuples `type` is wrapped in. */
function wrapping(type: Type): number {
  const element = singleElement(type);
  return element === undefined ? 0 : 1 + wrapping(element);
}

/**
 * The optional of what `types` hold beside `none` join to, when some of them may be `none`;
 * undefined when none may be, or what they hold has no join.
 */
function optionalJoin(types: readonly Type[], joining: Joining): Type | undefined {
  const { present, withNone } = besideNone(types, joining.typeRules);
  const base = withNone ? presentJoin(present, joining) : undefined;
  return base === undefined ? undefined : optionalOf(base, joining.typeRules);
}

/** What each of `types` holds beside `none`, and whether any of them may be `none`. */
export function besideNone(
  types: readonly Type[],
  rules: TypeRules,
): { readonly present: readonly Type[]; readonly withNone: boolean } {
  return {
    present: types.flatMap((type) => heldBesideNone(type, rules) ?? []),
    withNone: types.some((type) => heldBesideNone(type, rules) !== type),
  };
}
