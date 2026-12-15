/**
 * The optimizer drops a let-go of a register `emptyBefore` calls empty
 * (definition/analysis/empty-registers.ts, compiler/optimizer/transformations/exact-releases.ts),
 * so a register wrongly called empty leaks its holder silently: counts only over-count, and a
 * non-disposable's leak shows nowhere else. This row holds that analysis to the ownership
 * verifier's own states (`mayOwnBefore`): each register it calls empty is an owning one no path
 * reaching there leaves owning. What it holds of a program is each register of each code entry it
 * calls empty, so a row finding nothing to hold shows.
 */

import { expect } from 'vitest';
import { emptyBefore } from '../../../src/definition/analysis/empty-registers.ts';
import { owningIn } from '../../../src/definition/analysis/forward.ts';
import type { CodeFunction } from '../../../src/definition/tables/functions.ts';
import type { RunType } from '../../../src/definition/tables/types.ts';
import { mayOwnBefore } from '../../../src/definition/validation/ownership.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf } from '../swept.ts';

/** The registers of `code` wrongly called empty, each as the instruction it is called so before. */
function wronglyEmpty(
  code: CodeFunction,
  types: readonly RunType[],
): { readonly claims: number; readonly wrong: string[] } {
  const owning = owningIn(code, types);
  const empty = emptyBefore(code, owning);
  const mayOwn = mayOwnBefore(code, types);
  const wrong: string[] = [];
  let claims = 0;
  for (let at = 0; at < code.instructions.length; at += 1) {
    for (let register = 0; register < code.registers.length; register += 1) {
      if (empty(at, register)) {
        claims += 1;
        const reached = mayOwn[at];
        if (!owning(register) || reached === undefined || reached.has(register)) {
          wrong.push(`${code.name}: r${String(register)} before ${String(at)}`);
        }
      }
    }
  }
  return { claims, wrong };
}

function emptiesHold(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { definition } = compiledOf(subject);
  const found = definition.functions
    .filter((code) => code.kind === 'code')
    .map((code) => wronglyEmpty(code, definition.types));
  expect(found.flatMap(({ wrong }) => wrong)).toEqual([]);
  return found.reduce((total, { claims }) => total + claims, 0);
}

export const skippedLetGos: Check = { holds: { stating: emptiesHold, example: emptiesHold } };
