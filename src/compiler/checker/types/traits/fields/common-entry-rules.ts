/**
 * What several fields' entry rules ask in common (§5.2 Key types): the exact type each gives, or
 * the traits every one of them meets, so a key naming any of them reads and calls alike.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { searchSite } from '../../../contexts/use-site.ts';
import { sameConstraint, sameNormalForm } from '../../identity/identity.ts';
import { constraintOn } from '../../parts/substitution.ts';
import type { EntryRule } from '../../type/fields/struct-constraint-model.ts';
import type { Constraint, Type } from '../../type/index.ts';
import { constraintsImply } from '../constraint-implication.ts';

/**
 * What each of several fields' rules asks, as one rule: the exact type every one of them gives,
 * when they all give the same one, so a key naming any of them reads and writes that type (§5.2 Key
 * types); else the traits any of them asks that every one of them meets (`rulesImply`), an exact
 * type by its own witnesses, so a call through the key finds a witness for each field.
 */
export function commonRules(
  checker: CheckerContext,
  each: readonly (readonly EntryRule[])[],
): readonly EntryRule[] {
  const exact = each.map((rules) => rules.find((rule) => rule.kind === 'type'));
  const [shared] = exact;
  if (
    shared !== undefined &&
    exact.every((rule) => rule !== undefined && sameNormalForm(rule.type, shared.type))
  ) {
    return [shared];
  }
  const asked = each.flatMap((rules) =>
    rules.flatMap((rule) => (rule.kind === 'meets' ? checker.entryTraitsOf(rule) : [])),
  );
  const site = searchSite(checker);
  const meets = (type: Type, constraint: Constraint) =>
    checker.rootGoals.witnesses(site, { type, constraint, onValues: false }) !== undefined;
  const traits = asked.filter(
    (trait, index) =>
      asked.findIndex((other) => sameConstraint(other, trait)) === index &&
      each.every((rules) => rulesImply(checker, rules, trait, meets)),
  );
  return traits.length === 0 ? [] : [{ kind: 'meets', traits, structs: [] }];
}

/**
 * Whether a field asked every one of `given`, the rules entries ask of it, meets `trait`: as its
 * exact type meets it (`meets`), `Self` that type, since a call through the key runs its own
 * witness; else as the traits asked imply it (`constraintsImply`).
 */
export function rulesImply(
  checker: CheckerContext,
  given: readonly EntryRule[],
  trait: Constraint,
  meets: (type: Type, constraint: Constraint) => boolean,
): boolean {
  const exact = given.find((rule) => rule.kind === 'type');
  if (exact !== undefined) {
    return meets(exact.type, constraintOn(trait, exact.type, checker.typeRules));
  }
  const traits = given.flatMap((rule) =>
    rule.kind === 'meets' ? checker.entryTraitsOf(rule) : [],
  );
  return constraintsImply(checker, traits, trait);
}
