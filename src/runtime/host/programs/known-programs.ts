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
  /** `snapshot` as the program running its instance reads it: its own, else `running`. */
  readonly read: (snapshot: Snapshot, running?: WorldProgram) => ReadSnapshot;
}

/** `program` alone, every snapshot its own: a world's over a store ending with it. */
export function onlyProgram(own: () => WorldProgram): KnownPrograms {
  return {
    own,
    read: (snapshot) => ({ program: own(), ...asItIs(snapshot) }),
  };
}
