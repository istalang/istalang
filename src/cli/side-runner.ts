/**
 * The runner of what a build runs as it compiles (definition/runs/side-programs.ts): a constant's
 * call (§5.1), the interface's leaves, on the std's natives and no host's. Loaded when a command
 * first compiles, so one that doesn't (`fmt`, the package manager) never loads the runtime and the
 * std's natives.
 */

import type { SideProgramRunner } from '../definition/runs/side-programs.ts';

/** The runner of a command's side programs, each start spending `fuel` at most, if given. */
export async function loadedSideRunner(fuel?: number): Promise<SideProgramRunner> {
  const [{ sideProgramRunner }, { stdNatives }] = await Promise.all([
    import('../runtime/host/side-program.ts'),
    import('../stdlib/natives.ts'),
  ]);
  return sideProgramRunner(stdNatives, fuel === undefined ? {} : { fuel });
}
