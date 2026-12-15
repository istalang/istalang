/**
 * What the diagnostics of patterns and the operators on optionals and results (§11.3, §12, §10.4)
 * say, beyond their codes and spans: which codes a program reports is the conformance tree's
 * (test/conformance/11-control-flow-and-patterns/, 10-expressions-and-operators/04-optionals/,
 * 12-errors-and-panics/).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { diagnosedAt } from '../compile.test-kit.ts';
import { checkerDiagnostics as reports } from './diagnostics/index.ts';

const shapes = [
  'enum Shape:',
  '  Circle(radius: Int)',
  '  Square(side: Int)',
  'struct Point { x: Int, y: Int }',
  'enum Lamp { Lit(on: Bool, level: Int), Off }',
  '',
].join('\n');

/** The message of the diagnostic `code` checking `text` as a module reports first. */
function messageOf(text: string, code: number): string | undefined {
  const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': text }), 'main.ista');
  return diagnostics.find((diagnostic) => diagnostic.code === code)?.message;
}

describe('a match missing values', () => {
  it.each([
    ['a variant no case took', 'Shape', 'case Circle(r): "c"', 'Square(…)'],
    [
      'the fields a case looked into, by name',
      'Lamp',
      'case Lit(true, _): "on"\ncase Off: "off"',
      'Lit(on: false, ...)',
    ],
    [
      'a struct, a field by a value no case names',
      'Point',
      'case Point{x == 0}: "axis"',
      'Point{x is 1}',
    ],
  ])(
    'writes the value it misses as a pattern would, a variant as its call (§5.3): %s',
    (_case, type, cases, missing) => {
      const text = `${shapes}fn f(value: ${type}) -> String:\n${indent(`match value:\n${indent(cases)}`)}\n`;
      expect(messageOf(text, reports.nonExhaustiveMatch.code)).toContain(
        `doesn't handle ${missing};`,
      );
    },
  );
});

describe('a Result that must be used', () => {
  const declarations = [
    'struct Form { name: String }',
    'fn validate(self: Form) -> Result<Int>: Result.Ok(1)',
    'fn twice(r: Result<Int>) -> (Result<Int>, Int): (r, 2)',
    'fn f(form: Form?):',
  ];

  it.each([
    ['the Result itself', '  twice(Ok(1)).0', true],
    ["a Result? from '?.'", '  form?.validate()', false],
    ['a tuple holding a Result', '  twice(Ok(1))', false],
  ])("advises '?' only for %s", (_case, line, advisesPropagate) => {
    const lost = messageOf([...declarations, line, '  0'].join('\n'), reports.unusedValue.code);
    expect(lost?.includes("'?'")).toBe(advisesPropagate);
  });
});

describe('a variant written as it is built (§5.3)', () => {
  const declared = [
    'enum Verdict:',
    '  Approved',
    '  Rejected(by: String, reason = "no reason given")',
    'enum Bag { List(...items: Array<Int>), Empty }',
    'enum Option<T> { Some(value: T), Nothing }',
    '',
  ].join('\n');
  const warned = (type: string, cases: string, code: number, generics = '') =>
    messageOf(
      `${declared}fn f${generics}(subject: ${type}) -> Int:\n  match subject:\n${indent(indent(cases))}\n`,
      code,
    );

  it('names what matches a bare variant with fields whatever they hold', () => {
    const bare = reports.bareVariantPattern.code;
    expect(warned('Verdict', 'case Rejected: 1\ncase Approved: 2', bare)).toContain(
      "'Rejected(...)'",
    );
    expect(warned('Result<T>', 'case Ok: 1\ncase Err(_): 2', bare, '<T>')).toContain("'Ok(...)'");
  });

  it('names what an empty call pattern says no more than, or less than it seems to', () => {
    expect(
      warned('Verdict', 'case Approved(): 1\ncase _: 2', reports.fieldlessCalled.code),
    ).toContain("'Approved'");
    expect(
      warned('Bag', 'case List(): 1\ncase Empty: 2', reports.defaultsCallPattern.code),
    ).toContain("'List(...)'");
  });
});

describe('optional operators', () => {
  it("warns of '!' on a value that isn't optional naming the '!'", () => {
    const text = 'fn f():\n  const n = 1\n  n!';
    expect(messageOf(text, reports.redundantOptional.code)).toContain("'!'");
  });
});

function indent(lines: string): string {
  return lines
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
}
