/**
 * A value conversion preserves its selectors even when two slots have the same type. Witnesses
 * read all alternatives in order; a constant or the emitter can select a single named arm.
 */
import { describe, expect, it } from 'vitest';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkedApart, parameterTypesOf } from '../../check.test-kit.ts';
import { typeText } from '../text/type-text.ts';
import { conversionParts, partPairs } from './conversion-parts.ts';

const source = `
struct Row<T> { z: T, a: T }
enum Choice<T> { Empty, Full(x: T, y: T) }
extern struct Held<gives T>
fn rows(a: Row<Int>, b: Row<Int?>): ()
fn shapes(a: Row<Int>, b: { a: Int?, z: Int? }): ()
fn choices(a: Choice<Int>, b: Choice<Int?>): ()
fn held(a: Held<Int>, b: Held<Int?>): ()
fn maps(a: Map<String, Int>, b: Map<String, Int?>): ()
fn functions(a: fn(&Int, Int?) -> Int, b: fn(&Int, Int) -> Int?): ()
`;
const program = stdProgramOf({ 'main.ista': source });
const checker = checkedApart(program);

function partsOf(name: string) {
  const [from, to] = parameterTypesOf(checker, program, name);
  return from !== undefined && to !== undefined
    ? conversionParts(checker, from, to)
    : unreachable('Every fixture declares two types.');
}

describe('the children of a selected conversion', () => {
  it('retains the field selector and each distinct variant with its payload', () => {
    const row = partsOf('rows');
    expect(row.kind === 'fields' && row.fields().map((field) => field.name)).toEqual(['a', 'z']);
    const choices = partsOf('choices');
    expect(
      choices.kind === 'variants' &&
        choices.variants.map((variant) => [
          variant.name,
          variant.fields.map((field) => field.name),
        ]),
    ).toEqual([
      ['Empty', []],
      ['Full', ['x', 'y']],
    ]);
  });

  it('defers an anonymous struct’s field read and distinguishes an unavailable row from an empty one', () => {
    const [from, to] = parameterTypesOf(checker, program, 'shapes');
    if (from === undefined || to === undefined) {
      return unreachable('The fixture declares a row and its shape.');
    }
    let reads = 0;
    const parts = conversionParts(
      {
        fitOf: checker.fitOf,
        wellKnownType: checker.wellKnownType,
        variantsOf: checker.variantsOf,
        fieldsOf: () => {
          reads += 1;
        },
      },
      from,
      to,
    );
    expect(parts.kind).toBe('fields');
    expect(reads).toBe(0);
    expect(() => partPairs(parts)).toThrow('two complete rows');
    expect(reads).toBe(1);
  });

  it.each([
    ['held', 'opaque', []],
    ['maps', 'map', [['Int', 'Int?']]],
    [
      'functions',
      'function',
      [
        ['Int', 'Int?'],
        ['Int', 'Int?'],
        ['Never', 'Never'],
        ['Tethered | Disposing', 'Tethered | Disposing'],
      ],
    ],
  ] as const)('%s exposes its directed children', (name, kind, children) => {
    const parts = partsOf(name);
    expect(parts.kind).toBe(kind);
    expect(partPairs(parts).map(({ from, to }) => [typeText(from), typeText(to)])).toEqual(
      children,
    );
  });
});
