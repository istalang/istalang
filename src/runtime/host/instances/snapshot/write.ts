/**
 * Writing a committed instance as its snapshot (format.ts): every object reachable from what the
 * instance keeps (its live executions, its timers, its watches and its context constants), each
 * value with its objects named by id.
 *
 * - A value deeper than `maximumDepth` can't be persisted (§14): writing it fails with
 *   `Unpersistable`, which the instance panics with, at the await that would have committed it.
 * - A finished instance's outcome is written as any value is, a disposable one naming its object.
 * - A weak reference names its target only while the target lives, which it does only while
 *   something written holds it, so its target is written then anyway. One whose `disposed()` was
 *   asked for is written with its target, whether or not anything names it: the disposal settles it.
 * - A node the snapshot reaches more than once (two holders, or a holder and a borrow) is written
 *   once, as an object of its own, under an id past the instance's serial (format.ts), parts first,
 *   so its value names only nodes written before. A first pass tallies what each value reaches.
 */

import { bytesToHex } from '@noble/hashes/utils.js';
import type { Register } from '../../../../definition/operands.ts';
import { frameOf } from '../../../../definition/run/run-tables.ts';
import { handleTo } from '../../../../definition/values/builders.ts';
import { tooDeepToPersist } from '../../../../definition/values/depth.ts';
import { replacingParts } from '../../../../definition/values/replacing.ts';
import {
  type CompositeValue,
  childValues,
  type Value,
  withChildValues,
} from '../../../../definition/values/values.ts';
import { pushAll } from '../../../../foundation/structures/collections/stack.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { isNode } from '../../../run/holders/lifetimes/node-counts.ts';
import type { Instance } from '../../../run/instances/instances.ts';
import { Cell } from '../../../run/objects/cell.ts';
import { Execution, type Frame } from '../../../run/objects/execution.ts';
import { Future } from '../../../run/objects/future.ts';
import { Reference } from '../../../run/objects/reference.ts';
import { Resource } from '../../../run/objects/resource.ts';
import { RunObject } from '../../../run/objects/run-object.ts';
import { WeakReference } from '../../../run/objects/weak-reference.ts';
import type { Run } from '../../../run/run.ts';
import {
  keepsAt,
  type PersistedObject,
  type PersistedRegister,
  type PersistedStatus,
  type Snapshot,
} from './format.ts';

/**
 * What an instance can't persist (§14): a value nesting too deep, or a snapshot larger than its
 * host's budget allows; the instance panics with its message at the await that would commit it.
 */
export class Unpersistable extends Error {
  override readonly name = 'Unpersistable';
}

/** What a snapshot names beside the run: its Definition, its status and its options. */
export interface Written {
  readonly definition: string;
  readonly status: PersistedStatus;
  readonly crashEveryAwait: boolean;
  readonly terminatesOnPanic: boolean;
}

/** `run`'s instance as a snapshot; throws `Unpersistable` for a value too deep to persist. */
export function snapshotOf(run: Run, written: Written): Snapshot {
  const { reached } = tally(run, written);
  return writtenWith(run, written, (named, objects, serial) =>
    sharingWriter({ reached, named, objects, serial }),
  ).snapshot;
}

/**
 * What a snapshot of `run` reaches: how many times it reaches each node, and every run object it
 * writes.
 */
export function tally(
  run: Run,
  written: Written,
): {
  readonly reached: ReadonlyMap<CompositeValue, number>;
  readonly objects: readonly RunObject[];
} {
  const reached = new Map<CompositeValue, number>();
  const { objects } = writtenWith(run, written, (named) => (value) => {
    tallied(value, reached, named);
    return value;
  });
  return { reached, objects };
}

/**
 * How a pass writes each value, given how it names an object, the objects it writes and the
 * instance's serial: as it is, tallying its nodes, or as the snapshot persists it.
 */
type Writing = (
  named: (object: RunObject) => number,
  objects: Map<number, PersistedObject | undefined>,
  serial: number,
) => (value: Value) => Value;

/**
 * Counts in `reached` each time a node of `value` is reached, the parts of each walked the first
 * time only, as a written value names a node more than once; each run object it reaches `named`.
 * A count of holders reaches nodes the same way (count-audit.ts).
 */
export function tallied(
  value: Value,
  reached: Map<CompositeValue, number>,
  named: (object: RunObject) => unknown,
): void {
  const pending: Value[] = [value];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (next instanceof RunObject) {
      named(next);
    } else if (isNode(next)) {
      const times = (reached.get(next) ?? 0) + 1;
      reached.set(next, times);
      if (times === 1) {
        pushAll(pending, childValues(next));
      }
    }
  }
}

