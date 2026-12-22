/**
 * Whether the tasks measure what they say: each reference solution checks and passes, the package a task
 * starts from fails, and so does every wrong solution, by its hidden tests rather than the compiler.
 */

import type { Grader } from './grading/grader.ts';
import { judged } from './grading/grading.ts';
import type { Task } from './tasks.ts';

/** What is wrong with `task` or its tests; empty for a task that measures what it says. */
export async function problemsOf(task: Task, grader: Grader): Promise<readonly string[]> {
  const problems = [...(await solutionProblems(task, grader))];
  if ((await judged(task, new Map(), nameFor(task), grader)).kind === 'passed') {
    problems.push('its starting package passes');
  }
  for (const { name, files } of task.wrong) {
    const wrong = new Map([...task.solution, ...files]);
    // biome-ignore lint/performance/noAwaitInLoops: the grader takes one package at a time.
    const judgement = await judged(task, wrong, nameFor(task), grader);
    if (judgement.kind !== 'failed') {
      problems.push(`the wrong solution '${name}' is ${judgement.kind}: ${judgement.output}`);
    }
  }
  return problems.map((problem) => `${task.name}: ${problem}`);
}

/** Why `task`'s reference solution isn't one: a warning is a reason too, since it shows how to write. */
export async function solutionProblems(task: Task, grader: Grader): Promise<readonly string[]> {
  const judgement = await judged(task, task.solution, nameFor(task), grader);
  const reasons = judgement.kind === 'failed' ? judgement.reasons : [];
  return judgement.kind === 'passed' && judgement.output === ''
    ? []
    : [`its solution is ${judgement.kind}: ${[judgement.output, ...reasons].join('\n')}`];
}

/** The folder its packages are judged in. */
function nameFor(task: Task): string {
  return `verify~${task.name}`;
}
