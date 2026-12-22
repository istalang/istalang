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
import type { Checked, Tested } from './protocol.ts';

/** Why an answer that checks isn't right. */
export type Verdict =
  | { readonly passed: true }
  | { readonly passed: false; readonly reasons: readonly string[] };

/** An answer's package on disk; `close` removes it. */
export interface Workspace {
  readonly check: () => Promise<Checked | Stopped>;
  readonly grade: () => Promise<Verdict>;
  readonly close: () => void;
}

export const runsFolder = join(benchRoot, '.runs');

/** The package of `task` with `answer`'s files in it, in the folder `.runs/<name>`. */
export function workspaceOf(task: Task, answer: Files, name: string, grader: Grader): Workspace {
  const folder = join(runsFolder, name);
  const write = (files: Files) => {
    for (const [path, text] of files) {
      const file = join(folder, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
  };
  const close = () => rmSync(folder, { recursive: true, force: true });
  const test = (modules: Iterable<string>) =>
    grader.test(
      folder,
      [...modules].filter((path) => path.endsWith(testModuleSuffix)),
    );
  close();
  write(baseFiles(task.base));
  write(task.start);
  write(answer);
  return {
    check: () => grader.check(folder),
    grade: async () => {
      const { grading } = task;
      if (grading.kind === 'tests') {
        write(baseHelpers(task.base));
        write(grading.hidden);
        return verdictOf(await test(grading.hidden.keys()));
      }
      write(grading.right);
      const verdict = verdictOf(await test(answer.keys()));
      const missed: string[] = [];
      for (const { name: mutant, files } of verdict.passed ? grading.mutants : []) {
        write(files);
        // biome-ignore lint/performance/noAwaitInLoops: every mutant stands in the one folder.
        if (verdictOf(await test(answer.keys())).passed) {
          missed.push(`its tests pass on the broken module '${mutant}'`);
        }
      }
      return missed.length > 0 ? { passed: false, reasons: missed } : verdict;
    },
    close,
  };
}

function verdictOf(tested: Tested | Stopped): Verdict {
  if (tested.kind === 'stopped') {
    return refusedFor([`running it: ${tested.why}`]);
  }
  if (tested.kind === 'refused') {
    return refusedFor([
      `the tests don't compile with it:
${tested.output}`,
    ]);
  }
  if (tested.kind === 'noTests') {
    return refusedFor(['it holds no test']);
  }
  return tested.failed.length === 0
    ? { passed: true }
    : refusedFor(tested.failed.map(({ title, message }) => `${title}: ${message}`));
}

function refusedFor(reasons: readonly string[]): Verdict {
  return { passed: false, reasons };
}
