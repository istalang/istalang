/**
 * Capabilities a run refuses (§5.1): a build's side run, which the checker runs while it checks a
 * constant's call, refuses the clock, random values, the log and a host's externs, so what a
 * constant computes depends on its program and environment alone (orm-foundations design §2).
 *
 * - Refused where the capability is reached, never by a mark on the code: a native reading the
 *   clock refuses through the one `now` every native reads, a host extern through the native it
 *   lacks, so a native added later is covered with no table to edit.
 * - A refusal is a panic of a class of its own, as running out of fuel is, so a run's end says which
 *   capability it refused (`RunFailure`'s `refused`) without reading its message; it ends the run
 *   where it stands, as any panic does, its trace showing where.
 */

import { failureMessage } from '../../../foundation/language/failure-messages.ts';
import type { RefusedCapability } from '../../../foundation/language/run-failure.ts';
import { Panic } from '../../natives/panic.ts';

export class CapabilityRefused extends Panic {
  readonly capability: RefusedCapability;

  constructor(capability: RefusedCapability) {
    super(failureMessage({ kind: 'refused', capability, trace: '' }));
    this.capability = capability;
  }
}

/** The capabilities a run refuses; none by default. */
export type Refusing = ReadonlySet<RefusedCapability>;

/** Panics with `capability` refused where `refusing` holds it. */
export function requireAllowed(
  refusing: Refusing | undefined,
  capability: RefusedCapability,
): void {
  if (refusing?.has(capability) === true) {
    throw new CapabilityRefused(capability);
  }
}
