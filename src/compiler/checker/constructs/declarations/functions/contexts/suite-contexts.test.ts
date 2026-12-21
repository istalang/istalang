/**
 * A test suite is a function the host calls (§6.1), as `main` is: it writes no `using` clause
 * (5552), and its body's calls may need only `__caller` and fields `none` stands for; a field they
 * can't is reported at the call bringing it in (5552). Suites live in a test module, which the
 * conformance chapters can't hold with errors (a suite that fails to check is no suite there).
 */

import { expect, it } from 'vitest';
import { stdProgramOf } from '../../../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../../../compile.test-kit.ts';

const head = [
  "from '/std/testing' import assertEq, Suite, Test, test",
  'fn reads() using{g: Int} -> Int: g',
  'fn label() using{name: String?} -> String: name ?? "none"',
];

/** The codes reported for a test module made of `head` and `lines`. */
function codesOfSuite(...lines: readonly string[]): readonly number[] {
  const files = { 'a.test.ista': [...head, ...lines].join('\n') };
  const program = stdProgramOf(files, undefined, ['a.test.ista']);
  return diagnosedAt(program, 'a.test.ista').diagnostics.map(({ code }) => code);
}

it('refuses a suite writing a clause, as it does `main`', () => {
  expect(codesOfSuite('@Suite{"s"}', 'fn tests() using{g: Int} -> Array<Test>: []')).toEqual([
    5552,
  ]);
});

it('refuses a suite whose calls need a field none cannot stand for, through a lambda or a helper', () => {
  const needing = 'test("a", fn(): assertEq(reads(), 1))';
  expect(codesOfSuite('@Suite{"s"}', `fn tests() -> Array<Test>: [${needing}]`)).toEqual([5552]);
  expect(
    codesOfSuite(
      'fn helper() -> Int: reads()',
      '@Suite{"s"}',
      'fn tests() -> Array<Test>: [test("a", fn(): assertEq(helper(), 1))]',
    ),
  ).toEqual([5552]);
});

it('takes a suite needing only fields none stands for, or none it needs provided nearer', () => {
  expect(
    codesOfSuite(
      '@Suite{"s"}',
      'fn tests() -> Array<Test>: [',
      '  test("a", fn(): assertEq(label(), "none"))',
      '  test("b", fn(): assertEq(Using{g: 1} { reads() }, 1))',
      ']',
    ),
  ).toEqual([]);
});
