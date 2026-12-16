/**
 * Dense programs (dense.ts) through the differential oracles (docs/work/language-coverage/design.md
 * §4), slow's alone since each draw is a program compiled and run several ways:
 *
 * - **Checker accepts ⇒ lowering completes:** a program reporting no error compiles.
 * - **Static claims ≡ what the runtime observes:** run with every count audited at each commit and
 *   every copy of a node other holders share checked for the clone causing it, it gives what value
 *   semantics says; copying on every write and crashing at every await change nothing it shows;
 *   and the ownership verifier passes its Definition.
 *
 * Every draw is rendered to check clean (dense.ts), so a draw reporting an error is the checker
 * rejecting a program the spec allows, and one failing with none is lowering failing a program the
 * checker accepts: each fails the property, shrunk to its fewest steps, under the seed it names. A
 * find becomes a conformance file (§5). A draw is an in-memory program, so it compiles and runs as
 * every in-memory case does, a batch of its own (../harness/batch.ts), each way read from its one
 * Definition.
 */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { validationIssues } from '../../../src/definition/validation/index.ts';
import { isError } from '../../../src/foundation/diagnostics/diagnostic.ts';
import { valueSemanticsWays } from '../../golden/pipeline/index.ts';
import { longTestTimeout } from '../../timeouts.ts';
import { batchOf } from '../harness/batch.ts';
import { densePrograms } from './dense.ts';
import { sampleSeed } from './generated.ts';

/** The programs drawn: a space's size, which a tier's share (generators.ts) doesn't scale. */
const draws = 60;

/** The key a draw's program is loaded under, a batch of its own. */
const drawn = 'dense';

it('checks and compiles every dense program, which runs as value semantics says in every mode', {
  timeout: longTestTimeout * 3,
}, async () => {
  await fc.assert(
    fc.asyncProperty(densePrograms(), async ({ text, outcome }) => {
      const batch = batchOf({ [drawn]: text });
      const errors = batch.diagnostics(drawn).diagnostics.filter(isError);
      expect(errors.map(({ code }) => code)).toEqual([]);
      expect(validationIssues(batch.compiled(drawn).definition)).toEqual([]);
      const { counted, ...others } = valueSemanticsWays;
      const shown = await batch.observe(drawn, counted);
      expect(shown.ending).toEqual({ outcome });
      for (const way of Object.values(others)) {
        // biome-ignore lint/performance/noAwaitInLoops: each way runs the Definition alone.
        expect(await batch.observe(drawn, way)).toEqual(shown);
      }
    }),
    { numRuns: draws, seed: sampleSeed },
  );
});
