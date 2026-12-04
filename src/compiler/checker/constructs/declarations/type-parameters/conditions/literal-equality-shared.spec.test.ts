/**
 * Proposal 22 decisions 37 and 38 from the outside: `==` and `!=` against a literal narrow as `is`
 * and `is not` do, in every position a test stands in, for a field's holder too; a numeric
 * conversion narrows nothing; and `->` reads a field every member of a union of shared structs
 * names, whichever way each stores it.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../../stdlib/prelude/prelude.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf, spansOf } from './conditions.test-kit.ts';

const { letNeverReassigned, typeMismatch, unknownField } = checkerDiagnostics;

const shapes = [
  'struct Circle { kind: "circle", r: Float }',
  'struct Rect { w: Float, kind: "rect" }',
  'struct Arc { h: Float, n: Int, kind: "arc" | "circle" }',
  'struct Frame { shape: Circle | Rect }',
  'type St = "a" | "b" | "c"',
  'shared struct Acc { id: Int, owner: String }',
  'shared struct Dev { model: String, id: Int }',
  'shared struct Tag { model: String, id: String }',
  'shared struct S1 { kind: "s1", a: Int }',
  'shared struct S2 { b: Int, kind: "s2" }',
].join('\n');

/** `==` or `!=` and `is` or `is not` must read a body alike: each pair gives the same codes. */
const pairs: readonly (readonly [string, string])[] = [
  [
    'fn f(k: St) -> "a":\n  if k == "a": k else: "a"',
    'fn f(k: St) -> "a":\n  if k is "a": k else: "a"',
  ],
  [
    'fn f(k: St) -> "b" | "c":\n  if k != "a": k else: "b"',
    'fn f(k: St) -> "b" | "c":\n  if k is not "a": k else: "b"',
  ],
  [
    'fn f(k: St) -> "c":\n  if k == "a": "c" elif k == "b": "c" else: k',
    'fn f(k: St) -> "c":\n  if k is "a": "c" elif k is "b": "c" else: k',
  ],
  [
    'fn f(k: St) -> "c":\n  if k == "a" or k == "b": "c" else: k',
    'fn f(k: St) -> "c":\n  if k is "a" or k is "b": "c" else: k',
  ],
  [
    'fn f(k: St) -> "b" | "c":\n  if k == "a": return "b"\n  k',
    'fn f(k: St) -> "b" | "c":\n  if k is "a": return "b"\n  k',
  ],
  [
    'fn f(k: St) -> "a":\n  if not (k != "a"): k else: "a"',
    'fn f(k: St) -> "a":\n  if not (k is not "a"): k else: "a"',
  ],
  [
    'fn f(k: St, ok: Bool) -> "a":\n  if k == "a" and ok: k else: "a"',
    'fn f(k: St, ok: Bool) -> "a":\n  if k is "a" and ok: k else: "a"',
  ],
  [
    'fn f(x: Circle | Rect | Arc) -> Float:\n  if x.kind == "circle": x.r else: 0.0',
    'fn f(x: Circle | Rect | Arc) -> Float:\n  if x.kind is "circle": x.r else: 0.0',
  ],
  [
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind != "rect": return x.r\n  x.w',
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind is not "rect": return x.r\n  x.w',
  ],
  [
    'fn f(h: Frame) -> Float:\n  if h.shape.kind == "circle": h.shape.r else: h.shape.w',
    'fn f(h: Frame) -> Float:\n  if h.shape.kind is "circle": h.shape.r else: h.shape.w',
  ],
  [
    'fn f(xs: Array<Circle | Rect>) -> Float:\n  let t = 0.0\n  for x in xs:\n    if x.kind == "circle": t += x.r else: t += x.w\n  t',
    'fn f(xs: Array<Circle | Rect>) -> Float:\n  let t = 0.0\n  for x in xs:\n    if x.kind is "circle": t += x.r else: t += x.w\n  t',
  ],
  [
    'fn f(xs: Array<Circle | Rect>) -> Array<Float>: [for x in xs if x.kind == "circle": x.r]',
    'fn f(xs: Array<Circle | Rect>) -> Array<Float>: [for x in xs if x.kind is "circle": x.r]',
  ],
  [
    'fn f(f: &Frame) -> Float:\n  if f.shape.kind == "circle": f.shape.r else: 0.0',
    'fn f(f: &Frame) -> Float:\n  if f.shape.kind is "circle": f.shape.r else: 0.0',
  ],
  [
    'fn f(x: Circle | Rect, y: Circle | Rect) -> Float:\n  let z = x\n  if z.kind == "circle":\n    z = y\n    z.r\n  else: 0.0',
    'fn f(x: Circle | Rect, y: Circle | Rect) -> Float:\n  let z = x\n  if z.kind is "circle":\n    z = y\n    z.r\n  else: 0.0',
  ],
  [
    'fn f<S: Circle | Rect>(s: S) -> Float:\n  if s.kind == "circle": s.r else: s.w',
    'fn f<S: Circle | Rect>(s: S) -> Float:\n  if s.kind is "circle": s.r else: s.w',
  ],
  [
    'fn f(n: Int | String) -> String:\n  if n != 1: "x" else: `${n + 1}`',
    'fn f(n: Int | String) -> String:\n  if n is not 1: "x" else: `${n + 1}`',
  ],
];

