/** What an overload is looked at beside (overload-index.ts), so many overloads stay cheap to declare. */

import { expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { moduleAt } from '../../../../program/program.test-kit.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';
import { OverloadIndex } from './overload-index.ts';

/** For each function `f` of `text`, those it is looked at beside, by their places. */
function besideEach(...text: readonly string[]): readonly (readonly number[])[] {
  const program = stdProgramOf({ main: text.join('\n') });
  const overloads = moduleAt(program, 'main').tree.root.items.filter(
    (item) => item.kind === 'FunctionDeclaration',
  );
  const index = new OverloadIndex(checkProgram(program), overloads);
  return overloads.map((each) => index.beside(each).map((other) => overloads.indexOf(other)));
}

it('looks at each of many types’ overloads beside its own alone', () => {
  const types = Array.from({ length: 40 }, (_, at) => `struct S${at} { a: Int }`);
  const overloads = types.map((_, at) => `fn f(self: S${at}) -> Int: ${at}`);
  expect(besideEach(...types, ...overloads)).toEqual(types.map((_, at) => [at]));
});

it('looks at one taking several forms, or called without its first argument, beside all', () => {
  const beside = besideEach(
    'struct S { a: Int }',
    'fn f(a: S) -> Int: 0',
    'fn f(a: String) -> Int: 1',
    'fn f<T>(a: T) -> Int: 2',
    'fn f(a: Bool = true) -> Int: 3',
    'fn f(a: Int?) -> Int: 4',
  );
  expect(beside).toEqual([
    [0, 2, 3, 4],
    [1, 2, 3, 4],
    [0, 1, 2, 3, 4],
    [0, 1, 2, 3, 4],
    [0, 1, 2, 3, 4],
  ]);
});
