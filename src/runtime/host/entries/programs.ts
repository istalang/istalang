/**
 * Deployed programs (§17.1): what a host starts of a program by key, with its arguments as JSON, and
 * the contexts of it a host activates (activation.ts). Each runs in a world of its own, bound to the
 * externs the host gives with it (entry-worlds.ts).
 *
 * - A start runs on a turn of its own, as every host call does (apart-calls.ts).
 * - A host starts live or simple code only, as a live run: in memory, never written to the store,
 *   its promise settling with how it ended, at once when its root call returns (§18). Ista code
 *   runs in the contexts live code calls (§17.1), each an instance of the world, which a start's
 *   options (`crashEveryAwait`, §18) hold for.
 * - What crosses is JSON: arguments are decoded by the start entry, and the outcome encoded by
 *   the start's encoder, its type's codec, the moment the root call's outcome settles; an outcome
 *   JSON can't hold refuses the start, once the run finished.
 * - A host's misuse of a resolver panics the run, even in the step its root returned in
 *   (runtime/natives/run-capabilities.ts `HostFilling`).
 * - A start ends once, as a `LiveEnd` (definition/run/live-ends.ts), its failure typed; a host
 *   reads it as an instance's state (`Advanced`), and a live start (runtime/program.ts) as itself.
 * - A start of simple code may also run now (`startRunNow`), off a turn of its own: the build's
 *   side calls (definition/run/side-programs.ts), which the checker runs while it checks, and
 *   checking is synchronous. Both run one body (`starting`), which yields its root call's outcome to
 *   settle: a host's start waits on it, one run now has nothing to wait on, simple code returning at
 *   once.
 */

import { encodeJson } from '../../../definition/formats/codec.ts';
import type { LiveEnd } from '../../../definition/run/live-ends.ts';
import type { RunTables } from '../../../definition/run/run-tables.ts';
import type { Value } from '../../../definition/values/values.ts';
import { failureMessage } from '../../../foundation/language/failure-messages.ts';
import type { RunFailure } from '../../../foundation/language/run-failure.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type {
  Advanced,
  Finished,
  InstanceState,
  LogRecord,
  StartOptions,
} from '../../instance-state.ts';
import { Refusal } from '../../refusal.ts';
import { Future } from '../../run/objects/future.ts';
import type { Run } from '../../run/run.ts';
import type { HostEntry } from '../binding.ts';
import type { DurableWorld } from '../durable-world.ts';
import { keptOutcome } from '../instances/answering.ts';
import type { WorldProgram } from '../programs/program.ts';
import { runUntil } from '../world-driving.ts';
import { type Activation, type ActivationOptions, activate } from './activation.ts';
import { calledApart } from './apart-calls.ts';
import type { EntryWorlds } from './entry-worlds.ts';
import { functionNamed, jsonIn, jsonOut, startOf } from './starts.ts';

/**
 * What a host asks a start for: which function, with what JSON arguments, how it runs, and what it
 * binds (`HostEntry`).
 */
interface StartRequest extends StartOptions, HostEntry {
  readonly function?: string | undefined;
  readonly arguments?: readonly unknown[];
}

/** A start's end, with the records it logged. */
export interface StartRun {
  readonly end: LiveEnd;
  readonly logs: readonly LogRecord[];
}

export interface DeployedProgram {
  readonly hash: string;
  readonly tables: RunTables;
  /** Starts the function `request` names, `main` by default, as the live run `name`. */
  readonly start: (name: string, request?: StartRequest) => Promise<Advanced>;
  /** `start`, ended as itself rather than as an instance's state. */
  readonly startRun: (name: string, request?: StartRequest) => Promise<StartRun>;
  /** `startRun` of simple code, run now: its root call returns at once (the banner). */
  readonly startRunNow: (name: string, request?: StartRequest) => StartRun;
  /** Activates the context `context` of the program, as `options` say (activation.ts). */
  readonly activate: (context: string, options?: ActivationOptions) => Promise<Activation>;
  /** A finished instance's outcome as JSON text. */
  readonly outcomeText: (finished: Finished) => string;
}

/** `program`, deployed to `entryWorlds`'s runtime: what a host starts, activates and reads of it. */
export function deployed(entryWorlds: EntryWorlds, program: WorldProgram): DeployedProgram {
  const { tables, hash } = program;
  const worldOf = (request: StartRequest) => entryWorlds.world(request, { running: program });
  const startRun = (name: string, request: StartRequest = {}) =>
    calledApart(() => started(worldOf(request), program, name, request));
  return {
    hash,
    tables,
    startRun,
    startRunNow: (name, request = {}) => startedNow(worldOf(request), program, name, request),
    start: async (name, request) => {
      const { end, logs } = await startRun(name, request);
      return { state: stateOf(end), spawned: [], logs };
    },
    activate: (context, options = {}) =>
      calledApart(() => activate(entryWorlds, program, context, options)),
    outcomeText: (finished) =>
      finished.encoded === undefined ? plainText(finished.outcome) : encodeJson(finished.encoded),
  };
}

