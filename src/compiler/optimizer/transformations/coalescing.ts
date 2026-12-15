/**
 * A copy or move between two registers that never hold different values at once becomes one
 * register: `d = move s` where `s` is dead after merges `d` into `s` (or `s` into `d`), and the
 * instruction, now writing a register from itself, goes.
 *
 * - **No interference:** neither register is written where the other is live after, but at the copy
 *   itself, after which the source is dead. A register's let-go reads it (../entry-facts.ts), so
 *   one still to be let go of is live: a counted copy, whose two holders each let go, never merges.
 * - **One shape:** the two are declared alike, the same type and both owning or both borrowing,
 *   since what a register holds and how a backend keeps it read its declaration.
 * - **A parameter or capture stays:** its register is the call's or the closure's, so the other
 *   merges into it; two such never merge.
 * - Several merges are made per pass, each register in one: what one merge changes of liveness is
 *   its own two registers'.
 */

import { encodeJson } from '../../../definition/formats/codec.ts';
import type { Instruction } from '../../../definition/instructions/instruction.ts';
import type { Register } from '../../../definition/operands.ts';
import { editedCode, withRegisters } from '../../../definition/tables/code-edits.ts';
import type { CodeFunction } from '../../../definition/tables/functions.ts';
import type { EntryFacts } from '../entry-facts.ts';

/** A merge: every mention of `from` becomes `into`. */
interface Merge {
  readonly from: Register;
  readonly into: Register;
}

/** `code` with every pair of registers `mergeAt` finds merged, and the copies between them gone. */
export function withCoalescedRegisters(code: CodeFunction, facts: EntryFacts): CodeFunction {
  const taken = new Set<Register>();
  const merges = new Map<Register, Register>();
  code.instructions.forEach((subject, at) => {
    const merge =
      subject.kind === 'move' || subject.kind === 'copy' ? mergeAt(facts, subject, at) : undefined;
    if (merge !== undefined && !taken.has(merge.from) && !taken.has(merge.into)) {
      taken.add(merge.from).add(merge.into);
      merges.set(merge.from, merge.into);
    }
  });
  if (merges.size === 0) {
    return code;
  }
  const merged = withRegisters(code, (register) => merges.get(register) ?? register);
  return editedCode(merged, (subject) => (isSelfCopy(subject) ? [] : [subject]));
}

/** Whether `subject` copies or moves a register into itself, which does nothing. */
function isSelfCopy(subject: Instruction): boolean {
  return (subject.kind === 'move' || subject.kind === 'copy') && subject.dst === subject.src;
}

/** The merge the copy `subject` at `at` allows (the banner), if any. */
function mergeAt(
  facts: EntryFacts,
  { dst, src }: { readonly dst: Register; readonly src: Register },
  at: number,
): Merge | undefined {
  const { code, given, pinned, liveAfter } = facts;
  const declared = (register: Register) => {
    const entry = code.registers[register];
    return entry === undefined ? undefined : encodeJson(entry);
  };
  if (
    dst === src ||
    pinned.has(dst) ||
    pinned.has(src) ||
    declared(dst) !== declared(src) ||
    liveAfter(at).has(src) ||
    interferes(facts, dst, src, at) ||
    interferes(facts, src, dst, at)
  ) {
    return undefined;
  }
  if (dst >= given) {
    return { from: dst, into: src };
  }
  return src >= given ? { from: src, into: dst } : undefined;
}

/** Whether some write of `written` other than the copy at `copy` finds `other` live after it. */
function interferes(facts: EntryFacts, written: Register, other: Register, copy: number): boolean {
  return facts.writers(written).some((at) => at !== copy && facts.liveAfter(at).has(other));
}
