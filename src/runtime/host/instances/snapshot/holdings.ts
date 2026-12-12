/**
 * What holds what in a committed instance, the one statement of it: reading a snapshot back counts
 * each holder again by it (restore.ts), and a test's audit holds the run's own counts to it
 * (count-audit.ts).
 *
 * - **An object** holds what its kind keeps: a cell its value, where that is counted; a future its
 *   value once settled and what waits on it; a running call each register of its frame that owns a
 *   counted value, what it was given and awaits, and the transients' cells it keeps. A disposed
 *   object holds nothing, its disposal having let go of it (§16).
 * - **The run** holds its context constants, the functions bound to slots, the calls it readied and
 *   the futures of the calls into it still running.
 * - A value holds its parts; a run object's holders are counted only where its type reaches a
 *   disposable (run/holders/lifetimes/).
 */

import { frameOf } from '../../../../definition/tables/run-tables.ts';
import { lifetimeOf } from '../../../../definition/tables/type-facts.ts';
import type { Value } from '../../../../definition/values/values.ts';
import { Cell } from '../../../run/objects/cell.ts';
import { Execution } from '../../../run/objects/execution.ts';
import { Future, waitingValues } from '../../../run/objects/future.ts';
import type { RunObject } from '../../../run/objects/run-object.ts';
import type { Run } from '../../../run/run.ts';

/** What `object`, of `run`, holds, each value once per holding. */
export function heldBy(run: Run, object: RunObject): readonly (Value | undefined)[] {
  if (object.disposed) {
    return [];
  }
  if (object instanceof Cell) {
    return object.valueCounted ? [object.value] : [];
  }
  if (object instanceof Future) {
    const { waiting } = object;
    return [
      ...(object.settled ? [object.value] : []),
      ...(waiting === undefined ? [] : waitingValues(waiting)),
    ];
  }
  if (object instanceof Execution && !object.ended) {
    return heldByCall(run, object);
  }
  return [];
}

/** What a running call holds: its frame's owning counted registers, its arguments, its waits. */
function heldByCall(run: Run, execution: Execution): readonly (Value | undefined)[] {
  const { frame } = execution;
  const entry = frameOf(run.tables, frame.function);
  const registers = frame.registers.filter((_, index) => {
    const slot = entry?.registers[index];
    return (
      slot !== undefined && !slot.borrowed && lifetimeOf(run.tables.types, slot.type) === 'counted'
    );
  });
  const kept = execution.transients.kept.map(({ cell }) => cell as unknown as Value);
  return [
    ...(registers as (Value | undefined)[]),
    ...execution.given,
    ...execution.awaiting,
    ...kept,
  ];
}

/** What `run` holds of its own, beside its objects. */
export function heldByRun(run: Run): readonly Value[] {
  const { bindings, ready, invocations } = run.persisted();
  return [
    ...run.instance.contextConstants.entries().map(([, value]) => value),
    ...bindings.map(({ bound }) => bound),
    ...ready.flatMap((each) => ('execution' in each ? [] : [each.call, ...each.arguments])),
    ...invocations.map(({ future }) => future as unknown as Value),
  ];
}
