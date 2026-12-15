/**
 * Codegen prints an entry structured (codegen/control/structured/) wherever it can: on no frame
 * record, with reducible control flow (definition/analysis/cfg.ts). This row holds every such
 * entry of every program, the std's and FormBuilder's demos' among them, to having no
 * `switch (pc)`, and counts them.
 */

import { expect } from 'vitest';
import { runsOnFrames } from '../../../src/codegen/calling-convention.ts';
import { emittedFunction } from '../../../src/codegen/emit.ts';
import { controlFlowOf } from '../../../src/definition/analysis/cfg.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf } from '../swept.ts';

function structuredHeld(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { definition } = compiledOf(subject);
  const jumping: string[] = [];
  let structured = 0;
  definition.functions.forEach((entry, index) => {
    if (entry.kind === 'code' && !runsOnFrames(entry) && controlFlowOf(entry).loops.reducible) {
      structured += 1;
      if (
        emittedFunction(definition, index, 'indexed')?.lines.some((line) =>
          line.includes('switch (pc)'),
        )
      ) {
        jumping.push(entry.name);
      }
    }
  });
  expect(jumping).toEqual([]);
  return structured;
}

export const structuredControl: Check = {
  holds: { stating: structuredHeld, example: structuredHeld },
};
