/**
 * Probes of what an inference found against the bounds of the type parameters it found them for
 * (conformance/parameter-bounds.ts judging each): a receiver's (members/receivers.ts) and a
 * candidate's ranked as declared (choice.ts). A probe whose inference left parameters open judges
 * only a parameter whose bounds mention none of them; the call's own instantiation judges the rest
 * once they are given.
 */

import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { isFailure } from '../../contexts/goals.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { typesNamedBy } from '../../types/conditions/reading/named-types.ts';
import type { Inference } from '../../types/inference/infer.ts';
import { tentativeIn } from '../../types/inference/system-reading.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import type { OpenKey } from '../../types/type/index.ts';
import { argumentWitnesses, parameterBounds } from '../conformance/parameter-bounds.ts';
import { type ArgumentGoals, rootGoalsAt } from '../conformance/witnesses/root-goals.ts';

/**
 * Whether the type parameters `inference` found meet their bounds, asked of `goals`, by default the
 * root goals. Each is judged as the call settles it so far; a parameter still open, settling to a
 * type still holding a variable, or whose bounds mention one, waits for the arguments that decide
 * it.
 */
export function foundMeetBounds(
  checker: CheckerContext,
  parameters: readonly TypeBinder[],
  inference: Inference,
  goals: ArgumentGoals = rootGoalsAt(searchSite(checker)),
): boolean {
  const substitution = inference.substitution();
  const isOpen = (parameter: OpenKey) =>
    inference.isUnknown(parameter) && inference.boundOf(parameter) === undefined;
  return parameters.every((parameter) => {
    // As the call settles it so far, as a `struct{…}` it decides; one still open waits.
    const bound = inference.boundOf(parameter);
    const found = bound === undefined ? undefined : tentativeIn(bound, inference.reading);
    if (found === undefined || mentionsAnyVariable(found)) {
      return true;
    }
    const bounds = parameterBounds(checker, parameter, substitution);
    return (
      typesNamedBy(bounds.condition).flatMap(openKeysIn).some(isOpen) ||
      !isFailure(argumentWitnesses(found, bounds, goals))
    );
  });
}
