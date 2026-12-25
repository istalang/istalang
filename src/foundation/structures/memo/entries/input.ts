/**
 * What a revision reads of what it is computed over (index.ts): as its maker declares it, and as a later revision asks it
 * again, by name and arguments, for what an earlier one read.
 */

import type { Equality } from '../../equality.ts';
import { unreachable } from '../../unreachable.ts';
import type { SequenceMemo } from '../index.ts';
import type { Entry, InputRead } from './entry.ts';

/** A named read of what a revision is computed over, recorded in the entry computing now. */
export interface InputOptions<Args extends readonly unknown[], Value> {
  /** Unique among a revision's inputs: a later revision replays this one's reads by it. */
  readonly name: string;
  readonly read: (...args: Args) => Value;
  /** Whether a later revision's answer equals this one's; identity unless given. */
  readonly equal?: Equality<Value>;
  /**
   * Whether this revision has what the arguments name, always unless given. An earlier read of what
   * it lacks answers otherwise now, and so does an earlier entry computed again from it
   * (`GoneRead`): `read` only takes what is there.
   */
  readonly isThere?: (...args: Args) => boolean;
}

export interface Input {
  readonly read: (...args: readonly unknown[]) => unknown;
  readonly equal: Equality<unknown>;
  readonly isThere: (...args: readonly unknown[]) => boolean;
}

/** Each input read of one revision, by its name and arguments: read again, it answers alike. */
export type InputReads = SequenceMemo<unknown, InputRead>;

/**
 * What `input`, named `name`, answers to `args`, read once among `reads`; a replay (`replaying`)
 * reading what the revision lacks is stopped there (`GoneRead`).
 */
export function readOnce(
  reads: InputReads,
  { name, input, args }: { name: string; input: Input; args: readonly unknown[] },
  replaying: boolean,
): InputRead {
  return reads.get([name, ...args], () => {
    if (replaying && !input.isThere(...args)) {
      throw new GoneRead();
    }
    return {
      kind: 'input',
      input: name,
      args,
      answer: input.read(...args),
      judgedBy: 0,
      isAlike: false,
    };
  });
}

/** Logs `read`, an input's, in `entry`, computing, unless it has read it already. */
export function logInput<Note>(entry: Entry<Note>, read: InputRead): void {
  const inputs = entry.inputsRead ?? unreachable('An input was read by an entry not computing.');
  if (!inputs.has(read)) {
    inputs.add(read);
    entry.log.push(read);
  }
}

/**
 * What stops an entry computed only to compare it with an earlier revision's, where it reads what
 * this revision lacks: an entry about what is gone has no answer, so it is none of the reads that
 * answer alike. Never seen outside a replay (index.ts `#replays`).
 */
export class GoneRead extends Error {
  override readonly name = 'GoneRead';
}
