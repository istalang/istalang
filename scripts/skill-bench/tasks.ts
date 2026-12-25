/**
 * The benchmark's tasks: which there are, whether tuning may look at them, and what each is made of
 * on disk.
 *
 * - `tasks/<name>/prompt.md` is what the model is asked, `start/` the files its package begins with, and
 *   `solution/` the files of a right answer.
 * - A package is laid over its base (`packages/<base>/`): `plain`, the std alone, or `app`, which links
 *   the example app's kit, as an app of that platform does.
 * - `hidden/` holds the tests grading an answer. A task asking for tests has `mutants.json` instead: its
 *   right module broken in one way each, which the answer's tests must catch.
 * - `wrong.json` holds answers a mistake away from the solution, which its hidden tests must catch.
 *
 * A wrong answer and a mutant are each kept as the mistake alone, an edit of the right file, never a copy of
 * it, which would drift. An edit whose text isn't there exactly once throws as the task loads, so whoever
 * changes a solution, by hand or with `scripts/rewrite`, which doesn't read these, is told at once.
 */

import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { memo } from '../../src/foundation/structures/memo/index.ts';

export const benchRoot = import.meta.dirname;

/** What a task's package is laid over. */
export type Base = 'plain' | 'app';

/** The sets a task is of. `held out`: run once, at the end, never read while tuning (docs/work/…/design.md). */
export const taskSets = ['tuning', 'held out'] as const;

interface TaskListing {
  readonly base: Base;
  readonly set: (typeof taskSets)[number];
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

/** The files a mistake changes, named for what is wrong with them. */
interface Variant {
  readonly name: string;
  readonly files: Files;
}

/** How an answer is graded once it checks. */
type Grading =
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
    const solution = filesIn(join(folder, 'solution'));
    const mutants = join(folder, 'mutants.json');
    return {
      ...listing,
      name,
      prompt: readFileSync(join(folder, 'prompt.md'), 'utf8'),
      start,
      solution,
      wrong: variantsOf(solution, join(folder, 'wrong.json')),
      grading: existsSync(mutants)
        ? { kind: 'mutants', right: start, mutants: variantsOf(start, mutants) }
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

const editSchema = z.object({ replace: z.string().min(1), with: z.string() });
/** Each variant's edits, by its name and the file they change. */
const variantsSchema = z.record(z.string(), z.record(z.string(), z.array(editSchema)));

/** The variants of `right`'s files that the file at `path` lists. */
function variantsOf(right: Files, path: string): readonly Variant[] {
  return Object.entries(variantsSchema.parse(JSON.parse(readFileSync(path, 'utf8')))).map(
    ([name, changes]) => ({
      name,
      files: new Map(
        Object.entries(changes).map(([file, edits]) => [
          file,
          edits.reduce(
            (text, edit) => edited(text, edit, `${path}: ${name}`),
            right.get(file) ?? '',
          ),
        ]),
      ),
    }),
  );
}

/** `text` with the one place `edit` names changed; `variant` names it in what this throws. */
function edited(text: string, edit: z.infer<typeof editSchema>, variant: string): string {
  const [before = '', after, ...others] = text.split(edit.replace);
  if (after === undefined || others.length > 0) {
    throw new Error(`${variant} changes text that must stand once in its file: ${edit.replace}`);
  }
  return `${before}${edit.with}${after}`;
}

function prefixed(prefix: string, files: Files): Files {
  return new Map([...files].map(([path, text]) => [`${prefix}${path}`, text]));
}
