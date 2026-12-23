/**
 * What an overload is looked at beside (clashes/overload-index.ts), so many overloads stay cheap to
 * declare.
 */

import { expect, it } from 'vitest';
import { lineMapOf } from '../../../../../../foundation/text/line-map.ts';
import { stdProgramOf } from '../../../../../binder/bind.test-kit.ts';
import { moduleAt } from '../../../../../program/program.test-kit.ts';
import { checkedApart, diagnosedMain } from '../../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { OverloadIndex } from './overload-index.ts';

/** For each function `f` of `text`, those it is looked at beside, by their places. */
function besideEach(...text: readonly string[]): readonly (readonly number[])[] {
  const program = stdProgramOf({ main: text.join('\n') });
  const overloads = moduleAt(program, 'main').tree.root.items.filter(
    (item) => item.kind === 'FunctionDeclaration',
  );
  const index = new OverloadIndex(checkedApart(program), overloads);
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

it('finds each clash looking at all overloads would, a third settling one among them', () => {
  const types = ['1', 'Int', 'Float', 'Decimal'];
  const signatures = types.flatMap((a) => types.map((b) => `a: ${a}, b: ${b}`));
  const triples = signatures.flatMap((first, i) =>
    signatures
      .slice(i + 1)
      .flatMap((second, j) =>
        signatures.slice(i + j + 2).map((third) => [first, second, third] as const),
      ),
  );
  const clashing = (before: string) =>
    clashesIn([
      "from '/std/decimal' import Decimal",
      'struct S { a: Int }',
      ...triples.flatMap((each, at) =>
        each.map((parameters) => `fn f${at}(${before}${parameters}) -> Int: 0`),
      ),
    ]);
  // A first parameter alike in all of them puts every overload beside every other.
  const found = clashing('');
  expect(found).toEqual(clashing('s: S, '));
  expect(found.length).toBeGreaterThan(0);
});

/** The lines of `text` whose function clashes with an earlier one. */
function clashesIn(text: readonly string[]): readonly number[] {
  const { source, diagnostics } = diagnosedMain(text);
  return diagnostics
    .filter(({ code }) => code === checkerDiagnostics.overloadClash.code)
    .map(({ span }) => lineMapOf(source).positionAt(span.start).line);
}
