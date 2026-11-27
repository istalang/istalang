/**
 * A struct constraint's model (§8.1), the part of the type model constraints after `is` share: the
 * fields its entries name, in name order as every struct's fields are (§5.2), each an exact type or
 * a constraint set, and what every other field must be. Substituting, comparing and spelling one is
 * ../../parts/struct-constraint.ts's; resolving one from syntax is
 * ../../traits/struct-constraints.ts's.
 */

import type { Constraint, Type } from '../index.ts';

/**
 * A struct constraint, resolved (§8.1): its named fields' rules, in name order, and the others'.
 */
export interface StructConstraintModel {
  readonly named: readonly NamedEntry[];
  readonly others: EntryRule | undefined;
}

/** An entry naming one field, and its rule. */
export interface NamedEntry {
  readonly name: string;
  readonly rule: EntryRule;
}

/** What a constraint after `is` asks: traits, and struct constraints. */
export interface ConstraintSet {
  readonly traits: readonly Constraint[];
  readonly structs: readonly StructConstraintModel[];
}

/**
 * What a trait's associated type requirement bounds it by (§8.2): constraints, or the union after
 * `in`, which it stands for one member of (`type Mode in Persistence`).
 */
export interface AssociatedBounds extends ConstraintSet {
  readonly memberOf: Type | undefined;
}

/** What an entry asks of a field's type: to be exactly `type`, or to meet a constraint set. */
export type EntryRule =
  | { readonly kind: 'type'; readonly type: Type }
  | ({ readonly kind: 'meets' } & ConstraintSet);

/**
 * Every type `set` names: the member union it is bounded by, its traits' arguments and its entries'
 * types, at any depth. The one walk of a bound's types.
 */
export function typesNamedBy(
  set: ConstraintSet & { readonly memberOf?: Type | undefined },
): readonly Type[] {
  const ofRule = (rule: EntryRule | undefined): readonly Type[] => {
    if (rule === undefined) {
      return [];
    }
    return rule.kind === 'type' ? [rule.type] : typesNamedBy(rule);
  };
  return [
    ...(set.memberOf === undefined ? [] : [set.memberOf]),
    ...set.traits.flatMap((trait) => trait.arguments),
    ...set.structs.flatMap((model) =>
      [...model.named.map((entry) => entry.rule), model.others].flatMap(ofRule),
    ),
  ];
}