describe('`==` and `!=` against a literal narrow as `is` and `is not` do', () => {
  it.each(pairs)('reads %s', (equality, pattern) => {
    expect(codesOf(shapes, equality)).toEqual(codesOf(shapes, pattern));
  });

  it.each(pairs.map(([equality]) => equality))(
    'and it narrows (rejecting nothing here): %s',
    (equality) => {
      // `Arc` and a few bodies above keep a member on purpose; those report the same as `is` (above).
      expect(codesOf(shapes, equality).filter((code) => code === typeMismatch.code)).toEqual([]);
    },
  );

  it('keeps a member whose field may hold the literal', () => {
    const body = 'fn f(x: Circle | Rect | Arc) -> Float:\n  if x.kind == "circle": x.r else: 0.0';
    expect(codesOf(shapes, body)).toEqual([unknownField.code]);
  });

  it('narrows nothing through a call, an index or a handle parameter', () => {
    expect(
      codesOf(shapes, 'fn g() -> St: "a"\nfn f() -> "a":\n  if g() == "a": g() else: "a"'),
    ).toEqual([typeMismatch.code]);
    expect(codesOf(shapes, 'fn f(b: &St) -> "a":\n  if b == "a": b else: "a"')).toEqual([
      typeMismatch.code,
    ]);
  });

  it('forgets the narrowing where the holder is assigned', () => {
    const body =
      'fn f(k: St) -> "a":\n  let m = k\n  if m == "a":\n    m = "b"\n    m\n  else: "a"';
    expect(codesOf(shapes, body).filter((code) => code !== letNeverReassigned.code)).toEqual([
      typeMismatch.code,
    ]);
  });

  it.each([
    [
      '`${f(1.0)} ${f(1)} ${f(2.5)}`',
      'fn f(n: Int | Float) -> String:\n  if n == 1: `one ${n + 1}` else: `${n}`',
      '1.0 one 2 2.5',
    ],
    [
      '`${f(Rect{w: 2.0, kind: "rect"})} ${f(Circle{kind: "circle", r: 3.0})} ${f(Arc{h: 1.0, n: 0, kind: "circle"})}`',
      'fn f(x: Circle | Rect | Arc) -> String:\n  if x.kind == "rect": `r${x.w}` elif x.kind != "circle": "other" else: `c${x.kind}`',
      'r2.0 ccircle ccircle',
    ],
    [
      '`${f("a")} ${f("b")} ${f("c")}`',
      'fn f(k: St) -> Int:\n  if k == "a": 1 elif k == "b": 2 else: 3',
      '1 2 3',
    ],
    [
      '`${f(Frame{shape: Rect{w: 2.0, kind: "rect"}})}`',
      'fn f(h: Frame) -> Float:\n  if h.shape.kind == "circle": h.shape.r else: h.shape.w',
      '2.0',
    ],
  ])('runs %s', async (body, declaration, printed) => {
    expect(await mainGives('String', body, `${shapes}\n${declaration}`)).toEqual(printed);
  });
});