/**
 * Writes a value as a snapshot persists it: each run object named by id, and each node `reached`
 * more than once written as an object of its own, once, under an id past `serial`, its parts first.
 */
function sharingWriter({
  reached,
  named,
  objects,
  serial,
}: {
  readonly reached: ReadonlyMap<CompositeValue, number>;
  readonly named: (object: RunObject) => number;
  readonly objects: Map<number, PersistedObject | undefined>;
  readonly serial: number;
}): (value: Value) => Value {
  const nodes = new Map<CompositeValue, number>();
  const writtenOf = (value: Value): Value =>
    replacingParts(value, (part) => {
      if (part instanceof RunObject) {
        return handleTo(named(part));
      }
      return isNode(part) && (reached.get(part) ?? 0) > 1 ? handleTo(sharedNode(part)) : undefined;
    });
  const sharedNode = (node: CompositeValue): number => {
    const known = nodes.get(node);
    if (known !== undefined) {
      return known;
    }
    const value = withChildValues(node, childValues(node).map(writtenOf));
    const id = serial + nodes.size + 1;
    nodes.set(node, id);
    objects.set(id, { kind: 'node', id, value });
    return id;
  };
  return (value) => {
    const refused = tooDeepToPersist(value);
    if (refused !== undefined) {
      throw new Unpersistable(refused);
    }
    return writtenOf(value);
  };
}

/**
 * `run`'s instance as a snapshot, each value written as `writing` writes it, and the run objects it
 * wrote.
 */
function writtenWith(
  run: Run,
  written: Written,
  writing: Writing,
): { readonly snapshot: Snapshot; readonly objects: readonly RunObject[] } {
  const objects = new Map<number, PersistedObject | undefined>();
  const pending: RunObject[] = [];
  const wrote: RunObject[] = [];
  const named = (object: RunObject): number => {
    if (!objects.has(object.object)) {
      objects.set(object.object, undefined);
      pending.push(object);
      wrote.push(object);
    }
    return object.object;
  };
  const state = run.persisted();
  const persisted = writing(named, objects, state.serial);
  const instance: Instance = run.instance;
  const snapshot = {
    ...written,
    status: statusOf(written.status, persisted),
    instance: instance.name,
    lineage: [...instance.lineage],
    serial: state.serial,
    seed: bytesToHex(run.seed),
    sequence: instance.sequence,
    spawned: instance.spawned,
    live: state.live.map(named),
    timers: state.timers.map(({ at, future }) => ({ at, future: named(future) })),
    watches: state.watches.map(({ future, ...watched }) => ({ future: named(future), ...watched })),
    ready: state.ready.map((ready) =>
      'execution' in ready
        ? { execution: named(ready.execution), decision: persisted(ready.decision) }
        : { call: persisted(ready.call), arguments: ready.arguments.map(persisted) },
    ),
    invocations: state.invocations.map(({ future, invocation }) => ({
      future: named(future),
      root: invocation.root,
      ...(invocation.host === undefined ? {} : { host: invocation.host }),
    })),
    contextConstants: instance.contextConstants
      .entries()
      .map(([name, value]) => [name, persisted(value)] as [string, Value]),
    bindings: state.bindings.map(({ bound, ...binding }) => ({
      ...binding,
      bound: persisted(bound),
    })),
  };
  writeReached(run, { pending, objects, naming: { named, persisted, kept: keptIn(run) } });
  return {
    snapshot: {
      ...snapshot,
      objects: [...objects.values()]
        .filter((each): each is PersistedObject => each !== undefined)
        .toSorted((first, second) => first.id - second.id),
    },
    objects: wrote,
  };
}

/** Writes into `objects` each of `pending`, and each object those reach, which `naming` adds there. */
function writeReached(
  run: Run,
  {
    pending,
    objects,
    naming,
  }: {
    readonly pending: RunObject[];
    readonly objects: Map<number, PersistedObject | undefined>;
    readonly naming: Naming;
  },
): void {
  for (let object = pending.pop(); object !== undefined; object = pending.pop()) {
    objects.set(object.object, objectOf(object, naming));
    const watching = run.weakReferences.watching(object);
    if (watching !== undefined) {
      naming.named(watching);
    }
  }
}

