/**
 * Acceptance 1–3 on inputs the corpus lacks: a comment right after an opening bracket, alone in
 * empty brackets or an empty block, between an annotation and its item, after a keyword or an
 * operator inside brackets, and a module of nothing but comments. Each must format once and for
 * all, keeping its tree and its comments.
 */

import { describe, expect, it } from 'vitest';
import { liveMain, runtimeImport } from '../../../test/main-runs.test-kit.ts';
import { parseText } from '../../compiler/parser/parse.test-kit.ts';
import { roundTripOf } from '../format.test-kit.ts';
import { formatText } from '../format.ts';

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
  `${runtimeImport}\n${liveMain('Int')}\nista async fn _main(\n  # c\n) -> Int: 1\n`,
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
  'fn f<T: (# c\n  A & B)>(x: T): x\n',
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

describe('a comment among the fields of an indented struct type', () => {
  it.each([
    [
      'before the first field',
      'struct A:\n  data:\n    # lead\n    a: Int\n    b: Int\n',
      'struct A:\n  data: {\n    # lead\n    a: Int\n    b: Int\n  }\n',
    ],
    [
      'between fields',
      'struct A:\n  data:\n    a: Int\n    # mid\n    b: Int\n',
      'struct A:\n  data: {\n    a: Int\n    # mid\n    b: Int\n  }\n',
    ],
    [
      'after the last field',
      'struct A:\n  data:\n    a: Int\n    # last\n  b: Int\n',
      'struct A:\n  data: {\n    a: Int\n    # last\n  }\n  b: Int\n',
    ],
    [
      'before the first field of an indented type nested in another',
      'struct A:\n  data:\n    a:\n      # inner\n      x: Int\n    b: Int\n',
      'struct A:\n  data: {\n    a: {\n      # inner\n      x: Int\n    }\n    b: Int\n  }\n',
    ],
  ])('%s stays there, inside the braces it prints with', (_, input, expected) => {
    expect(formatText(input)).toBe(expected);
  });
});

describe('a comment in angle brackets broken over lines', () => {
  it.each([
    [
      'before a type argument',
      'type A = Array<\n  # c\n  { a: Int }\n>\n',
      'type A = Array<\n  # c\n  { a: Int }\n>\n',
    ],
    [
      'before a nested type argument of a condition',
      'fn f<T: Box<\n  # c\n  struct { x: Int }\n>>(t: T) -> Int: 0\n',
      'fn f<T: Box<\n  # c\n  struct { x: Int }\n>>(t: T) -> Int:\n  0\n',
    ],
    [
      'deeper than the type argument it precedes',
      'fn g(x: Array<\n      # c\n  Int\n>) -> Int: 0\n',
      'fn g(\n  x: Array<\n    # c\n    Int\n  >\n) -> Int:\n  0\n',
    ],
    [
      'between type arguments',
      'type M = Map<String,\n  # c\n  Int>\n',
      'type M = Map<\n  String\n  # c\n  Int\n>\n',
    ],
    [
      'before a type parameter',
      'struct Box<\n  # c\n  T\n>:\n  value: T\n',
      'struct Box<\n  # c\n  T\n>:\n  value: T\n',
    ],
    [
      'at the end of the opening line, which it waits for the end of',
      'const x = f< # c\n  Int>(1)\n',
      'const x = f<Int>(1) # c\n',
    ],
    [
      'inside braces they hold, which break alone',
      'type A = Array<{\n  # c\n  a: Int\n}>\n',
      'type A = Array<{\n  # c\n  a: Int\n}>\n',
    ],
  ])('%s stays inside them', (_, input, expected) => {
    expect(formatText(input)).toBe(expected);
    const { actual, expected: kept } = roundTripOf(input);
    expect(actual).toEqual(kept);
  });
});
