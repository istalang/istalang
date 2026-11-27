/**
 * A chosen function, complete: what instantiating it settled (conformance/conformance.ts), read by
 * every step of resolution that applies a call.
 */

import type { Witnesses } from '../surface/calls/resolved-call.ts';
import type { Substitution } from '../types/parts/substitution.ts';
import type { Type } from '../types/type/index.ts';

/** A chosen function, complete: its type arguments, and the witnesses of its constraints. */
export interface ChosenInstantiation {
  readonly typeArguments: readonly Type[];
  readonly substitution: Substitution;
  readonly witnesses: Witnesses;
}