describe('`->` on a union of shared structs (decision 38)', () => {
  it.each([
    'fn f(x: Acc | Dev) -> Int: x->id',
    'fn f(x: Acc | Tag) -> Int | String: x->id',
    'fn f(xs: Array<Acc | Dev>) -> Int: xs[0]->id',
    'fn f(x: Acc | Dev | Tag) -> Int | String: x->id',
  ])('reads %s', (declaration) => {
    expect(codesOf(shapes, declaration)).toEqual([]);
  });

  it('gives the union of the members’ types, no one of them', () => {
    expect(codesOf(shapes, 'fn f(x: Acc | Tag) -> Int: x->id')).toEqual([typeMismatch.code]);
  });

  it('refuses a union holding a type that is no shared struct', () => {
    expect(codesOf(shapes, 'fn f(x: Acc | Circle) -> Int: x->id')).toEqual([
      checkerDiagnostics.notShared.code,
    ]);
  });

  it('does not narrow by a test through a handle (§11.3): bind first', () => {
    const body = (test: string) =>
      `fn f(x: S1 | S2) -> Int:\n  if x->kind ${test} "s1": x->a else: x->b`;
    expect(codesOf(shapes, body('=='))).toEqual(codesOf(shapes, body('is')));
    expect(spansOf(shapes, body('=='))).toEqual(['a', 'b']);
    expect(spansOf(shapes, body('is'))).toEqual(['a', 'b']);
  });

  it.each([
    [
      '`${f(new Acc{id: 1, owner: "a"})} ${f(new Dev{model: "m", id: 7})} ${f(new Acc{id: 3, owner: "z"})}`',
      'fn f(x: Acc | Dev) -> Int: x->id',
      '1 7 3',
    ],
    [
      '`${f(new Acc{id: 1, owner: "a"})} ${f(new Tag{model: "m", id: "q"})}`',
      'fn f(x: Acc | Tag) -> String: `${x->id}`',
      '1 q',
    ],
    [
      '`${f(new Dev{model: "m", id: 7})} ${f(none)}`',
      'fn f(x: (Acc | Dev)?) -> String: `${x?->id}`',
      '7 none',
    ],
  ])('runs %s', async (body, declaration, printed) => {
    expect(await mainGives('String', body, `${shapes}\n${declaration}`)).toEqual(printed);
  });
});

describe('`->` through a bound (decision 38 as amended)', () => {
  it.each([
    'fn f<S: Acc | Tag>(s: S) -> Int | String: s->id',
    'fn f<S: Acc>(s: S):\n  s->id = 1',
    'fn g<S: Acc | Dev>(s: S) -> Int: s->id\nfn f(a: Acc | Dev) -> Int: g(a)',
    'fn g<S: Acc | Dev>(s: S) -> Int: s->id\nfn f(a: Dev) -> Int: g(a)',
    'fn f<S: S1 | S2>(s: S) -> Int:\n  const k = s->kind\n  if k == "s1": 1 else: 2',
  ])('accepts %s', (declaration) => {
    expect(codesOf(shapes, declaration)).toEqual([]);
  });

  it.each([
    [
      'gives the union of the bound members’ types',
      'fn f<S: Acc | Tag>(s: S) -> Int: s->id',
      typeMismatch.code,
    ],
    [
      'refuses a write through a union bound, as through a union',
      'fn f<S: Acc | Dev>(s: S):\n  s->id = 1',
      checkerDiagnostics.readOnlyPart.code,
    ],
    [
      'refuses an argument outside the bound',
      'fn g<S: Acc | Dev>(s: S) -> Int: s->id\nfn f(a: Tag) -> Int: g(a)',
      checkerDiagnostics.unmetCondition.code,
    ],
  ])('%s', (_, declaration, code) => {
    expect(codesOf(shapes, declaration)).toEqual([code]);
  });

  it('runs a write through a bound and a read through a union bound', async () => {
    const declarations =
      'fn bump<S: Acc>(s: S):\n  s->id = 5\nfn idOf<S: Acc | Dev>(s: S) -> Int: s->id';
    const body =
      'const a = new Acc{id: 1, owner: "x"}\nbump(a)\n`${idOf(a)} ${idOf(new Dev{model: "m", id: 7})}`';
    expect(await mainGives('String', body, `${shapes}\n${declarations}`)).toEqual('5 7');
  });
});

describe('`->` through a bound a type test narrowed runs as `.` does', () => {
  it.each([
    'fn f<S: S1 | S2>(s: S) -> Int:\n  if s is S1: s->a else: s->b',
    'fn f<S: S1 | S2>(s: S) -> Int:\n  match s:\n    case S1: s->a\n    case S2: s->b',
  ])('%s', async (declaration) => {
    const body = [
      'const both: S1 | S2 = new S2{b: 6, kind: "s2"}',
      '`${f(new S1{kind: "s1", a: 5})} ${f(new S2{b: 6, kind: "s2"})} ${f(both)}`',
    ].join('\n');
    expect(await mainGives('String', body, `${shapes}\n${declaration}`)).toEqual('5 6 6');
  });
});
