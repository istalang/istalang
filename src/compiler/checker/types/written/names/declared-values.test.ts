/**
 * `typeof(…)` in a type (§5.2) names the declared type of a value a module declares, then the fields
 * read on it, spelled as a constant naming the value is typed. What it accepts and refuses is a
 * conformance test (test/conformance/05-declarations/02-structs/typeof.ista, invalid-typeof.ista).
 */

import { describe, expect, it } from 'vitest';
import { spelledTypeOf } from '../../../../../../test/written-types.test-kit.ts';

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
});
