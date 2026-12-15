/**
 * A runtime under test (host/index.ts): time that moves only when the test says so, a store that
 * keeps every commit it was asked to write, and a fixed seed, so a run repeats.
 *
 * - A test starts a program's live `main` from its encoded Definition, as a host does, and reads how
 *   it ended: an outcome as the JSON text its start encoded (§17.4), as a host reads it.
 * - A run, or an instance the store keeps, that waits on nothing that can wake it fails the test:
 *   no host is left to wake it.
 */

import type { EncodedDefinition } from '../definition/definition.ts';
import { stdNatives } from '../stdlib/natives.ts';
import { ManualClock } from './clock.ts';
import type { HostBinding, HostEntry } from './host/binding.ts';
import type { HostExterns } from './host/boundary/host-natives.ts';
import type { Activation } from './host/entries/activation.ts';
import type { DeployedProgram } from './host/entries/programs.ts';
import { createRuntime, type Runtime } from './host/index.ts';
import type { InstanceState } from './instance-state.ts';
import type { FullNativeContext } from './natives/index.ts';
import { seedBytes } from './random-draws.ts';
import { type InstanceStore, memoryStore } from './store.ts';

/** A store that also keeps what was written to it, in order: snapshot texts, and Definition hashes. */
export interface RecordingStore extends InstanceStore {
  readonly commits: readonly string[];
  readonly definitions: readonly string[];
}

export function recordingStore(inner: InstanceStore = memoryStore()): RecordingStore {
  const commits: string[] = [];
  const definitions: string[] = [];
  return {
    ...inner,
    commits,
    definitions,
    writeSnapshots: (snapshots) => {
      commits.push(...snapshots.values());
      inner.writeSnapshots(snapshots);
    },
    writeDefinition: (hash, bytes) => {
      definitions.push(hash);
      inner.writeDefinition(hash, bytes);
    },
  };
}

/** The seed of a test runtime's host, so the random values of the instances it makes repeat (§19.2). */
export const testSeed = new Uint8Array(seedBytes);

/** A test runtime's host binding, every part of it defaulted, its store recording, its clock manual. */
interface TestRuntimeOptions extends Partial<Omit<HostBinding, 'store' | 'clock'>> {
  readonly store?: RecordingStore;
  readonly clock?: ManualClock;
  /** The externs bound to every call that runs code. */
  readonly externs?: HostExterns;
}

export interface TestRuntime {
  /** The runtime, binding the test's externs to every call that runs code. */
  readonly runtime: Runtime;
  readonly store: RecordingStore;
  readonly clock: ManualClock;
  /** Activates `instance` with no call (activation.ts), as a host wakes one. */
  readonly wake: (instance: string) => Promise<Activation>;
  /**
   * The program that started `instance`: the one deployed through `runtime` and started under
   * that name, which a live run, kept by no runtime, needs to read its outcome; else the runtime's.
   */
  readonly programOf: (instance: string) => DeployedProgram;
}

/**
 * A runtime on the std natives, a recording store and a manual clock, unless told otherwise; its
 * holders in the test mode `holderTestMode` says.
 */
export function testRuntime({
  natives = stdNatives,
  store = recordingStore(),
  clock = new ManualClock(),
  externs = {},
  seed = testSeed,
  reports,
  budget,
  holderTestMode,
}: TestRuntimeOptions = {}): TestRuntime {
  const inner = createRuntime({
    natives,
    store,
    clock,
    seed,
    ...(reports === undefined ? {} : { reports }),
    ...(budget === undefined ? {} : { budget }),
    ...(holderTestMode === undefined ? {} : { holderTestMode }),
  });
  /** What a host call gives, `externs` bound unless it binds its own. */
  const entry = <Entry extends HostEntry>(given?: Entry) => ({ externs, ...given });
  const binding = (program: DeployedProgram): DeployedProgram => ({
    ...program,
    start: (instance, request) => program.start(instance, entry(request)),
    activate: (context, options) => program.activate(context, entry(options)),
  });
  const starters = new Map<string, DeployedProgram>();
  const deploy: Runtime['deploy'] = (encoded) => {
    const program = binding(inner.deploy(encoded));
    return {
      ...program,
      start: async (instance, request) => {
        starters.set(instance, program);
        return await program.start(instance, request);
      },
    };
  };
  const programOf = (instance: string) => binding(inner.programOf(instance));
  return {
    runtime: {
      ...inner,
      deploy,
      programOf,
      retry: (instance, given) => inner.retry(instance, entry(given)),
      terminate: (instance, given) => inner.terminate(instance, entry(given)),
    },
    store,
    clock,
    wake: async (instance) => await programOf(instance).activate(instance),
    programOf: (instance) => starters.get(instance) ?? programOf(instance),
  };
}

/** How an instance nothing will wake again ended, an outcome read as its JSON text. */
type Ended =
  | Exclude<InstanceState, { kind: 'waiting' | 'ready' | 'finished' }>
  | { readonly kind: 'finished'; readonly outcome: string };

/** How `instance`, in `state`, which nothing will wake again, ended. */
function endedOf(test: TestRuntime, instance: string, state: InstanceState): Ended {
  if (state.kind === 'waiting' || state.kind === 'ready') {
    throw new Error(`Instance ${instance} waits on nothing that can wake it.`);
  }
  if (state.kind !== 'finished') {
    return state;
  }
  return { kind: 'finished', outcome: test.programOf(instance).outcomeText(state) };
}

/**
 * Deploys `encoded` and starts its live `main`, or the start `request` names, under the name
 * `instance`, a run that drives its contexts itself and has ended once its start returns; how it
 * ended.
 */
export async function startToEnd(
  test: TestRuntime,
  encoded: EncodedDefinition,
  {
    instance = 'test',
    ...request
  }: NonNullable<Parameters<DeployedProgram['start']>[1]> & { readonly instance?: string } = {},
): Promise<Ended> {
  const { state } = await test.runtime.deploy(encoded).start(instance, request);
  return endedOf(test, instance, state);
}

/** A context for natives that never use theirs; touching it is a bug in the test. */
export const unusedContext: FullNativeContext = new Proxy({} as FullNativeContext, {
  get: (_target, property) => {
    throw new Error(`The native read its context's ${String(property)}.`);
  },
});
