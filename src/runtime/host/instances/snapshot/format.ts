/**
 * An instance's snapshot (§14): everything a committed ista instance is, written at the end of every
 * segment, so a runtime reading it back resumes where the instance committed.
 *
 * - **Frames are data** (ir-first design, decision 3): an execution is its frame record, its
 *   entry's index, the label of the `park` it stands at and its registers, so a snapshot means something only beside the
 *   Definition it names by hash.
 * - **Objects by id**: cells, futures, executions, calls that ended, weak references and resources,
 *   each under its id from the instance's serial, which a value names as a handle. A call that
 *   ended has no frame left, but a handle to it may outlive it (a wait's, a case's).
 * - **A node two holders share is an object too** (`node`), under an id past the serial, which
 *   every value holding it names as a handle: it comes back as one node, so a value shared before
 *   a commit is still shared after it, and a write copies it as it would have (proposal 25B, rule
 *   3). Any other composite is written in place, as a tree.
 * - **Holders are not written**: each object's and node's count is the count of what holds it,
 *   which reading the snapshot back counts again (restore.ts), but of a disposed object, which
 *   nothing holds. Whether a cell's holders are counted is written beside it, since its type says
 *   so and a snapshot names no object's type; any other object's kind says it.
 * - **What ended an instance** is its status: its outcome, or its panic with the time its failed
 *   segment started, so a retry sees the same clock (§12), or its termination. An outcome its codec
 *   writes keeps that JSON as a host reads it, plain JSON nesting in JSON's own levels, never as the
 *   `Json` value it was written as, which takes two levels of its own for each (§14).
 */

import { z } from 'zod';
import { contentHashText } from '../../../../definition/formats/binary-format.ts';
import { defineFormat } from '../../../../definition/formats/format.ts';
import { count, type Label, label, type Register } from '../../../../definition/operands.ts';
import { parkOf, type RunFrame } from '../../../../definition/run/run-frames.ts';
import { bindingId, functionId, objectId, typeId } from '../../../../definition/table-ids.ts';
import { instanceReference } from '../../../../definition/tables/instance-reference.ts';
import { externPayload, integer, value } from '../../../../definition/values/on-disk.ts';
import type { Value } from '../../../../definition/values/values.ts';
import { allOf } from '../../../../foundation/structures/stated-fields.ts';

/** A step a reference's path takes (run/objects/reference.ts `Step`). */
const step = z.strictObject({ kind: z.enum(['tuple', 'field']), index: count });

/** What a register holds: a value, a place a `&` parameter refers to, or nothing. */
const register = z.union([
  z.strictObject({ value }),
  z.strictObject({ reference: z.strictObject({ cell: objectId, path: z.array(step) }) }),
  z.null(),
]);

/** What waits on a pending future, as the prelude keeps it (run/objects/future.ts `Waiting`). */
const waiting = z.strictObject({
  waiters: value,
  arrived: value,
  disposed: value,
  awaited: value,
});

/** What every object states: its id, and whether it was disposed, which nothing undoes (§16). */
const identity = { id: objectId, disposed: z.literal(true).optional() };

const object = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('cell'),
    ...identity,
    value,
    /**
     * The shared struct it is the value of, whose declared `dispose` runs as it goes (§16), and whose
     * type says whether its holders are counted.
     */
    shared: typeId.optional(),
  }),
  z.strictObject({
    kind: z.literal('future'),
    ...identity,
    settled: z.boolean(),
    value,
    waiting: waiting.optional(),
  }),
  z.strictObject({
    kind: z.literal('execution'),
    ...identity,
    future: objectId,
    function: functionId,
    parkedAt: label,
    registers: z.array(register),
    closure: value.optional(),
    parked: z.boolean(),
    given: z.array(register),
    /** What holds the futures its wait's cases are registered on, which it holds (§16). */
    awaiting: z.array(value),
    /** The transients' cells visible where it started (§7.1), which it keeps. */
    transients: z
      .array(z.strictObject({ instance: instanceReference, key: z.string(), cell: objectId }))
      .optional(),
  }),
  /**
   * A call that ended, kept as what still names its handle keeps it (a wait's, a case's): its
   * future, and no frame, which ended with it.
   */
  z.strictObject({ kind: z.literal('endedCall'), ...identity, future: objectId }),
  z.strictObject({
    kind: z.literal('weakReference'),
    ...identity,
    target: objectId.optional(),
    whenDisposed: objectId.optional(),
  }),
  z.strictObject({
    kind: z.literal('resource'),
    ...identity,
    type: typeId,
    payload: externPayload,
  }),
  /** A composite node more than one holder shares, its parts written as any value's are. */
  z.strictObject({ kind: z.literal('node'), id: objectId, value }),
]);

export type PersistedObject = z.output<typeof object>;
export type PersistedRegister = z.output<typeof register>;

/**
 * What a retry runs again of a segment that panicked (§12): the call the instance was spawned to
 * run, before its first commit, or the call into it that started the segment.
 */
