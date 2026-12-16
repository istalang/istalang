/**
 * The program the condition tests check theirs after (proposal 22): one set of declarations, so a
 * case reads every name it uses here and two files never declare one name two ways; and the layouts
 * the shared-field tests read.
 */

import { distinctCodesOf, reported } from '../../../check.test-kit.ts';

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
export function codesBeside(...lines: readonly string[]): readonly number[] {
  return distinctCodesOf([declarations, ...lines, ''].join('\n'));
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
