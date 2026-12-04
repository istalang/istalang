/**
 * Proposal 22 decisions 35 and 36 where members differ in layout and type: a read finds a shared
 * field by name in whichever member the value is, wherever each member stores it (a read at one
 * member's position would fail here); a test of it narrows through `is not`, an early return, `and`
 * and `or`, a loop's element and a field path; and an entry such as `Array<V>` infers `V` from the
 * field it meets, in a body that then runs.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../../stdlib/prelude/prelude.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const { typeMismatch, unknownField } = checkerDiagnostics;

// `kind` sits first, second and third, `Arc` may hold a `"circle"` too, and `Mixed`'s `tag` is a String.
const shapes = [
  'struct Circle { kind: "circle", r: Float }',
  'struct Rect { w: Float, kind: "rect" }',
  'struct Arc { h: Float, n: Int, kind: "arc" | "circle" }',
  'struct Tagged { tag: Int, v: Int }',
  'struct Mixed { v: Int, tag: String }',
  'struct Frame { shape: Circle | Rect }',
  'struct Bag<T> { v: T }',
  'struct Wrap { value: Array<Int> }',
].join('\n');
const circle = 'Circle{kind: "circle", r: 3.0}';
const rect = 'Rect{w: 2.0, kind: "rect"}';
const either = '{ kind: "circle", r: Float } | { w: Float, kind: "rect" }';

describe('a test of a shared field narrows through every way a body writes it', () => {
  it.each([
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind is not "circle": x.w else: x.r',
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind is "rect": return x.w\n  x.r',
    'fn f(x: Circle | Rect) -> Float:\n  if x.kind is not "circle": return x.w\n  x.r',
    'fn f(x: Circle | Rect) -> Bool: x.kind is "circle" and x.r > 1.0',
    'fn f(x: Circle | Rect) -> Bool: x.kind is "rect" or x.r > 1.0',
    'fn f(x: Circle | Rect | Arc) -> String: if x.kind is not "rect": x.kind else: "rect"',
    'fn f(f: Frame) -> Float:\n  if f.shape.kind is "circle": f.shape.r else: f.shape.w',
    'fn f(t: (Circle | Rect, Int)) -> Float:\n  if t.0.kind is "circle": t.0.r else: 0.0',
    'fn f(xs: Array<Circle | Rect>) -> Float:\n  let t = 0.0\n  for x in xs:\n    if x.kind is "circle": t += x.r else: t += x.w\n  t',
    `fn f<S: ${either}>(s: S) -> Float:\n  if s.kind is not "circle": s.w else: s.r`,
    'fn f<S: Circle | Rect>(s: S) -> Float:\n  if s.kind is "circle": s.r else: s.w',
  ])('accepts %s', (declaration) => {
    expect(codesOf(shapes, declaration)).toEqual([]);
  });

  it.each([
    // An element read by index is no stable path (§11.3).
    'fn f(xs: Array<Circle | Rect>) -> Float:\n  if xs[0].kind is "circle": xs[0].r else: 0.0',
    // Assigning the holder forgets what its field's test taught.
    'fn f(x: Circle | Rect, y: Circle | Rect) -> Float:\n  let z = x\n  if z.kind is "circle":\n    z = y\n    z.r\n  else: 0.0',
  ])('does not narrow where the holder is not known: %s', (declaration) => {
    expect(codesOf(shapes, declaration)).toEqual([unknownField.code]);
  });
});

describe('a field of different types reads as their union', () => {
  it('as the types the members hold', () => {
    expect(codesOf(shapes, 'fn f(x: Tagged | Mixed) -> Int | String: x.tag')).toEqual([]);
    expect(codesOf(shapes, 'fn f(x: Bag<Int> | Bag<String>) -> Int | String: x.v')).toEqual([]);
  });

  it('and fits no one of them', () => {
    expect(codesOf(shapes, 'fn f(x: Tagged | Mixed) -> Int: x.tag')).toEqual([typeMismatch.code]);
  });
});

describe('running a shared field stored at different positions', () => {
  it.each([
    [
      `\`\${f(${rect})} \${f(${circle})}\``,
      'fn f(x: Circle | Rect) -> Float:\n  if x.kind is "circle": x.r else: x.w',
      '2.0 3.0',
    ],
    [
      `\`\${f(${rect})} \${f(${circle})}\``,
      `fn f<S: ${either}>(s: S) -> Float:\n  if s.kind is "circle": s.r else: s.w`,
      '2.0 3.0',
    ],
    [
      `\`\${f(${rect})} \${f(${circle})}\``,
      'fn f(x: Circle | Rect) -> Float:\n  if x.kind is not "circle": return x.w\n  x.r',
      '2.0 3.0',
    ],
    [
      `\`\${f(${circle})} \${f(${rect})}\``,
      `fn f<S: ${either}>(s: S) -> Float:\n  if s.kind is "circle": s.r else: s.w`,
      '3.0 2.0',
    ],
    [
      '`${f(Arc{h: 1.0, n: 0, kind: "arc"})} ${f(Rect{w: 2.0, kind: "rect"})} ${f(Arc{h: 1.0, n: 0, kind: "circle"})}`',
      'fn f(x: Rect | Arc) -> String: x.kind',
      'arc rect circle',
    ],
    [
      '`${f(Tagged{tag: 7, v: 1})} ${f(Mixed{v: 1, tag: "x"})}`',
      'fn f(x: Tagged | Mixed) -> String: `${x.tag}`',
      '7 x',
    ],
    [
      '`${f(Bag{v: 1})} ${f(Bag{v: "s"})}`',
      'fn f(x: Bag<Int> | Bag<String>) -> String: `${x.v}`',
      '1 s',
    ],
    [
      `\`\${f([${rect}, ${circle}, ${rect}])}\``,
      'fn f(xs: Array<Circle | Rect>) -> Float:\n  let t = 0.0\n  for x in xs:\n    if x.kind is "circle": t += x.r else: t += x.w\n  t',
      '7.0',
    ],
    [
      `\`\${f(Frame{shape: ${rect}})}\``,
      'fn f(f: Frame) -> Float:\n  if f.shape.kind is "circle": f.shape.r else: f.shape.w',
      '2.0',
    ],
  ])('runs %s', async (body, declaration, printed) => {
    expect(await mainGives('String', body, `${shapes}\n${declaration}`)).toEqual(printed);
  });
});

describe('an entry of a parameter below its top infers it (decision 36)', () => {
  it('runs a body reading through the inferred parameter', async () => {
    const get = 'fn get<V, S: { value: Array<V> }>(s: S) -> V: s.value[0]';
    expect(await mainGives('String', '`${get(Wrap{value: [4, 5]})}`', `${shapes}\n${get}`)).toEqual(
      '4',
    );
  });

  it.each([
    'struct Opt { value: Array<Int?> }\nfn get<V, S: { value: Array<V> }>(s: S) -> V: panic("")\nfn g():\n  const a: Int? = get(Opt{value: [1]})',
    'struct Nest { value: Array<Array<Int>> }\nfn get<V, S: { value: Array<Array<V>> }>(s: S) -> V: panic("")\nfn g():\n  const a: Int = get(Nest{value: [[1]]})',
    'struct Dict { m: Map<String, Int> }\nfn get<V, S: { m: Map<String, V> }>(s: S) -> V: panic("")\nfn g():\n  const a: Int = get(Dict{m: ["a": 1]})',
    'struct Pr { value: (Int, String) }\nfn get<A, B, S: { value: (A, B) }>(s: S) -> B: panic("")\nfn g():\n  const a: String = get(Pr{value: (1, "x")})',
    'fn get<V, S: { value: exactly Array<V> }>(s: S) -> V: panic("")\nfn g():\n  const a: Int = get(Wrap{value: [1]})',
    'fn get<V: Int?, S: { value: Array<V> }>(s: S) -> V: panic("")\nfn g():\n  const a: Int = get(Wrap{value: [1]})',
  ])('infers it from a nested type: %s', (declaration) => {
    expect(codesOf(shapes, declaration)).toEqual([]);
  });

  it('refuses an inferred type its own bound or another argument contradicts', () => {
    const get = 'fn get<V, S: { value: Array<V> }>(s: S, d: V) -> V: d';
    expect(codesOf(shapes, get, 'const a = get(Wrap{value: [1]}, "x")')).not.toEqual([]);
    expect(
      codesOf(
        shapes,
        'fn get<V: String, S: { value: Array<V> }>(s: S) -> V: panic("")',
        'const a = get(Wrap{value: [1]})',
      ),
    ).not.toEqual([]);
  });
});
