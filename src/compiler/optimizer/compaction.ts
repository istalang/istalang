/**
 * Renumbers an entry's registers densely: its parameters and captures first, as the call and the
 * closure give them, then every other register its code names, in the order the code first names
 * it; a register nothing names goes. The one home of the rule: lowering numbers its registers as it
 * allocates them, some of which code it drops never writes.
 */

import { instruction as instructionSchema } from '../../definition/instructions/instruction.ts';
import type { Register } from '../../definition/operands.ts';
import { renumbered } from '../../definition/references.ts';
import { withRegisters } from '../../definition/tables/code-edits.ts';
import type { CodeFunction, RegisterEntry } from '../../definition/tables/functions.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';

/** `code` with its registers renumbered (the banner); `code` itself where none moves. */
export function withCompactRegisters(code: CodeFunction): CodeFunction {
  const given = code.parameters.length + code.captures;
  const order: Register[] = Array.from({ length: given }, (_, register) => register);
  const numbers = new Map(order.map((register) => [register, register]));
  for (const subject of code.instructions) {
    renumbered(instructionSchema, subject, {
      register: (register) => {
        if (!numbers.has(register)) {
          numbers.set(register, order.length);
          order.push(register);
        }
        return register;
      },
    });
  }
  if (order.length === code.registers.length && order.every((register, at) => register === at)) {
    return code;
  }
  const registers = order.map(
    (register): RegisterEntry =>
      code.registers[register] ?? unreachable(`No register ${String(register)}.`),
  );
  return withRegisters(
    code,
    (register) => numbers.get(register) ?? unreachable(`Register ${String(register)} unnamed.`),
    registers,
  );
}
