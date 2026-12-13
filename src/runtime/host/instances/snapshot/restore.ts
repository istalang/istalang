/**
 * Reading a snapshot (format.ts) back into a fresh run of its instance, so it resumes where it
 * committed (§14).
 *
 * - Objects are made first, each under its id, then filled, so a value may name any of them.
 * - A snapshot that doesn't fit its Definition is refused before anything of it resumes: one naming
 *   an object it doesn't hold, or an execution whose frame its entry couldn't have parked.
 * - Holders are counted again, as the run that wrote the snapshot counted them: what a counted
 *   register, a cell holding a counted value, a future, a call's arguments and a context constant
 *   hold each count once (`Lifetimes.adopt`), a run object where its holders are counted. A node the snapshot wrote as an object comes back as one node, which each
 *   of its holders counts; any other composite comes back as a tree, under the one holder it is
 *   read under. A disposed object holds nothing, its disposal having let go of it.
 * - **A borrowed register holds nothing:** what it reads comes back as the very node its source
 *   holds, which the snapshot wrote once for both (write.ts).
 */

import { parkAt, transientRegistersOf } from '../../../../definition/tables/functions.ts';
import {
  type InstanceReference,
  instanceRunning,
} from '../../../../definition/tables/instance-reference.ts';
import { frameOf, type RunFrame } from '../../../../definition/tables/run-tables.ts';
import { closureOf } from '../../../../definition/values/kinds.ts';
import { replacingParts } from '../../../../definition/values/replacing.ts';
import type { Value } from '../../../../definition/values/values.ts';
import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Refusal } from '../../../refusal.ts';
import { isNode } from '../../../run/holders/lifetimes/node-counts.ts';
import type { InstanceEnd } from '../../../run/instances/instances.ts';
import type { Invocation } from '../../../run/instances/invocations.ts';
import { Cell } from '../../../run/objects/cell.ts';
import { Execution, type Frame } from '../../../run/objects/execution.ts';
import { Future } from '../../../run/objects/future.ts';
import { Reference, type Step } from '../../../run/objects/reference.ts';
import { Resource } from '../../../run/objects/resource.ts';
import type { RunObject } from '../../../run/objects/run-object.ts';
import { TransientScope } from '../../../run/objects/transient-scope.ts';
import { WeakReference } from '../../../run/objects/weak-reference.ts';
import type { Run } from '../../../run/run.ts';
import { keptOutcome } from '../../programs.ts';
import type { PersistedObject, PersistedRegister, Snapshot } from './format.ts';
import { heldBy, heldByRun } from './holdings.ts';

/**
 * Reads `snapshot` back into `run`, a fresh run of the instance it names. Its root invocation ends
 * the instance again as it returns; any other is answered as `answers` says, by its future's id, or
 * goes on answering no one, its caller gone with the runtime that ran it.
 */
export function restore(
  run: Run,
  snapshot: Snapshot,
  answers: ReadonlyMap<number, Invocation> = new Map(),
): void {
  const objects = madeObjects(run, snapshot);
  const reading = readingOf(run, snapshot, objects);
  const { object, restored } = reading;
  for (const persisted of snapshot.objects) {
    filled(run, persisted, reading);
  }
  run.arrivals.restoredObjects(objects);
  const { instance } = run;
  instance.draws = snapshot.draws;
  instance.spawned = snapshot.spawned;
  for (const [name, value] of snapshot.contextConstants) {
    instance.contextConstants.made(name, restored(value));
  }
  run.restored({
    serial: snapshot.serial,
    live: snapshot.live.map((id) => object(id) as Execution),
    timers: snapshot.timers.map(({ at, future }) => ({ at, future: object(future) as Future })),
    watches: snapshot.watches.map(({ future, ...watched }) => ({
      future: object(future) as Future,
      ...watched,
    })),
    bindings: snapshot.bindings.map(({ bound, ...binding }) => ({
      ...binding,
      bound: restored(bound),
    })),
    ready: snapshot.ready.map((ready) => {
      if ('execution' in ready) {
        return {
          execution: object(ready.execution) as Execution,
          decision: restored(ready.decision),
        };
      }
      return { call: restored(ready.call), arguments: ready.arguments.map(restored) };
    }),
    invocations: snapshot.invocations.map(({ future: id, root }) => {
      const answer = answers.get(id) ?? unheardInvocation();
      return {
        future: object(id) as Future,
        invocation: root ? rootInvocation(run, snapshot.encoder) : answer,
      };
    }),
  });
  counted(run, objects);
}

