/**
 * A snapshot read as another program's (docs/arch/runtime.md, "Snapshots"): every number in it
 * renamed as plan.ts finds what it names, each value laid out as its type is now (values.ts), each
 * parked call moved to the same wait of the same code (frames.ts).
 *
 * - **Whole or not at all:** everything without a counterpart is gathered, then refused in one
 *   diagnostic, so nothing half-translated is ever run or written.
 * - **Objects keep their ids,** so what shared an object, a cell or a handle still does. Only what
 *   the instance still reaches is translated: an object a dropped field alone held goes with it.
 * - **Every field is stated, none carried over unread** (`allOf`): a field added to the format fails
 *   to compile here until it says how it is read, as one naming an entry or an object must be renamed.
 * - **What code alone can finish** is left to settle.ts: the fields a declaration computes, and what
 *   a dropped field held that disposing must see.
 */

import type { Legend } from '../../../../definition/run/legend.ts';
import type { Value } from '../../../../definition/values/values.ts';
import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import { allOf } from '../../../../foundation/structures/stated-fields.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Refusal } from '../../../refusal.ts';
import {
  type PersistedObject,
  type Snapshot,
  statusWith,
} from '../../instances/snapshot/format.ts';
import { type ObjectOf, translatedExecution } from './frames.ts';
import { planBetween } from './plan.ts';
import type { Translated } from './translated.ts';
import { ValueTranslation } from './values.ts';

/** `snapshot`, of `from`'s program, in the terms of `to`'s; refused naming all it has none of. */
export function translated(
  snapshot: Snapshot,
  from: Legend,
  to: { readonly hash: string; readonly legend: Legend },
): Translated {
  const plan = planBetween(from, to.legend);
  const values = new ValueTranslation(snapshot.objects, snapshot.serial, plan);
  const kept = keptIn(values, snapshot);
  const objects: PersistedObject[] = [];
  for (let next = values.pending.pop(); next !== undefined; next = values.pending.pop()) {
    objects.push(handlerOf(translators, next)(values, next));
  }
  if (values.missing.size > 0) {
    const missing = [...values.missing].map((what) => `\n✖ ${what}`).join('');
    throw new Refusal(
      'untranslatable',
      `The instance '${snapshot.instance}' was committed by another program, which the one running can't stand for. It has no:${missing}`,
    );
  }
  return {
    snapshot: { ...kept, definition: to.hash, objects: written(objects, values.nodes) },
    unfinished: values.unfinished,
    rekeyed: values.rekeyed,
    released: [...values.released],
  };
}

/** What `snapshot` keeps beside its program and objects, each it names reached. */
function keptIn(
  values: ValueTranslation,
  snapshot: Snapshot,
): Omit<Snapshot, 'definition' | 'objects'> {
  const { value, object } = values;
  return allOf<Omit<Snapshot, 'definition' | 'objects'>>({
    instance: snapshot.instance,
    lineage: snapshot.lineage,
    status: statusWith(snapshot.status, value),
    serial: snapshot.serial,
    seed: snapshot.seed,
    sequence: snapshot.sequence,
    spawned: snapshot.spawned,
    crashEveryAwait: snapshot.crashEveryAwait,
    terminatesOnPanic: snapshot.terminatesOnPanic,
    encoder: snapshot.encoder && values.reference(snapshot.encoder),
    live: snapshot.live.map(object),
    timers: snapshot.timers.map(({ at, future }) =>
      allOf<Snapshot['timers'][number]>({ at, future: object(future) }),
    ),
    watches: snapshot.watches.map(({ future, instance }) =>
      allOf<Snapshot['watches'][number]>({ future: object(future), instance }),
    ),
    ready: snapshot.ready.map((each) =>
      'execution' in each
        ? allOf<typeof each>({ execution: object(each.execution), decision: value(each.decision) })
        : allOf<typeof each>({ call: value(each.call), arguments: each.arguments.map(value) }),
    ),
    invocations: snapshot.invocations.map(({ future, root, host }) =>
      allOf<Snapshot['invocations'][number]>({
        future: object(future),
        root,
        host:
          host && allOf<typeof host>({ call: host.call, encoder: values.reference(host.encoder) }),
      }),
    ),
    contextConstants: contextConstantsOf(values, snapshot),
    bindings: snapshot.bindings.map(({ id, target, bound }) =>
      allOf<Snapshot['bindings'][number]>({
        id,
        target: values.instance({ function: target })?.runs.function ?? target,
        bound: value(bound),
      }),
    ),
  });
}

/** The context constants the running program makes too; what any other holds is let go of. */
function contextConstantsOf(
  values: ValueTranslation,
  { contextConstants }: Snapshot,
): [string, Value][] {
  const kept = ({ 0: name }: readonly [string, Value]) =>
    values.found(values.plan.contextConstant(name)) !== false;
  values.leave(contextConstants.filter((each) => !kept(each)).map(([, value]) => value));
  return contextConstants.filter(kept).map(([name, value]) => [name, values.value(value)]);
}

/** `objects` and `nodes` in the order a snapshot lists them, a weak reference to one gone empty. */
function written(
  objects: readonly PersistedObject[],
  nodes: ReadonlyMap<number, Value>,
): PersistedObject[] {
  const ids = new Set(objects.map(({ id }) => id));
  const kept = objects.map((each) => {
    if (each.kind !== 'weakReference' || each.target === undefined || ids.has(each.target)) {
      return each;
    }
    const { target: _, ...empty } = each;
    return empty;
  });
  const shared = [...nodes].map(([id, value]) => ({ kind: 'node', id, value }) as const);
  return [...kept, ...shared].toSorted((first, second) => first.id - second.id);
}

const translators: Handlers<ValueTranslation, PersistedObject, [], PersistedObject> = {
  cell: (values, { kind, id, disposed, value, shared }) =>
    allOf<ObjectOf<'cell'>>({
      kind,
      id,
      disposed,
      value: shared === undefined ? values.value(value) : values.sharedValue(shared, value),
      shared: shared === undefined ? undefined : values.type(shared),
    }),
  future: ({ value }, { kind, id, disposed, settled, value: given, waiting }) =>
    allOf<ObjectOf<'future'>>({
      kind,
      id,
      disposed,
      settled,
      value: value(given),
      waiting:
        waiting &&
        allOf<typeof waiting>({
          waiters: value(waiting.waiters),
          arrived: value(waiting.arrived),
          disposed: value(waiting.disposed),
          awaited: value(waiting.awaited),
        }),
    }),
  execution: translatedExecution,
  endedCall: ({ object }, { kind, id, disposed, future }) =>
    allOf<ObjectOf<'endedCall'>>({ kind, id, disposed, future: object(future) }),
  // What it watches isn't held by it, so not reached by it either (`written`).
  weakReference: ({ object }, { kind, id, disposed, target, whenDisposed }) =>
    allOf<ObjectOf<'weakReference'>>({
      kind,
      id,
      disposed,
      target,
      whenDisposed: whenDisposed === undefined ? undefined : object(whenDisposed),
    }),
  resource: (values, { kind, id, disposed, type, payload }) =>
    allOf<ObjectOf<'resource'>>({ kind, id, disposed, type: values.type(type), payload }),
  node: () => unreachable('A node is translated by what names it.'),
};
