/**
 * The benchmark's tasks: which there are, whether tuning may look at them, and what each is made of
 * on disk.
 *
 * - `tasks/<name>/prompt.md` is what the model is asked, `start/` the files its package begins with,
 *   `solution/` the files of a right answer, and `wrong/<name>/` those of an answer differing from the
 *   solution by one mistake, which its hidden tests must catch.
 * - A package is laid over its base (`packages/<base>/`): `plain`, the std alone, or `app`, which links
 *   the example app's kit, as an app of that platform does.
 * - `hidden/` holds the tests grading an answer. A task asking for tests has `mutants/<name>/` instead:
 *   its right module broken in one way each, which the answer's tests must catch.
 */

import { existsSync, globSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { memo } from '../../src/foundation/structures/memo/index.ts';

export const benchRoot = import.meta.dirname;

/** What a task's package is laid over. */
export type Base = 'plain' | 'app';

interface TaskListing {
  readonly base: Base;
  /** `held out`: run once, at the end, never read while tuning (docs/work/…/design.md). */
  readonly set: 'tuning' | 'held out';
}

const listings = {
  'app-form': { base: 'app', set: 'tuning' },
  'app-approval': { base: 'app', set: 'tuning' },
  'app-list': { base: 'app', set: 'tuning' },
  'app-registration': { base: 'app', set: 'tuning' },
  'app-change': { base: 'app', set: 'tuning' },
  'app-rules': { base: 'plain', set: 'tuning' },
  deadline: { base: 'plain', set: 'tuning' },
  'json-intake': { base: 'plain', set: 'tuning' },
  'generic-container': { base: 'plain', set: 'tuning' },
  'write-the-tests': { base: 'plain', set: 'tuning' },
  'app-expense': { base: 'app', set: 'held out' },
  'app-schedule': { base: 'app', set: 'held out' },
  'fan-out': { base: 'plain', set: 'held out' },
  'expression-parser': { base: 'plain', set: 'held out' },
} satisfies Record<string, TaskListing>;

/** Files of a package, by their path in it. */
export type Files = ReadonlyMap<string, string>;

/** An answer's files or a module's mutant, named for what is wrong with it. */
export interface Variant {
  readonly name: string;
  readonly files: Files;
}

/** How an answer is graded once it checks. */
export type Grading =
  | { readonly kind: 'tests'; readonly hidden: Files }
  | { readonly kind: 'mutants'; readonly right: Files; readonly mutants: readonly Variant[] };

export interface Task extends TaskListing {
  readonly name: string;
  readonly prompt: string;
  readonly start: Files;
  readonly solution: Files;
  readonly wrong: readonly Variant[];
  readonly grading: Grading;
}

export const taskNames: readonly string[] = Object.keys(listings);

const loaded = new Map<string, Task>();

/** The task named `name`; throws for a name no task has. */
export function taskNamed(name: string): Task {
  const listing = Object.entries(listings).find(([listed]) => listed === name)?.[1];
  if (listing === undefined) {
    throw new Error(`No task is named '${name}': ${taskNames.join(', ')}.`);
  }
  return memo(loaded, name, () => {
    const folder = join(benchRoot, 'tasks', name);
    const start = filesIn(join(folder, 'start'));
    return {
      ...listing,
      name,
      prompt: readFileSync(join(folder, 'prompt.md'), 'utf8'),
      start,
      solution: filesIn(join(folder, 'solution')),
      wrong: variantsIn(join(folder, 'wrong')),
      grading: existsSync(join(folder, 'mutants'))
        ? { kind: 'mutants', right: start, mutants: variantsIn(join(folder, 'mutants')) }
        : { kind: 'tests', hidden: prefixed(hiddenFolder, filesIn(join(folder, 'hidden'))) },
    };
  });
}

const hiddenFolder = 'hidden/';

/** The files every package of `base` holds: its manifest and lockfile. */
export function baseFiles(base: Base): Files {
  return new Map([...packageOf(base)].filter(([path]) => !path.startsWith(hiddenFolder)));
}

/** What the hidden tests of `base`'s tasks share. */
export function baseHelpers(base: Base): Files {
  return new Map([...packageOf(base)].filter(([path]) => path.startsWith(hiddenFolder)));
}

/** The folder of the package `base` lays under its tasks', a package itself. */
export function baseFolder(base: Base): string {
  return join(benchRoot, 'packages', base);
}

function packageOf(base: Base): Files {
  return filesIn(baseFolder(base));
}

/** The Istalang files under `folder`, by their path in it; none where there is no such folder. */
function filesIn(folder: string): Files {
  return new Map(
    globSync('**/*.ista', { cwd: folder })
      .toSorted()
      .map((path) => [path, readFileSync(join(folder, path), 'utf8')]),
  );
}

function variantsIn(folder: string): readonly Variant[] {
  return existsSync(folder)
    ? readdirSync(folder)
        .toSorted()
        .map((name) => ({ name, files: filesIn(join(folder, name)) }))
    : [];
}

function prefixed(prefix: string, files: Files): Files {
  return new Map([...files].map(([path, text]) => [`${prefix}${path}`, text]));
}
