/**
 * The algebra's oracle (proposal 21 design 11): the run time's own pattern matcher decides which
 * value is in which type, and the algebra must agree. One program tests each value of a pool
 * against each pattern; a union, a meet or a difference of two patterns' types is read by
 * composing their tests (a value is in `A - B` when it matches `A` and fails `B`).
 *
 * One-element tuples stay out: today's matcher sees through them (B131), which phase 6 fixes.
 */

import { describe, expect, it } from 'vitest';
import { differenceOf, meetOf, unionOf } from '../src/compiler/checker/types/algebra/index.ts';
import { isBelow } from '../src/compiler/checker/types/algebra/questions.ts';
import type { Type } from '../src/compiler/checker/types/type/index.ts';
import {
  boolType,
  intType,
  literalType,
  noneType,
  stringType,
  tupleType,
  unitType,
} from '../src/compiler/checker/types/type/primitives.ts';
import { noProgramRules } from '../src/compiler/checker/types/type/type-rules.test-kit.ts';
import { compiledEncoded } from '../src/compiler/compile.test-kit.ts';
import { decodeJson } from '../src/definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../src/runtime/runtime.test-kit.ts';
import { slowTestTimeout } from './timeouts.ts';

const rules = noProgramRules;
const int = (value: number) => literalType(BigInt(value));

/** Each value as source writes it, and the one-value type naming it. */
const values: readonly (readonly [string, Type])[] = [
  ['0', int(0)],
  ['1', int(1)],
  ['7', int(7)],
  ['""', literalType('')],
  ['"a"', literalType('a')],
  ['"z"', literalType('z')],
  ['true', literalType(true)],
  ['false', literalType(false)],
  ['none', noneType],
  ['()', unitType],
  ['(0, "a")', tupleType([int(0), literalType('a')])],
  ['(1, "")', tupleType([int(1), literalType('')])],
  ['(none, true)', tupleType([noneType, literalType(true)])],
  ['(3, false)', tupleType([int(3), literalType(false)])],
];

/** Each pattern as source writes it after `is`, and the type it tests for. */
const patterns: readonly (readonly [string, Type])[] = [
  ['Int', intType],
  ['0', int(0)],
  ['1', int(1)],
  ['String', stringType],
  ['""', literalType('')],
  ['"a"', literalType('a')],
  ['Bool', boolType],
  ['true', literalType(true)],
  ['none', noneType],
  ['Unit', unitType],
  ['(Int, String)', tupleType([intType, stringType])],
  ['(0, String)', tupleType([int(0), stringType])],
  ['(None, Bool)', tupleType([noneType, boolType])],
  ['(Int, Bool)', tupleType([intType, boolType])],
];

/** The program testing every value against every pattern, its answers row by row. */
function oracleProgram(): string {
  const tests = patterns.map(([pattern]) => `x is ${pattern}`).join(', ');
  const rows = values.map(([value]) => `probes(${value})`).join(', ');
  return [
    'type Value = Int | String | Bool | None | Unit | (Int?, Bool | String)',
    `fn probes(x: Value) -> Array<Bool>: [${tests}]`,
    `live async fn main() -> Array<Array<Bool>>: [${rows}]`,
  ].join('\n');
}

/** Each pattern's type and each pair's union, meet and difference, as spelled, and its test. */
function typesTested(): readonly (readonly [string, Type, (row: readonly boolean[]) => boolean])[] {
  const each = patterns.map(
    ([pattern, type], index) =>
      [pattern, type, (row: readonly boolean[]) => row[index] === true] as const,
  );
  return [
    ...each,
    ...each.flatMap(([pattern, type, one]) =>
      each.flatMap(([other, otherType, two]) => [
        [
          `${pattern} | ${other}`,
          unionOf([type, otherType], rules),
          (row: readonly boolean[]) => one(row) || two(row),
        ] as const,
        [
          `${pattern} & ${other}`,
          meetOf(type, otherType, rules),
          (row: readonly boolean[]) => one(row) && two(row),
        ] as const,
        [
          `${pattern} - ${other}`,
          differenceOf(type, otherType, rules),
          (row: readonly boolean[]) => one(row) && !two(row),
        ] as const,
      ]),
    ),
  ];
}

/** Where the algebra's membership differs from the run time's answers, row by row. */
function disagreementsWith(answers: readonly (readonly boolean[])[]): readonly string[] {
  const tested = typesTested();
  return values.flatMap(([value, valueType], row) =>
    tested.flatMap(([spelled, type, matched]) =>
      (isBelow(valueType, type, rules).kind === 'yes') === matched(answers[row] ?? [])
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
