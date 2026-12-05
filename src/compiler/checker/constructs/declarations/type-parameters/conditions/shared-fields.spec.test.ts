/**
 * Proposal 22 decisions 35, 37 and 38, read black box: a field every member of a union names reads
 * from whichever member the value is, for a union type and a union condition alike, and with `->`
 * on a union of shared structs; it is read-only; and a literal test of it, `is` or `==`, narrows
 * the value to the members whose field may hold the literal.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../../stdlib/prelude/prelude.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const { insideOptional, letNeverReassigned, notShared, readOnlyPart, unknownField } =
  checkerDiagnostics;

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
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind == "circle": x.r else: x.w',
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind != "circle": x.w else: x.r',
    `fn f<S: ${either}>(s: S) -> Float:\n  if s.kind == "circle": s.r else: s.w`,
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

describe('a shared struct’s field every member names, read with `->` (decision 38)', () => {
  const handles = [
    'shared struct Account { id: Int, owner: String }',
    'shared struct Device { model: String, id: Int }',
  ].join('\n');

  /** What `declaration` reports after the shared structs above. */
  const reportedWith = (declaration: string) =>
    codesOf(handles, declaration).filter((code) => code !== letNeverReassigned.code);

  it.each([
    'fn f(x: Account | Device) -> Int: x->id',
    'fn f(x: (Account | Device)?) -> Int?: x?->id',
  ])('reads from the struct behind whichever the value is: %s', (declaration) => {
    expect(reportedWith(declaration)).toEqual([]);
  });

  it.each([
    ['a field one lacks', 'fn f(x: Account | Device) -> String: x->owner', unknownField.code],
    ['a write', 'fn f(x: Account | Device):\n  x->id = 3', readOnlyPart.code],
    ['the whole value behind', 'fn f(x: Account | Device):\n  const v = *x', notShared.code],
  ])('refuses %s', (_, declaration, code) => {
    expect(reportedWith(declaration)).toEqual([code]);
  });

  it.each([
    'fn f<S: Account>(s: S) -> Int: s->id',
    'fn f<S: Account>(s: S) -> String: s->owner',
    'fn f<S: Account | Device>(s: S) -> Int: s->id',
    'fn f<S: Account | Device>(s: S?) -> Int?: s?->id',
    'fn f<S: Account | Device>(s: S) -> String:\n  if s is Account: s->owner else: ""',
  ])('reads through a bound as `.` does: %s', (declaration) => {
    expect(reportedWith(declaration)).toEqual([]);
  });

  it.each([
    ['a field one lacks', 'fn f<S: Account | Device>(s: S) -> String: s->owner', unknownField.code],
    ['the whole value behind', 'fn f<S: Account>(s: S):\n  const v = *s', notShared.code],
  ])('refuses through a bound %s', (_, declaration, code) => {
    expect(reportedWith(declaration)).toEqual([code]);
  });

  describe('members storing their fields alike, whose values behind are one struct type', () => {
    const alike = 'shared struct Account { id: Int }\nshared struct Device { id: Int }';
    const reportedWithAlike = (declaration: string) =>
      codesOf(alike, declaration).filter((code) => code !== letNeverReassigned.code);

    it.each([
      'fn f(x: Account | Device):\n  x->id = 3',
      'fn f<S: Account | Device>(x: S):\n  x->id = 3',
    ])('refuses a write all the same: %s', (declaration) => {
      expect(reportedWithAlike(declaration)).toEqual([readOnlyPart.code]);
    });

    it.each([
      'fn f(x: Account | Device):\n  if x is Account: x->id = 3',
      'fn f<S: Account | Device>(x: S):\n  if x is Account: x->id = 3',
    ])('writes behind a handle narrowed to one: %s', (declaration) => {
      expect(reportedWithAlike(declaration)).toEqual([]);
    });
  });

  it('narrows nothing by a literal test through it, as another holder may write between', () => {
    const tagged = [
      'shared struct A { kind: "a", r: Int }',
      'shared struct B { kind: "b" }',
      'fn f(x: A | B) -> Int:\n  if x->kind == "a": x->r else: 0',
    ].join('\n');
    expect(codesOf('', tagged)).toEqual([unknownField.code]);
  });

  it('runs through a bound', async () => {
    const declarations = [
      'fn idOf<S: Account | Device>(s: S) -> Int: s->id',
      'fn ownerOf<S: Account>(s: S) -> String: s->owner',
      'fn nameOf<S: Account | Device>(s: S) -> String:\n  if s is Account: s->owner else: "d"',
    ].join('\n');
    const body = [
      '`${idOf(new Account{id: 1, owner: "a"})} ${idOf(new Device{model: "m", id: 7})}',
      '${ownerOf(new Account{id: 2, owner: "o"})} ${nameOf(new Account{id: 3, owner: "n"})}`',
    ].join(' ');
    expect(await mainGives('String', body, `${handles}\n${declarations}`)).toEqual('1 7 o n');
  });

  it.each([
    ['writes', 'fn bump<S: Account | Device>(s: S):\n  if s is Account: s->id = 7', '7'],
    [
      'passes by `&`',
      'fn inc(n: &Int): n = n + 1\nfn bump<S: Account | Device>(s: S):\n  if s is Account: inc(&s->id)',
      '2',
    ],
  ])(
    '%s through a narrowed bound, the branch dead at another member',
    async (_, declarations, printed) => {
      const body = [
        'const account = new Account{id: 1, owner: "a"}',
        'bump(new Device{model: "m", id: 5})',
        'bump(account)',
        '`${account->id}`',
      ].join('\n');
      expect(await mainGives('String', body, `${handles}\n${declarations}`)).toEqual(printed);
    },
  );

  it('runs', async () => {
    const declaration = 'fn idOf(x: Account | Device) -> Int: x->id';
    const body = '`${idOf(new Account{id: 1, owner: "a"})} ${idOf(new Device{model: "m", id: 7})}`';
    expect(await mainGives('String', body, `${handles}\n${declaration}`)).toEqual('1 7');
  });
});
