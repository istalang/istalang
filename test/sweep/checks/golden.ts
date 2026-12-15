/**
 * The goldens: what each subject shows when run, held to what was recorded
 * (docs/work/done/ir-first/contracts.md, "Goldens"; ../../golden/golden.md).
 *
 * - A group's goldens are one JSON file, `test/golden/<group>.json`, by subject name. An entry
 *   holds only what the subject's source doesn't state, and a subject with nothing more to record
 *   has none, so the stated result keeps its one home, and its one asserter: the conformance
 *   runner holds a program to the ending it states. A suite's assertions state all of it, so a
 *   suite has no golden, and what runs it elsewhere holds it to passing.
 * - Recording writes what each subject showed instead of checking it, and keeps the goldens of
 *   subjects it didn't run.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect } from 'vitest';
import { compareOrdered } from '../../../src/foundation/language/values/order.ts';
import { memo } from '../../../src/foundation/structures/memo/index.ts';
import { withoutEmpty } from '../../golden/observation.ts';
import { observeScenario } from '../../golden/pipeline/scenario-run.ts';
import { type ProgramSubject, subjectGroups } from '../../golden/subjects.ts';
import { type Check, observedOf, recording, type Swept } from '../swept.ts';

/** A golden: what running its subject showed beyond what its source states. */
type Golden = Readonly<Record<string, unknown>>;

/** A group's goldens as recorded, and what this process saw of its subjects when recording. */
interface GroupGoldens {
  readonly file: URL;
  readonly recorded: Readonly<Record<string, Golden>>;
  readonly fresh: Record<string, Golden>;
  /** The subjects this run recorded, so a filtered recording keeps every other golden. */
  readonly ran: Set<string>;
}

const groups = new Map<string, GroupGoldens>();

/** The goldens `group` recorded; none for a group never recorded yet. */
export function goldensOf(group: string): GroupGoldens {
  return memo(groups, group, () => {
    const file = new URL(`../../golden/${group}.json`, import.meta.url);
    const recorded = existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, Golden>)
      : {};
    return { file, recorded, fresh: {}, ran: new Set() };
  });
}

/** What running `subject` showed beyond what its source states. */
async function programGolden(subject: ProgramSubject): Promise<Golden> {
  const { logs, hostCalls, ending } = await observedOf(subject);
  if (subject.stated === undefined) {
    return withoutEmpty({ ...ending, logs, hostCalls });
  }
  // A panic's frame is what its directive leaves unstated; any other ending is stated whole.
  const rest = 'panic' in ending ? { frame: ending.frame } : {};
  return withoutEmpty({ ...rest, logs, hostCalls });
}

/** Holds `swept`'s golden to what was recorded, or records it. */
function held({ group, subject }: Swept, shownGolden: Golden): number {
  const goldens = goldensOf(group);
  if (recording) {
    goldens.ran.add(subject.name);
    if (Object.keys(shownGolden).length > 0) {
      goldens.fresh[subject.name] = shownGolden;
    }
  } else {
    expect(shownGolden).toEqual(goldens.recorded[subject.name] ?? {});
  }
  return 1;
}

async function programHeld(_: undefined, swept: Swept & { readonly subject: ProgramSubject }) {
  return held(swept, await programGolden(swept.subject));
}

/**
 * Writes each group's goldens this process recorded, keeping those of the group's subjects it
 * didn't run.
 */
function written(): void {
  for (const [group, { file, recorded, fresh, ran }] of groups) {
    if (ran.size > 0) {
      const names = new Set(subjectGroups.get(group)?.map(({ name }) => name));
      const kept = Object.entries(recorded).filter(([name]) => names.has(name) && !ran.has(name));
      const sorted = Object.fromEntries(
        [...kept, ...Object.entries(fresh)].toSorted(([first], [second]) =>
          compareOrdered(first, second),
        ),
      );
      // A group whose subjects show nothing beyond what they state has no goldens, so no file.
      if (Object.keys(sorted).length > 0 || existsSync(file)) {
        writeFileSync(file, `${JSON.stringify(sorted, undefined, 2)}\n`);
      }
    }
  }
}

export const golden: Check = {
  holds: {
    stating: programHeld,
    example: programHeld,
    scenario: async (_, swept) =>
      held(swept, { steps: await observeScenario(swept.subject.scenario) }),
  },
  record: written,
};
