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
import type { Execution } from '../objects/execution.ts';
import { Future, waitingValues } from '../objects/future.ts';
import { Resource } from '../objects/resource.ts';
import type { RunObject } from '../objects/run-object.ts';
import type { Run } from '../run.ts';
import type { Disposer } from './lifetimes/index.ts';
import type { Resources } from './resources.ts';
import type { WeakReferences } from './weak-references.ts';

/** What disposal needs of its run. */
interface DisposalSeams {
  readonly weakReferences: WeakReferences;
  readonly resources: Resources;
  /** The closure of the `dispose` type entry `type` declares, if it declares one. */
  readonly disposeOf: (type: number) => Value | undefined;
  /** Whether a dispose's panic is passed over now (`Lifetimes.disposingPastPanics`). */
  readonly passesPanics: () => boolean;
  /**
   * Calls the closure `closure` on `args`, as code a disposal runs, disposing what it lets go of
   * apart, before going on (§16).
   */
  readonly callApart: (closure: Value, args: readonly Value[]) => void;
  readonly letGo: (...values: (Value | undefined)[]) => void;
  readonly stop: (execution: Execution) => void;
  readonly settle: (future: Future, value: Value) => void;
}

function seamsOf(run: Run): DisposalSeams {
  return {
    weakReferences: run.weakReferences,
    resources: run.resources,
    disposeOf: (type) => {
      const dispose = disposeOf(run.tables.types, type);
      return dispose === undefined ? undefined : run.instances.of(dispose);
    },
    passesPanics: () => run.lifetimes.passesPanics,
    callApart: (closure, args) =>
      run.lifetimes.apart(() => run.lifetimes.letGo(run.callValue(closure, args) as Value)),
    letGo: (...values) => run.lifetimes.letGo(...values),
    stop: (execution) => run.executions.stop(execution),
    settle: (future, value) => run.settle(future, value),
  };
}

/** The disposer of `run`, which reads it only as it disposes: a run makes it before the rest of itself. */
export function disposerOf(run: Run): Disposer {
  const seams = seamsOf(run);
  return (object) => {
    const weak = seams.weakReferences.cleared(object);
    const released = releasedBy(object, seams);
    if (weak?.whenDisposed !== undefined) {
      seams.settle(weak.whenDisposed, null);
    }
    return released;
  };
}

function releasedBy(object: RunObject, seams: DisposalSeams): readonly Value[] {
  if (object instanceof Cell) {
    if (object.shared !== undefined) {
      disposeAs(seams, object.shared, object);
    }
    return [object.value];
  }
  if (object instanceof Future) {
    return releasedByFuture(object, seams);
  }
  if (object instanceof Resource) {
    releaseResource(object, seams);
  }
  return [];
}

/**
 * Releases the host values `run` still holds, the newest first, as it ends for good. Only a live run's panic leaves any:
 * it froze the calls that held them, and nothing retries it (§12). None failing stops the next; a host's own error is
 * thrown once all are released, as any extern's reaches the host.
 */
export function releaseResources(run: Run): void {
  const held = run.resources.held();
  if (held.length === 0) {
    return;
  }
  // Its last step may have ended by spending it all.
  run.fuel.refill();
  const seams = seamsOf(run);
  const failures: unknown[] = [];
  run.lifetimes.disposingPastPanics(() => {
    for (const resource of held) {
      try {
        releaseResource(resource, seams);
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
function releaseResource(resource: Resource, seams: DisposalSeams): void {
  seams.resources.released(resource);
  resource.release?.();
  disposeAs(seams, resource.type, resource);
}

/**
 * Runs on `disposed` the `dispose` its type entry `type` declares, if any, its panic passed over
 * where `seams` say.
 */
function disposeAs(seams: DisposalSeams, type: number, disposed: RunObject): void {
  const dispose = seams.disposeOf(type);
  if (dispose === undefined) {
    return;
  }
  try {
    seams.callApart(dispose, [disposed as unknown as Value]);
  } catch (error) {
    if (!(seams.passesPanics() && panicOf(error) !== undefined)) {
      throw error;
    }
  }
}

function releasedByFuture(future: Future, seams: DisposalSeams): readonly Value[] {
  const { waiting } = future;
  future.waiting = undefined;
  if (!future.settled) {
    for (const cancel of future.cancels.splice(0)) {
      cancel();
    }
    if (waiting !== undefined) {
      seams.callApart(waiting.disposed, []);
    }
  }
  if (future.execution !== undefined) {
    seams.stop(future.execution);
  }
  const held = [...(waiting === undefined ? [] : waitingValues(waiting))];
  return future.settled ? [future.value, ...held] : held;
}
