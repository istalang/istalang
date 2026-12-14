/**
 * The lends of a code entry (../instructions/places.ts `lend`, proposal 25B rule 7): every path
 * ends each lend it starts exactly once, the innermost first, so the runtime's stack of lends
 * (runtime/run/holders/lifetimes/lends.ts) always ends its top.
 *
 * The shared forward analysis (../analysis/forward.ts) gives each instruction the stack of lends
 * open where control reaches it, which every path reaching it must agree on:
 * - `endLend` ends the innermost open lend, and nothing reads a lend's register once it ended;
 * - no lend is open at a wait (`park`), which a snapshot may persist, nor where the call ends;
 * - what a lend refers into, the owning registers its root borrows from at any depth, is neither
 *   let go of nor moved out of while it is open, since the lend holds into it. Ownership's own
 *   rule sees only a read after a move or a last use, not an ordinary let-go.
 */

import { borrowSources, ownersOf } from '../analysis/borrows.ts';
import { forwardAnalysis, owningIn } from '../analysis/forward.ts';
import { type Instruction, operandsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import { type CodeFunction, lendRegistersOf } from '../tables/functions.ts';
import type { RunType } from '../tables/types.ts';

/** The lends open where control reaches an instruction: their registers, the innermost last. */
type Open = readonly Register[];

/** Every way `code` breaks the lend rules, each naming the instruction. */
export function lendIssues(code: CodeFunction, types: readonly RunType[]): readonly string[] {
  const lends = lendRegistersOf(code);
  if (lends.size === 0) {
    return [];
  }
  const sources = borrowSources(code);
  const owning = owningIn(code, types);
  const holdsInto = new Map(
    [...lends].map((lend) => [lend, new Set(ownersOf(lend, sources, owning))] as const),
  );
  return forwardAnalysis<Open>(code, [], {
    judge: (subject, before) => judged(subject, before, holdsInto),
    join: (known, arriving) =>
      sameOpen(known, arriving)
        ? { state: known }
        : { state: known, issue: 'paths reach it with different lends open.' },
  }).issues;
}

/** The lends open after `subject` runs from `before`, and every rule it breaks there. */
function judged(
  subject: Instruction,
  before: Open,
  holdsInto: ReadonlyMap<Register, ReadonlySet<Register>>,
): { readonly after: Open; readonly found: readonly string[] } {
  const { read, moved } = operandsOf(subject);
  const released = [...moved, ...(subject.kind === 'letGo' ? subject.registers : [])];
  const found = [
    ...read
      .filter((register) => holdsInto.has(register) && !before.includes(register))
      .map((register) => `reads register ${String(register)}, whose lend isn't open.`),
    ...before.flatMap((lend) =>
      released
        .filter((register) => holdsInto.get(lend)?.has(register) === true)
        .map(
          (register) =>
            `lets go of or moves out of register ${String(register)} while lend ${String(lend)} holds into it.`,
        ),
    ),
  ];
  switch (subject.kind) {
    case 'lend':
      return { after: [...before, subject.into], found };
    case 'endLend':
      return before.at(-1) === subject.reference
        ? { after: before.slice(0, -1), found }
        : {
            after: before.filter((each) => each !== subject.reference),
            found: [
              ...found,
              `ends lend ${String(subject.reference)}, which is no innermost open lend.`,
            ],
          };
    case 'park':
    case 'return':
    case 'stopped':
      return before.length === 0
        ? { after: before, found }
        : {
            after: before,
            found: [...found, `waits or ends the call with lend ${String(before.at(-1))} open.`],
          };
    default:
      return { after: before, found };
  }
}

function sameOpen(first: Open, second: Open): boolean {
  return first.length === second.length && first.every((each, at) => second[at] === each);
}
