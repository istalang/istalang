/**
 * What statements teach what follows them (proposal 19, Rule 2): an exit, a loop, a `match`, a
 * `select`, and a filter. A `let` and the nested functions that capture it are in `let-narrowing.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import {
  codes,
  decidedCondition,
  gives,
  operatorTypes,
  typeMismatch,
} from './narrowing.test-kit.ts';

describe('what follows an exit reads what the exit ruled out', () => {
  it.each([
    ['a return', 'fn f(x: Int?) -> Int:\n  if x is None: return 0\n  x * 2', 'f(4) + f(none)', 8],
    [
      'a disjunctive return',
      'fn f(a: Int?, b: Int?) -> Int:\n  if a is None or b is None: return 0\n  a + b',
      'f(1, 2) + f(none, 2) + f(1, none)',
      3,
    ],
    [
      'an exit before the last statement written',
      'fn f(x: Int?) -> Int:\n  if x == none:\n    return 0\n    const never = 1\n  x',
      'f(3) + f(none)',
      3,
    ],
    ['a panic', 'fn f(x: Int?) -> Int:\n  if x == none: panic("none")\n  x', 'f(3)', 3],
    [
      'a call that never returns',
      'fn stop() -> Never:\n  panic("stop")\nfn f(x: Int?) -> Int:\n  if x == none: stop()\n  x',
      'f(3)',
      3,
    ],
    [
      'an else that exits',
      'fn f(x: Int?) -> Int:\n  if x is None:\n    const n = 0\n    return n\n  else:\n    const s = 1\n  x',
      'f(3)',
      3,
    ],
    [
      'an else-if chain whose other branches exit',
      'fn f(x: Int | String | Bool) -> Int:\n  if x is String: return 1\n  elif x is Bool: return 2\n  x',
      'f(5) + f("s") + f(true)',
      8,
    ],
  ])('%s', async (_, declarations, body, result) => {
    expect(await gives(`\`\${${body}}\``, declarations)).toBe(String(result));
  });

  it('keeps the incoming facts in code after an exit', () => {
    expect(codes('fn f(x: Int?) -> Int:\n  if x == none: return 0\n  return x\n  x + 1')).toEqual(
      [],
    );
  });

  it('joins only branches that complete', () => {
    expect(
      codes(
        'fn f(x: Int?, c: Bool) -> Int:\n  if c:\n    const n = 0\n  elif x == none:\n    return 0\n  x + 1',
      ),
    ).toEqual([operatorTypes]);
  });

  it('a nested function returning exits only itself', () => {
    expect(
      codes(
        'fn f(x: Int?) -> Int:\n  fn g() -> Int:\n    if x == none: return 0\n    x\n  x + g()',
      ),
    ).toEqual([operatorTypes]);
  });
});

describe('loops', () => {
  it.each([
    [
      'a while true left by a break that narrows',
      'fn f(xs: Array<Int?>) -> Int:\n  const x = xs[1]\n  while true:\n    if x != none: break\n  x',
      'f([none, 4])',
      4,
    ],
    [
      'a labelled break to an outer loop',
      'fn f(x: Int?) -> Int:\n  outer: while true:\n    while true:\n      if x == none: return 0\n      break outer\n  x',
      'f(6) + f(none)',
      6,
    ],
  ])('%s', async (_, declarations, body, result) => {
    expect(await gives(`\`\${${body}}\``, declarations)).toBe(String(result));
  });

  it.each([
    ['a while true no break leaves is Never', 'fn f() -> Int:\n  while true:\n    return 1', []],
    [
      'one its own break leaves completes',
      'fn f(c: Bool) -> Int:\n  while true:\n    if c: break\n    return 1',
      [typeMismatch],
    ],
    [
      'one an outer label breaks out of completes',
      'fn f(c: Bool) -> Int:\n  outer: while true:\n    while true:\n      if c: break outer\n      return 1',
      [typeMismatch],
    ],
    [
      'one whose only break never runs is Never',
      'fn f() -> Int:\n  while true:\n    return 1\n    break',
      [],
    ],
    [
      'one whose only break a decided test rules out is Never',
      'fn f() -> Int:\n  const x = 1\n  while true:\n    if x == none: break\n    return 1',
      [decidedCondition],
    ],
    [
      'a while whose condition may fail completes',
      'fn f(c: Bool) -> Int:\n  while c:\n    return 1',
      [typeMismatch],
    ],
  ])('%s', (_, source, expected) => {
    expect(codes(source)).toEqual(expected);
  });

  it('a while true no break leaves runs as checked', async () => {
    const declarations =
      'fn f(n: Int) -> Int:\n  let i = 0\n  while true:\n    i += 1\n    if i > n: return i';
    expect(await gives('`${f(3)}`', declarations)).toBe('4');
  });

  it('a break does not teach that the guard failed', () => {
    expect(
      codes('fn f(x: Int?, c: Bool) -> Int:\n  while x == none:\n    if c: break\n  x + 1'),
    ).toEqual([operatorTypes]);
  });

  it('the guard failing teaches what follows', () => {
    expect(codes('fn f(x: Int?) -> Int:\n  while x == none:\n    return 0\n  x + 1')).toEqual([]);
  });

  it.each([
    [
      'a for loop assigning the let forgets it at each turn',
      'fn f(xs: Array<Int>) -> Int:\n  let x: Int? = none\n  x = 1\n  for v in xs:\n    const y = x + 1\n    x = none\n  0',
      [operatorTypes],
    ],
    [
      'a while loop assigning the let forgets it at each turn',
      'fn f(c: Bool) -> Int:\n  let x: Int? = none\n  x = 1\n  while c:\n    const y = x + 1\n    x = none\n  0',
      [operatorTypes],
    ],
    [
      'a loop not assigning the let keeps what is known',
      'fn f(xs: Array<Int>) -> Int:\n  let x: Int? = none\n  x = 1\n  for v in xs:\n    const y = x + 1\n  x + 1',
      [],
    ],
    [
      'after a loop that assigned the let, it is forgotten',
      'fn f(xs: Array<Int>) -> Int:\n  let x: Int? = none\n  x = 1\n  for v in xs:\n    x = none\n  x + 1',
      [operatorTypes],
    ],
    [
      'a loop sees an assignment made before it, until its own',
      'fn f(xs: Array<Int?>) -> Int:\n  let x: Int? = none\n  for v in xs:\n    x = v\n    if x != none: return x + 1\n  0',
      [],
    ],
  ])('%s', (_, source, expected) => {
    expect(codes(source)).toEqual(expected);
  });

  it("a while's condition forgets what its body changes", () => {
    const ok = 'fn ok(x: Int) -> Bool:\n  true\n';
    const loop = (body: string) =>
      `${ok}fn f() -> Int:\n  let x: Int? = none\n  x = 1\n  while ok(x):\n    ${body}\n  0`;
    expect(codes(loop('const y = x'))).toEqual([]);
    expect(codes(loop('x = none'))).toEqual([typeMismatch]);
  });

  it("a while's guard failing teaches what follows, whatever the body assigned", () => {
    expect(
      codes('fn f() -> Int:\n  let x: Int? = none\n  while x == none:\n    x = 1\n  x + 1'),
    ).toEqual([]);
  });

  it.each([
    [
      'a labelled continue leaves the inner loop for the outer',
      'fn f(x: Int?) -> Int:\n  outer: for a in [1, 2]:\n    for b in [1, 2]:\n      if x == none: continue outer\n      const z = x + 1\n  0',
      [],
    ],
    [
      'a labelled continue teaches nothing after the inner loop, which may not run',
      'fn f(x: Int?) -> Int:\n  outer: for a in [1, 2]:\n    for b in [1, 2]:\n      if x == none: continue outer\n    const z = x + 1\n  0',
      [operatorTypes],
    ],
    [
      'a labelled break teaches what holds after the outer loop',
      'fn f(x: Int?) -> Int:\n  outer: while true:\n    while true:\n      if x != none: break outer\n  x + 1',
      [],
    ],
    [
      'a break of the inner loop does not exit the outer',
      'fn f(x: Int?, c: Bool) -> Int:\n  while c:\n    while true:\n      if x != none: break\n  x + 1',
      [operatorTypes],
    ],
    [
      'a break from a match case in a while true',
      'fn f(x: Int?) -> Int:\n  while true:\n    match x:\n      case None: const z = 1\n      case _: break\n  x + 1',
      [],
    ],
    [
      'a break teaches only what holds at it, not a failed guard',
      'fn f(x: Int?, c: Bool) -> Int:\n  while true:\n    if c: break\n  x + 1',
      [operatorTypes],
    ],
    [
      'a while true left by breaks with different assignments joins them',
      'fn f(c: Bool) -> Int:\n  let x: Int? = none\n  while true:\n    if c:\n      x = 1\n      break\n    x = none\n    break\n  x + 1',
      [operatorTypes],
    ],
    [
      'code after a while true nothing leaves reads the incoming facts',
      'fn f(x: Int?) -> Int:\n  while true:\n    if x == none: return 0\n    return x\n  x + 1',
      [operatorTypes],
    ],
    [
      'a panic in a loop teaches the code after it',
      'fn f(x: Int?) -> Int:\n  for a in [1]:\n    if x == none: panic("x")\n    const y = x + 1\n  0',
      [],
    ],
  ])('%s', (_, source, expected) => {
    expect(codes(source)).toEqual(expected);
  });
});

describe('match and filters', () => {
  it('a case reads its subject as its pattern took it', async () => {
    expect(
      await gives(
        '`${f(4)}${f(none)}`',
        'fn f(x: Int?) -> Int:\n  match x:\n    case None: 0\n    case _: x + 1',
      ),
    ).toBe('50');
  });

  it('a case guard reads its pattern, and the body its guard', async () => {
    expect(
      await gives(
        '`${f(4, none)}${f(4, 2)}`',
        'fn f(x: Int?, y: Int?) -> Int:\n  match x:\n    case Int if y != none: x + y\n    case _: 0',
      ),
    ).toBe('06');
  });

  it('what follows a match joins its cases', () => {
    expect(
      codes(
        'fn f(x: Int?) -> Int:\n  match x:\n    case None: return 0\n    case _: const n = 0\n  x + 1',
      ),
    ).toEqual([]);
  });

  it("a comprehension's element reads its filter holding", async () => {
    expect(await gives('`${[for x in [1, none, 3] if x != none: x + 1].length()}`')).toBe('2');
  });
});

describe('select', () => {
  /** A module racing two inboxes in `ista async fn f() -> Int`, whose body is `body`. */
  const racing = (...body: readonly string[]) =>
    [
      "import Inbox from '/std/inbox'",
      'ista const a = Inbox.create<Int>()',
      'ista const b = Inbox.create<Int>()',
      'ista async fn f() -> Int:',
      ...body.map((line) => `  ${line}`),
    ].join('\n');

  it('a case returning leaves what the other cases assign to the loop', () => {
    expect(
      codes(
        racing(
          'let got: Int? = none',
          'while got == none:',
          '  await select:',
          '    case a.receive() as x:',
          '      got = x',
          '    case b.receive() as y:',
          '      return y',
          'got',
        ),
      ),
    ).toEqual([]);
  });

  it("a case body reads none of what a sibling case's body assigned", () => {
    expect(
      codes(
        racing(
          'let got: Int? = none',
          'await select:',
          '  case a.receive() as x:',
          '    got = x',
          '    0',
          '  case b.receive() as y:',
          '    got + y',
        ),
      ),
    ).toEqual([operatorTypes]);
  });

  it('what follows a select joins its cases', () => {
    expect(
      codes(
        racing(
          'let got: Int? = none',
          'await select:',
          '  case a.receive() as x:',
          '    got = x',
          '  case b.receive() as y:',
          '    const n = y',
          'got + 1',
        ),
      ),
    ).toEqual([operatorTypes]);
  });
});
