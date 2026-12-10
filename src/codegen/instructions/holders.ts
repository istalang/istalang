/**
 * What keeping a register's value takes in compiled code (docs/arch/definition.md, "Holders"), by
 * its lifetime class (definition/tables/type-facts.ts `lifetimeOf`): a counted value is held and let
 * go of by the runtime, an in-place one marked shared once it has a second holder, a plain one needs
 * neither. Each helper spells a statement an instruction's line ends with (index.ts).
 */

import { type Instruction, operandsOf } from '../../definition/instructions/instruction.ts';
import type { Register } from '../../definition/operands.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { lifetimeOf } from '../../definition/tables/type-facts.ts';
import type { TypeDefinition } from '../../definition/tables/types.ts';
import { register } from '../literal.ts';

/** What a register's lifetime class reads: its entry's registers, and the types. */
export interface HolderScope {
  readonly entry: Pick<CodeFunction, 'registers'>;
  readonly types: readonly TypeDefinition[];
}

/**
 * The registers of `scope`'s entry holding counted values, which it lets go of as a panic passed
 * over unwinds through it: a register let go of or moved out is emptied, so what one holds then
 * is what it holds.
 */
export function countedRegisters(scope: HolderScope): readonly string[] {
  return scope.entry.registers.flatMap((_, index) =>
    lifetime(scope, index) === 'counted' ? [register(index)] : [],
  );
}

export function lifetime(scope: HolderScope, index: Register) {
  const entry = scope.entry.registers[index];
  return entry === undefined || entry.borrowed ? 'plain' : lifetimeOf(scope.types, entry.type);
}

/** What keeping another holder of the value in `index` takes, as a statement. */
export function held(scope: HolderScope, index: Register): string {
  switch (lifetime(scope, index)) {
    case 'counted':
      return ` hold(${register(index)});`;
    case 'inPlace':
      return ` share(${register(index)});`;
    default:
      return '';
  }
}

/** What a new value in `index` takes: its register holds it, when its holders are counted. */
export function made(scope: HolderScope, index: Register): string {
  return lifetime(scope, index) === 'counted' ? ` hold(${register(index)});` : '';
}

/**
 * Empties each of `registers` holding a counted value, as it is let go of or moved out, so a panic
 * unwinding lets go of none twice (`countedRegisters`); any other holds nothing to let go of.
 */
export function emptied(scope: HolderScope, registers: readonly Register[]): string {
  return registers
    .filter((each) => lifetime(scope, each) === 'counted')
    .map((each) => ` ${register(each)} = undefined;`)
    .join('');
}

/** Empties each register `instruction` moves out of (`operandsOf`) but writes again. */
export function movedOut(scope: HolderScope, instruction: Instruction): string {
  const { moved, written } = operandsOf(instruction);
  return emptied(
    scope,
    moved.filter((each) => !written.includes(each)),
  );
}
