/**
 * Reading a narrowed part (proposal 19, Rule 2): a stored field and a tuple item of a value
 * narrowing knows of read as a test on them, or a pattern's part, leaves them, in every
 * instantiation; what can change between the test and the use (a getter, a required field a
 * getter may meet, an index, a call, a handle, a reference, a constant read through an accessor)
 * never narrows.
 */

import { describe, expect, it } from 'vitest';
import { codes, decidedCondition, gives, operatorTypes } from './narrowing.test-kit.ts';

const box = 'struct Box:\n  v: Int?\nstruct Outer:\n  b: Box?';

describe('a part narrows where a test on it holds', () => {
  it.each([
    ['a field', 'const b = Box{v: 5}\nif b.v != none: `${b.v + 1}` else: "n"'],
    [
      'a field through parentheses',
      'const b = Box{v: 5}\nif (b).v != none: `${(b.v) + 1}` else: "n"',
    ],
    ['a tuple item', 'const t: (Int?, String) = (5, "a")\nif t.0 != none: `${t.0 + 1}` else: "n"'],
    [
      'after an early exit',
      'const t: (Int?, String) = (5, "a")\nif t.0 == none: return "n"\n`${t.0 + 1}`',
    ],
    ['a chained comparison', 'const b = Box{v: 5}\nif none != b.v < 9: `${b.v + 1}` else: "n"'],
    [
      'a path through a narrowed part',
      'const o = Outer{b: Box{v: 5}}\nif o.b != none and o.b.v != none: `${o.b.v + 1}` else: "n"',
    ],
  ])('%s', async (_, body) => {
    expect(await gives(body, box)).toBe('6');
  });

  it('of a by-value parameter', async () => {
    const f = `${box}\nfn f(b: Box) -> Int:\n  if b.v != none: b.v + 1 else: 0`;
    expect(await gives('`${f(Box{v: 5})}${f(Box{v: none})}`', f)).toBe('60');
  });

  it('reads the field by name in each instantiation, wherever it lies', async () => {
    const declarations = [
      'struct A:\n  v: Int?',
      'struct B:\n  w: String\n  v: Int?',
      'fn g<S is struct { v: Int? }>(s: S) -> Int:\n  if s.v != none: s.v + 1 else: 0',
    ].join('\n');
    expect(
      await gives('`${g(A{v: 1})} ${g(B{w: "w", v: 2})} ${g(B{w: "w", v: none})}`', declarations),
    ).toBe('2 3 0');
  });
});

describe('what a pattern’s parts teach', () => {
  it.each([
    [
      'a struct pattern’s field',
      'fn f(b: Box) -> Int:\n  if b is Box{v is Int}: b.v + 1 else: 0',
      'Box{v: 3}',
    ],
    [
      'a tuple pattern’s item',
      'fn f(t: (Int?, String)) -> Int:\n  if t is (Int, _): t.0 + 1 else: 0',
      '(3, "a")',
    ],
    [
      'a case’s pattern',
      'fn f(b: Box) -> Int:\n  match b:\n    case Box{v is Int}: b.v + 1\n    case _: 0',
      'Box{v: 3}',
    ],
    [
      'a union subject',
      'fn f(x: Box | Int) -> Int:\n  if x is Box{v is Int}: x.v + 1 else: 0',
      'Box{v: 3}',
    ],
    [
      'an optional subject',
      'fn f(x: Box?) -> Int:\n  if x is Box{v is Int}: x.v + 1 else: 0',
      'Box{v: 3}',
    ],
    [
      'a generic struct’s fields',
      'struct Pair<A, B>:\n  a: A\n  b: B\nfn f(p: Pair<Int?, Int?>) -> Int:\n  if p is Pair{a is Int, b is Int}: p.a + p.b else: 0',
      'Pair{a: 1, b: 3}',
    ],
    [
      'a nested tuple',
      'fn f(t: ((Int?, Int?), Int?)) -> Int:\n  if t is ((Int, Int), _): t.0.0 + t.0.1 else: 0',
      '((1, 3), 3)',
    ],
    [
      'a case’s guard',
      'fn f(b: Box) -> Int:\n  match b:\n    case Box{v is Int} if b.v > 3: b.v\n    case Box{v is Int as q}: q + b.v - 2\n    case _: 0',
      'Box{v: 3}',
    ],
    [
      'an early exit on is not',
      'fn f(t: (Int?, Int?)) -> Int:\n  if t is not (Int, _): return 0\n  t.0 + 1',
      '(3, 2)',
    ],
  ])('%s', async (_, declarations, argument) => {
    expect(await gives(`\`\${f(${argument})}\``, `${box}\n${declarations}`)).toBe('4');
  });

  it('meets what was known of a part with what the pattern proves of it', () => {
    const declarations = 'type S3 = "a" | "b" | "c"\nstruct W:\n  s: S3';
    const body =
      'if w.s is not "c":\n    if w is W{s is "a" | "c"}:\n      return w.s is "a"\n  false';
    expect(codes(`${declarations}\nfn f(w: W) -> Bool:\n  ${body}`)).toContain(decidedCondition);
  });

  it('teaches nothing of a part an or-pattern’s alternatives don’t all test', () => {
    const text = `${box}\nfn f(b: Box) -> Int:\n  if b is Box{v is Int} | Box{v is None}: b.v + 1 else: 0`;
    expect(codes(text)).toContain(operatorTypes);
  });
});

describe('a part narrows nothing where it may change between the test and the use', () => {
  it.each([
    [
      'a getter',
      'fn get w(self: Box) -> Int?: self.v\nfn f(b: Box) -> Int:\n  if b.w != none: b.w + 1 else: 0',
    ],
    [
      'a trait’s required field, which a getter may meet',
      'trait HasV:\n  v: Int?\nfn f<S is HasV>(s: S) -> Int:\n  if s.v != none: s.v + 1 else: 0',
    ],
    ['a reference parameter', 'fn f(b: &Box) -> Int:\n  if b.v != none: b.v + 1 else: 0'],
    ['an index', 'fn f(xs: Array<Int?>) -> Int:\n  if xs[0] != none: xs[0] + 1 else: 0'],
    [
      'a call',
      'fn mk() -> Box: Box{v: 1}\nfn f() -> Int:\n  if mk().v != none: mk().v + 1 else: 0',
    ],
    [
      'a handle',
      'shared struct H { v: Int? }\nfn f(h: H) -> Int:\n  if h->v != none: h->v + 1 else: 0',
    ],
    [
      'an ista constant',
      'ista const k: Box = Box{v: 5}\nista fn f() -> Int:\n  if k.v != none: k.v + 1 else: 0',
    ],
    [
      'an extern constant',
      'extern const e: (Int?, Int)\nfn f() -> Int:\n  if e.0 != none: e.0 + 1 else: 0',
    ],
  ])('%s', (_, declarations) => {
    expect(codes(`${box}\n${declarations}`)).toContain(operatorTypes);
  });

  it('reads a required field a getter meets as the getter gives it', async () => {
    const declarations = [
      'trait HasV:\n  v: Int?',
      'struct Stored:\n  v: Int?',
      'struct Calc:\n  seed: Int',
      'fn get v(self: Calc) -> Int?:\n  none',
      'fn useV<S is HasV>(s: S) -> Int:\n  if s.v != none: (s.v ?? 0) + 1 else: 0',
    ].join('\n');
    expect(await gives('`${useV(Stored{v: 1})} ${useV(Calc{seed: 1})}`', declarations)).toBe('2 0');
  });
});
