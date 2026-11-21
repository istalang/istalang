/**
 * How a view of a body reads a fit the body recorded (surface/checked-body.ts `fitsOf`). The body as
 * checked reads the fit recorded. An instantiation of a generic body fits its own two types again,
 * rather than patching the recorded fit: substituting may collapse the union the value went into
 * (`T | Int` at `T = Int`, §8.1), merge its member into a wider one (`(T,) | (Int?,)` at `T = Int`,
 * proposal 21 Rule 4), or decide the layout of a meet or a difference over a type not known yet
 * (`T - None` at `T = Int?`), and only the two types as the instantiation makes them tell what the
 * value converts by. A body is checked once (§8.1), so the member of a union the check chose stays:
 * the value converts into it as its own type now fits it, then the member goes where the value is
 * expected as their two types fit, a member merged into a wider one by its parts.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../../check.ts';
import type { FitStep } from '../../../surface/checked-body.ts';
import { type Fit, isExact } from '../../../types/fitting/fit/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';

/** A value's fit and the two types the body recorded it between, as a view reads them. */
export interface FitBetween {
  readonly found: Type;
  readonly expected: Type;
  readonly fit: Fit;
}

/** The fits of the body as checked: the one recorded, none where it converts nothing. */
export function checkedFits({ expected, fit }: FitBetween): readonly FitStep[] {
  return isExact(fit) ? [] : [{ to: expected, fit }];
}

/**
 * The fits of an instantiation (the banner): `fit`, recorded in the generic body's own types, read
 * through `concrete`, `found` and `expected` being the instantiation's. A value the body keeps as it
 * is keeps its layout at every instantiation (fitting/as-is.ts), so it converts at none.
 */
export function instantiatedFits(
  { found, expected, fit }: FitBetween,
  { concrete, fitOf }: { readonly concrete: (type: Type) => Type } & Pick<Checker, 'fitOf'>,
): readonly FitStep[] {
  if (isExact(fit)) {
    return [];
  }
  const member = fit.into?.member;
  const reached = member === undefined ? found : concrete(member);
  const steps = member === undefined ? [] : [stepInto(found, reached, fitOf)];
  return [...steps, stepInto(reached, expected, fitOf)].filter(({ fit: step }) => !isExact(step));
}

/** The fit of a value of `from` into `to`, which the generic body's check makes sure exists. */
function stepInto(from: Type, to: Type, fitOf: Checker['fitOf']): FitStep {
  const fit =
    fitOf(from, to) ??
    unreachable(`${typeText(from)} fits ${typeText(to)}, as its generic body was checked.`);
  return { to, fit };
}
