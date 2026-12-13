/**
 * Fast-check aliasing (ir-first design, "Verification"): generated programs over arrays, maps,
 * structs, closures, `&` paths and copies give what value semantics gives (§7.2), so no value one
 * holder keeps observably changes as another changes in place. Each run compiles one program of
 * several cases, so the property costs a compile per run rather than per case.
 *
 * Each program runs three ways and gives the same each time (proposal 25B, rule 3): with writes in
 * place where one holder is counted; copying on every write, which keeps value semantics whatever
 * the counts say; and crashing at every await, each segment read back from its snapshot, so the
 * counts and sharing a commit keeps are those the run had. Counted, each commit audits every count
 * against what holds it (host/instances/snapshot/count-audit.ts), and a write copying an array or a
 * map no `clone` asked for fails, as in a test build.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../test/timeouts.ts';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { decodeJson } from '../../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../runtime.test-kit.ts';
import { aliasingProgram, caseSteps } from './aliasing.test-kit.ts';

/** The ways a program runs, each of which must give what value semantics gives. */
/**
 * Writes in place where one holder is counted, every count audited at each commit and every copy a
 * write pays checked for the `clone` that asked for it (copy-causes.ts).
 */
const audited = { copiesEveryWrite: false, audits: true, checksCopyCauses: true };

const ways = {
  counted: () => startToEnd.bind(undefined, testRuntime({ writes: audited })),
  copyingEveryWrite: () =>
    startToEnd.bind(undefined, testRuntime({ writes: { copiesEveryWrite: true } })),
  crashingEveryAwait: () => {
    const test = testRuntime({ writes: audited });
    return (encoded: Parameters<typeof startToEnd>[1]) =>
      startToEnd(test, encoded, { crashEveryAwait: true });
  },
};

describe('values changed in place', () => {
  for (const [way, started] of Object.entries(ways)) {
    it(`never change what another holder keeps, run ${way}`, {
      timeout: slowTestTimeout,
    }, async () => {
      await fc.assert(
        fc.asyncProperty(fc.array(caseSteps, { minLength: 4, maxLength: 8 }), async (cases) => {
          const { text, expected } = aliasingProgram(cases);
          const state = await started()(compiledEncoded(text));
          expect(state.kind === 'finished' ? decodeJson(String(state.outcome)) : state).toEqual(
            expected,
          );
        }),
        { numRuns: 12 },
      );
    });
  }
});
