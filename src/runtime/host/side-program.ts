/**
 * The runner of side programs (definition/runs/side-programs.ts): the build's compiled code, run in
 * process as a host starts a program (../program.ts), each start on its own, so one start's failure
 * leaves the others' ends whole. The one module past the runtime's own that compiles a Definition
 * in process for a build (`.dependency-cruiser.mjs`), so there is no second way to run code at
 * build time.
 *
 * - Its natives are given by the composition root: the runtime can't import the std's.
 */

import type { SideProgramRunner } from '../../definition/runs/side-programs.ts';
import { keyedTablesOf } from '../../definition/tables/run-tables.ts';
import { realTime } from '../clock.ts';
import type { Natives } from '../natives/index.ts';
import { startLive } from '../program.ts';
import { seedBytes } from '../random-draws.ts';
import { compiledInProcess } from '../run/compiled/in-process.ts';

/** The runner starting each side program's starts on `natives`. */
export function sideProgramRunner(natives: Natives): SideProgramRunner {
  return {
    run: async ({ definition, keys }) => {
      const keyed = keyedTablesOf({ definition });
      const live = { code: compiledInProcess(definition) };
      const ended = keys.map(async (key) => {
        const binding = {
          natives,
          clock: realTime,
          seed: crypto.getRandomValues(new Uint8Array(seedBytes)),
        };
        return (await startLive(keyed, binding, { key }, live)).end;
      });
      return await Promise.all(ended);
    },
  };
}
