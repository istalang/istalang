/**
 * What a `let` never changed is told to become (§7.1): the whole `let` a `const` when none of its
 * names change, a `const` of its own for one name when another changes. Which values check clean
 * and which warn is the conformance tree's (`test/conformance/07-variables-and-references/`).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { diagnosedAt } from '../compile.test-kit.ts';
import { inFunction } from './check.test-kit.ts';

const apartFromChanging = /apart from the names that change/u;

describe('a let never changed', () => {
  it.each([
    ['the whole let as a const when none of its names change', 'let u, v = (1, 2)', 2, false],
    ['a const of its own when another name changes', 'let a, b = (1, 2)\na = 3', 1, true],
  ])('suggesting %s', (_case, body, count, apart) => {
    const { diagnostics } = diagnosedAt(
      stdProgramOf({ 'main.ista': inFunction(body) }),
      'main.ista',
    );
    const messages = diagnostics.map(({ message }) => message);
    expect(messages).toHaveLength(count);
    expect(messages.map((message) => apartFromChanging.test(message))).toEqual(
      messages.map(() => apart),
    );
  });
});
