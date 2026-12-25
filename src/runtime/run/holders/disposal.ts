/**
 * What disposing an object that lost its last holder does (§16), as lifetimes/index.ts collects it:
 * the values it held are given back, to lose their holder in the next round.
 *
 * - A **cell** of a shared struct runs its declared `dispose`, then lets go of its value.
 * - A declared `dispose` is code a disposal runs: what it lets go of, its own locals included, is
 *   disposed in rounds of its own as it returns, before what the disposed value held (§16).
 * - A **future** cancels what a host was to fill, and runs what waits on it as code its disposal
 *   runs (§15.2: its resolvers cancelled), stops its call (../executions/executions.ts), and lets
 *   go of what waits on it and of its value.
 * - A **resource** is forgotten, and released: by the runtime, where its
 *   disposal is the runtime's own, else by its host through its type's `dispose` (§16, §17.2).
 * - Its weak reference is cleared first, and its `disposed()` settles once it is gone.
 * - A declared `dispose` that panics stops the other disposals, but while disposing past panics, as
 *   terminating an instance does (§12): then its panic is passed over and what it held let go.
 */

import { disposeOf } from '../../../definition/tables/type-facts.ts';
import type { Value } from '../../../definition/values/values.ts';
import { panicOf } from '../../natives/panic.ts';
import { Cell } from '../objects/cell.ts';
import { Future, waitingValues } from '../objects/future.ts';
import { Resource } from '../objects/resource.ts';
import type { RunObject } from '../objects/run-object.ts';
import type { Run } from '../run.ts';
import type { Disposer } from './lifetimes/index.ts';

/** The disposer of `run`. */
export function disposerOf(run: Run): Disposer {
  return (object) => {
    const weak = run.weakReferences.cleared(object);
    const released = releasedBy(object, run);
    if (weak?.whenDisposed !== undefined) {
      run.settle(weak.whenDisposed, null);
    }
    return released;
  };
}

function releasedBy(object: RunObject, run: Run): readonly Value[] {
  if (object instanceof Cell) {
    if (object.shared !== undefined) {
      disposeAs(run, object.shared, object);
    }
    return [object.value];
  }
  if (object instanceof Future) {
    return releasedByFuture(object, run);
  }
  if (object instanceof Resource) {
    releaseResource(object, run);
  }
  return [];
}

/**
 * Ends what `run` has with its host, as it ends for good: what it still awaits of the host is cancelled, so an answer
 * on its way is refused, then the host values it holds are released, the newest first. Only a live run's panic leaves
 * any: it froze the calls that had them, and nothing retries it (§12). None failing stops the next; a host's own error
 * is thrown once all are released, as any extern's reaches the host.
 */
export function letGoOfHost(run: Run): void {
  run.arrivals.cancelFillings();
  const held = run.resources.held();
  if (held.length === 0) {
    return;
  }
  // Its last step may have ended by spending it all.
  run.fuel.refill();
  const failures: unknown[] = [];
  run.lifetimes.disposingPastPanics(() => {
    for (const resource of held) {
      try {
        releaseResource(resource, run);
      } catch (error) {
        failures.push(error);
      }
    }
  });
  if (failures.length > 0) {
    throw failures[0];
  }
}

/** Has `resource` forgotten and released, by the runtime or by its host (the banner). */
function releaseResource(resource: Resource, run: Run): void {
  run.resources.released(resource);
  resource.release?.();
  disposeAs(run, resource.type, resource);
}

/**
 * Runs on `disposed` the `dispose` its type entry `type` declares, if any, its panic passed over
 * where the run disposes past panics.
 */
function disposeAs(run: Run, type: number, disposed: RunObject): void {
  const dispose = disposeOf(run.tables.types, type);
  if (dispose === undefined) {
    return;
  }
  try {
    callApart(run, run.instances.of(dispose), [disposed as unknown as Value]);
  } catch (error) {
    if (!(run.lifetimes.passesPanics && panicOf(error) !== undefined)) {
      throw error;
    }
  }
}

function releasedByFuture(future: Future, run: Run): readonly Value[] {
  const { waiting } = future;
  future.waiting = undefined;
  if (!future.settled) {
    for (const cancel of future.cancels.splice(0)) {
      cancel();
    }
    if (waiting !== undefined) {
      callApart(run, waiting.disposed, []);
    }
  }
  if (future.execution !== undefined) {
    run.executions.stop(future.execution);
  }
  const held = [...(waiting === undefined ? [] : waitingValues(waiting))];
  return future.settled ? [future.value, ...held] : held;
}

/** Calls `closure` on `args`, as code a disposal runs, disposing what it lets go of apart, before going on (§16). */
function callApart(run: Run, closure: Value, args: readonly Value[]): void {
  run.lifetimes.apart(() => run.lifetimes.letGo(run.callValue(closure, args) as Value));
}
