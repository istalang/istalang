/**
 * Every program shows the same with its contexts crashing at every await (§18): each segment runs
 * again from the instance as it last committed, read back from its snapshot into a second build of
 * the same Definition, its functions emitted in a shuffled order into a fresh module, a new order
 * at every read-back, the n-th alike for every start of one Definition, as a batch's programs are
 * (docs/work/done/ir-first/contracts.md, "Typed-IR gate"). So what a program shows
 * then is what committing and restoring keep, its suspended frames spilled and restored included,
 * whichever build commits and whichever restores (docs/work/done/ir-first/design.md, "Verification").
 * It stands for the cross-check of two backends, gone with the interpreter
 * (docs/work/done/ir-first/coverage.md). Each commit audits every holder count against what holds
 * it (runtime/host/instances/snapshot/count-audit.ts), so a count a read-back keeps wrong shows
 * even where the program's result doesn't. What it holds of a program is each run it read back,
 * so a program reaching no code that commits mid-run holds nothing, and is skipped (`suspends`),
 * read from its compiled code. A suite's tests are held the same way, read back into the same
 * build.
 */

import fc from 'fast-check';
import { expect } from 'vitest';
import { reachedFromStarts } from '../../../src/definition/analysis/reached.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { memo } from '../../../src/foundation/structures/memo/index.ts';
import { compiledInProcess } from '../../../src/runtime/run/compiled/in-process.ts';
import type { CompiledProgram } from '../../../src/runtime/run/compiled/instantiation.ts';
import { outcomesOf, reportsOfDefinition } from '../../../src/runtime/testing/testing.test-kit.ts';
import { observeCompiled } from '../../golden/pipeline/index.ts';
import {
  conformanceSuitesGroup,
  type ProgramSubject,
  type SuiteSubject,
} from '../../golden/subjects.ts';
import { type Check, compiledOf, observedOf, type Swept, suiteCompiledOf } from '../swept.ts';

/**
 * Whether code of `definition` among the functions `reached` stops mid-run where a read-back
 * resumes: `ista` code holding a `park`, which commits there (§14). A run of none commits at its
 * end alone, read back nowhere, so crashing at every await holds nothing of it (the banner).
 */
function suspends(definition: Definition, reached: Iterable<number>): boolean {
  return [...reached].some((index) => {
    const entry = definition.functions[index];
    return (
      entry?.kind === 'code' &&
      entry.mode === 'ista' &&
      entry.instructions.some(({ kind }) => kind === 'park')
    );
  });
}

const shuffledBuilds = new WeakMap<Definition, Map<number, CompiledProgram>>();

/**
 * The `count`-th second build of `definition`, its functions emitted in an order of its own: the
 * same for every start of it, since a run keeps its state in its instance, never in its build.
 */
function shuffledBuild(definition: Definition, count: number): CompiledProgram {
  return memo(
    memo(shuffledBuilds, definition, () => new Map()),
    count,
    () => {
      const indexes = [...definition.functions.keys()];
      const shuffled = fc.shuffledSubarray(indexes, { minLength: indexes.length });
      const [order = indexes] = fc.sample(shuffled, { seed: count, numRuns: 1 });
      return compiledInProcess(definition, { order });
    },
  );
}

async function readBacksAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { definition, start } = compiledOf(subject);
  // Its own start in a batch's Definition; every start of one compiled for it alone.
  const keys = start.key === undefined ? definition.starts.map(({ key }) => key) : [start.key];
  if (!suspends(definition, reachedFromStarts(definition, keys).functions)) {
    return 0;
  }
  let readBacks = 0;
  const crashing = await observeCompiled(
    definition,
    subject,
    { ...start, crashEveryAwait: true },
    {
      readBack: (built) => {
        readBacks += 1;
        return shuffledBuild(built, readBacks);
      },
      holderTestMode: { audits: true },
    },
  );
  expect(crashing).toEqual(await observedOf(subject));
  return readBacks;
}

/**
 * A conformance chapter's tests end alike with every test's contexts crashing at every await, each
 * segment run again from its last commit; what it holds of a chapter is each test. Other suites
 * test what replays show, a mock's recorded calls or a seed a segment draws again, so the mode is
 * the tree's (docs/work/language-coverage/design.md §3).
 */
async function testsAlike(
  _: undefined,
  { group, subject }: Swept & { readonly subject: SuiteSubject },
) {
  if (group !== conformanceSuitesGroup) {
    return 0;
  }
  const { definition } = suiteCompiledOf(subject);
  if (!suspends(definition, definition.functions.keys())) {
    return 0;
  }
  const crashing = outcomesOf(await reportsOfDefinition(definition, { crashEveryAwait: true }));
  expect(crashing).toEqual(outcomesOf(await reportsOfDefinition(definition)));
  return crashing.length;
}

export const crashEveryAwait: Check = {
  holds: { stating: readBacksAlike, example: readBacksAlike, suite: testsAlike },
};
