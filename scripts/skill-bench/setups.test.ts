/** The skill as the benchmark teaches it: a root short enough to be always in an agent's context. */

import { expect, it } from 'vitest';
import { setupNamed } from './setups.ts';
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
