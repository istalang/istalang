/**
 * A body after `:` that opens an indented block inside brackets (spec §2.1) formats as it reads: the
 * block stays an indented block under its item, and the output re-parses to the same tree and is a
 * fixpoint (formatter.md, Acceptance).
 */

import { describe, expect, it } from 'vitest';
import { lines, roundTripOf } from './format.test-kit.ts';
import { formatText } from './format.ts';

const status = lines('enum Status { Waiting, Done }', 'struct P { a: Int, b: Int }', '');

describe('indented bodies inside brackets (§2.1)', () => {
  it.each([
    [
      'a match as an array item',
      lines(
        'fn badges(status: Status) -> Array<String>: [',
        '  "Leave"',
        '  match status:',
        '    case Waiting: "waiting"',
        '    case Done: "done"',
        '  "after"',
        ']',
      ),
    ],
    [
      'a match as a struct literal field',
      lines(
        'fn f(n: Int) -> P: P{',
        '  a: match n:',
        '    case 1: 10',
        '    case _: 20',
        '  b: 2',
        '}',
      ),
    ],
    [
      'a match whose case body is a block',
      lines(
        'fn f(s: Status) -> Array<String>: [',
        '  match s:',
        '    case Waiting:',
        '      const w = "wait"',
        '      w + "ing"',
        '    case _: "done"',
        ']',
      ),
    ],
    [
      'an if branch of two statements',
      lines(
        'fn f(n: Int) -> Array<String>: [',
        '  "Leave"',
        '  if n > 1:',
        '    const s = "big"',
        '    s + "!"',
        '  else:',
        '    "small"',
        ']',
      ),
    ],
  ])('round-trips %s', (_name, body) => {
    const text = status + body;
    const { actual, expected, formatted } = roundTripOf(text);
    expect(actual).toEqual(expected);
    expect(formatText(formatted)).toBe(formatted);
  });

  it('keeps a long operator run in a case body of a match in brackets round-tripping', () => {
    const long = 'a'.repeat(30);
    const text =
      status +
      lines(
        'fn f(n: Int) -> Array<String>: [',
        '  match n:',
        '    case 1:',
        `      const ${long} = "${long}" + "${long}" + "${long}" + "${long}" + "${long}"`,
        `      ${long}`,
        `    case _: "${long}" + "${long}" + "${long}" + "${long}" + "${long}" + "${long}"`,
        ']',
      );
    const { actual, expected, formatted } = roundTripOf(text);
    expect(actual).toEqual(expected);
    expect(formatText(formatted)).toBe(formatted);
  });

  it("keeps a long guard of a match's case in brackets on its line, which a block holds", () => {
    const long = 'a'.repeat(30);
    const text =
      status +
      lines(
        `fn f(n: Int, ${long}: Int) -> Array<String>: [`,
        '  match n:',
        `    case 1 if ${long} + ${long} + ${long} + ${long} + ${long} > ${long}: "big"`,
        '    case _: "small"',
        ']',
      );
    const { actual, expected, formatted } = roundTripOf(text);
    expect(actual).toEqual(expected);
    expect(formatText(formatted)).toBe(formatted);
  });

  it("keeps a select's cases in brackets round-tripping", () => {
    const text = lines(
      'ista async fn f(a: Slot<Int>, b: Slot<Int>) -> Array<Int>: [',
      '  await select:',
      '    case a.read() as v: v',
      '    case b.read() as v: v * 10',
      '  1',
      ']',
    );
    const { actual, expected, formatted } = roundTripOf(text);
    expect(actual).toEqual(expected);
    expect(formatText(formatted)).toBe(formatted);
  });
});
