/**
 * Proposal 25B, Rule 4 (§6.1, §6.4): a parameter's words, `mut` and `esc`, through checking and
 * running. A `mut` parameter is the callee's own to change, and its changes never reach the caller;
 * captured, it is a cell. A plain one stays read-only. A lambda takes its words from the function
 * type it is expected as, or writes them; a function doing less with its argument fits where one
 * doing more is expected; a pack forwards its items' words. `clone` changes no meaning. Whether a
 * body keeps to its words is checked in rules/words/; these bodies need no word they write, which
 * the warnings of a word never needed would say, so `reported` here leaves those out.
 */

import { describe, expect, it } from 'vitest';
import { hoverCodeAt, runMain } from '../../test/written-types.test-kit.ts';
import { reportedNothing, reportedOnce } from '../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported as reportedWithWarnings } from './checker/check.test-kit.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';

const unneededWords = new Set([
  checkerDiagnostics.escNeverKept.code,
  checkerDiagnostics.mutNeverChanged.code,
]);

/** What checking `text` reports, but that a word it writes is never needed. */
function reported(text: string) {
  const { codes, spanTexts } = reportedWithWarnings(text);
  const kept = codes.map((code) => !unneededWords.has(code));
  return {
    codes: codes.filter((_, index) => kept[index]),
    spanTexts: spanTexts.filter((_, index) => kept[index]),
  };
}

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
    'fn countedFrom(base: Array<Int>, mut ns: Array<Int> = base) -> Int:',
    '  fn add(by: Int): ns.push(by)',
    '  add(2)',
    '  ns.length()',
    'fn counted(mut ns: Array<Int>) -> Int:',
    '  fn add(by: Int): ns.push(by)',
    '  add(2)',
    '  add(3)',
    '  ns.length()',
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
        'const base = [1]\n  return counted(base) * 100 + countedFrom(base) * 10 + base.length()',
        declarations,
      ),
    ).toBe(321);
  });

  it('checks clean, while a plain one changed is still an error', () => {
    expect(reported(program(...declarations))).toEqual(reportedNothing);
    expect(reported('fn f(xs: Array<Int>): xs.push(1)')).toEqual(
      reportedOnce(checkerDiagnostics.constantChanged.code, 'xs'),
    );
  });
});

describe('drop on a parameter (§16)', () => {
  const lock = [
    'shared struct Lock { held: Bool }',
    'fn dispose(self: Lock): self->held = false',
    'struct Guard { lock: Lock }',
  ];

  it('releases a mut or esc one, which holds its value', () => {
    expect(
      reported(program(...lock, 'fn f(mut a: Guard, esc b: Guard):', '  drop a', '  drop b')),
    ).toEqual(reportedNothing);
  });

  it("refuses a plain one, whose value its caller's call holds", () => {
    expect(reported(program(...lock, 'fn f(a: Guard): drop a'))).toEqual(
      reportedOnce(checkerDiagnostics.notDroppable.code, 'a'),
    );
  });
});

describe('a lambda', () => {
  const fold = [
    'fn fold(xs: Array<Int>, mut acc: Array<Int>, f: fn(mut Array<Int>, Int) -> Array<Int>) -> Array<Int>:',
    '  for x in xs:',
    '    acc = f(acc, x)',
    '  acc',
  ];

  it('takes its words from the expected type, or writes them', async () => {
    const body = [
      'const inherited = fold([1, 2, 3], [], fn(acc, x): { acc.push(x); acc }).length()',
      'const written = fold([1, 2], [], fn(mut acc: Array<Int>, x: Int) -> Array<Int>: { acc.push(x); acc }).length()',
      'return inherited * 100 + written',
    ].join('\n  ');
    expect(await runMain('Int', body, fold)).toBe(302);
  });

  it('expected as a plain fn(T) changes its parameter only by writing mut', () => {
    const apply = 'fn apply(f: fn(Array<Int>) -> Int) -> Int: f([1])';
    expect(
      reported(program(apply, 'fn main(): _ = apply(fn(xs): { xs.push(1); xs.length() })')),
    ).toEqual(reportedOnce(checkerDiagnostics.constantChanged.code, 'xs'));
    const written = 'fn(mut xs: Array<Int>) -> Int: { xs.push(1); xs.length() }';
    expect(reported(program(apply, `fn main(): _ = apply(${written})`))).toEqual(
      reportedOnce(checkerDiagnostics.typeMismatch.code, written),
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
    'fn logged<...A, R, M: Persistence, S: Captures>(esc f: Fn<A, R, M, S>) -> Fn<A, R, M, S>:',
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
