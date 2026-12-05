/**
 * The program the condition tests check theirs after (proposal 22): one set of declarations, so a
 * case reads every name it uses here and two files never declare one name two ways; the ones the
 * nested-position tests add (`nestedDeclarations`) and the layouts the shared-field tests read.
 */

import { reported, reportedCodes } from '../../../check.test-kit.ts';

const declarations = [
  'trait Named { fn name(self: Self) -> String }',
  'struct Point { x: Int, y: Int }',
  'struct Point3 { x: Int, y: Int, z: Int }',
  'struct Pixel { x: Int, y: Int }',
  'struct Label { title: String }',
  'struct Line { a: Point, b: Point }',
  'struct Link { next: Link? }',
  'struct Box<T> { v: T }',
  'struct Gen<A> { a: A, b: A }',
  'shared struct Lease { id: Int }',
  'type Status = "draft" | "sent"',
  'type Pt = Point',
  'fn name(self: Label) -> String: self.title',
].join('\n');

/** What checking `lines` after the declarations above reports, by code. */
export function codesOf(...lines: readonly string[]): readonly number[] {
  return reportedCodes([declarations, ...lines, ''].join('\n'));
}

/** The text of each span reported for `lines` checked after the declarations above, in order. */
export function spansOf(...lines: readonly string[]): readonly string[] {
  return reported([declarations, ...lines, ''].join('\n')).spanTexts;
}

/** Structs storing a `kind` field at different positions, `Arc`'s holding `"circle"` too. */
export const kindLayouts = [
  'struct Circle { kind: "circle", r: Float }',
  'struct Rect { w: Float, kind: "rect" }',
  'struct Arc { h: Float, n: Int, kind: "arc" | "circle" }',
  'struct Frame { shape: Circle | Rect }',
];

/** The declarations the nested-position tests add to the ones above. */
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
