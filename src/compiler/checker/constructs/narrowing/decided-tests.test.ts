/**
 * A test narrowing decides (proposal 19, Rule 4): warned of as any decided test (5421), suggesting
 * `else:` in place of the last `elif` of a chain with no `else` where that drops no call and no
 * name; a value-typed chain whose `elif` is decided runs its branch; and a case narrowing leaves no
 * value for (5422) apart from one the cases before took (5401), over names and parts alike; a
 * test decided by what narrowing proved of its parts is warned of too.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { decidedWordingsOf } from '../../check.test-kit.ts';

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
  it('is worded as always false', () => {
    expect(wordings('  if b.v == none: return\n  if b is Item{v is None}: pr("x")')).toEqual([
      'alwaysFalse',
    ]);
  });
});
