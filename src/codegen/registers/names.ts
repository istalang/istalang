/**
 * The JavaScript names a release build gives an entry's registers: registers never holding a value
 * at once share a name, so a large entry declares few variables, which the minifier names one
 * letter each and which compress as the short names of small entries do.
 *
 * - **Sharing is coloring over the optimizer's facts** (../../definition/analysis/register-facts.ts,
 *   one home for what a merge and a shared name rest on): two registers interfere where one is
 *   written while the other is live after (`liveAtWritesOf`); where one is read and the other
 *   written by one instruction, since codegen empties a moved-out source after writing its
 *   destination; and where both hold a value as the entry starts (its parameters and captures, and
 *   what is read before it is written). Each register takes the lowest name its neighbours leave,
 *   in order of index.
 * - **Two pools** keep what codegen reads beside the instructions correct: the registers a panic's
 *   catch lets go of (unwinding.ts `unwound`) share only with each other, since the catch hands
 *   every name it lists to `unwound`, where each such register holds what it owns or nothing; every
 *   other register shares with the others like it. A pinned register (a lend's or a transient's,
 *   which the catch and the transient helpers read outside the instructions naming it, or one a
 *   write may skip) takes a name of its own.
 * - **An entry on a frame record keeps one name per register:** its frame saves and restores them
 *   by position.
 * - A debug build names each register by its index (`register`), so a reader of its code finds the
 *   IR's registers in it.
 */

import { type RegisterFacts, registerFactsOf } from '../../definition/analysis/register-facts.ts';
import type { Register } from '../../definition/operands.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';

/** How an entry's code spells its registers. */
export interface RegisterSpelling {
  readonly nameOf: (register: Register) => string;
}

/** How an entry's registers are named: by index (debug), or sharing names where they may (release). */
export type RegisterNaming = 'indexed' | 'shared';

/** How `code` spells its registers, `unwound` its catch's (the banner). */
export function registerNamesOf(
  code: CodeFunction,
  naming: RegisterNaming,
  { onFrames, unwound }: { readonly onFrames: boolean; readonly unwound: readonly Register[] },
): RegisterSpelling {
  if (naming === 'indexed' || onFrames) {
    return { nameOf: register };
  }
  const facts = registerFactsOf(code);
  const neighbours = interferenceOf(facts);
  const caught = new Set(unwound);
  const pools = { caught: [] as number[], free: [] as number[] };
  const colors: number[] = [];
  let made = 0;
  const fresh = () => {
    made += 1;
    return made - 1;
  };
  code.registers.forEach((_, each) => {
    if (facts.pinned.has(each)) {
      colors[each] = fresh();
      return;
    }
    const taken = new Set([...(neighbours[each] ?? [])].map((other) => colors[other]));
    const pool = caught.has(each) ? pools.caught : pools.free;
    const free = pool.find((name) => !taken.has(name));
    if (free === undefined) {
      colors[each] = fresh();
      pool.push(colors[each]);
    } else {
      colors[each] = free;
    }
  });
  return {
    nameOf: (each) =>
      register(colors[each] ?? unreachable(`Register ${String(each)} is undeclared.`)),
  };
}

/** Which registers interfere with each (the banner), by index. */
function interferenceOf(facts: RegisterFacts): readonly ReadonlySet<Register>[] {
  const { code, uses, given, liveAfter } = facts;
  const neighbours = code.registers.map(() => new Set<Register>());
  const interfere = (one: Register, other: Register) => {
    if (one !== other) {
      neighbours[one]?.add(other);
      neighbours[other]?.add(one);
    }
  };
  code.registers.forEach((_, written) => {
    for (const other of liveAtWritesOf(facts, written)) {
      interfere(written, other);
    }
  });
  code.instructions.forEach((_, at) => {
    const writes = [...uses.writes(at)];
    for (const written of writes) {
      for (const other of [...uses.reads(at), ...writes]) {
        interfere(written, other);
      }
    }
  });
  // What holds a value as the entry starts: what it is given, and what is live before its first
  // instruction (read there, or live after it and not written by it).
  const atStart = new Set<Register>(Array.from({ length: given }, (_, each) => each));
  if (code.instructions.length > 0) {
    const writtenFirst = new Set(uses.writes(0));
    for (const register of uses.reads(0)) {
      atStart.add(register);
    }
    for (const register of liveAfter(0)) {
      if (!writtenFirst.has(register)) {
        atStart.add(register);
      }
    }
  }
  for (const one of atStart) {
    for (const other of atStart) {
      interfere(one, other);
    }
  }
  return neighbours;
}

/**
 * The registers some write of `written` finds live after it: what one register written while
 * another is live must keep apart from it, as sharing a name would lose the other's value.
 */
function liveAtWritesOf(facts: RegisterFacts, written: Register): ReadonlySet<Register> {
  const found = new Set<Register>();
  for (const at of facts.writers(written)) {
    for (const other of facts.liveAfter(at)) {
      found.add(other);
    }
  }
  found.delete(written);
  return found;
}

/** The name a debug build gives register `index`: its index. */
export const register = (index: Register): string => `r${index}`;
