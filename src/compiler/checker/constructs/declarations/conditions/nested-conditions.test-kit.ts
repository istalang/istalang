/**
 * The black-box tests of proposal 22's nested positions share these: the declarations they add to
 * `conditions.test-kit.ts`'s, whether a condition takes an argument, and what a type `match`
 * reduces a subject to.
 */

import { codesOf, spansOf } from './conditions.test-kit.ts';

export const nestedDeclarations = [
  'struct Yy { y: Int }',
  'struct Pair<gives A, gives B> { a: A, b: B }',
  'struct Cell<T> { get: fn() -> T, put: fn(T) -> Int }',
  'struct Conv<A, B> { a: fn() -> A, putA: fn(A) -> Int, b: fn() -> B, putB: fn(B) -> Int }',
  'struct Wrap<T: Box<Named>> { t: T }',
  'struct Wide<T: struct { x: Int, y: _ }> { t: T }',
  'struct Carrier { id: Box<Int> }',
].join('\n');

/** Whether `f<T: condition>(t: T)` takes an argument of type `argument`, declared as a parameter. */
export function takes(condition: string, argument: string): boolean {
  return (
    codesOf(
      nestedDeclarations,
      `fn f<T: ${condition}>(t: T) -> Int: 0`,
      `fn g(a: ${argument}) -> Int: f(a)`,
    ).length === 0
  );
}

/**
 * Which of `1`, `"s"`, `true` and `none` the alias `P<C>` over `cases`, with `Bool` for every other
 * `C`, accepts as a `P<subject>`: one program, each refused literal reported at its own span.
 */
export function reduction(cases: readonly string[], subject: string): readonly string[] {
  const literals = ['1', '"s"', 'true', 'none'];
  const refused = spansOf(
    nestedDeclarations,
    'type P<C> = match C:',
    ...cases.map((each) => `  ${each}`),
    '  case _: Bool',
    ...literals.map((literal, index) => `const a${index}: P<${subject}> = ${literal}`),
  );
  return literals.filter((literal) => !refused.includes(literal));
}
