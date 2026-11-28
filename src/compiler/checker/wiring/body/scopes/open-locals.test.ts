/**
 * A local's type arguments its declaration didn't fix are decided by its uses (proposal 21, Rule 3):
 * what flows in bounds them from below, a place they are read into from above, and a receiver takes
 * them as they are; one nothing bounds is `Never` where its type stays in its function, error 5300 at
 * its literal where it flows out, and uses no one type allows are an error at the later one, naming
 * the earlier. A choice made now on one (an operator, a member, an overload, a test) settles what
 * it waits on first (Rule 2): one nothing decides yet asks for the type to be written.
 * `push(&xs, 1)` and `xs.push(1)` are one call (§6.2), and so bound alike. That no fact holds one
 * once a body has settled them is settled-records.test.ts'.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { checkedAfterStd, diagnosedAt } from '../../../../compile.test-kit.ts';
import { relatedReported, reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { inF } from './open-locals.test-kit.ts';

const { emptyCollection, localUses, noMember } = checkerDiagnostics;

/** The messages reported for `text` as module `main.ista`. */
function messagesOf(text: string): readonly string[] {
  const program = stdProgramOf({ 'main.ista': text });
  checkedAfterStd(program);
  return diagnosedAt(program, 'main.ista').diagnostics.map(({ message }) => message);
}

describe("a local's open type arguments", () => {
  it.each([
    [
      'pushed values join',
      'fn f() -> Array<Int?>:\n  let xs = []\n  xs.push(1)\n  xs.push(none)\n  xs',
    ],
    ['none bound is Never', 'fn f() -> Int:\n  const xs = []\n  xs.length()'],
    [
      'an upper bound takes what no join does',
      'fn takes(a: Array<Int | String>) -> Int: a.length()\nfn f() -> Int:\n  let xs = []\n  xs.push(1)\n  xs.push("a")\n  takes(xs)',
    ],
    [
      "a holder's mark is the least its uses allow",
      "import holder from '/std/lifetimes'\nista fn work() -> Int: 1\nista fn f():\n  const hold = holder()\n  hold work()",
    ],
  ])('are decided by their uses: %s', (_case, text) => {
    expect(reported(text).codes).toEqual([]);
  });

  it.each([
    ['into an inferred result', 'fn f():\n  const xs = []\n  xs', '[]'],
    ['as an inferred result', 'fn f(): []', '[]'],
    ["as a parameter's default", 'fn f(xs = [:]): xs.size()', '[:]'],
  ])('are error 5300 at the literal flowing out with no bound: %s', (_case, text, literal) => {
    expect(reported(text)).toEqual({ codes: [emptyCollection.code], spanTexts: [literal] });
  });

  it('report uses no one type allows at the later use', () => {
    const text = 'fn f():\n  let xs = []\n  const found = xs.includes("a")\n  xs.push(1)';
    expect(reported(text)).toEqual({ codes: [localUses.code], spanTexts: ['xs.push(1)'] });
  });
});

