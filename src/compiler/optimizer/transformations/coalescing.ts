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
 * - **Merged registers merge on, as one group,** in the same pass: two groups merge where no
 *   register of one is written while one of the other is live, by the liveness the pass began with,
 *   which a merge only shrinks. Rejected: each register in one merge a pass, which takes a
 *   variable written n times n passes, each finding every fact of the whole entry again.
 */

import { TypedFastBitSet } from 'typedfastbitset';
import { encodeJson } from '../../../definition/formats/codec.ts';
import type { Instruction } from '../../../definition/instructions/instruction.ts';
import type { Register } from '../../../definition/operands.ts';
import { editedCode, withRegisters } from '../../../definition/tables/code-edits.ts';
import type { CodeFunction } from '../../../definition/tables/functions.ts';
import { joinBits } from '../../../foundation/structures/collections/bits.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { EntryFacts } from '../entry-facts.ts';

/** `code` with the registers that may be one merged (the banner), and the copies between them gone. */
export function withCoalescedRegisters(code: CodeFunction, facts: EntryFacts): CodeFunction {
  const groups = new RegisterGroups(facts);
  for (const subject of code.instructions) {
    if (subject.kind === 'move' || subject.kind === 'copy') {
      groups.merge(subject.dst, subject.src);
    }
  }
  if (!groups.merged) {
    return code;
  }
  const merged = withRegisters(code, groups.nameOf);
  return editedCode(merged, (subject) => (isSelfCopy(subject) ? [] : [subject]));
}

/** Whether `subject` copies or moves a register into itself, which does nothing. */
function isSelfCopy(subject: Instruction): boolean {
  return (subject.kind === 'move' || subject.kind === 'copy') && subject.dst === subject.src;
}

/** Registers that become one, named by the one the others merge into. */
interface Group {
  readonly name: Register;
  readonly members: TypedFastBitSet;
  /** Where any member is written. */
  readonly writes: readonly number[];
}

/** The groups a pass merges an entry's registers into, each register its own at first. */
class RegisterGroups {
  readonly #facts: EntryFacts;
  readonly #groups = new Map<Register, Group>();
  readonly #declared = new Map<Register, string>();

  constructor(facts: EntryFacts) {
    this.#facts = facts;
  }

  /** Whether any registers merged. */
  get merged(): boolean {
    return this.#groups.size > 0;
  }

  /** The register `register` becomes. */
  readonly nameOf = (register: Register): Register => this.#groups.get(register)?.name ?? register;

  /** Merges the groups of `dst` and `src`, one copied into the other, where they may (the banner). */
  merge(dst: Register, src: Register): void {
    const { given, pinned } = this.#facts;
    const [written, copied] = [this.#groupOf(dst), this.#groupOf(src)];
    if (
      written.name === copied.name ||
      pinned.has(dst) ||
      pinned.has(src) ||
      (written.name < given && copied.name < given) ||
      this.#declarationOf(dst) !== this.#declarationOf(src) ||
      this.#isLiveAtWrites(written, copied) ||
      this.#isLiveAtWrites(copied, written)
    ) {
      return;
    }
    const members = written.members.clone();
    joinBits(members, copied.members);
    const group = {
      name: written.name < given ? written.name : copied.name,
      members,
      writes: [...written.writes, ...copied.writes],
    };
    for (const member of members) {
      this.#groups.set(member, group);
    }
  }

  /** Whether a member of `live` is live after a write of one of `written`. */
  #isLiveAtWrites(live: Group, written: Group): boolean {
    return written.writes.some((at) => this.#facts.liveAfter(at).intersects(live.members));
  }

  #groupOf(register: Register): Group {
    return (
      this.#groups.get(register) ?? {
        name: register,
        members: new TypedFastBitSet([register]),
        writes: this.#facts.writers(register),
      }
    );
  }

  /** How `register` is declared, equal for two declared alike. */
  #declarationOf(register: Register): string {
    return memo(this.#declared, register, () =>
      encodeJson(
        this.#facts.code.registers[register] ??
          unreachable(`Register ${String(register)} is undeclared.`),
      ),
    );
  }
}
