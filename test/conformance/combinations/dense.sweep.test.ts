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
 * A program the checker rejects holds none of them, but most draws must be accepted, so the
 * property stays about programs that run. A find becomes a conformance file (§5).
 */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { validationIssues } from '../../../src/definition/validation/index.ts';
import { compiledAt, observeCompiled } from '../../golden/pipeline/index.ts';
import { slowTestTimeout } from '../../timeouts.ts';
import { conformanceDirectory } from '../harness/tree.ts';
import { densePrograms } from './dense.ts';
import { sampleSeed } from './generators.ts';

const draws = 60;

/** What compiling a program gave: none, or the first error it reports, never a bare failure. */
const reportedOrNone = /^(?:none|error \d+: )/u;

it('lowers every dense program it accepts, which runs as value semantics says in every mode', {
  timeout: slowTestTimeout * 3,
}, async () => {
  const rejected: string[] = [];
  await fc.assert(
    fc.asyncProperty(densePrograms(), async ({ text, outcome }) => {
      const run = { directory: conformanceDirectory, path: 'dense.ista', text };
      const compiled = compiledAt(run.directory, run.path, text);
      const problem = 'problem' in compiled ? compiled.problem : 'none';
      expect(problem, 'a program reporting no error compiles').toMatch(reportedOrNone);
      if ('problem' in compiled) {
        rejected.push(compiled.problem);
        return;
      }
      const { definition } = compiled;
      expect(validationIssues(definition)).toEqual([]);
      const audited = await observeCompiled(
        definition,
        run,
        {},
        {
          holderTestMode: { audits: true, checksCopyCauses: true },
        },
      );
      expect(audited.ending).toEqual({ outcome });
      const copying = await observeCompiled(
        definition,
        run,
        {},
        {
          holderTestMode: { copiesEveryWrite: true },
        },
      );
      expect(copying).toEqual(audited);
      const crashing = await observeCompiled(definition, run, { crashEveryAwait: true });
      expect(crashing).toEqual(audited);
    }),
    { numRuns: draws, seed: sampleSeed },
  );
  expect(rejected.length, rejected.join('\n')).toBeLessThan(draws / 2);
});
