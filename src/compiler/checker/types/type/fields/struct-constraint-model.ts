/**
 * A type match's struct pattern, resolved (§4.6): the fields its entries name, in name order as
 * every struct's fields are (§5.2), each an exact type or a constraint set, and what every other
 * field must be. Substituting one is ../../../resolution/type-matches/struct-constraint.ts's;
 * resolving one from syntax is ../../../constructs/declarations/bodies/struct-constraints.ts's.
 * Every declared bound is a `Condition` (../conditions.ts); phase 3 of type conditions makes a
 * pattern one too, and this goes.
 */

import type { TraitBound, Type } from '../index.ts';

/**
 * A struct constraint, resolved (§8.1): its named fields' rules, in name order, and the others'.
 */
export interface StructConstraintModel {
  readonly named: readonly NamedEntry[];
  readonly others: EntryRule | undefined;
}

/** An entry naming one field, and its rule. */
interface NamedEntry {
  readonly name: string;
  readonly rule: EntryRule;
}

/** What a constraint after `is` asks: traits, and struct constraints. */
export interface ConstraintSet {
  readonly traits: readonly TraitBound[];
  readonly structs: readonly StructConstraintModel[];
}

/** What an entry asks of a field's type: to be exactly `type`, or to meet a constraint set. */
export type EntryRule =
  | { readonly kind: 'type'; readonly type: Type }
  | ({ readonly kind: 'meets' } & ConstraintSet);
