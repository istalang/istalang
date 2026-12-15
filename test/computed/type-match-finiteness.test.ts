/**
 * A type `match` use is a type only when its reduction ends in one whose values end (§5.2,
 * §4.6): one reaching itself again before any struct type holds it (`case _: A<T>`, through a
 * union or another alias alike) would be itself, as an alias can't be, and one held by a struct
 * type is a recursive type, whose values must end as a recursive struct's do. Which uses are
 * reported is a conformance test (test/conformance/04-types/06-type-aliases/); here, the message
 * names each use on a cycle, whichever is asked first.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';

const _itself = checkerDiagnostics.aliasCycle('' as never, '').code;
const _holdsItself = checkerDiagnostics.recursiveField('' as never, '', '').code;

describe('a type match use reaching itself with no struct type on the way', () => {
  it('names each use on the cycle itself, whichever is asked first', () => {
    const mutual = [
      'type X1<T> = match T:',
      '  case _: Y1<T>',
      'type Y1<T> = match T:',
      '  case _: X1<T>',
    ];
    const messages = (uses: readonly string[]) => {
      const lines = [...mutual, ...uses.map((use, index) => `fn f${index}(x: ${use}) -> Int: 1`)];
      const { diagnostics } = diagnosedAt(
        stdProgramOf({ 'main.ista': lines.join('\n') }),
        'main.ista',
      );
      return diagnostics.map(({ message }) => message).toSorted();
    };
    const firstX = messages(['X1<Int>', 'Y1<Int>']);
    expect(firstX).toHaveLength(2);
    expect(firstX).toEqual(messages(['Y1<Int>', 'X1<Int>']));
    expect(firstX.some((message) => message.includes('X1'))).toBe(true);
    expect(firstX.some((message) => message.includes('Y1'))).toBe(true);
  });
});
