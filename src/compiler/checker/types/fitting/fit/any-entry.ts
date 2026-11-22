/**
 * Entering an `any` type (§8.2, proposal 21 design 4.2): fitting's one check beyond the algebra's
 * membership, a unique witness per member and constraint, which lowering builds the `any` value
 * from.
 */

import { constraintOn } from '../../parts/substitution.ts';
import { type AnyType, membersOf, type Type } from '../../type/index.ts';
import type { MetInstantiation } from '../met-instantiation.ts';
import type { Fitting } from './index.ts';

/**
 * Whether each type `found` enters `target` as, itself where it enters whole
 * (`Fitting.entersWhole`) else each member, meets every constraint of it by the instantiation the
 * program's one search finds (`Fitting.metInstantiation`), as `accepts` takes it: entering the
 * `any` type takes one instantiation met, and whether it may hold the value
 * (`TraitObjects.canHold`) any found at all.
 */
export function meetsEach(
  { found, target }: { readonly found: Type; readonly target: AnyType },
  fitting: Fitting,
  accepts: (met: MetInstantiation) => boolean,
): boolean {
  const entered = fitting.entersWhole(found, target) ? [found] : membersOf(found);
  return entered.every((member) =>
    target.constraints.every((constraint) =>
      accepts(fitting.metInstantiation(member, constraintOn(constraint, member, fitting))),
    ),
  );
}

/**
 * Whether a value of `found` enters the `any` type `target` (§8.2, proposal 21 design 4.2): each
 * member of it meets each constraint by one instantiation, the witness lowering builds the `any`
 * value from, so every value of it is one of `target`'s (Rule 1); meeting several is no fit. The
 * search answers both, so no question of the algebra is asked first: one would ask the search back.
 */
export function entersAny(found: Type, target: AnyType, fitting: Fitting): boolean {
  return meetsEach({ found, target }, fitting, (met) => met.kind === 'met');
}
