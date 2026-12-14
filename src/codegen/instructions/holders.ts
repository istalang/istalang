/**
 * What keeping a register's value takes in compiled code (docs/arch/definition.md, "Holders"), by
 * its lifetime class (definition/tables/type-facts.ts `lifetimeOf`): a counted value is held and let
 * go of by the runtime, a plain one needs neither. Each helper spells a statement an instruction's
 * line ends with (index.ts).
 *
 * - **A let-go names owning registers only,** never a plain one (the verifier refuses it,
 *   definition/analysis/forward.ts `owningIn`), so it is spelled as written, less what
 *   `emptyBefore` finds empty; the lifetime class spells only copies, constructions and moves.
 */

import { type Instruction, operandsOf } from '../../definition/instructions/instruction.ts';
import type { Register } from '../../definition/operands.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { lifetimeOf } from '../../definition/tables/type-facts.ts';
import type { RunType } from '../../definition/tables/types.ts';
import { register } from '../literal.ts';
import type { Unwinding } from '../unwinding.ts';

/** What a register's lifetime class reads: its entry's registers, and the types. */
export interface HolderScope {
  readonly entry: Pick<CodeFunction, 'registers'>;
  readonly types: readonly RunType[];
}

/**
 * A holder scope over a whole entry: whether an instruction finds a register empty, and what a
 * panic unwinding through it reads of its registers.
 */
export interface EntryHolders extends HolderScope {
  readonly emptyBefore: (at: number, register: Register) => boolean;
  readonly unwinding: Pick<Unwinding, 'unwound' | 'readAfter'>;
}

/** Whether the register `index` holds a counted value, which moving out of it gives away. */
function releasable(scope: HolderScope, index: Register): boolean {
  return lifetime(scope, index) === 'counted';
}

export function lifetime(scope: HolderScope, index: Register) {
  const entry = scope.entry.registers[index];
  return entry === undefined || entry.borrowed ? 'plain' : lifetimeOf(scope.types, entry.type);
}

/**
 * What another holder of the value in `index` takes, as a statement: a value read or copied. A new
 * one is built held already (`builtInto`).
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
 * Those of `registers` a path after instruction `at` reads (../unwinding.ts `readAfter`): the catch,
 * a let-go or a `park`, which would find what they gave away there.
 */
function readAfter(scope: EntryHolders, registers: readonly Register[], at: number) {
  return registers.filter((each) => scope.unwinding.readAfter(at, each));
}

/** Empties those of `registers`, given away at `at`, a path after reads (`readAfter`), as a statement. */
export function emptiedAfter(
  scope: EntryHolders,
  registers: readonly Register[],
  at: number,
): string {
  const cleared = readAfter(scope, registers, at);
  return cleared.length === 0 ? '' : ` ${cleared.map(register).join(' = ')} = undefined;`;
}

/**
 * Those of `registers` a let-go at instruction `at` of `scope`'s entry may find holding a value:
 * not one every path reaching there emptied (definition/analysis/empty-registers.ts `emptyBefore`).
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
 * Lets go of each of `registers` at `at`, emptying those a path after reads (`readAfter`): the
 * runtime's `letGo` gives back nothing, which they take.
 */
export function letGoOf(scope: EntryHolders, registers: readonly Register[], at: number): string {
  if (registers.length === 0) {
    return '';
  }
  const cleared = readAfter(scope, registers, at).map(register);
  const call = `letGo(${registers.map(register).join(', ')});`;
  return cleared.length === 0 ? call : `${cleared.join(' = ')} = ${call}`;
}

/**
 * Empties each counted register `instruction` at `at` moves out of (`operandsOf`) and doesn't write
 * again, where a path after reads it (`emptiedAfter`); any other holds nothing to let go of.
 */
export function movedOut(scope: EntryHolders, instruction: Instruction, at: number): string {
  const { moved, written } = operandsOf(instruction);
  const counted = moved.filter((each) => !written.includes(each) && releasable(scope, each));
  return emptiedAfter(scope, counted, at);
}
