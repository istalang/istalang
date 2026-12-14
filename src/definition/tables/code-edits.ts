/**
 * The one way a code entry is edited after lowering (compiler/optimizer/): instructions replaced,
 * deleted or added in place, and registers renamed or renumbered, with every reference into the
 * entry kept in step, so no edit remaps a label, a span or a register by hand.
 *
 * - **Labels are positions** (operands.ts): an edit moves each label to where its instruction went.
 *   A label at an instruction replaced by several lands on the first; one at a deleted instruction
 *   lands on the next instruction kept, sound only where the deleted one went on to it anyway or
 *   nothing reaches it: a jump to the next, an instruction whose effect nothing reads, dead code.
 *   A frame's `parkedAt` is a `park`'s position, so it moves as any label does.
 * - **Spans stay parallel** to the instructions: each instruction an edit gives stands at the span
 *   of the one it replaces.
 * - References are walked through the instruction schema (references.ts `renumbered`), never by
 *   knowing an instruction's shape.
 */

import { unreachable } from '../../foundation/structures/unreachable.ts';
import { type Instruction, instruction as instructionSchema } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import { renumbered } from '../references.ts';
import type { CodeFunction, RegisterEntry } from './functions.ts';

/**
 * `code` with each instruction replaced by what `edit` gives for it, in order: itself unchanged,
 * none to delete it, or several (the banner). `code` itself where `edit` changed nothing.
 */
export function editedCode(
  code: CodeFunction,
  edit: (subject: Instruction, at: number) => readonly Instruction[],
): CodeFunction {
  const replacements = code.instructions.map((subject, at) => edit(subject, at));
  if (replacements.every((each, at) => each.length === 1 && each[0] === code.instructions[at])) {
    return code;
  }
  // `positions[at]` is where instruction `at`'s replacement starts; past the last, the code's end.
  const positions: number[] = [];
  let placed = 0;
  for (const each of replacements) {
    positions.push(placed);
    placed += each.length;
  }
  positions.push(placed);
  const label = (at: number) => positions[at] ?? placed;
  return {
    ...code,
    instructions: replacements.flatMap((each) =>
      each.map((subject) => renumbered(instructionSchema, subject, { label })),
    ),
    spans: replacements.flatMap((each, at) => {
      const span = code.spans[at] ?? unreachable(`No span for instruction ${String(at)}.`);
      return each.map(() => span);
    }),
  };
}

/**
 * `code` with every register its instructions name renamed by `rename`, its register table
 * `registers`: a merge renames one register to another, a renumbering gives the table anew.
 */
export function withRegisters(
  code: CodeFunction,
  rename: (register: Register) => Register,
  registers: readonly RegisterEntry[] = code.registers,
): CodeFunction {
  return {
    ...code,
    registers: [...registers],
    instructions: code.instructions.map((subject) =>
      renumbered(instructionSchema, subject, { register: rename }),
    ),
  };
}
