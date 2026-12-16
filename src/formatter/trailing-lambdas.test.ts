/**
 * Trailing lambdas (§6.5) as printed (expressions/trailing-lambdas.ts): each form as written, a
 * block on one line where it fits and its statements on lines of their own where it doesn't, and a
 * call's empty `()` left out before one where its head reads the same without them.
 */

import { describe, expect, it } from 'vitest';
import { lines } from './format.test-kit.ts';
import { formatText } from './format.ts';

/** `body` as the statements of a function `f`, before one more, so the body keeps its lines. */
const inF = (...body: readonly string[]) =>
  lines('fn f():', ...body.map((line) => `  ${line}`), '  done()');

describe('a trailing lambda', () => {
  it.each([
    'retry { save(order) }',
    'retry(5) { save(order) }',
    'retry save(order)',
    'retry(times: 5) save(order)',
    'hold onExit cleanup()',
    'hold onExit { release(item) }',
    '_ = xs.map { it * 2 }.filter { it > 0 }',
    '_ = xs.reduce(0) fn(acc, x): acc + x',
    '_ = g { a } { b }',
    'retry { a(); b() }',
    'if xs.some { it > 0 }: go()',
    '_ = Panel{title: "x"} { save(order) }',
    '_ = Box{n: 1} save(order)',
    '_ = Folder{n: 1} fn n: n * 2',
  ])('prints %s as written', (line) => {
    expect(formatText(inF(line))).toBe(inF(line));
  });

  it.each([
    ['retry() { save(order) }', 'retry { save(order) }'],
    ['_ = Box{n: 1}() { a }', '_ = Box{n: 1} { a }'],
    ['_ = arr[0]() { a }', '_ = arr[0] { a }'],
    ['_ = (g { a })() { b }', '_ = (g { a }) { b }'],
    ['_ = pair.0() { a }', '_ = pair.0 { a }'],
    ['_ = opt!() { a }', '_ = opt! { a }'],
  ])('leaves out the empty `()` of %s before a block', (written, printed) => {
    expect(formatText(inF(written))).toBe(inF(printed));
    expect(formatText(inF(printed))).toBe(inF(printed));
  });

  it.each(['_ = f()() { a }', '_ = f?.() { a }', '_ = Box() { a }'])(
    'keeps the `()` of %s, which reads otherwise without it',
    (line) => {
      expect(formatText(inF(line))).toBe(inF(line));
    },
  );

  it('breaks a block too long for its line, one statement per line', () => {
    const [first, second] = [`save(${'o'.repeat(45)})`, `ship(${'o'.repeat(45)})`];
    expect(formatText(inF(`retry { ${first}; ${second} }`))).toBe(
      inF('retry {', `  ${first}`, `  ${second}`, '}'),
    );
  });

  it('formats once and for all', () => {
    const text = inF('retry {', '  save(order)', '  ship(order)', '}');
    const once = formatText(text);
    expect(formatText(once ?? '')).toBe(once);
  });
});
