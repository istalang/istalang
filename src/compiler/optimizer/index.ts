/**
 * The optimizer: a Definition as lowering wrote it to one doing the same with less code
 * (docs/arch/optimizer.md), run on every Definition the compiler gives, before it is
 * hashed, so a debug and a release build are one program. A park's site and the keys of what it
 * keeps are operands every pass carries as it renames registers (docs/arch/definition.md, Frames),
 * so code optimized or not keeps the same keys.
 *
 * - **This module alone knows the order** of the transformations: each edits one code entry through
 *   definition/tables/code-edits.ts, reading what entry-facts.ts derives of the entry as it stands, and
 *   knows nothing of the others. They run in turn until none changes the entry, then its registers
 *   are renumbered.
 * - **Per entry and pure:** an entry's result depends on it and the types alone, so the order
 *   entries come in changes nothing, and running the optimizer again changes nothing. It is
 *   optimized once per content in a process, whichever program asks (shared-entries.ts).
 * - Every result passes the verifiers (definition/validation/), which the tests hold it to.
 */

import type { CodeFunction } from '../../definition/tables/functions.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { withReferencedConstants } from '../../definition/tables/referenced-constants.ts';
import type { RunType } from '../../definition/tables/types.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type EntryFacts, entryFacts } from './entry-facts.ts';
import { sharedAcrossPrograms } from './shared-entries.ts';
import { withCoalescedRegisters } from './transformations/coalescing.ts';
import { withCompactRegisters } from './transformations/compaction.ts';
import { withoutDeadCode } from './transformations/dead-code.ts';
import { withEarlyReleases } from './transformations/early-releases.ts';
import { withExactReleases } from './transformations/exact-releases.ts';
import { withThreadedJumps } from './transformations/jumps.ts';
import { withoutUnreachableCode } from './transformations/unreachable-code.ts';

/** One transformation of a code entry, reading the facts of the entry as it stands. */
type Transformation = (code: CodeFunction, facts: EntryFacts) => CodeFunction;

/**
 * The transformations, in the order they run: what no path reaches goes before any analysis reads
 * it, let-gos are exact before a release moves or a merge reads liveness, and dead code and jumps
 * go last, once merges left copies and jumps with nothing to do.
 */
const transformations: readonly Transformation[] = [
  withoutUnreachableCode,
  withExactReleases,
  withEarlyReleases,
  withCoalescedRegisters,
  withoutDeadCode,
  withThreadedJumps,
];

/**
 * How many rounds an entry may take before the optimizer is taken to loop: each round deletes or
 * merges something, so an entry's size bounds them far below this.
 */
const roundLimit = 10_000;

const optimizedShared = sharedAcrossPrograms(optimizedEntry);

/** `definition` with each code entry optimized (the banner). */
export function optimize(definition: Definition): Definition {
  const { types } = definition;
  // Dead code drops `constant` instructions, so a constant only they read goes too.
  return withReferencedConstants({
    ...definition,
    functions: definition.functions.map((entry) =>
      entry.kind === 'code' ? optimizedShared(entry, types) : entry,
    ),
  });
}

/**
 * `code` with every transformation run until none changes it, its registers then renumbered: the
 * optimization `optimize` shares across programs, which tests hold the sharing to.
 */
export function optimizedEntry(code: CodeFunction, types: readonly RunType[]): CodeFunction {
  let current = code;
  // Each transformation is pure, so one run on an entry no other has changed since does nothing: the
  // entry is settled once as many in a row as there are left it alone.
  let settled = 0;
  for (let round = 0; round < roundLimit; round += 1) {
    for (const transform of transformations) {
      const next = transform(current, entryFacts(current, types));
      settled = next === current ? settled + 1 : 0;
      current = next;
      if (settled === transformations.length) {
        return withCompactRegisters(current);
      }
    }
  }
  return unreachable(`Optimizing ${code.name} didn't settle in ${String(roundLimit)} rounds.`);
}
