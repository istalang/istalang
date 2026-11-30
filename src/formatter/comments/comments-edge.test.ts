/**
 * Acceptance 1–3 on inputs the corpus lacks: a comment right after an opening bracket, alone in
 * empty brackets or an empty block, between an annotation and its item, after a keyword or an
 * operator inside brackets, and a module of nothing but comments. Each must format once and for
 * all, keeping its tree and its comments.
 */

import { describe, expect, it } from 'vitest';
import { parseText } from '../../compiler/parser/parse.test-kit.ts';
import { roundTripOf } from '../format.test-kit.ts';

const inputs = [
  'fn f(): g(# c\n)\n',
  'fn f(): g(\n  # c\n)\n',
  'fn f(): {\n  # c\n}\n',
  'const x = [\n  # c\n]\n',
  'fn f(): foo( # c\n  a, b)\n',
  'struct S { # c\n  a: Int }\n',
  'enum E { # c\n  A, B }\n',
  'fn f(): g( # c\n  1, fn(): {\n    a\n    b\n  })\n',
  '# only\n\n# comments\n',
  '@Suite{"s"}\n# comment\nfn f(): 1\n',
  'fn f():\n  @Waypoint{"w"}\n  # comment\n  const x = 1\n  x\n',
  "import * as runtime from '/std/runtime'\nlive async fn main() -> Int: await runtime.run(runtime.id()) _main()\nista async fn _main(\n  # c\n) -> Int: 1\n",
  'fn f(x: Int\n  # c\n) -> Int: x\n',
  'const a = [await # c\n  f(x)]\n',
  'const a = [not await\n  # c\n  x]\n',
  'const a = [... # c\n  xs]\n',
  'fn double(x:\n  # c\n  int) -> Int: x\n',
  'type F = (ista async fn(Int) ->\n  # c\n  int)\n',
  'const a = [for x in xs:\n  # c\n  x]\n',
  'type K = keyof(# c\n  S)\n',
  'type A = any(# c\n  X & Y)\n',
  'type A = any(X & # c\n  Y)\n',
  'fn f<T is (# c\n  A & B)>(x: T): x\n',
];

describe('a comment where the corpus has none', () => {
  it.each(inputs)('%j formats once and for all, keeping tree and comment', (input) => {
    expect(parseText(input).diagnostics).toEqual([]);
    const { actual, expected } = roundTripOf(input);
    expect(actual).toEqual(expected);
  });
});

const unusualPlaces = [
  'fn f(a: # c\n  int): a\n',
  'fn f(a # c\n  : Int): a\n',
  'const s = struct {a: # c\n  1, # d\n  b: 2}\n',
];

describe('a comment in an unusual place', () => {
  it.each(unusualPlaces)('%j keeps its comments apart and formats once and for all', (input) => {
    expect(parseText(input).diagnostics).toEqual([]);
    const { actual, expected } = roundTripOf(input);
    expect(actual).toEqual(expected);
  });
});
