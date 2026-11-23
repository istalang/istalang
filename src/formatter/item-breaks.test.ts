/**
 * Formatting lists (proposal 5 §4, §6, notes 8, 10 and 11): a list on
 * one line separates items with ', ', while a list broken across lines puts one item per line with
 * no ',' at line ends; a 1-element tuple keeps its trailing ',' so it never becomes parenthesized;
 * statements keep ';'; and every formatted output reparses to the same tree and is a fixpoint.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { lines, roundTripOf, unexplainedLongLines } from './format.test-kit.ts';
import { formatText, formatTextWithin } from './format.ts';

describe('lists on one line vs broken across lines (§4, §6)', () => {
  it('prints short field, constraint and mapped struct types on one line with ", "', () => {
    const text = lines(
      'type Item = { sku: String, qty: Int }',
      'type Mapped<S is struct { title: String, [_] is Sendable }> = { id: String, [F in keyof(S)]: S[F] }',
      'fn run(msg: String): { log(msg); save(msg) }',
    );
    expect(formatText(text)).toBe(text);
    const { actual, expected } = roundTripOf(text);
    expect(actual).toEqual(expected);
  });

  it('prints broken lists one item per line without trailing commas across all list kinds', () => {
    const longLists = lines(
      'const items = [',
      '  "first-long-element-in-the-array",',
      '  "second-long-element-in-the-array",',
      '  "third-long-element-in-the-array",',
      ']',
      'const mapping = [',
      '  "first-long-key": "first-long-value-in-the-map",',
      '  "second-long-key": "second-long-value-in-the-map",',
      '  "third-long-key": "third-long-value-in-the-map",',
      ']',
      'const literal = wrap(Response{',
      '  identifier: "response-identifier-string",',
      '  description: "response-description-string",',
      '  payload: "response-payload-string-value",',
      '})',
      'const result = computeSomethingLong(',
      '  "first-long-argument-to-call",',
      '  "second-long-argument-to-call",',
      '  namedOption: "third-long-argument-to-call",',
      ')',
    );
    const expectedFormatted = lines(
      'const items = [',
      '  "first-long-element-in-the-array"',
      '  "second-long-element-in-the-array"',
      '  "third-long-element-in-the-array"',
      ']',
      'const mapping = [',
      '  "first-long-key": "first-long-value-in-the-map"',
      '  "second-long-key": "second-long-value-in-the-map"',
      '  "third-long-key": "third-long-value-in-the-map"',
      ']',
      'const literal = wrap(',
      '  Response{',
      '    identifier: "response-identifier-string"',
      '    description: "response-description-string"',
      '    payload: "response-payload-string-value"',
      '  }',
      ')',
      'const result = computeSomethingLong(',
      '  "first-long-argument-to-call"',
      '  "second-long-argument-to-call"',
      '  namedOption: "third-long-argument-to-call"',
      ')',
    );
    expect(formatText(longLists)).toBe(expectedFormatted);
    const { actual, expected } = roundTripOf(longLists);
    expect(actual).toEqual(expected);
  });

  it('breaks long parameter lists, type arguments, tuple types, and patterns without commas', () => {
    const input = lines(
      'fn processOrder<',
      '  FirstTypeParameter is Sendable & Encodable,',
      '  SecondTypeParameter is Sendable & Decodable,',
      '>(',
      '  firstParameter: FirstTypeParameter,',
      '  secondParameter: SecondTypeParameter,',
      '  thirdParameter: Map<FirstTypeParameter, SecondTypeParameter>,',
      ') -> (',
      '  FirstTypeParameter,',
      '  SecondTypeParameter,',
      '  Map<FirstTypeParameter, SecondTypeParameter>,',
      '):',
      '  (firstParameter, secondParameter, thirdParameter)',
    );
    const { formatted, actual, expected } = roundTripOf(input);
    expect(actual).toEqual(expected);
    expect(formatted).not.toContain(',\n');
  });

  it('preserves a 1-element tuple when broken across lines so it never reparses as parenthesized', () => {
    const oneTuple = lines(
      'const singleTuple = (',
      '  "a-very-long-single-tuple-element-that-exceeds-the-line-width-when-combined-with-its-binding-name",',
      ')',
    );
    const { actual, expected } = roundTripOf(oneTuple);
    expect(actual).toEqual(expected);
  });
});

describe('property: formatting generated short and broken lists reparses to the same tree (§6, note 11)', () => {
  const itemArb = fc.constantFrom(
    '1',
    '"short"',
    '"a-much-longer-string-element-forcing-line-breaks-in-brackets"',
    'Pair{first: 1, second: 2}',
    'compute(alpha, beta, gamma)',
    'a + b * c',
    '-1',
    '(1, "two")',
    '..',
    'firstVeryLongVariableName___________________________..',
    '..=lastVeryLongVariableName__________________________',
    'a..b',
  );

  it('round-trips generated array, tuple, call and struct literal lists to the identical tree and fixpoint', () => {
    fc.assert(
      fc.property(
        fc.array(itemArb, { minLength: 1, maxLength: 6 }),
        fc.boolean(),
        (items, multiLine) => {
          const joiner = multiLine ? '\n  ' : ', ';
          const text = lines(
            `const arr = [${multiLine ? `\n  ${items.join(joiner)}\n` : items.join(joiner)}]`,
            `const call = invoke(${multiLine ? `\n  ${items.join(joiner)}\n` : items.join(joiner)})`,
          );
          const { actual, expected, reparsed } = roundTripOf(text);
          expect(actual).toEqual(expected);
          expect(unexplainedLongLines(reparsed)).toEqual([]);
        },
      ),
      { numRuns: 50 },
    );
  });

  it("round-trips generated function types whose parameters end in an optional part ('& B', a reference)", () => {
    const parameterArb = fc.constantFrom(
      'any(VeryLongTraitName_____________________________)',
      'any(Shape & Named)',
      '&VeryLongTypeName_________________________________',
      'Map<String, Int>',
      'fn(Int) -> Unit',
    );
    fc.assert(
      fc.property(fc.array(parameterArb, { minLength: 1, maxLength: 5 }), (parameters) => {
        const text = lines(`type F = fn(${parameters.join(', ')}) -> Unit`);
        const { actual, expected } = roundTripOf(text);
        expect(actual).toEqual(expected);
      }),
      { numRuns: 50 },
    );
  });
});

it('shows list item boundaries before glued operators and regexes when the list breaks', () => {
  const pad = `"${'a'.repeat(96)}"`;
  const text = lines(`const xs = [${pad}, -1, *p, ..2, /x+/, /y/i]`);
  expect(formatText(text)).toBe(
    lines('const xs = [', `  ${pad},`, '  -1,', '  *p,', '  ..2,', '  /x+/,', '  /y/i', ']'),
  );
  expect(formatText('const xs = [/x/, /y/i]')).toBe('const xs = [/x/, /y/i]\n');
});

it('preserves a raw expression when the formatted function body breaks', () => {
  const raw = `"""${String.raw`C:\temp\x00`}${'x'.repeat(105)}"""`;
  const text = lines(`fn path() -> String: ${raw}`);
  const { actual, expected, formatted } = roundTripOf(text);
  expect(formatted).toContain(raw);
  expect(actual).toEqual(expected);
});

it('uses the first printed token to mark a split, including introduced parentheses', () => {
  const source = `const xs = ["${'a'.repeat(40)}", -n * m % k, **ptr]`;
  const printed = formatTextWithin(source, 30);
  expect(printed).toBe(
    lines('const xs = [', `  "${'a'.repeat(40)}"`, '  (-n * m) % k,', '  **ptr', ']'),
  );
  expect(formatTextWithin(printed ?? '', 30)).toBe(printed);
});

it('keeps short inline raw text on its header and preserves the doc slot when broken', () => {
  const source = 'fn f() -> String: """value"""';
  expect(formatTextWithin(source, 80)).toBe(lines(source));
  const narrow = formatTextWithin(source, 20);
  expect(narrow).toBe(lines('fn f() -> String:', '  ("""value""")'));
  expect(formatTextWithin(narrow ?? '', 20)).toBe(narrow);
});

it.each(['-3', '/x/.pattern.length()'])(
  'keeps two divisions after type arguments when joining lines before %s',
  (divisor) => {
    const input = lines('fn f(): [value<Int> / 2', `    / ${divisor}]`);
    const result = roundTripOf(input);
    expect(result.formatted).toContain('(value<Int>) / 2 /');
    expect(result.actual).toEqual(result.expected);
    const narrow = formatTextWithin(input, 20);
    expect(narrow).toBeDefined();
    expect(formatTextWithin(narrow ?? '', 20)).toBe(narrow);
  },
);
