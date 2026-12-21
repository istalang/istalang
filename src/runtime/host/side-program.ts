/**
 * The runner of side programs (definition/runs/side-programs.ts): the build's compiled code, run in
 * process as a host starts a program (../program.ts), each start on its own, so one start's failure
 * leaves the others' ends whole; run now, each a simple call returning at once. The one module past
 * the runtime's own that compiles a Definition in process for a build (`.dependency-cruiser.mjs`),
 * so there is no second way to run code at build time.
 *
 * - **One policy for every side program** (orm-foundations design §2): each run refuses the clock,
 *   random values, the log and a host's externs (run/executions/refused-capabilities.ts), so what a
 *   build computes depends on its program and environment alone, and each start may spend `fuel`
 *   (§14), so a call that never ends fails as out of fuel rather than hanging the build. The
 *   leaves' codecs reach none of them.
 * - Its natives are given by the composition root: the runtime can't import the std's.
 */

import type { SideProgramRunner } from '../../definition/runs/side-programs.ts';
import { keyedTablesOf } from '../../definition/tables/run-tables.ts';
import { realTime } from '../clock.ts';
import type { Natives } from '../natives/index.ts';
import { startLiveNow } from '../program.ts';
import { freshSeed } from '../random-draws.ts';
import { compiledInProcess } from '../run/compiled/in-process.ts';
import type { Refusing } from '../run/executions/refused-capabilities.ts';

/** What a side program's start may spend unless a build says more: about a second of work. */
export const defaultSideFuel = 50_000_000;

/** What every side run refuses (the banner). */
const refusing: Refusing = new Set(['clock', 'random', 'log', 'host']);

/** The runner starting each side program's starts on `natives`, each spending `fuel` at most. */
export function sideProgramRunner(
  natives: Natives,
  { fuel = defaultSideFuel }: { readonly fuel?: number } = {},
): SideProgramRunner {
  return {
    run: ({ definition, keys }) => {
      const keyed = keyedTablesOf({ definition });
      const live = { code: compiledInProcess(definition) };
      return keys.map((key) => {
        // Neither is read: a side run refuses both; a start binds them all the same.
        const binding = { natives, clock: realTime, seed: freshSeed(), refusing };
        return startLiveNow(keyed, binding, { key, budget: { fuel } }, live).end;
      });
    },
  };
}
