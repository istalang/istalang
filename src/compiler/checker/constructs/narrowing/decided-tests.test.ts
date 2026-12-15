/**
 * A test narrowing decides (proposal 19, Rule 4): warned of as any decided test (5421), suggesting
 * `else:` in place of the last `elif` of a chain with no `else` where that drops no call and no
 * name; a value-typed chain whose `elif` is decided runs its branch; and a case narrowing leaves no
 * value for (5422) apart from one the cases before took (5401), over names and parts alike; a
 * test decided by what narrowing proved of its parts is warned of too.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { decidedWordingsOf, reported } from '../../check.test-kit.ts';
import {
  decidedCondition,
  gives,
  heldNoValue,
  typeMismatch,
  unreachableCase,
} from './narrowing.test-kit.ts';

const declarations = [
  'type Status = "draft" | "sent"',
  'struct Item:\n  v: Int?\n  s: Status',
  'fn pr(t: String):\n  return',
  'fn nn() -> None:\n  none',
  '',
].join('\n');

/** How each 5421 `body` reports is worded, in `show`, whose names `s`, `n`, `b`, `t`, `c` it tests. */
const wordings = (body: string) => {
  const text = `${declarations}fn show(s: Status, n: Int?, b: Item, t: (Status, Int), c: Bool):\n${body}\n`;
  const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': text }), 'main.ista');
  return decidedWordingsOf(diagnostics).filter((wording) => wording !== undefined);
};

describe('the else: a decided last elif suggests', () => {
  it.each([
    ['an is', '  if s is "draft": pr("D")\n  elif s is "sent": pr("S")'],
    ['an is not', '  if s is "draft": pr("D")\n  elif s is not "draft": pr("S")'],
    ['an ==', '  if n != none: pr("D")\n  elif n == none: pr("S")'],
    ['a !=', '  if n == none: pr("D")\n  elif n != none: pr("S")'],
    ['an == against a literal', '  if s == "draft": pr("D")\n  elif s == "sent": pr("S")'],
    ['a field', '  if b.s is "draft": pr("D")\n  elif b.s is "sent": pr("S")'],
    ['a parenthesized test', '  if b.s is "draft": pr("D")\n  elif (b.s is "sent"): pr("S")'],
    ['a tuple item', '  if t.0 is "draft": pr("D")\n  elif t.0 is "sent": pr("S")'],
    ['a field compared with none', '  if b.v == none: pr("D")\n  elif b.v != none: pr("S")'],
    [
      'the third test of a chain',
      '  if b.s is "draft" and c: pr("a")\n  elif b.s is "sent": pr("b")\n  elif b.s is "draft": pr("c")',
    ],
  ])('is given for %s', (_, body) => {
    expect(wordings(body)).toEqual(['elseInstead']);
  });

  it.each([
    ['the first test', '  if s is "draft" or s is "sent": pr("D")'],
    [
      'an elif before another',
      '  if s is "draft": pr("D")\n  elif s is "sent": pr("S")\n  elif c: pr("x")',
    ],
    [
      'an elif before an else',
      '  if s is "draft": pr("D")\n  elif s is "sent": pr("S")\n  else: pr("x")',
    ],
    ['a part of the condition', '  if s is "draft": pr("D")\n  elif s is "sent" and c: pr("S")'],
    ['a test binding a name', '  if s is "draft": pr("D")\n  elif s is "sent" as u: pr(u)'],
    ['a call among its operands', '  if c: pr("a")\n  elif nn() == none: pr("b")'],
    ['a call tested by is', '  if c: pr("a")\n  elif nn() is None: pr("b")'],
  ])('is not given for %s', (_, body) => {
    expect(wordings(body)).toEqual(['alwaysTrue']);
  });
});

describe('a test what narrowing proved of its parts decides', () => {
  it('is warned of, its branch ruled out', () => {
    const bag = 'struct Bag { cache: Int?, value: Int }';
    const f = `fn f(b: Bag) -> Int:\n  if b.cache == none: return 0\n  if b is Bag{cache is None}:\n    return "oops"\n  2`;
    expect(reported(`${bag}\n${f}`).codes).toEqual([decidedCondition]);
  });

  it('is worded as always false', () => {
    expect(wordings('  if b.v == none: return\n  if b is Item{v is None}: pr("x")')).toEqual([
      'alwaysFalse',
    ]);
  });
});

