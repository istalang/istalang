/**
 * Which slots wait for what the call's other arguments give (applicability.ts `judgedArguments`):
 * a member parameter's argument fills it with one member of its union (§8.1), so where the union
 * names another type parameter, `T in R | String`, no argument can be told to be one until the
 * others have given `R`. Judged as written, `f(x, r)` would be refused where `f(r, x)` is taken.
 */

import { writtenMemberOf } from '../../../../syntax/types/conditions.ts';
import { unionStoodFor } from '../../../types/conditions/reading/open-bounds.ts';
import type { Fitting } from '../../../types/fitting/fit/index.ts';
import { mentions, mentionsAnyOf } from '../../../types/parts/type-parts.ts';
import type { OpenKey } from '../../../types/type/index.ts';
import { parameterType } from '../../../types/type/index.ts';
import type { ArgumentSlot } from './binding.ts';
import type { Takes } from './call-arguments.ts';

/** What says whether a slot waits, `takes`' type parameters read once; most have none it asks of. */
export function awaitsUnion(
  { typeParameters }: Pick<Takes, 'typeParameters'>,
  fitting: Fitting,
): (slot: ArgumentSlot | undefined) => boolean {
  const inferred = new Set<OpenKey>(typeParameters);
  const waiting = typeParameters.filter((parameter) => {
    const union = writtenMemberOf(parameter) && unionStoodFor(parameterType(parameter), fitting);
    return union !== undefined && mentionsAnyOf(union, inferred);
  });
  return (slot) =>
    slot !== undefined && waiting.some((parameter) => mentions(slot.type, parameter));
}
