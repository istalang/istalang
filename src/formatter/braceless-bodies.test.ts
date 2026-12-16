/**
 * A body after a header's `:` holding one braced block (layout/bodies.ts) keeps its braces only on
 * the header's line, `{ a; b }`; broken, it drops them and its items become the body. A trailing
 * lambda's or a value's braces stay: neither takes an indented body (§6.4, §10.1).
 */

import { describe, expect, it } from 'vitest';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatText } from './format.ts';

const long = 'a'.repeat(40);
const declarations = [`const ${long}1 = 1`, `const ${long}2 = 2`, `${long}1 + ${long}2`];
const oneLine = `{ ${declarations.join('; ')} }`;
const indentedBy = (depth: number) => declarations.map((line) => `${' '.repeat(depth)}${line}`);

describe('a braced body', () => {
  it.each([
    [
      'a match case',
      lines('fn f(n: Int) -> Int:', '  match n:', `    case 1: ${oneLine}`, '    case _: 0'),
      lines('fn f(n: Int) -> Int:', '  match n:', '    case 1:', ...indentedBy(6), '    case _: 0'),
    ],
    [
      'an if branch',
      lines('fn f(n: Int) -> Int:', `  if n > 1: ${oneLine}`, '  else: 0'),
      lines('fn f(n: Int) -> Int:', '  if n > 1:', ...indentedBy(4), '  else: 0'),
    ],
    [
      'an else branch',
      lines('fn f(n: Int) -> Int:', '  if n > 1: 0', `  else: ${oneLine}`),
      lines('fn f(n: Int) -> Int:', '  if n > 1: 0', '  else:', ...indentedBy(4)),
    ],
    [
      'a function body',
      lines(`fn f(n: Int) -> Int: ${oneLine}`),
      lines('fn f(n: Int) -> Int:', ...indentedBy(2)),
    ],
    [
      'a function body written broken in braces',
      lines('fn f(n: Int) -> Int: {', '  const a = 1', '  a', '}'),
      lines('fn f(n: Int) -> Int: { const a = 1; a }'),
    ],
    [
      'a braced block of one item',
      lines(
        'fn f(n: Int) -> Int:',
        '  match n:',
        '    case 1: {',
        '      n',
        '    }',
        '    case _: 0',
      ),
      lines('fn f(n: Int) -> Int:', '  match n:', '    case 1: n', '    case _: 0'),
    ],
    [
      'a braced block opening a body of its own',
      lines('fn f(n: Int) -> Int: {', '  match n:', '    case 1: 1', '    case _: 0', '}'),
      lines('fn f(n: Int) -> Int:', '  match n:', '    case 1: 1', '    case _: 0'),
    ],
    [
      'a braced block holding an array alone',
      lines('fn f() -> Array<Int>: {', '  [1, 2]', '}'),
      lines('fn f() -> Array<Int>: [1, 2]'),
    ],
  ])('drops its braces where they break: %s', (_name, written, formatted) => {
    expect(formatText(written)).toBe(formatted);
  });

  it.each([
    [
      'fitting on its line',
      lines(
        'fn f(n: Int) -> Int:',
        '  match n:',
        '    case 1: { const a = 1; a }',
        '    case _: 0',
      ),
    ],
    ['holding only a comment', lines('fn f(): {', '  # c', '}')],
    [
      'with a comment after its closing brace',
      lines('fn f(n: Int) -> Int: {', ...indentedBy(2), '} # c'),
    ],
    [
      'with comments before and after its closing brace',
      lines(
        'fn f(n: Int) -> Int:',
        '  if n > 0: {',
        ...indentedBy(4),
        '    # last',
        '  } # c',
        '  else: 0',
      ),
    ],
    [
      'with a comment after its closing brace, its last item a match',
      lines(
        'fn f(n: Int) -> Int:',
        '  if n > 0: {',
        `    const ${long} = 1`,
        `    match ${long}:`,
        '      case 1: 1',
        '      case _: 2',
        '  } # c',
        '  else: 0',
      ),
    ],
    ['of a trailing lambda', lines('fn f():', '  g {', ...indentedBy(4), '  }')],
    ['of a value', lines('fn f() -> Int:', '  const x = {', ...indentedBy(4), '  }', '  x')],
  ])('keeps its braces %s', (_name, text) => {
    expect(formatText(text)).toBe(text);
  });

  it('keeps a comment after its opening brace on the header line', () => {
    expect(formatText(lines('fn f(n: Int) -> Int: { # c', '  const a = 1', '  a', '}'))).toBe(
      lines('fn f(n: Int) -> Int: # c', '  const a = 1', '  a'),
    );
  });

  it.each([
    lines('fn f(n: Int) -> Int:', '  match n:', `    case 1: ${oneLine}`, '    case _: 0'),
    lines('fn f(n: Int) -> Int: { # c', '  const a = 1', '  a', '}'),
    lines('fn f(n: Int) -> Int: {', ...indentedBy(2), '} # c'),
    lines(
      'fn f(n: Int) -> Int:',
      '  if n > 0: {',
      ...indentedBy(4),
      '    # last',
      '  } # c',
      '  else: 0',
    ),
    lines(
      'fn f(n: Int) -> Int: {',
      '  match n:',
      '    case 1: {',
      '      n',
      '    }',
      '    case _: 0',
      '}',
    ),
  ])('round-trips and formats again unchanged: %s', (text) => {
    const { actual, expected, formatted } = roundTripOf(text);
    expect(actual).toEqual(expected);
    expect(formatText(formatted)).toBe(formatted);
  });
});
