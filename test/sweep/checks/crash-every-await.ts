/**
 * Every program shows the same with its contexts crashing at every await (§18): each segment runs
 * again from the instance as it last committed, read back from its snapshot into a second build of
 * the same Definition, its functions emitted in a shuffled order into a fresh module, a new order
 * at every read-back (docs/work/done/ir-first/contracts.md, "Typed-IR gate"). So what a program shows
 * then is what committing and restoring keep, its suspended frames spilled and restored included,
 * whichever build commits and whichever restores (docs/work/done/ir-first/design.md, "Verification").
 * It stands for the cross-check of two backends, gone with the interpreter
 * (docs/work/done/ir-first/coverage.md). Each commit audits every holder count against what holds
 * it (runtime/host/instances/snapshot/count-audit.ts), so a count a read-back keeps wrong shows
 * even where the program's result doesn't. What it holds of a program is each run it read back.
 * A suite's tests are held the same way, read back into the same build.
 */

import fc from 'fast-check';
import { expect } from 'vitest';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { compiledInProcess } from '../../../src/runtime/run/compiled/in-process.ts';
import type { CompiledProgram } from '../../../src/runtime/run/compiled/instantiation.ts';
import { outcomesOf, reportsOfDefinition } from '../../../src/runtime/testing/testing.test-kit.ts';
import { observeCompiled } from '../../golden/pipeline/index.ts';
import {
  conformanceSuitesGroup,
  type ProgramSubject,
  type SuiteSubject,
} from '../../golden/subjects.ts';
import {
  type Check,
  compiledOf,
  observedOf,
  optedOut,
  type Swept,
  suiteCompiledOf,
} from '../swept.ts';

async function readBacksAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  let readBacks = 0;
  /** A second build of `definition`, its functions emitted in an order of its own. */
  const shuffledBuild = (built: Definition): CompiledProgram => {
    readBacks += 1;
    const indexes = [...built.functions.keys()];
    const shuffled = fc.shuffledSubarray(indexes, { minLength: indexes.length });
    const [order] = fc.sample(shuffled, { seed: readBacks, numRuns: 1 });
    return compiledInProcess(built, order);
  };
  const { definition } = compiledOf(subject);
  const crashing = await observeCompiled(
    definition,
    subject,
    { crashEveryAwait: true },
    { readBack: shuffledBuild, holderTestMode: { audits: true } },
  );
  expect(crashing).toEqual(await observedOf(subject));
  return readBacks;
}

/**
 * A conformance chapter's tests end alike with every test's contexts crashing at every await, each
 * segment run again from its last commit, but those of a module opting out (`#@ modes:`); what it
 * holds of a chapter is each test. Other suites test what replays show, a mock's recorded calls or
 * a seed a segment draws again, so the mode is the tree's (docs/work/language-coverage/design.md §3).
 */
async function testsAlike(
  _: undefined,
  { group, subject }: Swept & { readonly subject: SuiteSubject },
) {
  if (group !== conformanceSuitesGroup) {
    return 0;
  }
  const paths = subject.paths.filter((path) => !optedOut(path).has('crashEveryAwait'));
  const { definition } = suiteCompiledOf({ ...subject, paths });
  const crashing = outcomesOf(await reportsOfDefinition(definition, { crashEveryAwait: true }));
  expect(crashing).toEqual(outcomesOf(await reportsOfDefinition(definition)));
  return crashing.length;
}

export const crashEveryAwait: Check = {
  holds: { stating: readBacksAlike, example: readBacksAlike, suite: testsAlike },
};