/**
 * How `snapshot`'s values read back over `objects`: a handle names an object, or a node the
 * snapshot wrote once, read back once for every value naming it.
 */
function readingOf(run: Run, snapshot: Snapshot, objects: ReadonlyMap<number, RunObject>): Reading {
  const nodes = writtenNodes(snapshot);
  // A store's snapshot naming an object it doesn't hold doesn't fit its instance: refused, as a
  // host's, before anything of it resumes.
  const object = (id: number): RunObject => {
    const found = objects.get(id);
    if (found === undefined) {
      throw new Refusal('snapshotMismatch', `The snapshot names no object ${id}.`);
    }
    return found;
  };
  const restoredNodes = new Map<number, Value>();
  const named = (id: number): Value => {
    const written = nodes.get(id);
    if (written === undefined) {
      return object(id) as unknown as Value;
    }
    return memo(restoredNodes, id, () => {
      const node = restored(written.value);
      if (written.clones !== undefined && isNode(node)) {
        run.lifetimes.copyCauses?.restored(node, written.clones);
      }
      return node;
    });
  };
  const restored = (value: Value): Value =>
    replacingParts(value, (part) => (part.kind === 'handle' ? named(part.object) : undefined));
  return { object, restored };
}

/** Counts each holder of `run`, read back, as the run that wrote it counted it (holdings.ts). */
function counted(run: Run, objects: ReadonlyMap<number, RunObject>): void {
  const holds = (value: Value | undefined) => run.lifetimes.adopt(value);
  for (const each of objects.values()) {
    for (const held of heldBy(run, each)) {
      holds(held);
    }
  }
  for (const held of heldByRun(run)) {
    holds(held);
  }
}

/**
 * The objects `snapshot` names, by id, made empty, a disposed one marked before anything holding it
 * is filled, so it counts no holder (§16).
 */
function madeObjects(run: Run, snapshot: Snapshot): Map<number, RunObject> {
  const objects = new Map<number, RunObject>();
  for (const persisted of snapshot.objects) {
    made(run, persisted, objects);
  }
  for (const persisted of snapshot.objects) {
    const disposed = 'disposed' in persisted && persisted.disposed === true;
    const disposedObject = disposed ? objects.get(persisted.id) : undefined;
    if (disposedObject !== undefined) {
      disposedObject.disposed = true;
    }
  }
  return objects;
}

/**
 * Each node `snapshot` wrote as an object, by its id: its value, still naming objects by id, and
 * how many of its holders `clone` made, where a test build recorded any.
 */
function writtenNodes(
  snapshot: Snapshot,
): ReadonlyMap<number, { readonly value: Value; readonly clones?: number | undefined }> {
  return new Map(
    snapshot.objects.flatMap((each) => (each.kind === 'node' ? [[each.id, each]] : [])),
  );
}

/** Makes the object `persisted` describes, empty, under its id; an execution makes its future. */
function made(run: Run, persisted: PersistedObject, objects: Map<number, RunObject>): void {
  handlerOf(makers, persisted)({ run, objects }, persisted);
}

const makers: Handlers<
  { readonly run: Run; readonly objects: Map<number, RunObject> },
  PersistedObject,
  [],
  void
