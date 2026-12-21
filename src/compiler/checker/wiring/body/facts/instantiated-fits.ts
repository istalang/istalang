/**
 * How an instantiation reads a conversion its generic body recorded (surface/body/checked-body.ts
 * `FitStep`): it fits its own two types again, rather than patching the recorded fit, since
 * substituting may collapse the union the value went into (`T | Int` at `T = Int`, §8.1), merge its
 * member into a wider one (`(T,) | (Int?,)` at `T = Int`, proposal 21 Rule 4), or decide the layout
 * of a meet or a difference over a type not known yet (`T - None` at `T = Int?`), and only the two
 * types as the instantiation makes them tell what the value converts by. A body is checked once
 * (§8.1), so the member of a union the check chose stays: the value converts into it as its own type
 * now fits it, then the member goes where the value is expected as their two types fit, a member
 * merged into a wider one by its parts.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../../check.ts';
import type { FitStep } from '../../../surface/body/checked-fit.ts';
import { instantiatedPairs } from '../../../surface/body/instantiated-conversions.ts';
import { numericType } from '../../../surface/declared/constants/literal-forms.ts';
import type { PartPair } from '../../../types/fitting/conversion-parts.ts';
import { isExact } from '../../../types/fitting/fit/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { unfolded } from '../../../types/type/recursive-types.ts';

/**
 * The steps `step`, recorded in the generic body's own types, takes at the instantiation `concrete`
 * makes types for (the banner). A value the body keeps as it is keeps its layout at every
 * instantiation (fitting/as-is.ts), so a step converting nothing is none.
 */
export function instantiatedFits(
  { from, to, fit }: FitStep,
  { concrete, fitOf }: { readonly concrete: (type: Type) => Type } & Pick<Checker, 'fitOf'>,
): readonly FitStep[] {
  const found = concrete(from);
  const expected = concrete(to);
  if (fit.conversion.kind === 'numeric') {
    const made = numericType(fit.conversion.value);
    const built = { from: found, to: made, fit: { conversion: fit.conversion } };
    const into = stepInto({ from: made, to: expected }, fitOf);
    return isExact(into.fit) ? [built] : [built, into];
  }
  const pairs = instantiatedPairs({ from, to, member: fit.into?.member }, concrete);
  const steps = pairs.intoMember === undefined ? [] : [stepInto(pairs.intoMember, fitOf)];
  const into = stepInto(pairs.into, fitOf);
  const kept = fit.into === undefined ? into : intoUnionAlways(into);
  return [...steps, kept].filter((step) => !isExact(step.fit));
}

/**
 * `step`, of a value the generic body puts into a union: still a step into that union where the
 * instantiation made the value one already (`T` into `T?` at `T = Int?`), since what the body does
 * is the same in every instance; how it lands is the instance's own (lowering/values/members/).
 */
function intoUnionAlways(step: FitStep): FitStep {
  const union = unfolded(step.to);
  return isExact(step.fit) && union.kind === 'union'
    ? { ...step, fit: { conversion: { kind: 'none' }, into: { union } } }
    : step;
}

/** The step of a value of `from` into `to`, which the generic body's check makes sure exists. */
function stepInto({ from, to }: PartPair, fitOf: Checker['fitOf']): FitStep {
  const fit =
    fitOf(from, to) ??
    unreachable(`${typeText(from)} fits ${typeText(to)}, as its generic body was checked.`);
  return { from, to, fit };
}
