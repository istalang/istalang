/**
 * Activating one instance (§17.3), a context or one spawned: a host takes it, has it run what it can
 * until all of it waits, and lets it go, so a case waiting for days costs only its snapshot and any
 * runner may take it next.
 *
 * - **One instance.** The activation's world runs the instance and what it spawns there, reading
 *   any other only for its end (../durable-world.ts, scope). A host serializes activations of one
 *   instance (a lease); the runtime doesn't check it.
 * - **A host's call** into it runs an ista start, as live code's `rt.call(key) f(args)` does, but
 *   makes the context only when told to (`create`), so a mistyped key is refused rather than made
 *   empty. Its answer comes in the activation it ends in, maybe a later one (instances/host-answers.ts).
 * - **Jobs** of the instances it runs are served by the program's own job loop (`/std/runtime`
 *   `_serve`), in a live run named as the instance, logging as the instance does, over a runtime
 *   the activation opens (`OpenRuntimes.serving`, the opening `Runtime.open` makes without a live
 *   opener to wait) and closes: what it is cut off from re-runs next time, at least once (§14).
 *   Running `Runtime.open` itself would need a live entry the program lowers only if it reaches it.
 * - **Time.** What is due by `now`, the host's clock unless it gives one, fires; no later timer is
 *   waited for. The host's answers its jobs await are waited for until none is pending, or the host
 *   aborts.
 * - **One batch.** What it commits reaches the host's store together as it ends (`InstanceStore`
 *   `writeSnapshots`); a failure before leaves the store as it was, and the next activation runs it
 *   again.
 * - Its result says where the instance stands and where it waits, the instances it spawned and those
 *   that ended (a host wakes whatever watches them), the log records it committed, and the answers of
 *   the host's calls that ended.
 * - Rejected: returning queued jobs for the host to run (a job is a closure in the snapshot, run
 *   only by activating), and buffering extern effects to the commit (§14 makes them untransactional;
 *   a host makes them idempotent by their effect keys instead).
 */

import { closureValue } from '../../../definition/values/builders.ts';
import type { Value } from '../../../definition/values/values.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Advanced, Answer, StartOptions, WaitingPoint } from '../../instance-state.ts';
import { Refusal } from '../../refusal.ts';
import { jobServerOf, runtimeHandle } from '../../run/capabilities.ts';
import type { InstanceStore } from '../../store.ts';
import type { HostEntry } from '../binding.ts';
import type { DurableWorld } from '../durable-world.ts';
import type { Resident } from '../instances/resident.ts';
import { unknownInstance } from '../instances/residents.ts';
import type { WorldProgram } from '../programs/program.ts';
import { runUntil } from '../world-driving.ts';
import type { EntryWorlds } from './entry-worlds.ts';
import { advancedOf, inspectionOf } from './standing.ts';
import { jsonIn, startOf } from './starts.ts';

/**
 * A host's call into the context it activates: the host's id of it, a start's key, its arguments,
 * and the options a context it makes keeps (§18).
 */
export interface HostContextCall extends StartOptions {
  readonly id: string;
  readonly start: string;
  readonly arguments?: readonly unknown[];
  /** Whether the call makes the context when the store holds none. */
  readonly create?: boolean;
}

export interface ActivationOptions extends HostEntry {
  readonly call?: HostContextCall;
  /** When it runs, in milliseconds since the Unix epoch: the runtime's clock's time by default. */
  readonly now?: bigint;
  /** Stops a wait for the host's answers to the instance's jobs. */
  readonly signal?: AbortSignal;
}

/** What an activation did (`Advanced`), what the host's calls answered, and what ended. */
export interface Activation extends Advanced {
  readonly answers: readonly Answer[];
  readonly waitingAt: readonly WaitingPoint[];
  /** The instances whose end it committed, which the host wakes whatever watches. */
  readonly ended: readonly string[];
}

