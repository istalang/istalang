/**
 * The lends of a code entry (../instructions/places.ts `lend`, proposal 25B rule 7): every path
 * ends each lend it starts exactly once, the innermost first, so the runtime's stack of lends
 * (runtime/run/holders/lifetimes/lends.ts) always ends its top.
 *
 * A forward analysis gives each instruction the stack of lends open where control reaches it,
 * which every path reaching it must agree on:
 * - `endLend` ends the innermost open lend, and nothing reads a lend's register once it ended;
 * - no lend is open at a wait (`park`), which a snapshot may persist, nor where the call ends;
 * - what a lend's place is rooted at, and what that borrows from, is neither let go of nor moved
 *   out of while it is open, since the lend holds into it.
 */

import { type Instruction, operandsOf, successorsOf } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import type { CodeFunction } from '../tables/functions.ts';
import { borrowSources } from './ownership.ts';

/** The lends open where control reaches an instruction: their registers, the innermost last. */
type Open = readonly Register[];

/** Every way `code` breaks the lend rules, each naming the instruction. */
export function lendIssues(code: CodeFunction): readonly string[] {
  const roots = lendRoots(code);
  if (roots.size === 0) {
    return [];
  }
  const sources = borrowSources(code);
  const rooted = new Map(
    [...roots].map(([lend, root]) => [lend, holdersOf(root, sources)] as const),
  );
  const states: (Open | undefined)[] = code.instructions.map(() => undefined);
  states[0] = [];
  const issues = new Map<number, readonly string[]>();
  const pending = [0];
  for (let pc = pending.pop(); pc !== undefined; pc = pending.pop()) {
    const subject = code.instructions[pc];
    const before = states[pc];
    if (subject !== undefined && before !== undefined) {
      const { after, found } = judged(subject, before, roots, rooted);
      const named = found.map((issue) => `at ${String(pc)} (${subject.kind}): ${issue}`);
      issues.set(pc, [...named, ...reached(successorsOf(subject, pc), after, states, pending)]);
    }
  }
  return [...issues.entries()]
    .toSorted(([first], [second]) => first - second)
    .flatMap(([, found]) => found);
}

/**
 * Carries `after` into each of `successors`, queueing those reached first: where one was reached
 * with other lends open, the paths disagree.
 */
function reached(
  successors: readonly number[],
  after: Open,
  states: (Open | undefined)[],
  pending: number[],
): readonly string[] {
  return successors.flatMap((next) => {
    const known = states[next];
    if (known === undefined) {
      states[next] = after;
      pending.push(next);
      return [];
    }
    return sameOpen(known, after)
      ? []
      : [`at ${String(next)}: paths reach it with different lends open.`];
  });
}

/** The lends open after `subject` runs from `before`, and every rule it breaks there. */
function judged(
  subject: Instruction,
  before: Open,
  roots: ReadonlyMap<Register, Register>,
  rooted: ReadonlyMap<Register, ReadonlySet<Register>>,
): { readonly after: Open; readonly found: readonly string[] } {
  const found: string[] = [];
  const { read, moved } = operandsOf(subject);
  for (const register of read) {
    if (roots.has(register) && !before.includes(register)) {
      found.push(`reads register ${String(register)}, whose lend isn't open.`);
    }
  }
  const released = [...moved, ...(subject.kind === 'letGo' ? subject.registers : [])];
  for (const lend of before) {
    const holders = rooted.get(lend);
    for (const register of released.filter((each) => holders?.has(each) === true)) {
      found.push(
        `lets go of or moves out of register ${String(register)} while lend ${String(lend)} holds into it.`,
      );
    }
  }
  switch (subject.kind) {
    case 'lend':
      return { after: [...before, subject.into], found };
    case 'endLend':
      if (before.at(-1) !== subject.reference) {
        found.push(`ends lend ${String(subject.reference)}, which is no innermost open lend.`);
        return { after: before.filter((each) => each !== subject.reference), found };
      }
      return { after: before.slice(0, -1), found };
    case 'park':
    case 'return':
    case 'stopped':
      if (before.length > 0) {
        found.push(`waits or ends the call with lend ${String(before.at(-1))} open.`);
      }
      return { after: before, found };
    default:
      return { after: before, found };
  }
}

/** Each lend register of `code`, with the register its place is rooted at. */
function lendRoots(code: CodeFunction): ReadonlyMap<Register, Register> {
  const roots = new Map<Register, Register>();
  for (const instruction of code.instructions) {
    if (instruction.kind === 'lend') {
      roots.set(instruction.into, instruction.place.root.register);
    }
  }
  return roots;
}

/** `root` and every register it borrows from, at any depth. */
function holdersOf(
  root: Register,
  sources: ReadonlyMap<Register, readonly Register[]>,
): ReadonlySet<Register> {
  const holders = new Set<Register>();
  const pending = [root];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!holders.has(next)) {
      holders.add(next);
      pending.push(...(sources.get(next) ?? []));
    }
  }
  return holders;
}

function sameOpen(first: Open, second: Open): boolean {
  return first.length === second.length && first.every((each, at) => second[at] === each);
}