describe('a test of a parameter bounded by traits alone', () => {
  // A union meets a trait through a function of its own (§8.2): `Optional.default` and
  // `Optional.fromJson` make `T?` `Default` and `Decodable`, so such a `T` may be a `String?`
  // holding `none`.
  const bounded = [
    ['Default', 'fn isNone<T: Default>(x: T) -> Bool: x is None'],
    [
      'Decodable',
      "import * as json from '/std/json'\nfn isNone<T: json.Decodable>(x: T) -> Bool: x is None",
    ],
  ] as const;

  it.each(bounded)('decides nothing of a T: %s that an optional may be', (_, isNone) => {
    expect(reported(isNone).codes).toEqual([]);
  });

  it.each(bounded)(
    'runs a T: %s as its instantiation at an optional makes it',
    async (_, isNone) => {
      const body = 'const v: String? = none\nif isNone<String?>(v): 1 else: 0';
      expect(await mainGives('Int', body, isNone)).toBe(1);
    },
  );
});

describe('a condition holding a literal', () => {
  it.each([
    ['an and', 'fn f(c: Bool) -> Int:\n  if c and false:\n    return "oops"\n  2'],
    ['a not', 'fn f() -> Int:\n  if not true:\n    return "oops"\n  2'],
  ])('decides nothing, its branch checked, through %s', (_, f) => {
    expect(reported(f).codes).toEqual([typeMismatch]);
  });
});

describe('a value-typed if/elif/else whose elif narrowing decides', () => {
  const item = 'type Status = "draft" | "sent"\nstruct Item:\n  v: Int | String\n  s: Status';

  it.each([
    [
      'a field',
      'const r = if b.s is "draft": 1 elif b.s is "sent": 2 else: "three"\nif r is Int: r else: 0',
    ],
    [
      'a tuple item',
      'const r = if t.0 is "draft": 1 elif t.0 is "sent": 2 else: "three"\nif r is Int: r else: 0',
    ],
  ])('runs the deciding branch, %s', async (_, expression) => {
    const f = `${item}\nfn f(b: Item, t: (Status, Int)) -> Int:\n  ${expression.split('\n').join('\n  ')}`;
    const call = (s: string) => `f(Item{v: 1, s: "${s}"}, ("${s}", 0))`;
    expect(await gives(`\`\${${call('draft')}} \${${call('sent')}}\``, f)).toBe('1 2');
  });

  it('gives each part’s own branch, in a loop and as an operand', async () => {
    const f = `${item}\nfn f(b: Item) -> Int:\n  let acc = 0\n  for i in 0..3:\n    acc += if b.s is "draft": i elif b.s is "sent": 10 else: 100\n  acc`;
    expect(await gives('`${f(Item{v: 1, s: "sent"})} ${f(Item{v: 1, s: "draft"})}`', f)).toBe(
      '30 3',
    );
  });

  it('chooses the arm of a union a part’s test leaves', async () => {
    const f = `${item}\nfn f(b: Item) -> String:\n  if b.v is Int: \`i\${b.v + 1}\` elif b.v is String: \`s\${b.v}\` else: "never"`;
    expect(await gives('`${f(Item{v: 1, s: "sent"})} ${f(Item{v: "x", s: "sent"})}`', f)).toBe(
      'i2 sx',
    );
  });
});

describe('a case no value reaches', () => {
  it.each([
    [
      'a name',
      'fn f(n: Int?):\n  if n == none: return\n  match n:\n    case None: pr("n")\n    case _: pr("v")',
    ],
    [
      'a field',
      'fn f(b: Item):\n  if b.s is "draft": return\n  match b.s:\n    case "draft": pr("x")\n    case "sent": pr("y")',
    ],
    [
      'a tuple item',
      'fn f(t: (Int?, Int)):\n  if t.0 == none: return\n  match t.0:\n    case None: pr("n")\n    case _: pr("v")',
    ],
  ])('is reported for what narrowing left of %s (5422)', (_, f) => {
    expect(reported(`${declarations}${f}`).codes).toEqual([heldNoValue]);
  });

  it('is reported as the cases before took it otherwise (5401)', () => {
    const f =
      'fn f(b: Item):\n  if b.s is "draft": return\n  match b.s:\n    case "sent": pr("y")\n    case _: pr("z")';
    expect(reported(`${declarations}${f}`).codes).toEqual([unreachableCase]);
  });
});
