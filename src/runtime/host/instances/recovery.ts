/**
 * A panicked instance's recovery (§12): run again from where it stood before its failed segment, or
 * terminated, disposing what it held then (§16). Either reads its last commit back into a fresh run.
 */

import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { type CommitSeams, commitTerminated } from './commits.ts';
import type { Resident } from './resident.ts';

/** What recovering needs of the world. */
export interface RecoverySeams {
  readonly commits: CommitSeams;
  readonly now: () => bigint;
  /** Told of an instance running again: a life of its own (live-runs/open-runtimes.ts). */
  readonly began: (resident: Resident) => void;
}

/**
 * `resident`, panicked, running again from where it stood before its failed segment: a life of its
 * own, since its panic ended the loop serving its jobs.
 */
export function restart(resident: Resident, seams: RecoverySeams): void {
  restored(resident, seams);
  seams.began(resident);
}

/**
 * Ends `resident`, panicked, as terminated: what it held as it stood before its failed segment is
 * disposed, and it commits holding nothing.
 */
export function terminate(
  resident: Resident,
  panic: { readonly message: string; readonly trace: string },
  seams: RecoverySeams,
): void {
  restored(resident, seams);
  resident.beginSegment(seams.now());
  const { run } = resident;
  run.lifetimes.disposingPastPanics(() => run.finish([]));
  commitTerminated(resident, panic, seams.commits);
}

/** `resident`, panicked, as it stood before its failed segment. */
function restored(resident: Resident, { commits }: RecoverySeams): void {
  if (resident.committed === undefined) {
    unreachable('A panicked instance has committed.');
  }
  // Active again before it is read back, which reads its end from its status.
  resident.status = { kind: 'active' };
  resident.run = commits.committedRun(resident);
  resident.inputs = [];
}
