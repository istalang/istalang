/**
 * How a line goes on to other instructions: every control printer (instructions/index.ts) writes
 * its edges through an `Edges` the entry hands it, never `pc` or a label itself, so no printer
 * knows whether its entry is printed jumping through `pc` (./jumping.ts) or structured (./structured/).
 *
 * - An entry's body is lines, each printed by a `LinePrinter` handed its edges, whichever form the
 *   body takes.
 * - **Finishing the line goes somewhere:** an edge to that place is nothing (`to`), except where
 *   more of the line follows it (`away`).
 */

import type { Instruction, InstructionOf } from '../../definition/instructions/instruction.ts';

/** A line of an entry's body: its text and the instruction it runs, -1 for none. */
export interface BodyLine {
  readonly text: string;
  readonly at: number;
}

/** What printing an entry's lines takes: each instruction's line, and each park's resuming one. */
export interface LinePrinter {
  readonly line: (instruction: Instruction, at: number, edges: Edges) => string;
  readonly resumed: (park: InstructionOf<'park'>, edges: Edges) => string;
  /** The line every park leaves through: it saves the frame's registers and returns. */
  readonly parking: () => string;
}

/** The edges of one instruction's line. */
export interface Edges {
  /** Goes on at `target`; nothing where finishing the line goes there. */
  readonly to: (target: number) => string;
  /** Goes on at `target`, with more of the line after it, so never by finishing the line. */
  readonly away: (target: number) => string;
  /** Leaves the entry parked, through its parking line; only an entry on its frame record parks. */
  readonly parked: () => string;
  /** Goes on at `whenTrue` where `condition` holds, else at `whenFalse`; `condition` is a primary expression (a register), negated with `!`. */
  readonly branch: (condition: string, whenTrue: number, whenFalse: number) => string;
  /**
   * Goes on at the item of `targets` the number `position` picks, or at `otherwise` past them; with
   * no `otherwise`, `targets` cover every position (definition/instructions/control.ts).
   */
  readonly dispatch: (
    position: string,
    targets: readonly number[],
    otherwise: number | undefined,
  ) => string;
}

/** `then` where `condition` holds; nothing where `then` is nothing. */
export function when(condition: string, then: string): string {
  return then.trim() === '' ? '' : `if (${condition}) { ${then.trim()} }`;
}

/**
 * `if`/`else` over a branch's two edges as `to` spells them (an edge falling through is nothing),
 * either left out where it is nothing.
 */
export function branchOver(
  to: (target: number) => string,
  condition: string,
  whenTrue: number,
  whenFalse: number,
): string {
  const [onTrue, onFalse] = [to(whenTrue), to(whenFalse)];
  if (onTrue === '') {
    return when(`!${condition}`, onFalse);
  }
  return onFalse === ''
    ? when(condition, onTrue)
    : `if (${condition}) { ${onTrue} } else { ${onFalse} }`;
}
