/**
 * A type `match` use's cases matched against its subject (§4.6): its declaration's parameters given
 * their arguments, each type in a pattern or a case rebuilt by the rules, so every use of a type
 * `match` in it reduces as far as it allows.
 */

import type { CheckerContext } from '../../contexts/context.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { conditionTypesMapped } from '../../types/conditions/condition/index.ts';
import { admitsUnion } from '../../types/conditions/reading/guarantees.ts';
import { type Substitution, substitute } from '../../types/parts/substitution.ts';
import { mapChildren } from '../../types/parts/type-parts.ts';
import { standingTypeParameterOf, type Type } from '../../types/type/index.ts';
import type { CaseForm, TypeMatchForm } from '../../types/written/matches/type-match.ts';
import { silentAsking } from '../conformance/conformance.ts';
import { type Met, meets } from '../meets/index.ts';

/** A use's type match, its parameters' arguments, and the subject they give it. */
export interface MatchInstance {
  readonly form: TypeMatchForm;
  readonly substitution: Substitution;
  readonly subject: Type;
}

/**
 * Whether `subject`, matched whole, meets `form`'s pattern (proposal 22, Rule 7), with its
 * declaration's parameters given their arguments, each type in it rebuilt as `instantiated` does.
 */
export function caseMet(
  checker: CheckerContext,
  subject: Type,
  { pattern }: CaseForm,
  substitution: Substitution,
): Met {
  const instance = conditionTypesMapped(
    pattern,
    (type) => instantiated(checker, type, substitution),
    checker.typeRules,
  );
  return meets(subject, instance, silentAsking(searchSite(checker)));
}

/**
 * `type` with `substitution` applied, every use of a type `match` in it reduced as far as it
 * allows: a case's type and patterns resolve with the uses in them unreduced
 * (types/written/matches/type-match.ts), so with nothing to substitute it is still built again by
 * the rules at every level, each computed type reduced as far as its parts allow.
 */
export function instantiated(
  checker: CheckerContext,
  type: Type,
  substitution: Substitution,
): Type {
  const rules = checker.typeRules;
  const rebuilt = (part: Type): Type => mapChildren(part, rebuilt, rules);
  return substitution.size === 0 ? rebuilt(type) : substitute(type, substitution, rules);
}

/**
 * Whether `type`, not known yet, may become a union, which would distribute (§4.6): any type
 * parameter or computed type may, but one member of a union (`K in U`, a mapped key), a pack, and a
 * type its condition makes one member or a struct (`admitsUnion`).
 */
export function mayBecomeUnion(checker: CheckerContext, type: Type): boolean {
  if (type.kind === 'mapped') {
    return false;
  }
  if (type.kind !== 'parameter' && type.kind !== 'variable') {
    return true;
  }
  const declaration = standingTypeParameterOf(type);
  if (type.memberOf !== undefined || declaration === undefined) {
    return type.memberOf === undefined;
  }
  return !declaration.isPack && admitsUnion(checker.conditionOf(declaration));
}
