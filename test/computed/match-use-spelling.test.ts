/**
 * A type selected by an associated `match` guides construction through its result (§4.6).
 * An unreduced use reads through its declaring type in hovers and messages: `Bad<T>.Data` (§5.2).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';
import { codesOf, hoverCodeAt } from '../written-types.test-kit.ts';

const declarations = [
  'struct Bad<T>:',
  '  x: T',
  '  type Data = match T:',
  '    case Int: String',
  '    case _: Bool',
];

it('constructs a recursive enum selected by an associated match in branches and generic calls', () => {
  expect(
    codesOf(
      'type R = Result<Int, Array<R>>',
      'struct Selector<T>:',
      '  value: T',
      '  type Output = match T:',
      '    case Int: R',
      '    case _: Bool',
      'fn id<T>(x: T) -> T: x',
      'fn nested() -> Selector<Int>.Output: id(Ok(9))',
      'fn branch(flag: Bool, x: R) -> Selector<Int>.Output: if flag: Ok(x?) else: Err([x])',
    ),
  ).toEqual([]);
});

describe("an associated type's unreduced use", () => {
  it('reads through its owner in a hover', () => {
    const hover = hoverCodeAt(
      ...declarations,
      'fn f<T>(b: Bad<T>, d: Bad<T>.Data) -> Int:',
      '  const e = d‸',
      '  0',
    );
    expect(hover?.join('\n')).toContain('Bad<T>.Data');
    expect(hover?.join('\n')).not.toContain('Data<T>');
  });

  it('reads through its owner in a message, named bare in its declaration', () => {
    const main = [
      'struct Bad<T>:',
      '  x: T',
      '  y: Data',
      '  type Data = match T:',
      '    case Int: String',
      '    case _: Bool',
      'fn f<T>(b: Bad<T>) -> Int: b.y',
    ].join('\n');
    const messages = diagnosedAt(stdProgramOf({ main }), 'main').diagnostics.map(
      (diagnostic) => diagnostic.message,
    );
    expect(messages).toEqual(['Expected Int, found Bad<T>.Data.']);
  });
});
