/**
 * Committing a resident's segment (§14, §15.2): its snapshot written to the store, then what it did let
 * out of it.
 *
 * - **A crash at every await** (§18): before committing, the segment runs again on the instance as
 *   it last committed, from the same inputs, and that run commits; the first one's effects never
 *   leave it.
 * - **A panic** commits the instance as it stood before the failed segment, with the panic, the
 *   time the segment started and the call it was starting, if any, so a retry runs the segment
 *   again (§12) and a termination disposes what it held then (§16).
 * - **Too deep or too large to persist** (§14): what it would commit panics at the await that
 *   commits it. Large is past the host's budget (binding.ts `Budget`), in UTF-8 bytes of the text.
 * - **Letting out**: its effects on others, its end to what waits on it, and its log records, to
 *   the host advancing it or else the host's reports; a panicked segment's end alone. The end
 *   leaves once, at the commit that ends the instance: an ended instance still commits, answering
 *   later calls or resuming what its last segment readied (an unpersistable commit ends it with a
 *   call still ready), and telling its end again would report a heard panic as unheard.
 * - **An ended instance writes nothing more**: its last commit is what its operator acts on (§12),
 *   and a later segment, a call into it or the job loop's, would put its own start in place of the
 *   failed segment's, which a retry then couldn't run again.
 */

import { bytesToHex } from '@noble/hashes/utils.js';
import { utf8Length } from '../../../foundation/text/code-points.ts';
import { parkedFramesOf, traceText } from '../../run/compiled/traces.ts';
import type { InstanceEnd } from '../../run/instances/instances.ts';
import type { Run } from '../../run/run.ts';
import type { InstanceStore } from '../../store.ts';
import type { HostReports } from '../binding.ts';
import { tracedOf } from '../programs/program.ts';
import type { Resident } from './resident.ts';
import { auditCounts } from './snapshot/count-audit.ts';
import { type PersistedStatus, type Snapshot, snapshotFormat } from './snapshot/format.ts';
import { snapshotOf, Unpersistable } from './snapshot/write.ts';

/** What committing needs of the world. */
export interface CommitSeams {
  readonly store: InstanceStore;
  readonly reports: HostReports | undefined;
  /** The UTF-8 bytes a committed snapshot may take (§14, *Budgets*); unlimited without. */
  readonly snapshotBytes: number | undefined;
  /**
   * A fresh run of `resident`, read back as it last committed if it did: one `replacing` a run
   * takes over what that run asked of the world, any other asks again.
   */
  readonly committedRun: (resident: Resident, replacing?: Run) => Run;
}

/**
 * Commits `resident`'s segment: run again first at every crash, then written, then let out;
 * whether this commit ended its instance.
 */
export function commit(resident: Resident, seams: CommitSeams): boolean {
  if (resident.crashEveryAwait) {
    rerun(resident, seams);
  }
  const before = resident.status;
  if (!resident.ended) {
    write(resident, seams);
  }
  resident.inputs = [];
  resident.unstarted = false;
  resident.replay = undefined;
  resident.run.executions.parkedSinceCommit = false;
  const running = resident.run.invocations.persisted();
  for (const { invocation } of running) {
    invocation.committed?.();
  }
  resident.callsAtCommit = new Map(
    running.map(({ future, invocation }) => [future.object, invocation]),
  );
  return letOut(resident, before, seams.reports);
}

/** Writes `resident`'s segment as its last commit: what it did, or the panic that failed it. */
function write(resident: Resident, seams: CommitSeams): void {
  const { startedAt } = resident;
  let snapshot: Snapshot;
  let text: string;
  try {
    snapshot = written(resident, statusOf(resident.run.instance.end, startedAt));
    text = withinBudget(snapshotFormat.write(snapshot), seams.snapshotBytes);
  } catch (error) {
    if (!(error instanceof Unpersistable)) {
      throw error;
    }
    const trace = committingAwaitTrace(resident);
    resident.run.instance.ended({ kind: 'panicked', message: error.message, trace });
    const status: PersistedStatus = {
      kind: 'panicked',
      message: error.message,
      trace,
      segmentStartedAt: startedAt,
    };
    snapshot = written(resident, status);
    text = snapshotFormat.write(snapshot);
  }
  try {
    writeSnapshot(seams.store, resident.name, text);
  } catch (error) {
    // A write the store fails commits nothing: the instance stands as it last committed (§14).
    backToLastCommit(resident, seams);
    throw error;
  }
  resident.status = snapshot.status;
  resident.committed = snapshot;
}

/** Commits `resident`, terminated (§12), holding nothing. */
export function commitTerminated(
  resident: Resident,
  panic: { readonly message: string; readonly trace: string },
  seams: CommitSeams,
): void {
  const status: PersistedStatus = { kind: 'terminated', ...panic };
  const snapshot = { ...emptySnapshot(resident), ...header(resident, status) };
  writeSnapshot(seams.store, resident.name, snapshotFormat.write(snapshot));
  const before = resident.status;
  resident.status = status;
  resident.committed = snapshot;
  letOut(resident, before, seams.reports);
}

/** Writes `text`, a snapshot of the instance `name`, to `store`: one commit. */
function writeSnapshot(store: InstanceStore, name: string, text: string): void {
  store.writeSnapshots(new Map([[name, text]]));
}

