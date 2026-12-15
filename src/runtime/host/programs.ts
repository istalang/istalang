/**
 * Deployed programs (§17.1): a Definition compiled and stored once per hash, and starting what a host
 * may start of it by key, with its arguments as JSON.
 *
 * - A start runs on a turn of its own, as every host call does (host-turns.ts).
 * - A host starts live or simple code only, as a live run: in memory, never written to the store,
 *   its promise settling with how it ended, at once when its root call returns (§18). Ista code
 *   runs in the contexts live code calls (§17.1), each an instance of the world, which a start's
 *   options (`crashEveryAwait`, §18) hold for.
 * - What crosses is JSON: arguments are decoded by the start entry, and the outcome encoded by
 *   the start's encoder, its type's codec, the moment the root call's outcome settles; an outcome
 *   JSON can't hold refuses the start, once the run finished.
 * - A host's misuse of a resolver panics the run, even in the step its root returned in
 *   (runtime/natives/run-capabilities.ts `HostFilling`).
 */

import type { RunTables } from '../../definition/tables/run-tables.ts';
import { jsonText, jsonTypeOf } from '../../definition/values/json-values.ts';
import { copied } from '../../definition/values/replacing.ts';
import type { Value } from '../../definition/values/values.ts';
import type { Advanced, Finished, LogRecord, StartOptions } from '../instance-state.ts';
import { Refusal } from '../refusal.ts';
import { Future } from '../run/objects/future.ts';
import { checkJsonOut, jsonIn, startOf } from './boundary/starts.ts';
import type { DurableWorld } from './durable-world.ts';
import { hostTurn } from './host-turns.ts';
import type { WorldProgram } from './instances/resident.ts';
import { runUntil } from './world-driving.ts';

/** What a host asks a start for: which function, with what JSON arguments, and how it runs. */
interface StartRequest extends StartOptions {
  readonly function?: string;
  readonly arguments?: readonly unknown[];
}

export interface DeployedProgram {
  readonly hash: string;
  readonly tables: RunTables;
  /** Starts the function `request` names, `main` by default, as the live run `name`. */
  readonly start: (name: string, request?: StartRequest) => Promise<Advanced>;
  /** A finished instance's outcome as JSON text. */
  readonly outcomeText: (finished: Finished) => string;
}

/** `program`, deployed to `world`: what a host starts and reads of it. */
export function deployed(world: DurableWorld, program: WorldProgram): DeployedProgram {
  const { tables, hash } = program;
  return {
    hash,
    tables,
    start: (name, request = {}) => hostTurn(() => started(world, program, name, request)),
    outcomeText: (finished) =>
      finished.encoded === undefined
        ? plainText(finished.outcome)
        : jsonText(finished.encoded, jsonTypeOf(tables.types)),
  };
}

/** Runs a start of `program` as the live run `name` until its root call's outcome settles. */
async function started(
  world: DurableWorld,
  program: WorldProgram,
  name: string,
  request: StartRequest,
): Promise<Advanced> {
  const { tables } = program;
  const passed = request.arguments ?? [];
  const start = startOf(tables, request.function, { count: passed.length, runs: 'run' });
  const logs: LogRecord[] = [];
  const run = world.liveRun(program, name, (record) => logs.push(record), request);
  try {
    // What the host passes is built here: the call holds it while it runs, as a caller would.
    const values = passed.map((each) => run.lifetimes.adopt(jsonIn(tables, each)));
    const given = run.callInstance({ kind: 'entry', function: start.function }, values);
    run.lifetimes.letGo(...values);
    const outcome = await settled(world, given);
    if (outcome === undefined) {
      return { state: { kind: 'waiting', until: undefined, watching: [] }, spawned: [], logs };
    }
    // A host's misuse in the step its root returned in panics it all the same.
    run.arrivals.raiseMisuse();
    const encoded = run.callInstance(start.encode, [outcome]) as Value;
    const kept = keptOutcome(outcome);
    run.finish([given as Value]);
    world.endLive(run);
    // The instances it reached go on as far as they can without waiting, as a host runs any other.
    world.drain();
    checkJsonOut(tables, encoded);
    return { state: { kind: 'finished', outcome: kept, encoded }, spawned: [], logs };
  } catch (error) {
    const { message, trace } = run.traces.panicOf(error);
    return { state: { kind: 'panicked', message, trace }, spawned: [], logs };
  } finally {
    world.endLive(run);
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

/**
 * What an instance's end keeps of the outcome its root returned, taken before its run finishes: a
 * copy no count sees. The end keeps it for good, but holding it would keep the outcome's own
 * disposables from being disposed as the run finishes, and that finishing may change in place what
 * it no longer counts as held (proposal 25B, rule 3).
 */
export function keptOutcome(outcome: Value): Value {
  return copied(outcome);
}
