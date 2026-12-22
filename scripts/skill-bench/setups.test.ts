/** The skill as the benchmark teaches it: a root short enough to be always in an agent's context. */

import { expect, it } from 'vitest';
import { setupNamed } from './setups.ts';
import { taskNamed, taskNames } from './tasks.ts';
import { tokensOf } from './tokens.ts';

/** What the root may take of a context (docs/reuse/documentation.md). */
const rootLimit = 6000;

it('keeps the root of the skill short', () => {
  expect(tokensOf(setupNamed('root').text)).toBeLessThanOrEqual(rootLimit);
});

it('names every reference in the root, and only those there are', () => {
  const { text, references } = setupNamed('skill');
  const named = new Set(text.match(/references\/[\w-]+\.md/gu));
  expect(named).toEqual(new Set(references.keys()));
});

const declared =
  /^ *(?:extern )?(?:(?:ista|live|async|shared|sendable) )*(?:fn|struct|enum|trait|type|shape) _?(?<name>[\w.]+)/gmu;

const declaredIn = (text: string) =>
  new Set([...text.matchAll(declared)].map(({ groups }) => groups?.name ?? ''));

/** What the language itself calls, so everyone who defines it names it so. */
const protocol = /^(?:op_\w+|iterate|includes)$/u;

/** The skill's own examples: the std's names, which std.md lists, are everyone's. */
function taught(): ReadonlySet<string> {
  const { text, references } = setupNamed('skill');
  const own = [...references].filter(([path]) => path !== 'references/std.md');
  return declaredIn([text, ...own.map(([, reference]) => reference)].join('\n'));
}

/** Were a task's own declaration in the skill, the task would measure memory. */
it.each(taskNames)('declares nothing %s does', (name) => {
  const { start, solution } = taskNamed(name);
  const task = declaredIn([...start.values(), ...solution.values()].join('\n'));
  const skill = taught();
  expect([...task].filter((each) => skill.has(each) && !protocol.test(each))).toEqual([]);
});
