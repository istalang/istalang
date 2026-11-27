/**
 * The algebra's oracle (proposal 21 design 11): the run time's own pattern matcher decides which
 * value is in which type, and the algebra must agree. One program tests each value of a pool
 * against each pattern; a union, a meet or a difference of two patterns' types is read by
 * composing their tests (a value is in `A - B` when it matches `A` and fails `B`).
 *
 * - The algebra reads the same program's checker, so a nominal value (a struct's, an extern
 *   type's) is decided by its declaration's rules: a value has one type, its own, below every type
 *   above it, and a pattern naming a generic type by its bare name tests for the instance its
 *   values are built at.
 * - A one-element tuple is a tuple, never its element (B131): `(none,)` is no `none`.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../src/compiler/binder/bind.test-kit.ts';
import { checkProgram } from '../src/compiler/checker/check.ts';
import { differenceOf, meetOf, unionOf } from '../src/compiler/checker/types/algebra/index.ts';
import { isBelow } from '../src/compiler/checker/types/algebra/questions.ts';
import type { Type } from '../src/compiler/checker/types/type/index.ts';
import type { TypeRules } from '../src/compiler/checker/types/type/type-rules.ts';
import { compiledEncoded } from '../src/compiler/compile.test-kit.ts';
import { idOf } from '../src/compiler/program/program.test-kit.ts';
import type { TypeAliasDeclaration } from '../src/compiler/syntax/declarations/type-declarations.ts';
import { decodeJson } from '../src/definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../src/runtime/runtime.test-kit.ts';
import { slowTestTimeout } from './timeouts.ts';

/** Each value as source writes it, and the one-value type naming it (its own, for a nominal). */
const values: readonly (readonly [string, string])[] = [
  ['0', '0'],
  ['1', '1'],
  ['7', '7'],
  ['""', '""'],
  ['"a"', '"a"'],
  ['"z"', '"z"'],
  ['true', 'true'],
  ['false', 'false'],
  ['none', 'None'],
  ['()', 'Unit'],
  ['(0, "a")', '(0, "a")'],
  ['(1, "")', '(1, "")'],
  ['(none, true)', '(None, true)'],
  ['(3, false)', '(3, false)'],
  ['tupled(1)', '(1,)'],
  ['tupled(none)', '(None,)'],
  ['Box{v: 1}', 'Box<1>'],
  ['Box{v: 7}', 'Box<7>'],
  ['[1]', 'Array<1>'],
  ['[2, 3]', 'Array<2 | 3>'],
];

/** Each pattern as source writes it after `is`, and the type it tests for. */
const patterns: readonly (readonly [string, string])[] = [
  ['Int', 'Int'],
  ['0', '0'],
  ['1', '1'],
  ['String', 'String'],
  ['""', '""'],
  ['"a"', '"a"'],
  ['Bool', 'Bool'],
  ['true', 'true'],
  ['none', 'None'],
  ['Unit', 'Unit'],
  ['(Int, String)', '(Int, String)'],
  ['(0, String)', '(0, String)'],
  ['(None, Bool)', '(None, Bool)'],
  ['(Int, Bool)', '(Int, Bool)'],
  ['(Int,)', '(Int,)'],
  ['(None,)', '(None,)'],
  ['Box', 'Box<Int>'],
  ['Array', 'Array<Int>'],
];

const declarations = [
  'struct Box<T> { v: T }',
  // A one-element tuple built at its member's own type, which no other member converts from.
  'fn tupled(x: Int?) -> (Int?,): (x,)',
  'type Value = Int | String | Bool | None | Unit | (Int?, Bool | String) | (Int?,) | Box<Int> | Array<Int>',
];

/** The program testing every value against every pattern, its answers row by row. */
function oracleProgram(): string {
  const tests = patterns.map(([pattern]) => `x is ${pattern}`).join(', ');
  const rows = values.map(([value]) => `probes(${value})`).join(', ');
  return [
    ...declarations,
    `fn probes(x: Value) -> Array<Bool>: [${tests}]`,
    `live async fn main() -> Array<Array<Bool>>: [${rows}]`,
  ].join('\n');
}

/** The program's types the algebra reads: each value's and each pattern's, and its rules. */
function checkedTypes(): {
  readonly rules: TypeRules;
  readonly valueTypes: readonly Type[];
  readonly patternTypes: readonly Type[];
} {
  const spellings = [...values, ...patterns].map(([, type]) => type);
  const aliases = spellings.map((type, index) => `type A${index} = ${type}`);
  const program = stdProgramOf({ 'main.ista': [...declarations, ...aliases, ''].join('\n') });
  const checker = checkProgram(program);
  const items = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
  const types = items
    .filter((item): item is TypeAliasDeclaration => item.kind === 'TypeAliasDeclaration')
    .filter((item) => item.name.text.startsWith('A'))
    .map((item) => checker.aliasedType(item));
  return {
    rules: checker.typeRules,
    valueTypes: types.slice(0, values.length),
    patternTypes: types.slice(values.length),
  };
}

/** A type tested, as spelled, and whether a row of the run time's answers puts a value in it. */
type Tested = readonly [string, Type, (row: readonly boolean[]) => boolean];

/** Each pattern's type and each pair's union, meet and difference. */
function typesTested(rules: TypeRules, patternTypes: readonly Type[]): readonly Tested[] {
  const each = patterns.map(
    ([pattern], index): Tested => [
      pattern,
      patternTypes[index] as Type,
      (row) => row[index] === true,
    ],
  );
  return [
    ...each,
    ...each.flatMap(([pattern, type, one]) =>
      each.flatMap(([other, otherType, two]): Tested[] => [
        [`${pattern} | ${other}`, unionOf([type, otherType], rules), (row) => one(row) || two(row)],
        [`${pattern} & ${other}`, meetOf(type, otherType, rules), (row) => one(row) && two(row)],
        [
          `${pattern} - ${other}`,
          differenceOf(type, otherType, rules),
          (row) => one(row) && !two(row),
        ],
      ]),
    ),
  ];
}

/** Where the algebra's membership differs from the run time's answers, row by row. */
function disagreementsWith(answers: readonly (readonly boolean[])[]): readonly string[] {
  const { rules, valueTypes, patternTypes } = checkedTypes();
  const tested = typesTested(rules, patternTypes);
  return values.flatMap(([value], row) =>
    tested.flatMap(([spelled, type, matched]) =>
      (isBelow(valueTypes[row] as Type, type, rules).kind === 'yes') === matched(answers[row] ?? [])
        ? []
        : [`${value} in ${spelled}`],
    ),
  );
}

describe('the algebra', () => {
  it('agrees with the run time on which value is in which type', {
    timeout: slowTestTimeout,
  }, async () => {
    const state = await startToEnd(testRuntime(), compiledEncoded(oracleProgram()));
    expect(state.kind).toBe('finished');
    const answers = decodeJson(String(state.kind === 'finished' ? state.outcome : '[]'));
    expect(disagreementsWith(answers as readonly (readonly boolean[])[])).toEqual([]);
  });
});
