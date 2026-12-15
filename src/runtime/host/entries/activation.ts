/**
 * Activating one context (§17.3): a host takes an instance of a deployed program, has it run what it
 * can until all of it waits, and lets it go, so a case waiting for days costs only its snapshot and
 * any runner may take it next.
 *
 * - **One instance.** The activation's world runs the instance and what it spawns there, reading
 *   any other only for its end (../durable-world.ts, scope). A host serializes activations of one
 *   instance (a lease); the runtime doesn't check it.
 * - **A host's call** into it runs an ista start, as live code's `rt.call(key) f(args)` does, but
 *   makes the context only when told to (`create`), so a mistyped key is refused rather than made
 *   empty. Its answer comes in the activation it ends in, maybe a later one (instances/host-answers.ts).
 * - **Jobs** of the instances it runs are served by the program's own job loop (`/std/runtime`
 *   `_serve`), in a live run named as the instance, over a runtime the activation opens and closes:
 *   what it is cut off from re-runs next time, at least once (§14).
 * - **Time.** What is due by the host's clock as it activates fires; no later timer is waited for.
 *   The host's answers its jobs await are waited for until nothing is left, or the host aborts.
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
import type {
  Advanced,
  Answer,
  LogRecord,
  StartOptions,
  WaitingPoint,
} from '../../instance-state.ts';
import { Refusal } from '../../refusal.ts';
import { Resource } from '../../run/objects/resource.ts';
import type { InstanceStore } from '../../store.ts';
import type { Budget } from '../binding.ts';
import type { HostExterns } from '../boundary/host-natives.ts';
import type { DurableWorld } from '../durable-world.ts';
import type { Resident, WorldProgram } from '../instances/resident.ts';
import { runUntil } from '../world-driving.ts';
import type { Hosting } from './hosting.ts';
import { inspectionOf, stateOf } from './standing.ts';
import { jsonIn, startOf } from './starts.ts';

/**
 * A host's call into the context it activates: the host's id of it, a start's key, its arguments,
 * and the options a context it makes keeps (§18).
 */
interface HostContextCall extends StartOptions {
  readonly id: string;
  readonly start: string;
  readonly arguments?: readonly unknown[];
  /** Whether the call makes the context when the store holds none. */
  readonly create?: boolean;
}

export interface ActivationOptions {
  readonly call?: HostContextCall;
  /** The budget of each step it runs, in place of the runtime's (§14, *Budgets*). */
  readonly budget?: Budget;
  /** The externs the activation binds the program's to (§17.2). */
  readonly externs?: HostExterns;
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

/** Activates the context `context` of `program`, as `options` say. */
export async function activate(
  hosting: Hosting,
  program: WorldProgram,
  context: string,
  { call, externs, signal, budget = hosting.binding.budget }: ActivationOptions,
): Promise<Activation> {
  const store = new Batch(hosting.binding.store);
  const logs: LogRecord[] = [];
  const reports = { logs: (records: readonly LogRecord[]) => logs.push(...records), panicked };
  const binding = { store, reports, ...(budget === undefined ? {} : { budget }) };
  const world = hosting.world({ externs, scope: context, binding });
  const held = world.residents.held(context);
  if (held !== undefined && held.program.hash !== program.hash) {
    throw new Refusal('otherProgram', `The context '${context}' runs another program.`);
  }
  if (call !== undefined) {
    called(world, program, context, { call, held });
  } else if (held === undefined) {
    throw new Refusal('unknownInstance', `The store holds no instance '${context}'.`);
  }
  const stopServing = servingJobs(world, program, context);
  await runUntil(world, () => false, { deadline: hosting.binding.clock.now(), signal });
  stopServing?.();
  world.drain();
  store.write();
  const resident = world.residents.get(context) ?? unreachable('An activated context is held.');
  return {
    state: stateOf(resident),
    spawned: world.residents
      .running()
      .map(({ name }) => name)
      .filter((name) => name !== context),
    logs,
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
    throw new Refusal('unknownInstance', `The store holds no instance '${context}' to call into.`);
  }
  const options =
    call.crashEveryAwait === undefined ? {} : { crashEveryAwait: call.crashEveryAwait };
  world.into.fromHost({ program, options }, context, {
    closure: closureValue(start.function, []),
    passed: passed.map((each) => jsonIn(program.tables, each)),
    hears: () => true,
    host: { call: call.id, encoder: start.encode },
  });
}

/**
 * Serves the jobs of the instances `world` runs with `program`'s job loop, as live code's open
 * runtime does (runtime.ista `Runtime.open`); what stops it, or none for a program that delegates
 * nothing and so has no loop.
 */
function servingJobs(
  world: DurableWorld,
  program: WorldProgram,
  name: string,
): (() => void) | undefined {
  const { purpose } = program.tables;
  const server = purpose.kind === 'program' ? purpose.jobServer : undefined;
  if (server === undefined) {
    return undefined;
  }
  const run = world.liveRun(program, name, () => undefined);
  const runtime = world.openServing(program);
  const handle = new Resource(run.newId(), runtimeType(program, server), BigInt(runtime), () =>
    world.close(runtime),
  ) as unknown as Value;
  const held = run.lifetimes.adopt(handle);
  const serving = run.callInstance({ kind: 'entry', function: server }, [held]) as Value;
  run.lifetimes.letGo(held);
  return () => {
    run.finish([serving]);
    world.endLive(run);
  };
}

/** The type of the runtime handle the job loop `server` takes, its parameter's (`_Runtime`). */
function runtimeType({ tables }: WorldProgram, server: number): number {
  const entry = tables.functions[server];
  const parameter = entry?.kind === 'code' ? entry.frame?.registers[0]?.type : undefined;
  return parameter?.kind === 'named'
    ? parameter.type
    : unreachable("A job loop takes its runtime's handle.");
}

/** A panic no call hears is the instance's state, which the activation's result says. */
const panicked = (): void => undefined;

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