> = {
  cell: ({ objects }, cell) => {
    const counting = { valueCounted: cell.valueCounted, counted: cell.counted };
    objects.set(cell.id, new Cell(cell.id, null, counting, cell.disposing));
  },
  future: ({ objects }, future) => {
    if (!objects.has(future.id)) {
      objects.set(future.id, new Future(future.id));
    }
  },
  execution: ({ run, objects }, persisted) => {
    const execution = new Execution(persisted.id, persisted.future, run.instance);
    objects.set(persisted.id, execution);
    objects.set(persisted.future, execution.future);
  },
  endedCall: ({ run, objects }, persisted) => {
    const call = new Execution(persisted.id, persisted.future, run.instance);
    call.ended = true;
    objects.set(persisted.id, call);
    objects.set(persisted.future, call.future);
  },
  weakReference: ({ objects }, weak) => {
    objects.set(weak.id, new WeakReference(weak.id, undefined as never));
  },
  resource: ({ objects }, persisted) => {
    objects.set(persisted.id, new Resource(persisted.id, persisted.type, persisted.payload));
  },
  // A node is no run object: its value comes back as values naming it are read (`restore`).
  node: () => undefined,
};

interface Reading {
  readonly object: (id: number) => RunObject;
  readonly restored: (value: Value) => Value;
}

/** What filling an object reads with. */
interface Filling extends Reading {
  readonly run: Run;
}

/** Fills the object `persisted` describes; what it holds is counted once every object is filled. */
function filled(run: Run, persisted: PersistedObject, reading: Reading): void {
  handlerOf(fillers, persisted)({ run, ...reading }, persisted);
}

const fillers: Handlers<Filling, PersistedObject, [], void> = {
  cell: ({ object, restored }, persisted) => {
    const cell = object(persisted.id) as Cell;
    cell.value = restored(persisted.value);
  },
  future: ({ object, restored }, persisted) => {
    const future = object(persisted.id) as Future;
    future.settled = persisted.settled;
    future.value = restored(persisted.value);
    if (persisted.waiting !== undefined) {
      future.waiting = {
        waiters: restored(persisted.waiting.waiters),
        arrived: restored(persisted.waiting.arrived),
        disposed: restored(persisted.waiting.disposed),
      };
    }
  },
  execution: (reading, persisted) => {
    filledExecution(reading, persisted);
  },
  // A call that ended holds nothing: what it held went as it ended.
  endedCall: () => undefined,
  weakReference: ({ run, object }, persisted) => {
    const weak = object(persisted.id) as WeakReference;
    weak.target = persisted.target === undefined ? undefined : object(persisted.target);
    if (persisted.whenDisposed !== undefined) {
      weak.whenDisposed = object(persisted.whenDisposed) as Future;
    }
    run.weakReferences.restored(weak);
  },
  resource: ({ run, object }, persisted) => {
    run.resources.restored(object(persisted.id) as Resource);
  },
  // A node is counted by what holds it, as that is filled.
  node: () => undefined,
};

/** Fills a persisted execution: its frame, what it was given, the transients' cells it keeps. */
function filledExecution(
  { run, ...reading }: Filling,
  persisted: Extract<PersistedObject, { readonly kind: 'execution' }>,
): void {
  const { object, restored } = reading;
  const execution = object(persisted.id) as Execution;
  const entry = fittingFrame(run, persisted);
  execution.frame = {
    function: persisted.function,
    parkedAt: persisted.parkedAt,
    registers: persisted.registers.map((register) => registerOf(register, reading)),
    closure: persisted.closure === undefined ? undefined : restored(persisted.closure),
    decision: undefined,
    execution,
    stopping: false,
  };
  execution.parked = persisted.parked;
  execution.given = persisted.given.map((given) => registerOf(given, reading) ?? null);
  execution.awaiting = persisted.awaiting.map(restored);
  execution.transients = transientsOf(entry, execution.frame, persisted, object);
}

/**
 * The frame `persisted` runs; refused, before anything resumes, unless it fits it: an async code
 * entry's, standing where one of its `park`s resumes, with each of its registers.
 */
