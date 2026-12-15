/**
 * An instruction less some of the registers it lets go of: a let-go, or a `return`'s epilogue. A
 * let-go left naming none goes, which falls through; a `return` stays, releasing what is left.
 */

import { effectOf } from '../../../definition/instructions/effects.ts';
import type { Instruction } from '../../../definition/instructions/instruction.ts';
import type { Register } from '../../../definition/operands.ts';
import type { CodeFunction } from '../../../definition/tables/functions.ts';

/** `subject` of `code` less its releases of the registers `drops` says; itself where none. */
export function withoutReleases(
  code: CodeFunction,
  subject: Instruction,
  drops: (register: Register) => boolean,
): readonly Instruction[] {
  if (!effectOf(code, subject).letGo.some(drops)) {
    return [subject];
  }
  switch (subject.kind) {
    case 'letGo': {
      const left = subject.registers.filter((register) => !drops(register));
      return left.length === 0 ? [] : [{ ...subject, registers: left }];
    }
    case 'return':
      return [{ ...subject, releasing: subject.releasing.filter((register) => !drops(register)) }];
    default:
      return [subject];
  }
}
