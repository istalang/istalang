/**
 * What a function's code reads of its type parameters (§8.1): one read nowhere is passed on, built
 * into tuples, functions and declared types laid out alike for every type, or given to a callee
 * reading it nowhere; one told apart by a union, a constraint, a test, or a callee or native that
 * reads it reports each read, where it is.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkedAfterStd } from '../../../compile.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ParameterReading } from '../../surface/parameter-reads.ts';

/** `name`, which `main` declares among `lines`, and what its code reads of each type parameter. */
function readsOf(
  name: string,
  ...lines: string[]
): {
  readonly declaration: FunctionDeclaration;
  readonly reads: ReadonlyMap<string, ParameterReading>;
} {
  const program = stdProgramOf({ 'main.ista': lines.join('\n') });
  const checker = checkedAfterStd(program);
  const [declaration] = checker.topLevelFunctions(idOf('main.ista'), name);
  if (declaration === undefined) {
    throw new Error(`main.ista declares no '${name}'.`);
  }
  const reads = [...checker.parameterReadsOf(declaration)];
  return {
    declaration,
    reads: new Map(reads.map(([parameter, each]) => [parameter.name.text, each])),
  };
}

/** Whether `name` reads its type parameter `parameter` nowhere, and the kinds it reads it as. */
function readingOf(
  parameter: string,
  name: string,
  ...lines: string[]
): { readonly opaque: boolean | undefined; readonly kinds: readonly string[] } {
  const reading = readsOf(name, ...lines).reads.get(parameter);
  return {
    opaque: reading?.opaque,
    kinds: [...new Set(reading?.reads.map(({ kind }) => kind))],
  };
}

const box = 'struct Box<T>:\n  value: T';
const perInstance = 'fn g<T>(x: T) -> T:\n  transient let n = 0\n  x';

describe('a type parameter read nowhere', () => {
  it.each([
    ['passed on', 'fn f<T>(x: T) -> T: x'],
    [
      'built into a tuple and a function type',
      'fn f<T>(x: T) -> (T, fn() -> T): (x, fn() -> T: x)',
    ],
    ['read from an array by a parametric native', 'fn f<T>(xs: Array<T>) -> T: xs[0]'],
    [
      'built into a declared type laid out alike for every type',
      `${box}\nfn f<T>(x: T) -> Box<T>: Box{value: x}`,
    ],
    ['given to itself', 'fn f<T>(x: T, n: Int) -> T:\n  if n == 0: x\n  else: f(x, n - 1)'],
    ['given to a callee reading it nowhere', 'fn g<T>(x: T) -> T: x\nfn f<T>(x: T) -> T: g(x)'],
    ['awaited', 'ista async fn f<T>(x: Future<T, Ista>) -> T: await x'],
    ['named by no part of its signature', 'fn f<T>(n: Int) -> Int: n'],
  ])('is opaque: %s', (_, declarations) => {
    expect(readingOf('T', 'f', declarations).opaque).toBe(true);
  });

  it('lists a callee given it, reading it nowhere, as an edge', () => {
    expect(readingOf('T', 'f', 'fn g<T>(x: T) -> T: x\nfn f<T>(x: T) -> T: g(x)')).toEqual({
      opaque: true,
      kinds: ['callee'],
    });
  });
});

describe('a type parameter read', () => {
  it.each([
    ['inside a union', 'fn f<T>(x: T) -> T?: x', 'layout'],
    ['constrained', 'fn f<T: Stringable>(x: T) -> String: x.toString()', 'bound'],
    [
      'through a requirement call',
      'fn f<T: Stringable>(x: T) -> String: x.toString()',
      'requirement',
    ],
    ['tested', 'fn f<T>(x: Int | T) -> Bool: x is Int', 'member'],
    [
      'inside a declared type a union lays out',
      'struct Maybe<T>:\n  value: T?\nfn f<T>(x: Maybe<T>) -> Maybe<T>: x',
      'layout',
    ],
    ['by a callee', `${perInstance}\nfn f<T>(x: T) -> T: g(x)`, 'callee'],
    ['by an extern a host implements', 'extern fn f<T>(x: T) -> T', 'native'],
    [
      'beside a transient, one per instance',
      'fn f<T>(x: T) -> T:\n  transient let n = 0\n  n += 1\n  x',
      'perInstance',
    ],
  ])('reports it: %s', (_, declarations, kind) => {
    const { opaque, kinds } = readingOf('T', 'f', declarations);
    expect([opaque, kinds.includes(kind)]).toEqual([false, true]);
  });

  it('lists a callee given it beside what its own code reads', () => {
    expect(readingOf('T', 'f', `${perInstance}\nfn f<T>(x: T) -> T?: g(x)`).kinds).toEqual(
      expect.arrayContaining(['layout', 'callee']),
    );
  });

  it('is read where it is read: a union in the result, a bound at its binder', () => {
    const { declaration, reads } = readsOf('f', 'fn f<T: Stringable>(x: T) -> T?: x');
    const read = reads.get('T')?.reads ?? [];
    expect(read.find(({ kind }) => kind === 'layout')?.at).toBe(declaration.returnType);
    expect(read.find(({ kind }) => kind === 'bound')?.at).toBe(
      typeParametersOf(declaration.typeParameters)[0],
    );
  });

  it('names the callee and the type argument reading it', () => {
    const { reads } = readsOf(
      'f',
      'fn g<A, B>(a: A, b: B) -> B:\n  transient let n = 0\n  b',
      'fn f<T>(x: T) -> T: g(0, x)',
    );
    const callee = reads.get('T')?.reads.find((read) => read.kind === 'callee');
    expect(callee?.kind === 'callee' ? [callee.callee.name.text, callee.position] : []).toEqual([
      'g',
      1,
    ]);
  });

  it('leaves another parameter opaque', () => {
    const { reads } = readsOf('f', 'fn f<A, B>(a: A, b: B) -> (A, B?): (a, b)');
    expect([reads.get('A')?.opaque, reads.get('B')?.opaque]).toEqual([true, false]);
  });
});

describe('a function a test mocks', () => {
  it('has every parameter read per instance: a mock replaces one entry', () => {
    const tests = [
      "import Suite, Test, test, mock from '/std/testing'",
      "import keep from '/pkg/main.ista'",
      '@Suite{"keep"}',
      'fn suite() -> Array<Test>: [',
      '  test("mocked", fn(): {',
      '    const mockKeep = mock(keep<Int>, fn(x: Int) -> Int: x)',
      '  })',
      ']',
    ].join('\n');
    const program = stdProgramOf({
      'keep.test.ista': tests,
      'main.ista': 'fn keep<T>(x: T) -> T: x',
    });
    const checker = checkedAfterStd(program);
    expect(checker.diagnosticsOf(idOf('keep.test.ista'))).toEqual([]);
    const [keep] = checker.topLevelFunctions(idOf('main.ista'), 'keep');
    const readings = keep === undefined ? [] : [...checker.parameterReadsOf(keep).values()];
    expect(readings.map(({ reads, opaque }) => [reads.map(({ kind }) => kind), opaque])).toEqual([
      [['perInstance'], false],
    ]);
  });
});
