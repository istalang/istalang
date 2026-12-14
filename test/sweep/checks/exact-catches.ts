/**
 * Codegen's catch lists only the registers that may own where an instruction may panic, and empties
 * a moved-out register only where a path after reads it (codegen/unwinding.ts), so a
 * register missing from the catch leaks its holder on a termination, and one left holding what it
 * gave away is let go of twice. This row holds both to what the analysis doesn't derive them from:
 *
 * - the catch to the ownership verifier's own states (`mayOwnBefore`): each counted register owning
 *   on some path where an instruction may panic is listed;
 * - the emptyings to a forward walk over what codegen writes: no path reaches a reader (the catch
 *   where an instruction may panic, a let-go codegen writes, a `park`) with a register still holding
 *   what it moved out or let go of.
 *
 * What it holds of a program is each register a moved-out value or a let-go leaves unemptied.
 */

import { expect } from 'vitest';
import { releasable } from '../../../src/codegen/instructions/holders.ts';
import { unwindingOf } from '../../../src/codegen/unwinding.ts';
import { emptyBefore } from '../../../src/definition/analysis/empty-registers.ts';
import { forwardAnalysis } from '../../../src/definition/analysis/forward.ts';
import { effectOf } from '../../../src/definition/instructions/effects.ts';
import { operandsOf } from '../../../src/definition/instructions/instruction.ts';
import type { Register } from '../../../src/definition/operands.ts';
import { type CodeFunction, lendRegistersOf } from '../../../src/definition/tables/functions.ts';
import type { RunType } from '../../../src/definition/tables/types.ts';
import { mayOwnBefore } from '../../../src/definition/validation/ownership.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf } from '../swept.ts';

/** How `code`'s catch and emptyings fall short, and how many registers it leaves unemptied. */
function shortfalls(
  code: CodeFunction,
  types: readonly RunType[],
): { readonly unemptied: number; readonly wrong: readonly string[] } {
  const counted = (register: Register) => releasable({ entry: code, types }, register);
  const { unwound, readAfter } = unwindingOf(code, counted);
  const listed = new Set(unwound);
  const mayOwn = mayOwnBefore(code, types);
  const wrong: string[] = [];
  code.instructions.forEach((subject, at) => {
    const reached = mayOwn[at];
    if (reached !== undefined && effectOf(code, subject).mayPanic) {
      for (const register of reached) {
        if (counted(register) && !listed.has(register)) {
          wrong.push(`${code.name}: r${String(register)} unlisted, owning at ${String(at)}`);
        }
      }
    }
  });
  const stale = staleReads(code, { counted, unwound, readAfter });
  return { unemptied: stale.unemptied, wrong: [...wrong, ...stale.wrong] };
}

/**
 * A forward walk of what codegen writes: which registers hold what they gave away, and each read of
 * one where it does.
 */
function staleReads(
  code: CodeFunction,
  {
    counted,
    unwound,
    readAfter,
  }: {
    readonly counted: (register: Register) => boolean;
    readonly unwound: readonly Register[];
    readonly readAfter: (at: number, register: Register) => boolean;
  },
): { readonly unemptied: number; readonly wrong: readonly string[] } {
  /** What codegen leaves holding what it gave away at `at`: a call's handed arguments it always empties. */
  const unemptiedBy = (at: number, letGo: readonly Register[]): readonly Register[] => {
    const subject = code.instructions[at];
    if (subject === undefined) {
      return [];
    }
    const { moved, written } = operandsOf(subject);
    const givenAway = [
      ...(subject.kind === 'call' ? [] : moved).filter(
        (register) => counted(register) && !written.includes(register),
      ),
      ...letGo,
      ...(subject.kind === 'endLend' ? [subject.reference] : []),
    ];
    return givenAway.filter((register) => !readAfter(at, register));
  };
  const positions = new Map(code.instructions.map((subject, at) => [subject, at]));
  expect(positions.size).toBe(code.instructions.length);
  const empty = emptyBefore(code);
  const lends = lendRegistersOf(code);
  const saved = code.registers.flatMap((_, register) =>
    counted(register) || lends.has(register) ? [register] : [],
  );
  const { issues } = forwardAnalysis<ReadonlySet<Register>>(code, new Set(), {
    judge: (subject, before) => {
      const at = positions.get(subject) ?? -1;
      const effect = effectOf(code, subject);
      const letGo = effect.letGo.filter((register) => counted(register) && !empty(at, register));
      const reads =
        subject.kind === 'park' ? saved : [...(effect.mayPanic ? unwound : []), ...letGo];
      const found = reads
        .filter((register) => before.has(register))
        .map((register) => `r${String(register)} read holding what it gave away`);
      const after = new Set(before);
      for (const register of [...effect.owned, ...effect.borrowed]) {
        after.delete(register);
      }
      for (const register of unemptiedBy(at, letGo)) {
        after.add(register);
      }
      return { after, found };
    },
    join: (known, arriving) => {
      const missing = [...arriving].filter((register) => !known.has(register));
      return { state: missing.length === 0 ? known : new Set([...known, ...missing]) };
    },
  });
  const unemptied = code.instructions.reduce(
    (total, subject, at) =>
      total +
      unemptiedBy(
        at,
        effectOf(code, subject).letGo.filter(
          (register) => counted(register) && !empty(at, register),
        ),
      ).length,
    0,
  );
  return { unemptied, wrong: issues.map((issue) => `${code.name}: ${issue}`) };
}

function catchesHold(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { definition } = compiledOf(subject);
  const found = definition.functions
    .filter((code) => code.kind === 'code')
    .map((code) => shortfalls(code, definition.types));
  expect(found.flatMap(({ wrong }) => wrong)).toEqual([]);
  return found.reduce((total, { unemptied }) => total + unemptied, 0);
}

export const exactCatches: Check = { holds: { stating: catchesHold, example: catchesHold } };
