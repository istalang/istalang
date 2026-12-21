/**
 * A snapshot read as another program's (docs/arch/runtime.md, "Snapshots"): every number in it
 * renamed as plan.ts finds what it names, each value laid out as its type is now (values.ts), each
 * parked call moved to the same wait of the same code (frames.ts). The program's own snapshots are
 * its as they are.
 *
 * - **Whole or not at all:** everything without a counterpart is gathered, then refused in one
 *   diagnostic, so nothing half-translated is ever run or written.
 * - **Objects keep their ids,** so what shared an object, a cell or a handle still does. Only what
 *   the instance still reaches is translated: an object a dropped field alone held goes with it.
 * - **What code alone can finish** is left to settle.ts: the fields a declaration computes, and what
 *   a dropped field held that disposing must see.
 */

import type { Legend } from '../../../../definition/run/legend.ts';
import type { Value } from '../../../../definition/values/values.ts';
import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Refusal } from '../../../refusal.ts';
import {
  type PersistedObject,
  type Snapshot,
  statusWith,
} from '../../instances/snapshot/format.ts';
import { translatedExecution } from './frames.ts';
import { type KeyIn, LegendPlan, planBetween } from './plan.ts';
import { asItIs, type Translated } from './translated.ts';
import { ValueTranslation } from './values.ts';

/** A program as a snapshot is read in it: its identity, and its legend, asked for by another's. */
export interface ProgramMeaning {
  readonly hash: string;
  readonly legend: () => Legend;
}

/**
 * `snapshot`, of program `from`, in the terms of `to`, a key found there as `keyIn` rewrites it, as
 * it is unless told (a release's mount, proposal 10); refused naming all `to` has none of.
 */
export function translated(
  snapshot: Snapshot,
  from: ProgramMeaning,
  to: ProgramMeaning,
  keyIn?: KeyIn,
): Translated {
  if (from.hash === to.hash) {
    return asItIs(snapshot);
  }
  const plan =
    keyIn === undefined
      ? planBetween(from.legend(), to.legend())
      : new LegendPlan(from.legend(), to.legend(), keyIn);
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
    released: [...values.released],
  };
}

/** What `snapshot` keeps beside its objects, each it names reached. */
function keptIn(values: ValueTranslation, snapshot: Snapshot): Omit<Snapshot, 'objects'> {
  const { value, object } = values;
  const { encoder, live, timers, watches, ready, invocations, bindings } = snapshot;
  return {
    ...snapshot,
    status: statusWith(snapshot.status, value),
    ...(encoder === undefined ? {} : { encoder: values.reference(encoder) }),
    live: live.map(object),
    timers: timers.map((each) => ({ ...each, future: object(each.future) })),
    watches: watches.map((each) => ({ ...each, future: object(each.future) })),
    ready: ready.map((each) =>
      'execution' in each
        ? { execution: object(each.execution), decision: value(each.decision) }
        : { call: value(each.call), arguments: each.arguments.map(value) },
    ),
    invocations: invocations.map(({ host, ...each }) => ({
      ...each,
      future: object(each.future),
      ...(host === undefined ? {} : { host: { ...host, encoder: values.reference(host.encoder) } }),
    })),
    contextConstants: contextConstantsOf(values, snapshot),
    bindings: bindings.map(({ target, bound, ...each }) => ({
      ...each,
      target: values.instance({ function: target })?.runs.function ?? target,
      bound: value(bound),
    })),
  };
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
  cell: (values, cell) => {
    const { shared } = cell;
    return shared === undefined
      ? { ...cell, value: values.value(cell.value) }
      : {
          ...cell,
          value: values.sharedValue(shared, cell.value),
          shared: values.type(shared),
        };
  },
  future: ({ value }, { waiting, ...future }) => ({
    ...future,
    value: value(future.value),
    ...(waiting === undefined
      ? {}
      : {
          waiting: {
            waiters: value(waiting.waiters),
            arrived: value(waiting.arrived),
            disposed: value(waiting.disposed),
            awaited: value(waiting.awaited),
          },
        }),
  }),
  execution: translatedExecution,
  endedCall: ({ object }, call) => ({ ...call, future: object(call.future) }),
  weakReference: ({ object }, weak) => ({
    ...weak,
    ...(weak.whenDisposed === undefined ? {} : { whenDisposed: object(weak.whenDisposed) }),
  }),
  resource: (values, resource) => ({ ...resource, type: values.type(resource.type) }),
  node: () => unreachable('A node is translated by what names it.'),
};
