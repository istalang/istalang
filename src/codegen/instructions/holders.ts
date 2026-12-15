/**
 * What keeping a register's value takes in compiled code (docs/arch/definition.md, "Holders"), by
 * its class (definition/analysis/forward.ts `registerClassOf`): an owning register's counted value
 * is held and let go of by the runtime, a transient's cell held as the transient's calls share it;
 * a plain or borrowed register needs neither.
 * Each helper spells a statement an instruction's line ends with (index.ts).
 *
 * - A let-go names only owning registers (the verifier refuses any other), each some path leaves
 *   owning (compiler/optimizer/transformations/exact-releases.ts), so it is spelled as written; a
 *   move empties only an owning register; the class spells copies and constructions.
 */

import type { RegisterClass } from '../../definition/analysis/forward.ts';
import { type Instruction, operandsOf } from '../../definition/instructions/instruction.ts';
import type { Register } from '../../definition/operands.ts';
import type { RegisterSpelling } from '../registers/names.ts';
import type { Unwinding } from '../registers/unwinding.ts';

/** Each register's class (definition/analysis/forward.ts `registerClassesIn`). */
export interface HolderScope extends RegisterSpelling {
  readonly classOf: (register: Register) => RegisterClass | undefined;
}

/** A holder scope over a whole entry, and what a panic unwinding through it reads of its registers. */
export interface EntryHolders extends HolderScope {
  readonly unwinding: Pick<Unwinding, 'unwound' | 'readAfter'>;
}

/** Whether `index` owns its value, a holder its entry lets go of (a let-go, a move, the catch). */
export function owns(scope: HolderScope, index: Register): boolean {
  return scope.classOf(index) === 'owning';
}

/**
 * Whether `index` holds its value counted, held as it is copied or built into it: an owning
 * register, or a transient's, whose cell's share the transient's own calls take back
 * (runtime/run/executions/transients.ts), never a let-go.
 */
export function holdsCounted(scope: HolderScope, index: Register): boolean {
  const registerClass = scope.classOf(index);
  return registerClass === 'owning' || registerClass === 'transient';
}

/**
 * What another holder of the value in `index` takes, as a statement: a value read or copied. A new
 * one is built held already (`builtInto`).
 */
export function held(scope: HolderScope, index: Register): string {
  return holdsCounted(scope, index) ? ` hold(${scope.nameOf(index)});` : '';
}

/**
 * Whether a construction's new value lands in a counted register, as its builder's last argument:
 * none spelled for counted, the default, so the run's builders make it held by its register and no
 * hold follows (runtime/run/compiled/value-builders.ts).
 */
export function builtInto(scope: HolderScope, dst: Register): string {
  return holdsCounted(scope, dst) ? '' : ', false';
}

/**
 * What `dst` reads as `clone`'s holder of the value in `src`: a counted one through `cloned`, which
 * gives the value held once more, or in a test build a copy of its own (proposal 25B, rule 3).
 */
export function clonedRead(scope: HolderScope, dst: Register, src: Register): string {
  return holdsCounted(scope, dst) ? `cloned(${scope.nameOf(src)})` : scope.nameOf(src);
}

/**
 * Those of `registers` a path after instruction `at` reads (../registers/unwinding.ts `readAfter`):
 * the catch, a let-go or a `park`, which would find what they gave away there.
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
  return cleared.length === 0 ? '' : ` ${cleared.map(scope.nameOf).join(' = ')} = undefined;`;
}

/**
 * Lets go of each of `registers` at `at`, emptying those a path after reads (`readAfter`): the
 * runtime's `letGo` gives back nothing, which they take.
 */
export function letGoOf(scope: EntryHolders, registers: readonly Register[], at: number): string {
  if (registers.length === 0) {
    return '';
  }
  const cleared = readAfter(scope, registers, at).map(scope.nameOf);
  const call = `letGo(${registers.map(scope.nameOf).join(', ')});`;
  return cleared.length === 0 ? call : `${cleared.join(' = ')} = ${call}`;
}

/**
 * Empties each owning register `instruction` at `at` moves out of (`operandsOf`) and doesn't write
 * again, where a path after reads it (`emptiedAfter`); moving out of a plain one copies it.
 */
export function movedOut(scope: EntryHolders, instruction: Instruction, at: number): string {
  const { moved, written } = operandsOf(instruction);
  const given = moved.filter((each) => !written.includes(each) && owns(scope, each));
  return emptiedAfter(scope, given, at);
}
