/**
 * The programs a world runs instances with (§17.1), by their identities, and which of them reads
 * each snapshot back: a runtime's, deployed or kept by its store (deployed-programs.ts), or one
 * program alone, whose store ends with it. Apart from the former, which compiles a Definition and
 * reads legends, so a built program started in a browser carries none of that.
 */

import type { Snapshot } from '../instances/snapshot/format.ts';
import type { WorldProgram } from './program.ts';
import { asItIs, type Translated } from './translation/translated.ts';

/** A snapshot, and the program that runs its instance, in whose terms it is. */
export interface ReadSnapshot extends Translated {
  readonly program: WorldProgram;
}

/** The programs a world runs instances with. */
export interface KnownPrograms {
  /** The program of identity `hash`; refused where nothing here can run it. */
  readonly own: (hash: string) => WorldProgram;
  /** The program running an instance the one of identity `hash` committed: its own, else `running`. */
  readonly runs: (hash: string, running?: WorldProgram) => WorldProgram;
  /** `snapshot` as the program running its instance reads it. */
  readonly read: (snapshot: Snapshot, running?: WorldProgram) => ReadSnapshot;
  /**
   * `snapshot` as `read` gives it, of an instance read only for how it ended: in another program,
   * no more of it than that, so nothing else it holds can refuse whoever watches it, and nothing a
   * dropped field held is disposed by a world that doesn't run it.
   */
  readonly readEnd: (snapshot: Snapshot, running?: WorldProgram) => ReadSnapshot;
}

/** `program` alone, every snapshot its own: a world's over a store ending with it. */
export function onlyProgram(own: () => WorldProgram): KnownPrograms {
  const read = (snapshot: Snapshot) => ({ program: own(), ...asItIs(snapshot) });
  return { own, runs: own, read, readEnd: read };
}
