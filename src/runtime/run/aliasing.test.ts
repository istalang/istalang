/**
 * Fast-check aliasing (ir-first design, "Verification"): generated programs over arrays, maps,
 * structs, closures, `&` paths and copies give what value semantics gives (§7.2), so no value one
 * holder keeps observably changes as another changes in place. Each run compiles one program of
 * several cases, so the property costs a compile per run rather than per case.
 *
 * Each program runs every way value semantics must hold in and gives the same each time
 * (`valueSemanticsWays`, test/golden/pipeline/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { valueSemanticsWays } from '../../../test/golden/pipeline/index.ts';
import { programGives } from '../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { aliasingProgram, caseSteps } from './aliasing.test-kit.ts';

describe('values changed in place', () => {
  for (const [name, way] of Object.entries(valueSemanticsWays)) {
    it(`never change what another holder keeps, run ${name}`, {
      timeout: longTestTimeout,
    }, async () => {
      await fc.assert(
        fc.asyncProperty(fc.array(caseSteps, { minLength: 4, maxLength: 8 }), async (cases) => {
          const { text, expected } = aliasingProgram(cases);
          expect(await programGives(text, {}, way)).toEqual(expected);
        }),
        { numRuns: 12 },
      );
    });
  }
});
