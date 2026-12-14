/**
 * Deletes a pure instruction (definition/instructions/effects.ts `isPure`) whose value nothing
 * uses: its register written there alone, and read by nothing but a let-go. What it moved in it
 * lets go of where it stood instead, and every let-go of its register goes.
 *
 * - **A use is a read but a release's**: a let-go, or a `return`'s `releasing`, only ends the value.
 * - **Disposal stays put** (§16): no register that may reach a disposable has its definition or
 *   release moved, nor one of the values the instruction moved in.
 * - Letting go of what it moved in earlier than its value would have shows nowhere else: a value no
 *   disposable is reached from is let go of unseen.
 */

import { isPure } from '../../definition/instructions/effects.ts';
import { type Instruction, operandsOf } from '../../definition/instructions/instruction.ts';
import type { Register } from '../../definition/operands.ts';
import { editedCode } from '../../definition/tables/code-edits.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import type { EntryFacts } from './entry-facts.ts';

/** `code` less each instruction whose value nothing uses (the banner). */
export function withoutDeadCode(code: CodeFunction, facts: EntryFacts): CodeFunction {
  const used = usedRegisters(code);
  const dead = new Map<number, Register>();
  code.instructions.forEach((subject, at) => {
    const register = deadWrite(facts, subject, at, used);
    if (register !== undefined) {
      dead.set(at, register);
    }
  });
  if (dead.size === 0) {
    return code;
  }
  const unused = new Set(dead.values());
  return editedCode(code, (subject, at) => {
    if (dead.has(at)) {
      const movedIn = operandsOf(subject).moved.filter(facts.owning);
      return movedIn.length === 0 ? [] : [{ kind: 'letGo', registers: movedIn }];
    }
    return withoutReleasesOf(subject, unused);
  });
}

/** The register `subject` at `at` writes for nothing (the banner), if it does. */
function deadWrite(
  { code, given, pinned, observable, owning, writers }: EntryFacts,
  subject: Instruction,
  at: number,
  used: ReadonlySet<Register>,
): Register | undefined {
  const { written, moved } = operandsOf(subject);
  const [register, ...others] = written;
  if (
    register === undefined ||
    others.length > 0 ||
    !isPure(code, subject) ||
    used.has(register) ||
    register < given ||
    pinned.has(register) ||
    observable(register) ||
    writers(register).length !== 1 ||
    writers(register)[0] !== at ||
    moved.some((each) => owning(each) && observable(each))
  ) {
    return undefined;
  }
  return register;
}

/** The registers some instruction of `code` reads for their value, not only to let go of them. */
function usedRegisters(code: CodeFunction): ReadonlySet<Register> {
  const used = new Set<Register>();
  for (const subject of code.instructions) {
    if (subject.kind === 'return') {
      used.add(subject.value);
    } else if (subject.kind !== 'letGo') {
      for (const register of operandsOf(subject).read) {
        used.add(register);
      }
    }
  }
  return used;
}

/** `subject` less its releases of `registers`: a let-go left naming none goes. */
function withoutReleasesOf(
  subject: Instruction,
  registers: ReadonlySet<Register>,
): readonly Instruction[] {
  if (subject.kind === 'letGo' && subject.registers.some((each) => registers.has(each))) {
    const left = subject.registers.filter((each) => !registers.has(each));
    return left.length === 0 ? [] : [{ ...subject, registers: left }];
  }
  if (subject.kind === 'return' && subject.releasing.some((each) => registers.has(each))) {
    return [{ ...subject, releasing: subject.releasing.filter((each) => !registers.has(each)) }];
  }
  return [subject];
}
