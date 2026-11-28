/**
 * Each closure carries the value or cell at its own capture position. Same-typed siblings, an
 * operand that has gone out of scope, and later writes to a captured cell must stay distinct.
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from './lifetimes.test-kit.ts';

function withHolders(body: readonly string[]): readonly string[] {
  return findingsIn(
    [
      'fn subject():',
      '  const keep = holder<"simple">()',
      '  const child = holder<"simple">()',
      ...body.map((line) => `  ${line}`),
    ].join('\n'),
  );
}

describe('values captured by a known closure', () => {
  it.each(['keep', 'child'])('selects only the returned capture %s in a producer', (result) => {
    expect(
      withHolders([`keep(fn(): { const inspected = keep; const other = child; ${result} })`]),
    ).toEqual(result === 'keep' ? ['4:call'] : []);
  });

  it.each(['keep', 'child'])(
    'returns %s from a direct closure call after its local ends',
    (result) => {
      expect(
        withHolders([
          `const choose = { const saved = ${result}; fn(): { const inspected = keep; saved } }`,
          'const value = choose()',
          'keep(fn(): value)',
        ]),
      ).toEqual(result === 'keep' ? ['6:call'] : []);
    },
  );

  it.each(['keep', 'child'])('reads the current value %s from its captured cell', (result) => {
    expect(
      withHolders([
        'let selected = keep',
        'const choose = fn(): { const inspected = keep; selected }',
        `selected = ${result}`,
        'keep(choose)',
      ]),
    ).toEqual(result === 'keep' ? ['7:call'] : []);
  });
  it.each(['target', 'child'])(
    'keeps the captured %s as an async result after its closure ends',
    (result) => {
      const source = [
        "import * as time from '/std/time'",
        'shared struct Node { next: Node? = none }',
        'fn dispose(self: Node): ()',
        'ista async fn run():',
        '  const target = new Node{}',
        '  const child = new Node{}',
        '  const pending = {',
        `    const saved = ${result}`,
        '    const job = ista async fn() -> Node: {',
        '      await time.delay(1s)',
        '      saved',
        '    }',
        '    job()',
        '  }',
        '  const got = await pending',
        '  target->next = got',
      ].join('\n');
      expect(findingsIn(source)).toEqual(result === 'target' ? ['16:write'] : []);
    },
  );
});