const replay = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('start'), call: value }),
  z.strictObject({ kind: z.literal('invocation'), call: value, passed: z.array(value) }),
]);

export type Replay = z.output<typeof replay>;

/**
 * The registers a frame standing at `at` of `entry` keeps, its `park`'s `keeps` in their order,
 * which a snapshot writes and reads back; undefined where no `park` stands there.
 */
export function keepsAt(entry: RunFrame, at: Label): readonly Register[] | undefined {
  return parkOf(entry, at)?.keeps.map((keep) => keep.register);
}

const status = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('active') }),
  z.strictObject({
    kind: z.literal('panicked'),
    message: z.string(),
    trace: z.string(),
    segmentStartedAt: integer,
    replay: replay.optional(),
  }),
  z.strictObject({ kind: z.literal('finished'), outcome: value, encoded: z.unknown().optional() }),
  z.strictObject({ kind: z.literal('terminated'), message: z.string(), trace: z.string() }),
]);

export type PersistedStatus = z.output<typeof status>;

/** `status` with each value it holds, its outcome or what a retry calls again, as `map` gives it. */
export function statusWith(given: PersistedStatus, map: (value: Value) => Value): PersistedStatus {
  switch (given.kind) {
    case 'finished': {
      const { kind, outcome, encoded } = given;
      return allOf<typeof given>({ kind, outcome: map(outcome), encoded });
    }
    case 'panicked': {
      const { kind, message, trace, segmentStartedAt, replay: again } = given;
      return allOf<typeof given>({
        kind,
        message,
        trace,
        segmentStartedAt,
        replay: again && replayWith(again, map),
      });
    }
    default:
      return given;
  }
}

function replayWith(again: Replay, map: (value: Value) => Value): Replay {
  const call = map(again.call);
  return again.kind === 'start'
    ? allOf<typeof again>({ kind: again.kind, call })
    : allOf<typeof again>({ kind: again.kind, call, passed: again.passed.map(map) });
}

const body = z.strictObject({
  definition: contentHashText,
  instance: z.string(),
  /** The instances it was spawned from, nearest first (§17.1). */
  lineage: z.array(z.string()),
  status,
  /** The id the instance's next object takes. */
  serial: count,
  /**
   * The secret seed of its random source (§19.2 `random`), and how many numbers of its sequence it
   * took, by its draws and its effect keys (§17.3).
   */
  seed: z.string().regex(/^[0-9a-f]{64}$/u),
  sequence: count,
  spawned: count,
  crashEveryAwait: z.boolean(),
  /** Whether its panic terminates it at once, an isolated instance's (§17.1 `runtime.isolate`). */
  terminatesOnPanic: z.boolean(),
  /** The closure encoding the outcome of a spawned instance, when a codec writes it (§17.4). */
  encoder: instanceReference.optional(),
  objects: z.array(object),
  /** The executions that haven't ended, in the order they started. */
  live: z.array(objectId),
  timers: z.array(z.strictObject({ at: integer, future: objectId })),
  /** The futures settling with how another instance ends (§17.1), and the instance each watches. */
  watches: z.array(z.strictObject({ future: objectId, instance: z.string() })),
  /** What is ready to run, in order: parked calls readied, with their decisions, and callbacks. */
  ready: z.array(
    z.union([
      z.strictObject({ execution: objectId, decision: value }),
      z.strictObject({ call: value, arguments: z.array(value) }),
    ]),
  ),
  /**
   * The calls into it still running, by their futures: its spawned call, `root`, among them, and
   * each a host made, with the host's id of it and the codec writing its outcome (§17.3).
   */
  invocations: z.array(
    z.strictObject({
      future: objectId,
      root: z.boolean(),
      host: z.strictObject({ call: z.string(), encoder: instanceReference }).optional(),
    }),
  ),
  contextConstants: z.array(z.tuple([z.string(), value])),
  /**
   * The functions bound to entries' slots in a test (§18, run/instances/slots.ts), oldest first.
   */
  bindings: z.array(z.strictObject({ id: bindingId, target: functionId, bound: value })),
});

export type Snapshot = z.output<typeof body>;

/**
 * `snapshot` with how its instance stands and no more of what it keeps, for whoever reads only its
 * end; its objects stay, which an outcome may name. A panic's replay is a retry's to run, and what
 * encodes an outcome is done with one that has it.
 */
export function endAlone({ encoder: _, ...snapshot }: Snapshot): Snapshot {
  const { status: standing } = snapshot;
  return {
    ...snapshot,
    status: standing.kind === 'panicked' ? { ...standing, replay: undefined } : standing,
    live: [],
    timers: [],
    watches: [],
    ready: [],
    invocations: [],
    contextConstants: [],
    bindings: [],
    ...(standing.kind === 'finished' ? {} : { objects: [] }),
  };
}

/** The format's version, bumped with every change to its shape (definition/formats/format.ts). */
const version = 14;

export const snapshotFormat = defineFormat('istalang-snapshot', version, body);
