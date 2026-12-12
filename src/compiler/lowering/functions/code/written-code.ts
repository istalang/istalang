/**
 * Code as lowering writes it (code-writer.ts): instructions at the spans of the syntax they stand
 * for, and the labels placed between them, which jumps name until the code is placed.
 *
 * - **Placing** turns each label into the position of the instruction after it, refusing a label
 *   jumped to and never placed, a bug in lowering.
 * - **A jump to the next instruction is left out,** where control falls anyway: a `return` as the
 *   last statement, before its epilogue, an `if`'s branch before what follows it.
 * - **Written code is only appended to;** what it drops once written (`DroppedCode`), the passes
 *   of a field loop run at run time but its first (flow/field-loops/), their code and their own
 *   registers, is left out where the code is read and when it is finished, a pure step over it, so
 *   nothing lowering kept while writing is ever rolled back. A dropped register holds nothing: no
 *   code read after it refers to it but to let go of it, which lets go of nothing. Dropped code can
 *   enclose dropped code, as a loop's passes enclose a loop nested in them.
 */

import {
  type Instruction,
  instruction as instructionSchema,
} from '../../../../definition/instructions/instruction.ts';
import type { Register } from '../../../../definition/operands.ts';
import { renumbered } from '../../../../definition/references.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';

/** A place in the code, known once the code before it has been written. */
export interface Label {
  readonly id: number;
}

/** Where a test goes: to `matched` when it passes, else to `otherwise`. */
export interface Branch {
  readonly matched: Label;
  readonly otherwise: Label;
}

/** An instruction as lowering writes it: at the span of the syntax it stands for. */
export type WrittenInstruction = Instruction extends infer Each
  ? Each extends Instruction
    ? Each & { readonly span: AnchoredSpan }
    : never
  : never;

/** What the code is written as: instructions, and the labels placed between them. */
export type Written = WrittenInstruction | { readonly placed: Label };

/** An instruction going to one label. */
export type Jumping = Extract<WrittenInstruction, { target: number }>;

/**
 * `code`'s instructions, each as written and as its Definition has it, its labels the positions
 * they are placed at, its registers numbered by `register` where given.
 */
export function placedCode(
  code: readonly Written[],
  register?: (register: number) => number,
): {
  readonly written: readonly WrittenInstruction[];
  readonly instructions: Instruction[];
} {
  const positions = new Map<number, number>();
  const written: WrittenInstruction[] = [];
  for (const each of withoutJumpsToNext(code)) {
    if ('placed' in each) {
      positions.set(each.placed.id, written.length);
    } else {
      written.push(each);
    }
  }
  const unplaced = new Set<number>();
  const positionOf = (label: number) => {
    const position = positions.get(label);
    if (position === undefined) {
      unplaced.add(label);
    }
    return position ?? label;
  };
  // A written instruction is its Definition one with a span, which the rest leaves out; the type
  // system can't follow that through the union.
  const instructions = written.map(({ span: _, ...rest }) =>
    renumbered(instructionSchema, rest as Instruction, {
      label: positionOf,
      ...(register === undefined ? {} : { register }),
    }),
  );
  if (unplaced.size > 0) {
    unreachable(`Labels ${[...unplaced].join(', ')} are jumped to but never placed.`);
  }
  return { written, instructions };
}

/** `code` less each jump to a label placed right after it, with nothing but labels between. */
function withoutJumpsToNext(code: readonly Written[]): readonly Written[] {
  const fallsThrough = (jump: Jumping, at: number): boolean => {
    for (let after = at + 1; after < code.length; after += 1) {
      const next = code[after];
      if (next === undefined || !('placed' in next)) {
        return false;
      }
      if (next.placed.id === jump.target) {
        return true;
      }
    }
    return false;
  };
  return code.filter(
    (each, at) => 'placed' in each || each.kind !== 'jump' || !fallsThrough(each, at),
  );
}

/** A stretch of code by position: from `from`, up to `to`. */
export interface CodeRange {
  readonly from: number;
  readonly to: number;
}

/** What an entry's code drops once written: ranges of its code, and registers. */
export class DroppedCode {
  readonly #ranges: CodeRange[] = [];
  readonly #registers = new Set<Register>();

  /** Drops the code in `range` and `registers`. */
  add(range: CodeRange, registers: readonly Register[]): void {
    this.#ranges.push(range);
    for (const register of registers) {
      this.#registers.add(register);
    }
  }

  /** Whether `register` was dropped. */
  has(register: Register): boolean {
    return this.#registers.has(register);
  }

  /** `code`'s stretch in `range`, less what was dropped of it. */
  kept(
    code: readonly Written[],
    { from, to }: CodeRange = { from: 0, to: code.length },
  ): readonly Written[] {
    return code
      .slice(from, to)
      .filter(
        (_, at) => !this.#ranges.some((range) => range.from <= from + at && from + at < range.to),
      );
  }

  /** The `registers` left, in order, and each one's number among them. */
  registersLeft<Entry>(registers: readonly Entry[]): {
    readonly left: Entry[];
    readonly renumbered: (register: Register) => Register;
  } {
    const left = [...registers.keys()].filter((register) => !this.#registers.has(register));
    const numbers = new Map(left.map((register, at) => [register, at]));
    return {
      left: left.map((register) => registers[register] as Entry),
      renumbered: (register) =>
        numbers.get(register) ?? unreachable(`Dropped register ${String(register)} is read.`),
    };
  }
}
