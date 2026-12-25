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
import { type Search, type TraitGoalAsked, traitGoalKey } from './witness-outcomes.ts';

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
  const merged = new Map([...(search.own?.mapping ?? []), ...mapping]);
  const key = [...merged]
    .map(([mapped, type]) => `${byMeaning.type(openKeyType(mapped))}=${byMeaning.type(type)}`)
    .join(',');
  const parameters = [...(search.own?.parameters ?? []), ...typeParameters];
  return { ...search, own: { parameters, mapping: merged, key } };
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
  const own = ownParameterIn(search, type);
  if (own === undefined || search.own === undefined) {
    return undefined;
  }
  const { checker } = site;
  const rules = checker.typeRules;
  const { condition } = parameterBounds(checker, own, search.own.mapping);
  const given = guaranteedBy(condition).traits.map((each) => traitBoundOn(each, type, rules));
  return mustHold(rules.traitImplies(given, traitBound), 'fails') ? own : undefined;
}

/** The type parameter of `search`'s own (`Search.own`) that `type` is; undefined for any other. */
function ownParameterIn(search: Search, type: Type): TypeBinder | undefined {
  const declaration =
    type.kind === 'parameter' && type.memberOf === undefined ? type.declaration : undefined;
  return declaration?.kind === 'TypeBinder' && search.own?.parameters.includes(declaration) === true
    ? declaration
    : undefined;
}

/**
 * `traitGoalKey` within `search`: apart by its mapping for a type naming a type parameter of its
 * own, whose bounds that mapping decides (the banner).
 */
export function searchedGoalKey(keys: TypeKeys, search: Search, goal: TraitGoalAsked): string {
  const key = traitGoalKey(keys, goal);
  const { own } = search;
  const named =
    own !== undefined &&
    openKeysIn(goal.type).some(
      (each) => each.kind === 'TypeBinder' && own.parameters.includes(each),
    );
  return named ? `${key} mapping ${own.key}` : key;
}
