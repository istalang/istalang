/**
 * A variable's old value lets go before its new value is made, where only let-gos stand between the
 * two: `s = make(…); letGo d; d = move s` becomes `letGo d; s = make(…); d = move s`, so `d` is
 * dead where `s` is made and the two coalesce into one register (coalescing.ts). Lowering writes a
 * variable's new value into a temporary first, since what makes it may read the variable.
 *
 * Moving a let-go earlier is sound where nothing between reads what it lets go of: the instruction
 * passed reads neither `d` nor a borrow of `d`'s value, and no path enters between the two (no
 * label). Its timing shows only where `d` may reach a disposable (§16), which stays put.
 */

import {
  borrowSourceOf,
  type Instruction,
  operandsOf,
} from '../../definition/instructions/instruction.ts';
import type { Register } from '../../definition/operands.ts';
import { editedCode } from '../../definition/tables/code-edits.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import type { EntryFacts } from './entry-facts.ts';

/** A let-go moved above the write it stood after: from the let-go at `from`, of `register`, to `to`. */
interface EarlyRelease {
  readonly register: Register;
  readonly from: number;
  readonly to: number;
}

/** `code` with each release `earlyReleaseAt` finds moved above the write before it. */
export function withEarlyReleases(code: CodeFunction, facts: EntryFacts): CodeFunction {
  const releases = code.instructions.flatMap((subject, at) => {
    const found = subject.kind === 'move' ? earlyReleaseAt(facts, subject, at) : undefined;
    return found === undefined ? [] : [found];
  });
  if (releases.length === 0) {
    return code;
  }
  const hoisted = new Map(releases.map((each) => [each.to, each]));
  const moved = new Map<number, Set<Register>>();
  for (const { from, register } of releases) {
    moved.set(from, (moved.get(from) ?? new Set()).add(register));
  }
  return editedCode(code, (subject, at) => {
    const release = hoisted.get(at);
    const before = release === undefined ? [] : [releaseOf(code, release)];
    const away = moved.get(at);
    if (away === undefined || subject.kind !== 'letGo') {
      return [...before, subject];
    }
    const left = subject.registers.filter((each) => !away.has(each));
    return left.length === 0 ? before : [...before, { ...subject, registers: left }];
  });
}

/** The let-go of `release`'s register, marked as the one it is moved out of. */
function releaseOf(code: CodeFunction, { register, from }: EarlyRelease): Instruction {
  const original = code.instructions[from];
  return original?.kind === 'letGo' && original.lastUse === true
    ? { kind: 'letGo', registers: [register], lastUse: true }
    : { kind: 'letGo', registers: [register] };
}

/**
 * The release `move` at `at`, `d = move s`, lets move above the one write of `s` (the banner), if
 * any: `s` written once, just before, only let-gos between, one of them letting go of `d`.
 */
function earlyReleaseAt(
  facts: EntryFacts,
  move: Extract<Instruction, { kind: 'move' }>,
  at: number,
): EarlyRelease | undefined {
  const { code, pinned, observable, writers, labelled } = facts;
  const { dst, src } = move;
  const [write, ...others] = writers(src);
  if (
    write === undefined ||
    others.length > 0 ||
    write >= at ||
    dst === src ||
    pinned.has(dst) ||
    pinned.has(src) ||
    observable(dst)
  ) {
    return undefined;
  }
  let from: number | undefined;
  for (let between = write + 1; between < at; between += 1) {
    const subject = code.instructions[between];
    if (subject?.kind !== 'letGo' || labelled(between)) {
      return undefined;
    }
    if (subject.registers.includes(dst)) {
      from = between;
    }
  }
  const made = code.instructions[write];
  if (
    from === undefined ||
    labelled(at) ||
    made === undefined ||
    operandsOf(made).written.includes(dst) ||
    operandsOf(made).read.some((read) => read === dst || borrowsFrom(code, read, dst))
  ) {
    return undefined;
  }
  return { register: dst, from, to: write };
}

/**
 * Whether `register` may borrow from `owner`'s value: a part read out of it, or of a borrow of it,
 * through every write of a borrowed register; a borrowed register nothing writes (a parameter)
 * borrows from no register of the entry.
 */
function borrowsFrom(code: CodeFunction, register: Register, owner: Register): boolean {
  const seen = new Set<Register>();
  const pending = [register];
  for (let each = pending.pop(); each !== undefined; each = pending.pop()) {
    if (each === owner) {
      return true;
    }
    if (!seen.has(each) && code.registers[each]?.borrowed === true) {
      seen.add(each);
      for (const subject of code.instructions) {
        const source = borrowSourceOf(subject);
        if (source?.dst === each) {
          pending.push(source.from);
        }
      }
    }
  }
  return false;
}