describe('a choice made now on an open local (Rule 2)', () => {
  it.each([
    ['an operator on an element', inF(['let xs = []', 'xs.push(1)', 'xs[0] + 1'])],
    [
      'an operator on an iterated item',
      inF(['let xs = []', 'xs.push(1)', 'let total = 0', 'for x in xs:', '  total += x', 'total']),
    ],
    [
      "a method of an element's type",
      inF(['let xs = []', 'xs.push(-1)', 'xs[0].abs()'], "import abs from '/std/math'\n"),
    ],
    [
      'a field of an element',
      inF(['let xs = []', 'xs.push(Box { v: 1 })', 'xs[0].v'], 'struct Box { v: Int }\n'),
    ],
    [
      'a method of the local whose receiver is concrete',
      inF(['let xs = []', 'xs.push("a")', 'xs.join(",").length()']),
    ],
    [
      "a method requiring a trait of the local's argument",
      inF(['let xs = []', 'xs.push(2)', 'xs.push(1)', 'xs.sort()', 'xs[0]']),
    ],
    [
      'a conversion requiring a trait of an element',
      inF(['let xs = []', 'xs.push(1)', 'String(xs[0]).length()']),
    ],
    [
      "a generic call requiring a trait of an element's type",
      inF(
        ['let xs = []', 'xs.push(1)', 'show(xs[0]).length()'],
        'fn show<T is Stringable>(x: T) -> String: String(x)\n',
      ),
    ],
    ['`??` on an element', inF(['let xs = []', 'xs.push(1)', 'xs.push(none)', 'xs[0] ?? 0'])],
    [
      'a `match` on an element',
      inF(['let xs = []', 'xs.push(1)', 'match xs[0]:', '  case 1: 10', '  case n: n']),
    ],
    ['`==` on an element', inF(['let xs = []', 'xs.push(1)', 'if xs[0] == 1:', '  return 1', '0'])],
    [
      'an element declared apart',
      inF(['let xs = []', 'xs.push((1, "a"))', 'const (n, s) = xs[0]', 'n + s.length()']),
    ],
    [
      'an iterated item declared apart',
      inF([
        'let xs = []',
        'xs.push((1, "a"))',
        'let total = 0',
        'for (n, s) in xs:',
        '  total += n',
        'total',
      ]),
    ],
    [
      'an element assigned apart',
      inF(['let xs = []', 'xs.push((1, "a"))', 'let n = 0', 'let s = ""', '(n, s) = xs[0]', 'n']),
    ],
  ])('settles what it waits on first: %s', (_case, text) => {
    expect(reported(text).codes).toEqual([]);
  });

  it.each([
    ['`??`', inF(['const xs = []', 'const n = xs[0] ?? 0', 'n'])],
    ['a `match`', inF(['const xs = []', 'match xs[0]:', '  case 1: 10', '  case _: 0'])],
    ['`==`', inF(['const xs = []', 'if xs[0] == 1:', '  return 1', '0'])],
    ['a member the local has none of', inF(['const xs = []', 'const s = xs.nope()', '0'])],
  ])(
    'asks for the type, once, where %s chooses on it and nothing decides it yet',
    (_case, text) => {
      expect(reported(text)).toEqual({ codes: [emptyCollection.code], spanTexts: ['[]'] });
    },
  );

  it('asks for the type, once, where an overload chooses on it and nothing decides it yet', () => {
    const over = 'fn over(a: Array<Int>) -> Int: 1\nfn over(a: Array<String>) -> Int: 2\n';
    const text = inF(['const xs = []', 'over(xs)'], over);
    expect(reported(text)).toEqual({ codes: [emptyCollection.code], spanTexts: ['[]'] });
  });

  it.each([
    ['an array', inF(['let xs = []', 'xs.push(1)', 'const s = xs.nope()', '0']), 'Array<Int>'],
    ['a map', inF(['let m = [:]', 'm["a"] = 1', 'const s = m.nope()', '0']), 'Map<String, Int>'],
  ])(
    'names %s by what its uses so far settle it to, where it has no such member',
    (_case, text, settled) => {
      expect(messagesOf(text)).toEqual([
        expect.stringContaining(`${settled} has no field or method 'nope'`),
      ]);
    },
  );

  it('fixes the local where a member found by what its uses so far settle it to is chosen', () => {
    // `join` takes only an `Array<String>`: a later `none` widening it would break the choice made.
    const text = inF([
      'let xs = []',
      'xs.push("a")',
      'const s = xs.join(",")',
      'xs.push(none)',
      '0',
    ]);
    expect(reported(text)).toEqual({ codes: [localUses.code], spanTexts: ['xs.push(none)'] });
    expect(relatedReported(text)).toEqual([['xs.join(",")']]);
  });

  it('names a choice made now as one where it settled what a later use disagrees with', () => {
    const text = inF(['let xs = []', 'xs.push(1)', 'const n = xs[0] + 1', 'xs.push(none)', 'n']);
    expect(messagesOf(text)).toEqual([
      expect.stringContaining('where a choice made now settled it as Int'),
    ]);
  });

  it('keeps what looking up a member settled, naming it where a later use disagrees', () => {
    const text = inF(['let xs = []', 'xs.push(1)', 'const s = xs.nope()', 'xs.push(none)', '0']);
    expect(reported(text)).toEqual({
      codes: [noMember.code, localUses.code],
      spanTexts: ['nope', 'xs.push(none)'],
    });
    expect(relatedReported(text)).toEqual([[], ['xs.nope()']]);
  });

  it('asks for the type where a test chooses on it and nothing decides it yet', () => {
    const text = inF(['const xs = []', 'if xs[0] is Int:', '  return 1', '0']);
    expect(reported(text)).toEqual({ codes: [emptyCollection.code], spanTexts: ['[]'] });
  });

  it('reports uses no one type allows at the later use, as the body settling would', () => {
    const uses = ['let xs = []', 'xs.push(Box { v: none })', 'xs.push(Box { v: 2 })'];
    const box = 'struct Box<T> { v: T }\n';
    const chosen = inF([...uses, 'xs[0].v ?? 0'], box);
    const settled = inF([...uses, 'xs.length()'], box);
    expect(reported(chosen)).toEqual(reported(settled));
    expect(reported(chosen).codes).toEqual([localUses.code]);
  });

  it('judges a test on it as settled by the uses so far, as if it were written', () => {
    const tested = ['xs.push(1)', 'if xs[0] is String:', '  return 1', '0'];
    const open = inF(['let xs = []', ...tested]);
    const written = inF(['let xs: Array<Int> = []', ...tested]);
    expect(reported(open).codes).toEqual(reported(written).codes);
  });
});

