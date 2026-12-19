/**
 * The app's code the platform runs live and needs the value of (a page's `load`, a rule): a start
 * that doesn't finish is a broken app, thrown, never an outcome to show.
 */

import { liveOutcome } from '../../bridge/program/calls.ts';
import type { HostExterns, World } from '../../bridge/program/world.ts';

/**
 * What the function `key` gives `args`, started live on `world`'s clock and seed with `externs`, as
 * JSON (a query, a page's `load`, a rule). A start that doesn't finish is a broken app, thrown.
 */
export async function startLive(
  world: World,
  key: string,
  args: readonly unknown[],
  externs: HostExterns,
): Promise<unknown> {
  const outcome = await liveOutcome(world, key, args, externs);
  if (outcome._type !== 'Returned') {
    throw new Error(`${key} ended ${outcome._type}.`);
  }
  return outcome.value;
}
