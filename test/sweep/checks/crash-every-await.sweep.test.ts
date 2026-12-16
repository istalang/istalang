/**
 * What crash-every-await skips as never suspending, it can't observe: a skipped program, run
 * crashing at every await, reads nothing back. The skip is read from the compiled program (`suspends`),
 * so a run that commits where no code of its own parks (a segment a context's call or the run's
 * slicing ends, a batch's key start) has its read-backs skipped with it. Held to the programs of
 * the tree that read back where no `park` is reached, by name: a rename fails here, loudly.
 */

import { describe, expect, it } from 'vitest';
import { compiledInProcess } from '../../../src/runtime/run/compiled/in-process.ts';
import { observeCompiled } from '../../golden/pipeline/index.ts';
import { type ProgramSubject, subjectGroups } from '../../golden/subjects.ts';
import { compiledOf, optedOut } from '../swept.ts';
import { crashEveryAwait } from './crash-every-await.ts';

/** Programs of the tree that read back mid-run with no `ista` code of their own parking. */
const readingBackWithoutParks = [
  '14-persistence/00-persistence/now-in-a-segment.ista',
  '14-persistence/00-persistence/recursion.ista',
  '17-programs-and-the-host/01-program-structure/context-after-panic.ista',
  '17-programs-and-the-host/01-program-structure/context-call-copies.ista',
];

const programs = new Map(
  [...subjectGroups.values()]
    .flat()
    .filter((subject): subject is ProgramSubject => subject.kind === 'program')
    .map((subject) => [subject.name, subject]),
);

/** How many read-backs a run of `subject` makes crashing at every await. */
async function readBacksOf(subject: ProgramSubject): Promise<number> {
  const { definition, start } = compiledOf(subject);
  let readBacks = 0;
  await observeCompiled(
    definition,
    subject,
    { ...start, crashEveryAwait: true },
    {
      readBack: (built) => {
        readBacks += 1;
        return compiledInProcess(built);
      },
    },
  );
  return readBacks;
}

describe('the programs crash-every-await skips as never suspending', () => {
  // A file opting out of the mode (`#@ modes:`) is never run in it, as the sweep honours it.
  const checked = readingBackWithoutParks.filter((name) => !optedOut(name).has('crashEveryAwait'));
  it.each(checked)('%s reads nothing back when skipped', async (name) => {
    const subject = programs.get(name);
    expect(subject, `${name} is a program of the sweep`).toBeDefined();
    if (subject === undefined) {
      return;
    }
    const held = await crashEveryAwait.holds.stating?.(undefined, {
      kind: 'stating',
      group: 'conformance',
      subject,
    });
    const readBacksOfSkipped = typeof held === 'object' ? await readBacksOf(subject) : 0;
    expect(readBacksOfSkipped, `read-backs of ${name}, which the check skips`).toBe(0);
  });
});
