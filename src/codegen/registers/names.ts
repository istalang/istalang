/**
 * The JavaScript names a release build gives an entry's registers: registers never holding a value
 * at once share a name, so a large entry declares few variables, which the minifier names one
 * letter each and which compress as the short names of small entries do.
 *
 * - **Sharing is coloring:** two registers interfere where one is written while the other is live
 *   after (liveness over what each instruction reads and writes,
 *   ../../definition/analysis/liveness.ts), where one is read and the other written by one
 *   instruction (codegen empties a moved-out source after writing its destination), and where both
 *   are given as the entry starts (its parameters and captures). Each register takes the lowest
 *   name its neighbours leave, in order of index.
 * - **Three pools** keep what codegen reads beside the instructions correct: the registers a
 *   panic's catch lets go of (unwinding.ts `unwound`) share only with each other, since
 *   the catch hands every name it lists to `unwound`, where each such register holds what it owns
 *   or nothing; a lend's or a transient's register keeps a name of its own, as the catch and the
 *   transient helpers read it outside the instructions that name it; every other register shares
 *   with the others like it.
 * - **An entry on a frame record keeps one name per register:** its frame saves and restores them
 *   by position.
 * - A debug build names each register by its index (`register`), so a reader of its
 *   code finds the IR's registers in it.
 */

import { liveBefore } from '../../definition/analysis/liveness.ts';
import { operandsOf, successorsOf } from '../../definition/instructions/instruction.ts';
import type { Register } from '../../definition/operands.ts';
import {
  type CodeFunction,
  lendRegistersOf,
  transientRegistersOf,
} from '../../definition/tables/functions.ts';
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
  const neighbours = interferenceOf(code);
  const caught = new Set(unwound);
  const own = new Set<Register>([...lendRegistersOf(code), ...transientRegistersOf(code)]);
  // A pool's names, by the pool's key: each own register is a pool of its own.
  const pools = new Map<string, number[]>();
  const poolOf = (each: Register): number[] => {
    const key = own.has(each) ? `own ${String(each)}` : String(caught.has(each));
    const pool = pools.get(key) ?? [];
    pools.set(key, pool);
    return pool;
  };
  const colors: number[] = [];
  let made = 0;
  code.registers.forEach((_, each) => {
    const taken = new Set([...(neighbours[each] ?? [])].map((other) => colors[other]));
    const pool = poolOf(each);
    const free = pool.find((name) => !taken.has(name));
    if (free === undefined) {
      pool.push(made);
      colors[each] = made;
      made += 1;
    } else {
      colors[each] = free;
    }
  });
  return {
    nameOf: (each) =>
      register(colors[each] ?? unreachable(`Register ${String(each)} is undeclared.`)),
  };
}

/** Which registers of `code` interfere with each (the banner), by index. */
function interferenceOf(code: CodeFunction): readonly ReadonlySet<Register>[] {
  const uses = code.instructions.map((subject) => {
    const { read, moved, written } = operandsOf(subject);
    return { reads: [...read, ...moved], writes: written };
  });
  const live = liveBefore(code, {
    reads: (at) => uses[at]?.reads ?? [],
    writes: (at) => uses[at]?.writes ?? [],
  });
  const neighbours = code.registers.map(() => new Set<Register>());
  const interfere = (one: Register, other: Register) => {
    if (one !== other) {
      neighbours[one]?.add(other);
      neighbours[other]?.add(one);
    }
  };
  const given = code.parameters.length + code.captures;
  const atStart = [...Array.from({ length: given }, (_, each) => each), ...(live[0] ?? [])];
  for (const one of atStart) {
    for (const other of atStart) {
      interfere(one, other);
    }
  }
  code.instructions.forEach((subject, at) => {
    const { reads, writes } = uses[at] ?? { reads: [], writes: [] };
    const after = successorsOf(subject, at).flatMap((next) => [...(live[next] ?? [])]);
    for (const written of writes) {
      for (const other of [...after, ...reads, ...writes]) {
        interfere(written, other);
      }
    }
  });
  return neighbours;
}

export const register = (index: Register): string => `r${index}`;
