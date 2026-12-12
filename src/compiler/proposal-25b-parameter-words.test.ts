/**
 * Proposal 25B, Rule 4 (§6.1, §6.4): a parameter's words, `mut` and `esc`, through checking and
 * running. A `mut` parameter is the callee's own to change, and its changes never reach the caller;
 * captured, it is a cell. A plain one stays read-only. A lambda takes its words from the function
 * type it is expected as, or writes them; a function doing less with its argument fits where one
 * doing more is expected; a pack forwards its items' words. `clone` changes no meaning. Whether a
 * body keeps to its words is checked later (plan § P3c).
 */

import { describe, expect, it } from 'vitest';
import { hoverCodeAt, runMain } from '../../test/written-types.test-kit.ts';
import { reportedNothing, reportedOnce } from '../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported } from './checker/check.test-kit.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';

const program = (...lines: readonly string[]) => lines.join('\n');

describe('a mut parameter', () => {
  const declarations = [
    'struct Point { x: Int, y: Int }',
    'fn grown(mut xs: Array<Int>) -> Int:',
    '  xs.push(9)',
    '  xs.length()',
    'fn moved(mut p: Point, by: Int) -> Int:',
    '  p.x += by',
    '  p = Point{x: p.x * 10, y: p.y}',
    '  p.x',
    'fn summed(mut Point{x, y}) -> Int:',
    '  x += 10',
    '  x + y',
    'fn countedFrom(base: Int, mut n: Int = base) -> Int:',
    '  fn add(by: Int): n += by',
    '  add(2)',
    '  n',
    'fn counted(mut n: Int) -> Int:',
    '  fn add(by: Int): n += by',
    '  add(2)',
    '  add(3)',
    '  n',
  ];

  it('is changed by its body alone, the caller seeing none of it', async () => {
    const body = [
      'const xs = [1, 2]',
      'const p = Point{x: 1, y: 2}',
      'return `${grown(xs)} ${xs.length()} ${moved(p, 2)} ${p.x} ${summed(p)} ${p.x}`',
    ].join('\n  ');
    expect(await runMain('String', body, declarations)).toBe('3 2 30 1 13 1');
  });

  it('lives in a cell a closure capturing it changes', async () => {
    expect(
      await runMain(
        'Int',
        'return counted(1) * 100 + countedFrom(3) * 10 + countedFrom(0, 5)',
        declarations,
      ),
    ).toBe(657);
  });

  it('checks clean, while a plain one changed is still an error', () => {
    expect(reported(program(...declarations))).toEqual(reportedNothing);
    expect(reported('fn f(xs: Array<Int>): xs.push(1)')).toEqual(
      reportedOnce(checkerDiagnostics.constantChanged.code, 'xs'),
    );
  });
});

describe('drop on a parameter (§16)', () => {
  const lock = ['shared struct Lock { held: Bool }', 'fn dispose(self: Lock): self->held = false'];

  it('releases a mut or esc one, which holds its value', () => {
    expect(
      reported(program(...lock, 'fn f(mut a: Lock, esc b: Lock):', '  drop a', '  drop b')),
    ).toEqual(reportedNothing);
  });

  it("refuses a plain one, whose value its caller's call holds", () => {
    expect(reported(program(...lock, 'fn f(a: Lock): drop a'))).toEqual(
      reportedOnce(checkerDiagnostics.notDroppable.code, 'a'),
    );
  });
});

describe('a lambda', () => {
  const fold = [
    'fn fold(xs: Array<Int>, mut acc: Int, f: fn(mut Int, Int) -> Int) -> Int:',
    '  for x in xs:',
    '    acc = f(acc, x)',
    '  acc',
  ];

  it('takes its words from the expected type, or writes them', async () => {
    const body = [
      'const inherited = fold([1, 2, 3], 0, fn(acc, x): { acc += x; acc })',
      'const written = fold([1, 2, 3], 0, fn(mut acc: Int, x: Int) -> Int: { acc += x; acc })',
      'return inherited * 100 + written',
    ].join('\n  ');
    expect(await runMain('Int', body, fold)).toBe(606);
  });

  it('expected as a plain fn(T) changes its parameter only by writing mut', () => {
    const apply = 'fn apply(f: fn(Int) -> Int) -> Int: f(1)';
    expect(reported(program(apply, 'fn main(): _ = apply(fn(n): { n += 1; n })'))).toEqual(
      reportedOnce(checkerDiagnostics.constReassigned.code, 'n'),
    );
    expect(
      reported(program(apply, 'fn main(): _ = apply(fn(mut n: Int) -> Int: { n += 1; n })')),
    ).toEqual(
      reportedOnce(checkerDiagnostics.typeMismatch.code, 'fn(mut n: Int) -> Int: { n += 1; n }'),
    );
  });
});

