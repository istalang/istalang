/**
 * Fails a run that left a test file unfinished, naming each as its last lines. A worker that dies
 * (out of heap, killed) takes the file it ran with it, and the files queued behind it where no other
 * worker takes them over: vitest counts none of them, neither passed nor failed, so the summary of
 * such a run reads as all green, its one sign an unhandled error far above, under the engine's
 * crash report. The files a run was given are the measure, since a file that never started is in no
 * result at all.
 *
 * A run stopped on purpose (`--bail`, an interrupt) leaves files unrun and says so itself.
 */

import process from 'node:process';
import type {
  Reporter,
  TestModule,
  TestRunEndReason,
  TestSpecification,
  Vitest,
} from 'vitest/node';

/** A test file of a run: its project, then its path. */
type FileKey = string;

function keyOf(project: string, moduleId: string): FileKey {
  return `|${project}| ${moduleId}`;
}

/** The files among `given` that a run ending with `ended` never finished. */
export function unfinishedAmong(
  given: readonly FileKey[],
  ended: ReadonlyMap<FileKey, ReturnType<TestModule['state']>>,
): readonly FileKey[] {
  return given.filter((file) => {
    const state = ended.get(file);
    return state === undefined || state === 'pending' || state === 'queued';
  });
}

export class UnfinishedReporter implements Reporter {
  #logger: Vitest['logger'] | undefined;
  #given: readonly FileKey[] = [];

  onInit(vitest: Vitest): void {
    this.#logger = vitest.logger;
  }

  onTestRunStart(specifications: readonly TestSpecification[]): void {
    this.#given = specifications.map(({ project, moduleId }) => keyOf(project.name, moduleId));
  }

  onTestRunEnd(modules: readonly TestModule[], _errors: unknown, reason: TestRunEndReason): void {
    if (reason === 'interrupted') {
      return;
    }
    const ended = new Map(
      modules.map((module) => [keyOf(module.project.name, module.moduleId), module.state()]),
    );
    const unfinished = unfinishedAmong(this.#given, ended);
    if (unfinished.length > 0) {
      this.#logger?.error(
        `\n${unfinished.length} test file${unfinished.length === 1 ? '' : 's'} never finished, so the run failed whatever passed: a worker died (out of heap, or killed) while running or before reaching\n${unfinished.map((file) => `  ${file}`).join('\n')}\n(test/unfinished-reporter.ts)`,
      );
      process.exitCode = 1;
    }
  }
}