/** The status an instance commits with, ended as `end` says or still running. */
function statusOf(end: InstanceEnd | undefined, startedAt: bigint): PersistedStatus {
  if (end === undefined) {
    return { kind: 'active' };
  }
  if (end.kind === 'finished') {
    const encoded = end.encoded === undefined ? {} : { encoded: end.encoded };
    return { kind: 'finished', outcome: end.outcome, ...encoded };
  }
  return { kind: 'panicked', message: end.message, trace: end.trace, segmentStartedAt: startedAt };
}

/** `text`, a snapshot's, unless it takes more UTF-8 bytes than `limit`. */
function withinBudget(text: string, limit: number | undefined): string {
  if (limit === undefined) {
    return text;
  }
  const bytes = utf8Length(text);
  if (bytes > limit) {
    throw new Unpersistable(
      `A snapshot of ${bytes} bytes is larger than the ${limit} the host's budget allows.`,
    );
  }
  return text;
}

/** Where the await an unpersistable commit panics at stands, then what awaits it, as a trace. */
function committingAwaitTrace(resident: Resident): string {
  const { executions } = resident.run;
  const parked = executions.lastParked;
  const traced = tracedOf(resident.program);
  return traceText(
    traced,
    parkedFramesOf(traced, () =>
      parked === undefined ? [] : [parked.frame, ...executions.awaitersOf(parked)],
    ),
  );
}

/** What every snapshot of `resident` states besides its run: its program, status and options. */
function header(resident: Resident, status: PersistedStatus) {
  const { program, crashEveryAwait, encoder, terminatesOnPanic } = resident;
  return {
    definition: program.hash,
    status,
    crashEveryAwait,
    terminatesOnPanic,
    ...(encoder === undefined ? {} : { encoder }),
  };
}

/** The snapshot committing `resident` with `status`: a panicked one as it stood before the segment. */
function written(resident: Resident, status: PersistedStatus): Snapshot {
  if (status.kind !== 'panicked') {
    const { run } = resident;
    if (run.lifetimes.testMode.audits === true) {
      auditCounts(run, header(resident, status));
    }
    return snapshotOf(run, header(resident, status));
  }
  const before = resident.committed ?? emptySnapshot(resident);
  // A failed segment keeps the call that started it, which a retry runs again.
  const { replay } = resident;
  const panicked = replay === undefined ? status : { ...status, replay };
  return { ...before, ...header(resident, panicked) };
}

/**
 * What leaves `resident` as it commits, having stood `before` as it was: its effects, its end if
 * this commit ends it, and its log records; of a panicked segment, which never happened (§14), its
 * end alone. Whether this commit ended it.
 */
function letOut(
  resident: Resident,
  before: PersistedStatus,
  reports: HostReports | undefined,
): boolean {
  const { status } = resident;
  const ends = before.kind === 'active' && status.kind !== 'active';
  const end = ends ? resident.end : undefined;
  const failed = status.kind === 'panicked';
  const effects = resident.effects.splice(0);
  const logs = resident.logs.splice(0);
  for (const effect of failed ? [] : effects) {
    effect();
  }
  for (const ending of resident.endings.splice(0)) {
    ending();
  }
  if (end !== undefined) {
    const watchers = resident.endWatchers.splice(0);
    for (const watcher of watchers) {
      watcher(end);
    }
    if (failed && watchers.length === 0 && !resident.run.instance.heard) {
      reports?.panicked(resident.name, status);
    }
  }
  if (!failed && logs.length > 0) {
    reports?.logs(logs);
  }
  return ends;
}

/** Runs `resident`'s segment again on the instance as it last committed, from the same inputs. */
function rerun(resident: Resident, seams: CommitSeams): void {
  const { inputs } = resident;
  backToLastCommit(resident, seams);
  for (const input of inputs) {
    input(resident.run);
  }
  // It stops where the first run stopped, at the segment's commit, so the two run the same segment.
  const { run } = resident;
  for (let busy = true; busy && !atCommit(run); ) {
    busy = run.takeArrivals(undefined, true) || run.drain(undefined, true);
  }
}

/**
 * `resident` as it last committed, read back into a fresh run that takes over what arrives from now
 * on: what its segment did never happened, and nothing of it leaves.
 */
function backToLastCommit(resident: Resident, seams: CommitSeams): void {
  resident.inputs = [];
  resident.effects = [];
  resident.logs = [];
  resident.endings = [];
  resident.run = seams.committedRun(resident, resident.run);
}

/**
 * Whether `run`'s segment has reached its commit: nothing is ready, or a call parked at an await
 * (§15.1) and no invocation waits to start, whose answer no snapshot could keep.
 */
export function atCommit(run: Run): boolean {
  return run.idle || (run.executions.parkedSinceCommit && !run.queue.invoking);
}

/** A snapshot of an instance that never committed: nothing in it yet. */
function emptySnapshot({ name, lineage, seed }: Resident): Snapshot {
  return {
    definition: '',
    instance: name,
    lineage: [...lineage],
    status: { kind: 'active' },
    serial: 0,
    seed: bytesToHex(seed),
    sequence: 0,
    spawned: 0,
    crashEveryAwait: false,
    terminatesOnPanic: false,
    objects: [],
    live: [],
    timers: [],
    watches: [],
    ready: [],
    invocations: [],
    contextConstants: [],
    bindings: [],
  };
}