describe('function values', () => {
  const functions = [
    'fn reads(xs: Array<Int>): ()',
    'fn keeps(esc xs: Array<Int>): ()',
    'fn changes(mut xs: Array<Int>): ()',
  ];

  it('fit where one doing at least as much is expected', () => {
    expect(
      reported(
        program(
          ...functions,
          'fn main():',
          '  const a: fn(esc Array<Int>) = reads',
          '  const b: fn(mut esc Array<Int>) = keeps',
          '  const c: fn(mut Array<Int>) = changes',
          '  _ = (a, b, c)',
        ),
      ),
    ).toEqual(reportedNothing);
  });

  it('fit nowhere one doing less is expected', () => {
    expect(
      reported(program(...functions, 'fn main():', '  const a: fn(Array<Int>) = keeps', '  _ = a')),
    ).toEqual(reportedOnce(checkerDiagnostics.typeMismatch.code, 'keeps'));
    expect(
      reported(
        program(...functions, 'fn main():', '  const a: fn(esc Array<Int>) = changes', '  _ = a'),
      ),
    ).toEqual(reportedOnce(checkerDiagnostics.typeMismatch.code, 'changes'));
  });

  it('show their words on hover', () => {
    expect(hoverCodeAt(...functions, 'fn main(): _ = ke‸eps')).toContain(
      'fn keeps(esc xs: Array<Int>) -> Unit',
    );
  });
});

describe('a pack (§8.1)', () => {
  const logged = [
    'fn logged<...A, R, M: Persistence, S: Captures>(f: Fn<A, R, M, S>) -> Fn<A, R, M, S>:',
    '  fn(...args: A) -> R: f(...args)',
    'fn keeps(esc xs: Array<Int>, n: Int) -> Int: n',
  ];

  it("forwards its items' words", () => {
    expect(
      reported(
        program(
          ...logged,
          'fn main():',
          '  const wrapped: fn(esc Array<Int>, Int) -> Int = logged(keeps)',
          '  _ = wrapped',
        ),
      ),
    ).toEqual(reportedNothing);
    expect(
      reported(
        program(
          ...logged,
          'fn main():',
          '  const wrapped: fn(Array<Int>, Int) -> Int = logged(keeps)',
          '  _ = wrapped',
        ),
      ),
    ).toEqual(reportedOnce(checkerDiagnostics.typeMismatch.code, 'logged(keeps)'));
  });
});

describe('a witness (§8.2) and an overload (§6.3)', () => {
  it('witnesses by a function doing no more than its requirement', () => {
    const trait = ['trait Stores:', '  fn store(self: Self, esc xs: Array<Int>)', 'struct Box {}'];
    expect(
      reported(
        program(
          ...trait,
          'fn store(self: Box, xs: Array<Int>): ()',
          'fn main(): _ = (Box as any(Stores))',
        ),
      ),
    ).toEqual(reportedNothing);
    expect(
      reported(
        program(
          'trait Reads:',
          '  fn read(self: Self, xs: Array<Int>)',
          'struct Box {}',
          'fn read(self: Box, mut xs: Array<Int>): ()',
          'fn main(): _ = (Box as any(Reads))',
        ),
      ),
    ).not.toEqual(reportedNothing);
  });

  it('is told apart by no word', () => {
    expect(
      reported(program('fn f(xs: Array<Int>): ()', 'fn f(esc xs: Array<Int>): ()')).codes,
    ).toEqual([checkerDiagnostics.overloadClash.code]);
  });
});

describe('a rest parameter or a pack (§6.1)', () => {
  it('takes no word, being no parameter a caller passes a value to', () => {
    for (const text of [
      'fn f(mut ...xs: Array<Int>): ()',
      'fn f(esc ...xs: Array<Int>): ()',
      'fn f<...A>(mut esc ...args: A): ()',
    ]) {
      expect(reported(text).codes, text).not.toEqual([]);
    }
  });
});

describe('clone', () => {
  it('gives its argument, sharing it', async () => {
    const body = [
      'let xs = [1, 2]',
      'let ys = clone(xs)',
      'ys.push(3)',
      'return xs.length() * 10 + ys.length()',
    ];
    expect(await runMain('Int', body.join('\n  '))).toBe(23);
  });
});
