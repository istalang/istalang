/**
 * What an answer comes to: its files laid over its task's package, checked, then tested.
 *
 * - **Packages are written to `.runs/<name>/`,** as deep as `packages/<base>/`, since a manifest links
 *   the kit by a relative path.
 * - **The hidden tests join the package only once it checks,** so nothing `ista check` says of an answer
 *   gives them away.
 * - **A task asking for tests** is passed when they pass on the right module and one of them fails on
 *   each mutant.
 */

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { testModuleSuffix } from '../../../src/foundation/language/well-known/testing.ts';
import { baseFiles, baseHelpers, benchRoot, type Files, type Task } from '../tasks.ts';
import type { Grader, Stopped } from './grader.ts';
import type { CompileError, Tested } from './protocol.ts';

/** What an answer comes to. */
export type Judgement =
  /** The compiler refuses it. */
  | {
      readonly kind: 'refused';
      readonly output: string;
      readonly errors: readonly CompileError[];
    }
  /** It checks, and isn't right; `output` holds the warnings. */
  | { readonly kind: 'failed'; readonly output: string; readonly reasons: readonly string[] }
  | { readonly kind: 'passed'; readonly output: string };

export const runsFolder = join(benchRoot, '.runs');

/**
 * What `answer` to `task` comes to, its package in the folder `.runs/<name>` meanwhile. Throws where the
 * grader can't judge it, which tells nothing of the answer.
 */
export async function judged(
  task: Task,
  answer: Files,
  name: string,
  grader: Grader,
): Promise<Judgement> {
  const folder = join(runsFolder, name);
  const remove = () => rmSync(folder, { recursive: true, force: true });
  remove();
  try {
    writeInto(folder, baseFiles(task.base), task.start, answer);
    const checked = await grader.check(folder);
    if (checked.kind === 'stopped') {
      return { kind: 'failed', output: '', reasons: [`checking it: ${checked.why}`] };
    }
    const { output, errors } = checked;
    if (errors.length > 0) {
      return { kind: 'refused', output, errors };
    }
    const reasons = await failuresOf(task, answer, folder, grader);
    return reasons.length > 0 ? { kind: 'failed', output, reasons } : { kind: 'passed', output };
  } finally {
    remove();
  }
}

/** Why the answer in `folder`, which checks, isn't right; empty for one that is. */
async function failuresOf(
  { base, grading }: Task,
  answer: Files,
  folder: string,
  grader: Grader,
): Promise<readonly string[]> {
  const failuresIn = async (modules: Files) => {
    const paths = [...modules.keys()].filter((path) => path.endsWith(testModuleSuffix));
    return failures(await grader.test(folder, paths));
  };
  if (grading.kind === 'tests') {
    writeInto(folder, baseHelpers(base), grading.hidden);
    return failuresIn(grading.hidden);
  }
  writeInto(folder, grading.right);
  const onRight = await failuresIn(answer);
  const missed: string[] = [];
  for (const { name, files } of onRight.length === 0 ? grading.mutants : []) {
    writeInto(folder, files);
    // biome-ignore lint/performance/noAwaitInLoops: every mutant stands in the one folder.
    if ((await failuresIn(answer)).length === 0) {
      missed.push(`its tests pass on the broken module '${name}'`);
    }
  }
  return [...onRight, ...missed];
}

/** Why tests that ended so didn't pass. */
function failures(tested: Tested | Stopped): readonly string[] {
  if (tested.kind === 'stopped') {
    return [`running it: ${tested.why}`];
  }
  if (tested.kind === 'refused') {
    return [`the tests don't compile with it: ${tested.output}`];
  }
  return tested.kind === 'noTests'
    ? ['it holds no test']
    : tested.failed.map(({ title, message }) => `${title}: ${message}`);
}

function writeInto(folder: string, ...layers: readonly Files[]): void {
  for (const [path, text] of layers.flatMap((files) => [...files])) {
    const file = join(folder, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
}