/** The registers a frame of `run` parked keeps (format.ts `keepsAt`). */
function keptIn(run: Run): (frame: Frame) => readonly Register[] {
  return (frame) => {
    const entry = frameOf(run.tables, frame.function);
    const kept = entry && frame.parkedAt !== undefined ? keepsAt(entry, frame.parkedAt) : undefined;
    return kept ?? unreachable('A frame a snapshot keeps stands at a park.');
  };
}

/** `status` as a snapshot writes it: a finished one's outcome with its objects named by id. */
function statusOf(status: PersistedStatus, persisted: Naming['persisted']): PersistedStatus {
  if (status.kind !== 'finished') {
    return status;
  }
  const { outcome, encoded } = status;
  return {
    kind: 'finished',
    outcome: persisted(outcome),
    ...(encoded === undefined ? {} : { encoded }),
  };
}

interface Naming {
  readonly named: (object: RunObject) => number;
  readonly persisted: (value: Value) => Value;
  /** The registers a parked frame keeps: its `park`'s `keeps`, which a snapshot writes alone. */
  readonly kept: (frame: Frame) => readonly Register[];
}

/** `object` as a snapshot writes it. */
function objectOf(object: RunObject, naming: Naming): PersistedObject {
  return { ...fieldsOf(object, naming), ...(object.disposed ? { disposed: true } : {}) };
}

/** What `object` states as its kind's. */
function fieldsOf(object: RunObject, naming: Naming): PersistedObject {
  const { named, persisted } = naming;
  const id = object.object;
  if (object instanceof Cell) {
    return {
      kind: 'cell',
      id,
      value: persisted(object.value),
      ...(object.shared === undefined ? {} : { shared: object.shared }),
    };
  }
  if (object instanceof Future) {
    return futureOf(object, persisted);
  }
  if (object instanceof Execution) {
    return executionOf(object, naming);
  }
  if (object instanceof WeakReference) {
    return {
      kind: 'weakReference',
      id,
      ...(object.target === undefined ? {} : { target: named(object.target) }),
      ...(object.whenDisposed === undefined ? {} : { whenDisposed: named(object.whenDisposed) }),
    };
  }
  if (object instanceof Resource) {
    return {
      kind: 'resource',
      id,
      type: object.type,
      payload: object.payload as never,
    };
  }
  throw new Error(`A run object of no kind a snapshot knows, ${id}, is written.`);
}

/** `future` as a snapshot writes it, with what waits on it while it is pending. */
function futureOf(future: Future, persisted: Naming['persisted']): PersistedObject {
  const { waiting } = future;
  return {
    kind: 'future',
    id: future.object,
    settled: future.settled,
    value: persisted(future.value),
    ...(waiting === undefined
      ? {}
      : {
          waiting: {
            waiters: persisted(waiting.waiters),
            arrived: persisted(waiting.arrived),
            disposed: persisted(waiting.disposed),
            awaited: persisted(waiting.awaited),
          },
        }),
  };
}

/**
 * `execution` as a snapshot writes it: its frame record, what it was given and what it keeps; a
 * call that ended by its future alone, its frame gone with it.
 */
function executionOf(execution: Execution, naming: Naming): PersistedObject {
  const { named, persisted } = naming;
  if (execution.ended) {
    return { kind: 'endedCall', id: execution.object, future: named(execution.future) };
  }
  const { frame } = execution;
  const transients = execution.transients.kept;
  return {
    kind: 'execution',
    id: execution.object,
    future: named(execution.future),
    function: frame.function,
    parkedAt: frame.parkedAt ?? unreachable('A frame a snapshot keeps stands at a park.'),
    registers: naming.kept(frame).map((register) => registerOf(frame.registers[register], naming)),
    ...(frame.closure === undefined ? {} : { closure: persisted(frame.closure) }),
    parked: execution.parked,
    given: execution.given.map((given) => registerOf(given, naming)),
    awaiting: execution.awaiting.map(persisted),
    ...(transients.length === 0
      ? {}
      : {
          transients: transients.map(({ cell, ...transient }) => ({
            ...transient,
            cell: named(cell),
          })),
        }),
  };
}

/** What a frame's register holds, as a snapshot writes it. */
function registerOf(
  register: unknown,
  { named, persisted }: Pick<Naming, 'named' | 'persisted'>,
): PersistedRegister {
  if (register === undefined) {
    return null;
  }
  if (register instanceof Reference) {
    if (register.lend !== undefined) {
      // The checker lends to no async call, and a sync one can't wait (proposal 25B, rule 7).
      return unreachable('A lent reference is open at a wait.');
    }
    return { reference: { cell: named(register.cell), path: [...register.path] as never } };
  }
  return { value: persisted(register as Value) };
}
