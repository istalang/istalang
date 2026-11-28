/** A warning follows the selected declaration, including where it is taken as a function value. */

import { expect, it } from 'vitest';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { checkedApart, reported } from '../../check.test-kit.ts';

const overloads = `const advice = "use modern"
@Warn{message: advice}
fn legacy(x: Int) -> Int: x
fn legacy(x: String) -> String: x`;

it('warns at the selected call and function value, leaving other overloads alone', () => {
  const use = `import legacy as old from '/pkg/api'
fn a() -> Int: old(1)
fn b() -> String: old("x")
fn c() -> fn(Int) -> Int: old
fn d() -> fn(String) -> String: old`;
  const result = reported(use, { api: "export legacy from '/pkg/lib'", lib: overloads });
  expect(result).toEqual({ codes: [5915, 5915], spanTexts: ['old(1)', 'old'] });
});

it('warns at a local function used directly or read as a value', () => {
  const result = reported(`fn outer() -> Int:
  @Warn{"use modern"}
  fn local(n: Int) -> Int: n
  const callback = local
  callback(local(3))`);
  expect(result.codes).toEqual([5915, 5915]);
});

it('only accepts the standard Warn annotation on a function', () => {
  expect(reported('@Warn{"no"}\nstruct Item').codes).toEqual([5903]);
});

it('executes the compatibility calls that report a source warning', async () => {
  const main = `import * as strings from '/std/strings'
live async fn main() -> (Int, Int, Array<Int>, Array<String>):
  let items: Map<String, Int> = [:]
  items.set("a", 1)
  items.set("a", 2)
  const xs = [1, 2, 3].slice(-2)
  const texts = [
    strings.slice("a😀bc", 1, 3)
    strings.slice("a😀bc", 2)
    strings.slice("a😀bc", -2)
    strings.slice("abc", 1, 99)
    strings.slice("abc", 2, 1)
    strings.slice("abc")
  ]
  (items.size(), items["a"], xs, texts)`;
  const { codes } = reported(main);
  expect(codes).toHaveLength(9);
  expect(new Set(codes)).toEqual(new Set([5915]));
  expect(await startToEnd(testRuntime(), compiledEncoded(main))).toEqual({
    kind: 'finished',
    outcome: JSON.stringify([1, 2, [2, 3], ['😀b', 'bc', 'bc', 'bc', '', 'abc']]),
  });
});

it('reports the current annotation message after an edit to the provider alone', () => {
  const main = "import legacy from '/pkg/lib'\nfn f() -> Int: legacy(1)";
  let program = stdProgramOf({ main, lib: overloads });
  let checker = checkedApart(program);
  const warnings = () =>
    checker.diagnosticsOf(idOf('main')).map(({ message, severity }) => [severity, message]);
  expect(warnings()).toEqual([['warning', 'use modern']]);
  for (const message of ['new message', '']) {
    const lib = overloads.replace('use modern', message);
    program = stdProgramOf({ main, lib }, program);
    checker = checkedApart(program, { previous: checker });
    expect(warnings()).toEqual([['warning', message || "'legacy' is marked @Warn."]]);
  }
  program = stdProgramOf({ main, lib: overloads.replace('@Warn{message: advice}', '') }, program);
  checker = checkedApart(program, { previous: checker });
  expect(warnings()).toEqual([]);
});

it('waits until annotations finish checking, including one whose callback uses its owner', () => {
  const result = reported(`struct Hook { call: fn() -> Int }
@Warn{"old"}
@Hook{fn(): f()}
fn f() -> Int: 1`);
  expect(result).toEqual({ codes: [5915], spanTexts: ['f()'] });
});

it('warns on an implicit operator at its use and leaves rejected candidates alone', () => {
  const lib = `struct Amount { n: Int }
@Warn{"old addition"}
fn op_add(a: Amount, b: Amount) -> Amount: Amount{n: a.n + b.n}`;
  expect(reported("import Amount from '/pkg/lib'\nfn f(a: Amount): a + a", { lib })).toEqual({
    codes: [5915],
    spanTexts: ['a + a'],
  });
  expect(reported(`${overloads}\nfn f(): legacy(true)`).codes).toEqual([5002]);
});

it('requires a mutable map receiver and a Stringable value on every optional arm', () => {
  expect(reported('fn f(m: Map<String, Int>): m.set("a", 1)').codes).toContain(5207);
  expect(reported('struct Opaque\nfn f(x: Int | Opaque) -> String: `${x}`').codes).toEqual([5060]);
});

it.each(['old(1)', 'old()', 'old(true)', '(old)(true)', 'old<Int>(true)'])(
  'reports a nested function use like a module function use in %s',
  (use) => {
    const moduleUse = reported(
      `@Warn{"old"}\nfn old(n: Int) -> Int: n\nfn example() -> Int: ${use}`,
    );
    const nestedUse = reported(
      `fn example() -> Int:\n  @Warn{"old"}\n  fn old(n: Int) -> Int: n\n  ${use}`,
    );
    expect(nestedUse).toEqual(moduleUse);
  },
);

it('reports the same source use once across specialized field passes', () => {
  const text = `struct Pair { x: Int, y: Int }
@Warn{"use another function"}
fn old<T>(value: T) -> Unit: ()
fn f(a: Pair):
  for K in keyof(Pair): old(a[K])`;
  expect(reported(text)).toEqual({ codes: [5915], spanTexts: ['old(a[K])'] });
});
