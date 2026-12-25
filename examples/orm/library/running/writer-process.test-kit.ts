/**
 * The process a killed write runs in (killed-write.test-kit.ts), as `node` starts it: one start of a program over a store
 * on disk and a database, killing itself where the request says. It prints what the program gave and the steps it took.
 */

import { readFileSync } from 'node:fs';
import process from 'node:process';
import { directoryStore } from '../../../../src/cli/directory-store.ts';
import { readDefinition } from '../../../../src/definition/definition.ts';
import { realTime } from '../../../../src/runtime/clock.ts';
import { createRuntime } from '../../../../src/runtime/host/index.ts';
import { freshSeed } from '../../../../src/runtime/random-draws.ts';
import type { InstanceStore } from '../../../../src/runtime/store.ts';
import { stdNatives } from '../../../../src/stdlib/natives.ts';
import { databaseExterns } from '../host/database.ts';
import { driverAt } from '../host/environment.ts';
import { type Interruption, unreliable } from '../host/unreliable.test-kit.ts';

/** What the process is asked, as JSON in its one argument. */
export interface WriterRequest {
  readonly address: string;
  /** The directory its store is. */
  readonly store: string;
  /** The file of the program's Definition, and the key of the start it runs. */
  readonly definition: string;
  readonly start: string;
  /** The step it kills itself at, the first being 1, before it happens or after; it lives where there is none. */
  readonly dies?: { readonly at: number; readonly when: Interruption['when'] };
}

const request = JSON.parse(process.argv.at(-1) ?? '') as WriterRequest;
const steps: string[] = [];

/** Counts a step; what interrupts it, where it is the last. */
function reached(step: string): Interruption | undefined {
  steps.push(step);
  const { dies } = request;
  return dies === undefined || steps.length !== dies.at
    ? undefined
    : { when: dies.when, by: () => process.kill(process.pid, 'SIGKILL') };
}

/** `store`, each commit into it a step. */
function stepping(store: InstanceStore): InstanceStore {
  return {
    ...store,
    writeSnapshots: (snapshots) => {
      const interruption = reached('keep');
      if (interruption?.when === 'before') {
        interruption.by();
      }
      store.writeSnapshots(snapshots);
      if (interruption?.when === 'after') {
        interruption.by();
      }
    },
  };
}

const driver = unreliable(driverAt(request.address));
driver.interrupt = ({ call }) => reached(call);
const runtime = createRuntime({
  natives: stdNatives,
  store: stepping(directoryStore(request.store)),
  clock: realTime,
  seed: freshSeed(),
});
const deployed = runtime.deploy(readDefinition(readFileSync(request.definition)));
const { state } = await deployed.start('main', {
  function: request.start,
  externs: databaseExterns({ main: driver }),
});
if (state.kind !== 'finished') {
  throw new Error(`The program didn't finish: ${JSON.stringify(state)}`);
}
process.stdout.write(JSON.stringify({ outcome: deployed.outcomeText(state), steps }));
await driver.close();
