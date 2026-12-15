/**
 * `typeof(…)` in a type (§5.2) names the declared type of a value a module declares, bare or through
 * a namespace, then the fields read on it; never a narrowed type, and never a local's, a
 * parameter's, an overloaded or a generic function's. Everywhere else `typeof` is a name.
 */

import { describe, expect, it } from 'vitest';
import { spelledTypeOf } from '../../../../../../test/written-types.test-kit.ts';
import {
  reportedNothing,
  reportedOnce,
} from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const declarations = [
  'struct Forms { approve: Int, reject: String }',
  'struct App { forms: Forms, title: String }',
  'const app = App{forms: Forms{approve: 1, reject: "no"}, title: "leave"}',
  'const limit: Int? = 3',
  'fn inc(n: Int) -> Int: n + 1',
  'live async fn later(n: Int) -> String: `${n}`',
];

const functionName = /fn (?<name>\w+)/u;

describe('typeof', () => {
  it.each([
    ['typeof(app)', 'App'],
    ['typeof(app.forms)', 'Forms'],
    ['typeof(app.forms.reject)', 'String'],
    ['typeof(limit)', 'Int?'],
    ['typeof(inc)', 'sendable fn(Int) -> Int'],
    ['typeof(later)', 'sendable live async fn(Int) -> String'],
  ])('names %s as %s', (written, spelled) => {
    expect(spelledTypeOf(written, declarations)).toBe(spelled);
  });

  it.each(['inc', 'later'])('names %s as a constant naming it is typed', (name) => {
    const named = [...declarations, `const copy = ${name}`];
    expect(spelledTypeOf(`typeof(${name})`, named)).toBe(spelledTypeOf('typeof(copy)', named));
  });

  it.each([
    ['a default value', 'fn dflt(a: Int, b: Int = 3) -> Int: a + b'],
    ['a rest parameter', 'fn rest(a: Int, ...more: Array<Int>) -> Int: a'],
    ['a parameter with words', 'fn words(mut esc a: String) -> Int: 1'],
    ['an extern function', 'extern fn host(a: Int) -> Int'],
  ])('types a function with %s as a constant naming it is', (_case, declaration) => {
    const name = functionName.exec(declaration)?.groups?.name ?? '';
    const named = [declaration, `const copy = ${name}`];
    const spelled = spelledTypeOf(`typeof(${name})`, named);
    expect(spelled).toContain('sendable fn(');
    expect(spelled).toBe(spelledTypeOf('typeof(copy)', named));
  });

  it('reads a value through a namespace', () => {
    const main = `import * as other from '/pkg/other'
const copy: typeof(other.app.title) = "x"`;
    const others = { other: 'struct App { title: String }\nconst app = App{title: "t"}' };
    expect(reported(main, others)).toEqual(reportedNothing);
  });

  it('takes the keys of a value with keyof', () => {
    const main = `${declarations.join('\n')}
fn form(name: keyof(typeof(app.forms))) -> String: name
fn both() -> String: form("approve") + form("nope")`;
    expect(reported(main).spanTexts).toEqual(['"nope"']);
  });

  it('names the declared type, never a narrowed one', () => {
    const main = `const limit: Int? = 3
fn f() -> Int?:
  if limit != none:
    const other: typeof(limit) = none
    return other
  none`;
    expect(reported(main)).toEqual(reportedNothing);
  });

  it.each([
    ['a parameter', 'fn f(x: Int) -> typeof(x): x', 'x'],
    ['a local', 'fn f() -> Int:\n  const x = 1\n  const y: typeof(x) = x\n  y', 'x'],
    [
      'an overloaded function',
      'fn g(n: Int): ()\nfn g(s: String): ()\nconst h: typeof(g) = g',
      'g',
    ],
    ['a generic function', 'fn id<T>(t: T) -> T: t\nconst h: typeof(id) = id<Int>', 'id'],
    ['a type', 'struct S { n: Int }\nfn f(s: typeof(S)): ()', 'S'],
  ])('refuses %s', (_case, main, name) => {
    expect(reported(main)).toEqual(reportedOnce(checkerDiagnostics.typeofNoValue.code, name));
  });

  it('refuses a namespace, which is no value, rather than naming no type', () => {
    const main = `import * as other from '/pkg/other'
fn f(x: typeof(other)) -> Int: 1`;
    const others = { other: 'const k = 1' };
    expect(reported(main, others)).toEqual(
      reportedOnce(checkerDiagnostics.typeofNoValue.code, 'other'),
    );
  });

  it('reports a field the value has none of', () => {
    const main = 'struct P { x: Int }\nconst p = P{x: 1}\nconst q: typeof(p.y) = 1';
    expect(reported(main)).toEqual(reportedOnce(checkerDiagnostics.unknownField.code, 'y'));
  });

  it('reports a constant typed by itself as a cycle', () => {
    expect(reported('const a: typeof(a) = 1').codes).toEqual([
      checkerDiagnostics.constantCycle.code,
    ]);
  });

  it('leaves typeof a name anywhere but before ( in a type', () => {
    expect(reported('fn f() -> Int:\n  const typeof = 1\n  typeof + 1')).toEqual(reportedNothing);
  });
});
