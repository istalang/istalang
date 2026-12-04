/**
 * Proposal 22 decision 35, read black box: a field every member of a union names reads from
 * whichever member the value is, for a union type and a union condition alike; it is read-only; and
 * a literal test of it narrows the value to the members whose field may hold the literal.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../../stdlib/prelude/prelude.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const { insideOptional, letNeverReassigned, readOnlyPart, unknownField } = checkerDiagnostics;

const shapes = [
  'struct Circle { kind: "circle", r: Float }',
  // `kind` stands at another place in each, so a read reaches it per member.
  'struct Rect { w: Float, kind: "rect" }',
  'struct Arc { kind: "arc" | "circle", h: Float }',
  'struct Pair { s: Circle | Rect }',
].join('\n');
const either = '{ kind: "circle", r: Float } | { kind: "rect", w: Float }';

/** What `declaration` reports after the shapes above. */
function codesWith(declaration: string): readonly number[] {
  return codesOf(shapes, declaration);
}

describe('a field every member names', () => {
  it.each([
    'fn f(x: Circle | Rect) -> String: x.kind',
    'fn f(x: Circle | Rect) -> "circle" | "rect": x.kind',
    `fn f<S: ${either}>(s: S) -> String: s.kind`,
    `fn f<S: ${either}>(s: S) -> "circle" | "rect": s.kind`,
    'fn f<S: Circle | Rect>(s: S) -> String: s.kind',
    'fn f(b: Pair) -> String: b.s.kind',
  ])('reads from the member the value is: %s', (declaration) => {
    expect(codesWith(declaration)).toEqual([]);
  });

  it.each(['fn f(x: Circle | Rect) -> Float: x.r', `fn f<S: ${either}>(s: S) -> Float: s.r`])(
    'refuses a field one member lacks: %s',
    (declaration) => {
      expect(codesWith(declaration)).toEqual([unknownField.code]);
    },
  );

  it('refuses a field of an optional, which `None` lacks', () => {
    expect(codesWith('fn f(x: Circle?) -> String: x.kind')).toEqual([insideOptional.code]);
  });

  it.each([
    'fn f(x: Circle | Rect):\n  let y = x\n  y.kind = "circle"',
    `fn f<S: ${either}>(s: S):\n  let y = s\n  y.kind = "circle"`,
  ])('refuses a write, the member read being unknown: %s', (declaration) => {
    const errors = codesWith(declaration).filter((code) => code !== letNeverReassigned.code);
    expect(errors).toEqual([readOnlyPart.code]);
  });
});

describe('a literal test of a shared field narrows its holder', () => {
  it.each([
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind is "circle": x.r else: x.w',
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind is "rect": x.w else: x.r',
    'fn f(x: Circle | Rect) -> Float:\n  match x.kind:\n    case "circle": x.r\n    case "rect": x.w',
    `fn f<S: ${either}>(s: S) -> Float:\n  if s.kind is "circle": s.r else: s.w`,
    'fn f(b: Pair) -> Float:\n  if b.s.kind is "circle": b.s.r else: b.s.w',
    'fn f(x: Circle | Rect | Arc) -> Float:\n  if x.kind is "rect": x.w else: 0.0',
  ])('accepts %s', (declaration) => {
    expect(codesWith(declaration)).toEqual([]);
  });

  it.each([
    // An `Arc` may hold a `"circle"` too, so it stays.
    'fn f(x: Circle | Rect | Arc) -> Float:\n  if x.kind is "circle": x.r else: 0.0',
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind is "circle": x.w else: 0.0',
    `fn f<S: ${either}>(s: S) -> Float:\n  if s.kind is "circle": 0.0 else: s.r`,
  ])('keeps each member whose field may hold the literal: %s', (declaration) => {
    expect(codesWith(declaration)).toEqual([unknownField.code]);
  });
});

describe('running a shared field', () => {
  it.each([
    ['kind(Rect{w: 2.0, kind: "rect"})', 'fn kind(x: Circle | Rect) -> String: x.kind', 'rect'],
    [
      '`${area(Rect{w: 2.0, kind: "rect"})} ${area(Circle{kind: "circle", r: 3.0})}`',
      'fn area(x: Circle | Rect) -> Float:\n  if x.kind is "circle": x.r else: x.w',
      '2.0 3.0',
    ],
    [
      '`${area(Rect{w: 2.0, kind: "rect"})} ${area(Circle{kind: "circle", r: 3.0})}`',
      'fn area(x: Circle | Rect) -> Float:\n  match x.kind:\n    case "circle": x.r\n    case "rect": x.w',
      '2.0 3.0',
    ],
    [
      'const x: Circle | Rect = Rect{w: 2.0, kind: "rect"}\n`${area(x)} ${area(Circle{kind: "circle", r: 3.0})}`',
      `fn area<S: ${either}>(s: S) -> Float:\n  if s.kind is "circle": s.r else: s.w`,
      '2.0 3.0',
    ],
    [
      '`${three(Arc{kind: "circle", h: 1.0})} ${three(Rect{w: 2.0, kind: "rect"})}`',
      'fn three(x: Circle | Rect | Arc) -> String: x.kind',
      'circle rect',
    ],
    [
      '`${area(Pair{s: Circle{kind: "circle", r: 3.0}})}`',
      'fn area(b: Pair) -> Float:\n  if b.s.kind is "circle": b.s.r else: b.s.w',
      '3.0',
    ],
  ])('runs %s', async (body, declaration, printed) => {
    expect(await mainGives('String', body, `${shapes}\n${declaration}`)).toEqual(printed);
  });
});