/** Runs a start of `program` as the live run `name` until its root call's outcome settles. */
async function started(
  world: DurableWorld,
  program: WorldProgram,
  name: string,
  request: StartRequest,
): Promise<StartRun> {
  const steps = starting(world, program, name, request);
  const pending = steps.next();
  if (pending.done === true) {
    return pending.value;
  }
  let outcome: Value | undefined;
  try {
    outcome = await settled(world, pending.value);
  } catch (error) {
    return endOf(steps.throw(error));
  }
  return endOf(steps.next(outcome));
}

/** `started` of simple code, whose root call returns its outcome at once. */
function startedNow(
  world: DurableWorld,
  program: WorldProgram,
  name: string,
  request: StartRequest,
): StartRun {
  const steps = starting(world, program, name, request);
  const pending = steps.next();
  if (pending.done === true) {
    return pending.value;
  }
  const given = pending.value;
  return endOf(
    steps.next(
      given instanceof Future ? unreachable('A simple start gave a future.') : (given as Value),
    ),
  );
}

/** The end a start's body reached, once given its outcome. */
function endOf(step: IteratorResult<unknown, StartRun>): StartRun {
  return step.done === true ? step.value : unreachable('A start yields its outcome once.');
}

/**
 * A start of `program` as the live run `name`: it yields what its root call gave, to be settled,
 * and is given back what that settled to, if it did (the banner).
 */
function* starting(
  world: DurableWorld,
  program: WorldProgram,
  name: string,
  request: StartRequest,
): Generator<unknown, StartRun, Value | undefined> {
  const { tables } = program;
  const passed = request.arguments ?? [];
  const start = startOf(tables, functionNamed(request), { count: passed.length, runs: 'run' });
  const logs: LogRecord[] = [];
  const run = world.liveRun(program, name, (record) => logs.push(record), request);
  try {
    // What the host passes is built here: the call holds it while it runs, as a caller would.
    const values = passed.map((each) => run.lifetimes.adopt(jsonIn(tables, each)));
    const given = run.callInstance({ kind: 'entry', function: start.function }, values);
    run.lifetimes.letGo(...values);
    const outcome = yield given;
    if (outcome === undefined) {
      return { end: { kind: 'unsettled' }, logs };
    }
    // A host's misuse in the step its root returned in panics it all the same.
    run.arrivals.raiseMisuse();
    const { encode } = start;
    const written =
      encode === undefined ? undefined : (run.callInstance(encode, [outcome]) as Value);
    const kept = keptOutcome(outcome);
    run.finish([given as Value]);
    world.endLive(run);
    // The instances it reached go on as far as they can without waiting, as a host runs any other.
    world.drain();
    const json = written === undefined ? undefined : jsonOut(tables, written);
    const encoded = json === undefined ? undefined : { outcome: json, text: encodeJson(json) };
    return { end: { kind: 'finished', value: kept, encoded }, logs };
  } catch (error) {
    const failure = run.traces.failureOf(error);
    endFailed(world, run, failure);
    return { end: { kind: 'failed', failure }, logs };
  } finally {
    world.endLive(run);
  }
}

/** Ends `run`, which failed. A host value its host then fails to release is told with `failure`, which is never lost. */
function endFailed(world: DurableWorld, run: Run, failure: RunFailure): void {
  try {
    world.endLive(run);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(
      `A run failed, and its host then failed to release what it held (${why}): ${failureMessage(failure)}\n${failure.trace}`,
      { cause: error },
    );
  }
}

/** A start's end as a host reads an instance's state: its failure a panic, by its message. */
function stateOf(end: LiveEnd): InstanceState {
  switch (end.kind) {
    case 'finished':
      return { kind: 'finished', outcome: end.value, encoded: end.encoded?.outcome };
    case 'failed':
      return { kind: 'panicked', message: failureMessage(end.failure), trace: end.failure.trace };
    case 'unsettled':
      return { kind: 'waiting', until: undefined, watching: [] };
    default:
      return end satisfies never;
  }
}

/** What `given` gives: at once from simple code, else once its future settles, if it does. */
async function settled(world: DurableWorld, given: unknown): Promise<Value | undefined> {
  if (!(given instanceof Future)) {
    return given as Value;
  }
  const driven = await runUntil(world, () => given.settled);
  return driven === 'done' ? given.value : undefined;
}

/**
 * An outcome no encoding wrote, a spawned instance's (§17.1), as JSON text: a primitive as JSON writes
 * it, an int exactly; anything else has no text without its type's codec.
 */
function plainText(outcome: Value): string {
  if (typeof outcome === 'bigint') {
    return outcome.toString();
  }
  if (
    outcome === null ||
    typeof outcome === 'string' ||
    typeof outcome === 'boolean' ||
    typeof outcome === 'number'
  ) {
    return JSON.stringify(outcome);
  }
  throw new Refusal('noJsonForm', "The outcome has no JSON form without its type's codec.");
}
