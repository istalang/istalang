/**
 * Fitting as unit tests of types/ use it, built without checking a program: no `any` type is met,
 * no struct converts into an anonymous struct and every declaration is invariant, while its futures are the
 * std modules' own, so an async function's type is the one every program has (§6.4).
 */

import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { checkedApart } from '../../../check.test-kit.ts';
import { structuralProjection } from '../../type/fields/field-projections.ts';
import { futuresOf } from '../../type/functions/futures.ts';
import { noProgramRules } from '../../type/type-rules.test-kit.ts';
import type { Fitting } from './index.ts';

/** A program declaring nothing beside the std modules, checked. */
const checkerApart = checkedApart(stdProgramOf({ 'main.ista': '' }));

/** Fitting in a program declaring nothing beside the std modules, none of whose types it reads. */
export const fittingApart: Fitting = {
  ...noProgramRules,
  isDecimal: () => false,
  decimalConstant: () => ({ kind: 'outOfRange' }),
  ...futuresOf(checkerApart),
  metInstantiation: () => ({ kind: 'none' }),
  proposedInstantiations: () => [],
  anonymousStructOf: structuralProjection(() => undefined),
  wellKnownBareType: checkerApart.typeRules.wellKnownBareType,
  varianceOf: () => [],
  packageOf: () => undefined,
};