/** Activates the instance `instance` of `program`, as `options` say. */
export async function activate(
  entryWorlds: EntryWorlds,
  program: WorldProgram,
  instance: string,
  { call, now, signal, ...entry }: ActivationOptions,
): Promise<Activation> {
  const { clock } = entryWorlds.binding;
  const at = now ?? clock.now();
  const store = new Batch(entryWorlds.binding.store);
  const { world, logs } = entryWorlds.instanceWorld(
    instance,
    entry,
    { store, clock: { now: () => at, until: clock.until } },
    program,
  );
  const held = world.residents.held(instance);
  if (held !== undefined && held.program.hash !== program.hash) {
    throw new Refusal('otherProgram', `The instance '${instance}' runs another program.`);
  }
  if (call !== undefined) {
    called(world, program, instance, { call, held });
  } else if (held === undefined) {
    throw unknownInstance(instance);
  }
  const stopServing = servingJobs(world, program, instance);
  await runUntil(world, () => false, { deadline: at, waitsForHost: true, signal });
  stopServing?.();
  world.drain();
  store.write();
  const resident = world.residents.get(instance) ?? unreachable('An activated instance is held.');
  return {
    ...advancedOf(world, resident, logs),
    answers: world.answers,
    waitingAt: inspectionOf(resident).waitingAt,
    ended: world.ended,
  };
}

/** Makes the host's `call` into `context`, held as `held` or made if the call may make it. */
function called(
  world: DurableWorld,
  program: WorldProgram,
  context: string,
  { call, held }: { readonly call: HostContextCall; readonly held: Resident | undefined },
): void {
  const passed = call.arguments ?? [];
  const start = startOf(program.tables, call.start, { count: passed.length, runs: 'context' });
  if (held === undefined && call.create !== true) {
    throw unknownInstance(context);
  }
  const options =
    call.crashEveryAwait === undefined ? {} : { crashEveryAwait: call.crashEveryAwait };
  world.into.fromHost({ program, options }, context, {
    closure: closureValue(start.function, []),
    passed: passed.map((each) => jsonIn(program.tables, each)),
    host: {
      call: call.id,
      // Lowering lists a start with no encoder only for a build's side call, a run of its own.
      encoder: start.encode ?? unreachable("A context's start has no encoder."),
    },
  });
}

/**
 * Serves the jobs of the instances `world` runs with `program`'s job loop, as live code's open
 * runtime does (runtime.ista `Runtime.open`), in a live run named `name`; what stops it, or none
 * for a program that delegates nothing and so has no loop.
 */
function servingJobs(
  world: DurableWorld,
  program: WorldProgram,
  name: string,
): (() => void) | undefined {
  const server = jobServerOf(program.tables);
  if (server === undefined) {
    return undefined;
  }
  const run = world.liveRun(program, name, (record) => world.binding.reports?.logs([record]));
  const handle = runtimeHandle(run, server.runtime, world.openServing(program));
  const held = run.lifetimes.adopt(handle);
  const serving = run.callInstance({ kind: 'entry', function: server.serve }, [held]) as Value;
  run.lifetimes.letGo(held);
  return () => {
    run.finish([serving]);
    world.endLive(run);
  };
}

/**
 * The host's store, its writes held back until the activation ends and then written as one batch;
 * read through what it holds back, so the activation reads what it committed.
 */
class Batch implements InstanceStore {
  readonly #store: InstanceStore;
  readonly #written = new Map<string, string>();

  constructor(store: InstanceStore) {
    this.#store = store;
  }

  readonly readDefinition = (hash: string): Uint8Array | undefined =>
    this.#store.readDefinition(hash);

  readonly writeDefinition = (hash: string, bytes: Uint8Array): void =>
    this.#store.writeDefinition(hash, bytes);

  readonly readLegend = (hash: string): string | undefined => this.#store.readLegend(hash);

  readonly writeLegend = (hash: string, text: string): void => this.#store.writeLegend(hash, text);

  readonly readSnapshot = (instance: string): string | undefined =>
    this.#written.get(instance) ?? this.#store.readSnapshot(instance);

  readonly writeSnapshots = (snapshots: ReadonlyMap<string, string>): void => {
    for (const [instance, text] of snapshots) {
      this.#written.set(instance, text);
    }
  };

  readonly instances = (): readonly string[] => [
    ...new Set([...this.#store.instances(), ...this.#written.keys()]),
  ];

  /** Writes what the activation committed to the host's store, one batch. */
  write(): void {
    if (this.#written.size > 0) {
      this.#store.writeSnapshots(this.#written);
    }
  }
}
