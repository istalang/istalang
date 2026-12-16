/**
 * Every program shows the same with its contexts crashing at every await (§18): each segment runs
 * again from the instance as it last committed, read back from its snapshot into a second build of
 * the same Definition, its functions emitted in a shuffled order into a fresh module
 * (docs/work/done/ir-first/contracts.md, "Typed-IR gate"): two such builds, taking turns, so each
 * read-back restores into a build other than the one that committed, both shared by every start of
 * one Definition, as a batch's programs are. A new build per read-back was dropped: a batch's
 * Definition takes half a second to build, and its programs read back fifty times and more, for
 * no order the two don't already put apart. So what a program shows
 * then is what committing and restoring keep, its suspended frames spilled and restored included,
 * whichever build commits and whichever restores (docs/work/done/ir-first/design.md, "Verification").
 * It stands for the cross-check of two backends, gone with the interpreter
 * (docs/work/done/ir-first/coverage.md). Each commit audits every holder count against what holds
 * it (runtime/host/instances/snapshot/count-audit.ts), so a count a read-back keeps wrong shows
 * even where the program's result doesn't. What it holds of a program is its run, every segment
 * run again, and each run it read back; a program reaching no code that commits holds nothing, and
 * is skipped (`commits`), read from its compiled code, once its run crashing shows it read nothing
 * back, so a predicate gone too narrow fails. A suite's tests are held the same way, read back into
 * the same build.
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
import {
  type Check,
  compiledOf,
  observedOf,
  type Skipped,
  type Swept,
  suiteCompiledOf,
} from '../swept.ts';

/**
 * Whether code of `definition` among the functions `reached` commits: `ista` code, whose instance
 * commits at every await and at its end (§14), each commit run again crashing; live code never
 * commits, so a run reaching no `ista` code has nothing to crash (the banner). Read from the
 * compiled code alone: where a run commits beyond its awaits (a context's call, a sliced segment)
 * is the runtime's, but only ever for `ista` code.
 */
function commits(definition: Definition, reached: Iterable<number>): boolean {
  return [...reached].some((index) => {
    const entry = definition.functions[index];
    return entry?.kind === 'code' && entry.mode === 'ista';
  });
}

/** How many shuffled builds of a Definition read-backs take turns over (the banner). */
const shuffledBuildCount = 2;

/** Why a run that never `commits` is skipped. */
const neverCommits: Skipped = {
  skipped: 'reaches no ista code: nothing it runs commits, so nothing crashes',
};

const shuffledBuilds = new WeakMap<Definition, Map<number, CompiledProgram>>();

/**
 * The build read-back `count` of a run of `definition` restores into: one of two second builds, its
 * functions emitted in an order of its own, taking turns, so each read-back restores into a build
 * other than the one that committed. Alike for every start of `definition`, since a run keeps its
 * state in its instance, never in its build.
 */
function shuffledBuild(definition: Definition, count: number): CompiledProgram {
  const turn = count % shuffledBuildCount;
  return memo(
    memo(shuffledBuilds, definition, () => new Map()),
    turn,
    () => {
      const indexes = [...definition.functions.keys()];
      const shuffled = fc.shuffledSubarray(indexes, { minLength: indexes.length });
      const [order = indexes] = fc.sample(shuffled, { seed: turn + 1, numRuns: 1 });
      return compiledInProcess(definition, { order });
    },
  );
}

/** Whether the check skips `subject`'s run: one reaching no code that `commits`. */
function skipsRun(subject: ProgramSubject): boolean {
  const { definition, start } = compiledOf(subject);
  // Its own start in a batch's Definition; every start of one compiled for it alone.
  const keys = start.key === undefined ? definition.starts.map(({ key }) => key) : [start.key];
  return !commits(definition, reachedFromStarts(definition, keys).functions);
}

async function readBacksAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const skipped = skipsRun(subject);
  const { definition, start } = compiledOf(subject);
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
  if (skipped) {
    // What the predicate skips, the mode couldn't observe: a run committing nothing reads nothing
    // back, which costs a run of no commits to show.
    expect(readBacks, `${subject.name}, skipped, read a run back`).toBe(0);
    return neverCommits;
  }
  expect(crashing).toEqual(await observedOf(subject));
  // Its run, each segment run again at its commit, and each read-back.
  return 1 + readBacks;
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
    return { skipped: 'a suite of no conformance chapter: what it tests replays show (above)' };
  }
  const { definition } = suiteCompiledOf(subject);
  if (!commits(definition, definition.functions.keys())) {
    return neverCommits;
  }
  const crashing = outcomesOf(await reportsOfDefinition(definition, { crashEveryAwait: true }));
  expect(crashing).toEqual(outcomesOf(await reportsOfDefinition(definition)));
  return crashing.length;
}

export const crashEveryAwait: Check = {
  holds: { stating: readBacksAlike, example: readBacksAlike, suite: testsAlike },
};
