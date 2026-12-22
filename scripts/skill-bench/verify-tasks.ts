/**
 * Whether the tasks measure what they say: each reference solution checks and passes, the package a task
 * starts from fails, and so does every wrong solution, by its hidden tests rather than the compiler.
 */

import type { Grader } from './grading/grader.ts';
import { workspaceOf } from './grading/grading.ts';
import type { Files, Task } from './tasks.ts';

/** What is wrong with `task` or its tests; empty for a task that measures what it says. */
export async function problemsOf(task: Task, grader: Grader): Promise<readonly string[]> {
  const problems = [...(await solutionProblems(task, grader))];
  const start = await outcomeOf(task, new Map(), grader);
  if (start.kind === 'passed') {
    problems.push('its starting package passes');
  }
  for (const { name, files } of task.wrong) {
    // biome-ignore lint/performance/noAwaitInLoops: the grader takes one package at a time.
    const outcome = await outcomeOf(task, new Map([...task.solution, ...files]), grader);
    if (outcome.kind !== 'failed') {
      problems.push(`the wrong solution '${name}' is ${outcome.kind}: ${outcome.why.join('\n')}`);
    }
  }
  return problems.map((problem) => `${task.name}: ${problem}`);
}

/** Why `task`'s reference solution isn't one. */
export async function solutionProblems(task: Task, grader: Grader): Promise<readonly string[]> {
  const { kind, why } = await outcomeOf(task, task.solution, grader);
  return kind === 'passed' ? [] : [`its solution is ${kind}: ${why.join('\n')}`];
}

interface Outcome {
  readonly kind: 'passed' | 'failed' | 'refused';
  readonly why: readonly string[];
}

async function outcomeOf(task: Task, files: Files, grader: Grader): Promise<Outcome> {
  const workspace = workspaceOf(task, files, `verify~${task.name}`, grader);
  try {
    const checked = await workspace.check();
    if ('kind' in checked) {
      return { kind: 'refused', why: [checked.why] };
    }
    // A warning too: a solution shows the language as it should be written.
    if (checked.output !== '') {
      return { kind: 'refused', why: [checked.output] };
    }
    const verdict = await workspace.grade();
    return verdict.passed ? { kind: 'passed', why: [] } : { kind: 'failed', why: verdict.reasons };
  } finally {
    workspace.close();
  }
}
