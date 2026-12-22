/** The tasks as they stand on disk: each loads, with something to be measured and something to catch. */

import { describe, expect, it } from 'vitest';
import { answerOf } from './answer.ts';
import { taskNamed, taskNames } from './tasks.ts';

describe.each(taskNames)('the task %s', (name) => {
  const task = taskNamed(name);

  it('has a prompt, a solution a model could give, and mistakes to catch', () => {
    expect(task.prompt).not.toBe('');
    expect(task.wrong.length).toBeGreaterThan(0);
    const reply = [...task.solution]
      .map(([path, text]) => `FILE: ${path}\n\`\`\`ista\n${text}\`\`\``)
      .join('\n');
    expect(answerOf(reply)).toEqual({ kind: 'files', files: task.solution });
  });

  it('says in its prompt every name its hidden tests import from an answer', () => {
    const hidden = task.grading.kind === 'tests' ? [...task.grading.hidden.values()] : [];
    const asked = hidden.flatMap((text) =>
      [...text.matchAll(/from '\/pkg\/(?<module>[\w-]+)' import (?<names>[^(\n]+)/gu)]
        .filter(({ groups }) => !task.start.has(`${groups?.module}.ista`))
        .flatMap(({ groups }) => [`${groups?.module}.ista`, ...(groups?.names?.split(', ') ?? [])]),
    );
    expect(asked.filter((each) => each !== '*' && !task.prompt.includes(each))).toEqual([]);
  });
});
