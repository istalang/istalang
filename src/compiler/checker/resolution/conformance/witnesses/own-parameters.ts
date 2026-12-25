/**
 * The type parameters of a requirement while a search chooses its witness (§8.2): each meets its
 * bounds as the requirement's trait is mapped, so `U` of `join<U: Turns<Self>>` required of `Bag`
 * meets `Turns<Bag>`, and a witness `join<V: Turns<Bag>>` is held to no more than it.
 *
 * - A bound is its binder's, read alike wherever the parameter stands (types/traits/conditions/
 *   known.ts), so nothing but the search choosing the witness knows what `Self` is there: it
 *   carries the requirements' own parameters with what their traits are mapped by (`Search.own`),
 *   and a goal on one of them is met through the bound's functions where the mapped bounds give
 *   the trait asked (`ownMeeting`), as a type parameter meets its bound anywhere.
 * - A goal on a type naming one is kept apart by the mapping (`searchedGoalKey`): a search keeps
 *   each goal's answer, and another mapping answers the same goal differently.
 * - A requirement's parameters are binders every type meeting the trait shares, so one search can
 *   reach the same requirement mapped for two types, a witness's bound needing the trait of
 *   another type (`Pair<Bag>`'s `join` needing `Bag`'s). A parameter is then `apart`: met as its
 *   bounds are written, which refuses what a mapping would have met and admits nothing false
 *   (tracker B924). Rejected: the inner search reading it by its own mapping. That checks, and the
 *   call the witness records then names the parameter's bound as the inner type maps it, which
 *   closing reads inside the outer type's instance, where the bound is the outer's: lowering
 *   finds no such bound. The limit is the binder's, here and there.
 * - Rejected: the site's own hypothesis (`UseSite.meetingEveryBound`), made per binder. A site's
 *   is a root's, part of what root goals are kept by for the whole program; this one arises inside
 *   a search, per requirement witnessed, so it would split every kept root answer by it.
 * - Rejected: mapping the bound where it is read, a parameter type carrying its mapped condition.
 *   A binder's requirements are found from the binder (known-requirements.ts), so every reader
 *   between the witness and the bound would have to carry the type instead.
 */

import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { byMeaning } from '../../../types/conditions/condition/keys.ts';
import { guaranteedBy } from '../../../types/conditions/reading/guarantees.ts';
import type { TypeKeys } from '../../../types/identity/type-keys/index.ts';
import { type Substitution, traitBoundOn } from '../../../types/parts/substitution.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import { mustHold } from '../../../types/type/answers.ts';
import { openKeyType, type Type } from '../../../types/type/index.ts';
import { parameterBounds } from '../parameter-bounds.ts';
import type { Meeting } from './meetings.ts';
import type { MappedBounds, Search } from './search.ts';
import { type TraitGoalAsked, traitGoalKey } from './witness-outcomes.ts';

/**
 * `search` choosing the witness of a requirement of those `typeParameters` of its own, its trait
 * mapped by `mapping`, beside those it was choosing already; itself for a requirement with none.
 */
export function choosingWitnessOf(
  search: Search,
  required: { readonly typeParameters: readonly TypeBinder[]; readonly mapping: Substitution },
): Search {
  const { typeParameters, mapping } = required;
  if (typeParameters.length === 0) {
    return search;
  }
  const key = [...mapping]
    .map(([mapped, type]) => `${byMeaning.type(openKeyType(mapped))}=${byMeaning.type(type)}`)
    .join(',');
  const own = new Map(search.own);
  for (const parameter of typeParameters) {
    const held = own.get(parameter);
    own.set(parameter, held === undefined || sameMapping(held, key) ? { mapping, key } : 'apart');
  }
  return { ...search, own };
}

function sameMapping(held: MappedBounds | 'apart', key: string): boolean {
  return held !== 'apart' && held.key === key;
}

/**
 * The type parameter `meeting`'s type is, of a requirement `search` is choosing the witness of,
 * where its bounds as that requirement's trait is mapped give the trait asked (`Search.own`): it
 * meets it through the bound's functions, as a type parameter does; undefined for any other type,
 * or a trait those bounds don't give, which it then meets or lacks as its bounds are written.
 */
export function ownMeeting(
  { site, type, traitBound }: Meeting,
  search: Search,
): TypeBinder | undefined {
  const own = ownParameterOf(type);
  const mapped = own === undefined ? undefined : search.own?.get(own);
  if (own === undefined || mapped === undefined || mapped === 'apart') {
    return undefined;
  }
  const { checker } = site;
  const rules = checker.typeRules;
  const { condition } = parameterBounds(checker, own, mapped.mapping);
  const given = guaranteedBy(condition).traits.map((each) => traitBoundOn(each, type, rules));
  return mustHold(rules.traitImplies(given, traitBound), 'fails') ? own : undefined;
}

/** The type parameter `type` is, standing whole; undefined for any other type. */
function ownParameterOf(type: Type): TypeBinder | undefined {
  const declaration =
    type.kind === 'parameter' && type.memberOf === undefined ? type.declaration : undefined;
  return declaration?.kind === 'TypeBinder' ? declaration : undefined;
}

/**
 * `traitGoalKey` within `search`: apart by its mapping for a type naming a type parameter of its
 * own, whose bounds that mapping decides (the banner).
 */
export function searchedGoalKey(keys: TypeKeys, search: Search, goal: TraitGoalAsked): string {
  const key = traitGoalKey(keys, goal);
  const mappings = openKeysIn(goal.type).flatMap((each) => {
    const mapped = each.kind === 'TypeBinder' ? search.own?.get(each) : undefined;
    return mapped === undefined ? [] : [mapped === 'apart' ? mapped : mapped.key];
  });
  return mappings.length === 0 ? key : `${key} mapping ${mappings.join(';')}`;
}
