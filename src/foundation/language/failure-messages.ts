/**
 * What a run's failure says (run-failure.ts), as a panic's message reads (§12): a panic its own,
 * the others the language's words, so a host shown only text reads each the same everywhere.
 */

import type { RefusedCapability, RunFailure } from './run-failure.ts';

/** What a step past its fuel says (§14). */
export const outOfFuelMessage = 'A step ran longer than its budget allows.';

/** What each refused capability is called wherever a message names it, a diagnostic's among them. */
export const capabilityNames = {
  clock: 'the clock',
  random: 'random values',
  log: 'the log',
  host: "a host's externs",
} as const satisfies Record<RefusedCapability, string>;

/** What `failure` says. */
export function failureMessage(failure: RunFailure): string {
  switch (failure.kind) {
    case 'panicked':
      return failure.message;
    case 'refused':
      return `This run can't use ${capabilityNames[failure.capability]}.`;
    case 'outOfFuel':
      return outOfFuelMessage;
    default:
      return failure satisfies never;
  }
}