function fittingFrame(
  run: Run,
  persisted: Extract<PersistedObject, { readonly kind: 'execution' }>,
): RunFrame {
  const { id, parkedAt, registers } = persisted;
  const frame = frameOf(run.tables, persisted.function);
  const named = run.traces.nameOf(persisted.function, `function ${persisted.function}`);
  const refused = (why: string) =>
    new Refusal('snapshotMismatch', `The snapshot's execution ${id} ${why}.`);
  if (frame === undefined) {
    throw refused(`runs ${persisted.function}, no async code entry`);
  }
  if (parkAt(frame, parkedAt) === undefined) {
    throw refused(`stands at ${parkedAt}, where no call of ${named} waits`);
  }
  if (registers.length !== frame.registers.length) {
    throw refused(
      `has ${registers.length} registers, where ${named} has ${frame.registers.length}`,
    );
  }
  return frame;
}

/**
 * The transients' scope of a persisted execution: the cells it kept, then its frame's own shares,
 * which its transient registers hold (run/executions/transients.ts).
 */
function transientsOf(
  entry: RunFrame,
  frame: Frame,
  persisted: Extract<PersistedObject, { readonly kind: 'execution' }>,
  object: (id: number) => RunObject,
): TransientScope {
  const kept = (persisted.transients ?? []).map(({ cell, ...transient }) => ({
    ...transient,
    cell: object(cell) as Cell,
  }));
  const scope = new TransientScope(kept);
  const instance = instanceRunning(frame.function, closureOf(frame.closure)?.dictionary);
  for (const register of transientRegistersOf(entry)) {
    const cell = frame.registers[register];
    if (cell instanceof Cell) {
      scope.share({ instance, register }, cell);
    }
  }
  return scope;
}

/** A frame's register as a snapshot gave it back. */
function registerOf(register: PersistedRegister, { object, restored }: Reading): Value | undefined {
  if (register === null) {
    return undefined;
  }
  if ('reference' in register) {
    const { cell, path } = register.reference;
    return new Reference(object(cell) as Cell, path as readonly Step[]) as unknown as Value;
  }
  return restored(register.value);
}

/** The invocation of an instance's spawned call: its return finishes the instance (§17.1). */
export function rootInvocation(run: Run, encoder: InstanceReference | undefined): Invocation {
  return {
    answer: (end) => {
      if (end.kind === 'unanswered') {
        unreachable("An instance's root call waits on no end, its own being the instance's.");
      }
      run.instance.ended(
        end.kind === 'returned' ? finished(run, end.value, end.holder, encoder) : end,
      );
    },
    root: true,
    hears: hearsNothing,
  };
}

/**
 * How `run`'s instance ends, its root call having returned `outcome`, which `holder` holds: its
 * outcome encoded by `encoder` in the instance (§17.1), as a mock replacing it answers, then the run
 * finished, letting go of `holder` and of all else the instance holds (§16); panicked if encoding
 * or a disposal panics; the end keeping the outcome as returned (`keptOutcome`).
 */
function finished(
  run: Run,
  outcome: Value,
  holder: Value,
  encoder: InstanceReference | undefined,
): InstanceEnd {
  try {
    const encoded =
      encoder === undefined ? {} : { encoded: run.callInstance(encoder, [outcome]) as Value };
    const kept = keptOutcome(outcome);
    run.finish([holder]);
    return { kind: 'finished', outcome: kept, ...encoded };
  } catch (error) {
    return { kind: 'panicked', ...run.traces.panicOf(error) };
  }
}

/** The `hears` of an invocation whose caller never hears the instance's panic. */
export const hearsNothing = (): boolean => false;

/** A call into the instance whose caller went with the runtime that ran it: answered to no one. */
function unheardInvocation(): Invocation {
  return { answer: () => undefined, root: false, hears: hearsNothing };
}
