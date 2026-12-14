/**
 * What keeping a register's value takes in compiled code (docs/arch/definition.md, "Holders"), by
 * its lifetime class (definition/tables/type-facts.ts `lifetimeOf`): a counted value is held and let
 * go of by the runtime, a plain one needs neither. Each helper spells a statement an instruction's
 * line ends with (index.ts).
 */

import { type Instruction, operandsOf } from '../../definition/instructions/instruction.ts';
import type { Register } from '../../definition/operands.ts';
import { type CodeFunction, lendRegistersOf } from '../../definition/tables/functions.ts';
import { lifetimeOf } from '../../definition/tables/type-facts.ts';
import type { TypeDefinition } from '../../definition/tables/types.ts';
import { register } from '../literal.ts';

/** What a register's lifetime class reads: its entry's registers, and the types. */
export interface HolderScope {
  readonly entry: Pick<CodeFunction, 'registers'>;
  readonly types: readonly TypeDefinition[];
}

/** A holder scope over a whole entry: whether an instruction finds a register empty. */
export interface EntryHolders extends HolderScope {
  readonly emptyBefore: (at: number, register: Register) => boolean;
}

/**
 * The registers of `scope`'s entry a panic passed over lets go of as it unwinds through it: those
 * holding counted values, and those a lend writes, whose lends it ends. A register let go of,
 * moved out or ended is emptied, so what one holds then is what it holds.
 */
export function unwoundRegisters(
  scope: HolderScope & { readonly entry: Pick<CodeFunction, 'instructions'> },
): readonly string[] {
  const lends = lendRegistersOf(scope.entry);
  return scope.entry.registers.flatMap((_, index) =>
    lifetime(scope, index) === 'counted' || lends.has(index) ? [register(index)] : [],
  );
}

export function lifetime(scope: HolderScope, index: Register) {
  const entry = scope.entry.registers[index];
  return entry === undefined || entry.borrowed ? 'plain' : lifetimeOf(scope.types, entry.type);
}

/**
 * What another holder of the value in `index` takes, as a statement: a value read or copied. A new
 * one is built held already (`builtHolders`).
 */
export function held(scope: HolderScope, index: Register): string {
  return lifetime(scope, index) === 'counted' ? ` hold(${register(index)});` : '';
}

/**
 * Whether a construction's new value lands in a counted register, as its builder's last argument:
 * none spelled for counted, the default, so the run's builders make it held by its register and no
 * hold follows (runtime/run/compiled/value-builders.ts).
 */
export function builtInto(scope: HolderScope, dst: Register): string {
  return lifetime(scope, dst) === 'counted' ? '' : ', false';
}

/**
 * What `dst` reads as `clone`'s holder of the value in `src`: a counted one through `cloned`, which
 * gives the value held once more, or in a test build a copy of its own (proposal 25B, rule 3).
 */
export function clonedRead(scope: HolderScope, dst: Register, src: Register): string {
  return lifetime(scope, dst) === 'counted' ? `cloned(${register(src)})` : register(src);
}

/**
 * Empties each of `registers` holding a counted value, as it is moved out, so a panic unwinding
 * lets go of none twice (`unwoundRegisters`); any other holds nothing to let go of.
 */
function emptied(scope: HolderScope, registers: readonly Register[]): string {
  const counted = registers.filter((each) => lifetime(scope, each) === 'counted');
  return counted.length === 0 ? '' : ` ${counted.map(register).join(' = ')} = undefined;`;
}

/**
 * Those of `registers` a let-go at instruction `at` of `scope`'s entry may find holding a value:
 * not one every path reaching there emptied (codegen/empty-registers.ts `emptyBefore`).
 * Most let-gos at a scope's end are of registers a move at their last use emptied already.
 */
export function mayHold(
  scope: EntryHolders,
  registers: readonly Register[],
  at: number,
): readonly Register[] {
  return registers.filter((each) => !scope.emptyBefore(at, each));
}

/**
 * Lets go of each of `registers` holding a counted value, emptying it as `emptied` does: the
 * runtime's `letGo` gives back nothing, which the registers take.
 */
export function letGoOf(scope: HolderScope, registers: readonly Register[]): string {
  const counted = registers.filter((each) => lifetime(scope, each) === 'counted').map(register);
  return counted.length === 0 ? '' : `${counted.join(' = ')} = letGo(${counted.join(', ')});`;
}

/** Empties each register `instruction` moves out of (`operandsOf`) but writes again. */
export function movedOut(scope: HolderScope, instruction: Instruction): string {
  const { moved, written } = operandsOf(instruction);
  return emptied(
    scope,
    moved.filter((each) => !written.includes(each)),
  );
}