describe("an open local's uses, as written", () => {
  it('bound alike written as a function or as a method (§6.2)', () => {
    const asMethod = inF(['let xs = []', 'const found = xs.includes("a")', 'xs.push(1)', '0']);
    const asFunction = inF(['let xs = []', 'const found = includes(xs, "a")', 'xs.push(1)', '0']);
    const expected = { codes: [localUses.code], spanTexts: ['xs.push(1)'] };
    expect(reported(asMethod)).toEqual(expected);
    expect(reported(asFunction)).toEqual(expected);
  });

  it("leave a call's type arguments no argument decides to them, as a literal's", () => {
    const make = 'fn make<T>() -> Array<T>: []\n';
    expect(reported(inF(['let xs = make()', 'xs.push(1)', 'xs.length()'], make)).codes).toEqual([]);
  });

  it("settle a constrained call's other type arguments by later uses", () => {
    const tag = 'fn tag<T is Stringable, U>(x: T, ys: Array<U>) -> Int: 1\n';
    const text = inF(['let xs = []', 'tag(1, xs)', 'xs.push("a")', 'xs.length()'], tag);
    expect(reported(text).codes).toEqual([]);
  });

  it('relate one open local assigned to another', () => {
    const text = inF(['let xs = []', 'xs.push(1)', 'let zs = []', 'zs = xs', 'zs.length()']);
    expect(reported(text).codes).toEqual([]);
  });

  it.each([
    ['an array element', 'fn f() -> Array<Int>:\n  let xs = []\n  xs[0] = 1\n  xs'],
    ['a map entry', 'fn f() -> Map<String, Int>:\n  let m = [:]\n  m["a"] = 1\n  m'],
    [
      'an array element twice',
      'fn f() -> Array<Int?>:\n  let xs = []\n  xs[0] = 1\n  xs[0] = none\n  xs',
    ],
    [
      'two map entries',
      'fn f() -> Map<String, Int?>:\n  let m = [:]\n  m["a"] = 1\n  m["b"] = none\n  m',
    ],
  ])('bound from below by a value written into %s', (_case, text) => {
    expect(reported(text).codes).toEqual([]);
  });

  it.each([
    ['two elements written', inF(['let xs = []', 'xs[0] = 1', 'xs[1] = "a"', 'xs.length()'])],
    ['a push, then an element written', inF(['let xs = []', 'xs.push(1)', 'xs[1] = "a"', '0'])],
    ['two entries written', inF(['let m = [:]', 'm["a"] = 1', 'm["b"] = "x"', 'm.size()'])],
    [
      'an entry set by a call, then one written',
      inF(['let m = [:]', 'm.op_setIndex("a", 1)', 'm["b"] = "x"', 'm.size()']),
    ],
  ])(
    'report values no one type allows at the later write, naming the earlier: %s',
    (_case, text) => {
      expect(reported(text).codes).toEqual([localUses.code]);
    },
  );

  it.each([
    [
      'an upper bound refusing what the earlier gave',
      ['let xs = []', 'xs.push("a")', 'const m: Int? = xs[0]', '0'],
      ['xs[0]', 'xs.push("a")'],
    ],
    [
      'a choice made now fixing it',
      ['let xs = []', 'xs.push(1)', 'const n = xs[0] + 1', 'xs.push(none)', 'n'],
      ['xs.push(none)', 'xs[0] + 1'],
    ],
    [
      'a call taking it as no type the earlier allows',
      ['let xs = []', 'xs.push(1)', 'strings(xs)'],
      ['strings(xs)', 'xs.push(1)'],
    ],
    [
      'two places it is read into that no one type fits, nothing flowing in',
      ['const xs = []', 'ti(xs[0])', 'ts(xs[0])', '0'],
      ['ts(xs[0])', 'ti(xs[0])'],
    ],
    [
      'two places read into that settling takes no one type of, before a value flowing in',
      ['let xs = []', 'const a: Int? = xs[0]', 'const b: String? = xs[0]', 'xs.push(1)', '0'],
      ['xs[0]', 'xs[0]'],
    ],
    [
      'two places read into that settling takes no one type of, nothing flowing in',
      ['const xs = []', 'const a: Int? = xs[0]', 'const b: String? = xs[0]', 'xs.length()'],
      ['xs[0]', 'xs[0]'],
    ],
    [
      'a constrained type argument a call chose now',
      ['let xs = []', 'xs.push(1)', 'st(xs[0])', 'xs.push(none)', '0'],
      ['xs.push(none)', 'st(xs[0])'],
    ],
    [
      'the use leaving no one type, of three',
      ['let xs = []', 'xs.push(1)', 'xs.push("a")', 'xs.push(2)', '0'],
      ['xs.push("a")', 'xs.push(1)'],
    ],
    [
      'the use leaving no one type, before one joining the first',
      ['let xs = []', 'xs.push(1)', 'xs.push("a")', 'xs.push(none)', '0'],
      ['xs.push("a")', 'xs.push(1)'],
    ],
    [
      'the use leaving no one type, naming the earlier it disagrees with',
      ['let xs = []', 'xs.push(none)', 'xs.push(1)', 'const m: Int? = xs[0]', 'xs.push("a")', '0'],
      ['xs.push("a")', 'xs.push(1)'],
    ],
    [
      'a value refused by an upper bound read before it',
      ['let xs = []', 'const m: Int? = xs[0]', 'xs.push("a")', '0'],
      ['xs.push("a")', 'xs[0]'],
    ],
  ])('report a use the earlier ones refuse at it, naming the earlier: %s', (_case, body, uses) => {
    const prelude = [
      'fn strings(a: Array<String>) -> Int: 1',
      'fn st<T is Stringable>(y: T) -> Int: 1',
      'fn ti(x: Int) -> Int: 1',
      'fn ts(x: String) -> Int: 1',
      '',
    ].join('\n');
    const text = inF(body, prelude);
    const [later, earlier] = uses;
    expect(reported(text)).toEqual({ codes: [localUses.code], spanTexts: [later] });
    expect(relatedReported(text)).toEqual([[earlier]]);
  });

  it.each([
    ['a push, then a wider array taking it', ['let xs = []', 'xs.push(1)', 'opt(xs)']],
    [
      'a push, then a wider place reading it',
      ['let xs = []', 'xs.push(1)', 'const m: Int? = xs[0]', 'm ?? 0'],
    ],
    [
      'a wider place read first, then pushes within it',
      ['let xs = []', 'const m: Int? = xs[0]', 'xs.push(1)', 'xs.push(none)', 'm ?? 0'],
    ],
  ])('accept later uses one type allows with the earlier: %s', (_case, body) => {
    expect(reported(inF(body, 'fn opt(a: Array<Int?>) -> Int: 1\n')).codes).toEqual([]);
  });

  it('report entries written under keys no one type allows at the later write', () => {
    const text = inF(['let m = [:]', 'm["a"] = 1', 'm[2] = 1', 'm.size()']);
    expect(reported(text)).toEqual({ codes: [localUses.code], spanTexts: ['m[2]'] });
  });
});
