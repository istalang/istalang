/**
 * Which traits `Never` meets (§8.2, proposal 21 Rule 12): every trait none of whose requirements
 * runs without a value. A requirement taking a `Never` value can never be called, so code generic
 * over a type `Never` instantiates checks and runs; one callable with no value, a static function
 * or one whose parameters all hold values without a `Self`, isn't met, nor is a member-bounded
 * associated type, which `Never` gives no member for.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decodeJson } from '../../../../../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../../compile.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { notConforming } = checkerDiagnostics;

/** The codes `source` reports. */
function codesOf(source: string): readonly number[] {
  return reported(source).codes;
}

/** What `source`'s `main` gives, run as a live program. */
async function runSource(source: string): Promise<unknown> {
  const state = await startToEnd(testRuntime(), compiledEncoded(source));
  return state.kind === 'finished' ? decodeJson(String(state.outcome)) : state;
}

/** A program calling `generic`, a function constrained by `trait`, with a value of `Array<Never>`. */
function givenNever(trait: string, generic: string): string {
  return [
    trait,
    generic,
    'live async fn main() -> Int:',
    '  const xs: Array<Never> = []',
    '  use(xs)',
  ].join('\n');
}

describe('Never meets a trait', () => {
  it('whose requirements take a receiver, so code generic over it checks and runs', async () => {
    const source = [
      'fn show<T: Stringable>(xs: Array<T>) -> String:',
      '  let out = ""',
      '  for x in xs: out = out + x.toString()',
      '  out',
      'live async fn main() -> String:',
      '  const xs: Array<Never> = []',
      '  show(xs)',
    ].join('\n');
    expect(codesOf(source)).toEqual([]);
    expect(await runSource(source)).toBe('');
  });

  it('with no requirement, derived or not', () => {
    for (const bound of ['Marked', 'Sendable', 'Inert', 'DataKind<"live">', 'json.Encodable']) {
      const source = givenNever(
        `import * as json from '/std/json'\ntrait Marked`,
        `fn use<T: ${bound}>(xs: Array<T>) -> Int: xs.length()`,
      );
      expect(codesOf(source), bound).toEqual([]);
    }
  });

  it('whose associated types are Never, which meets their bounds', async () => {
    const source = givenNever(
      'trait Keyed { type Key: Stringable, fn key(self: Self) -> Self.Key }',
      [
        'fn use<T: Keyed>(xs: Array<T>) -> Int:',
        '  const keys: Array<T.Key> = [for x in xs: x.key()]',
        '  keys.length()',
      ].join('\n'),
    );
    expect(codesOf(source)).toEqual([]);
    expect(await runSource(source)).toBe(0);
  });

  it('whose operators take its values, as Addable<Self> does', async () => {
    const source = givenNever(
      '',
      [
        'fn use<T: Addable>(xs: Array<T>) -> Int:',
        '  for x in xs: _ = x + x',
        '  xs.length()',
      ].join('\n'),
    );
    expect(codesOf(source)).toEqual([]);
    expect(await runSource(source)).toBe(0);
  });

  it('whose requirement taking none of its values a function declared for another type meets', () => {
    const source = givenNever('', 'fn use<T: Addable<Int>>(xs: Array<T>) -> Int: xs.length()');
    expect(codesOf(source)).toEqual([]);
  });

  it('called through a variant it fills, converted into an any, and by std code', async () => {
    const source = [
      'trait Shape { fn area(self: Self) -> Int }',
      'fn describe<E: Stringable>(r: Result<Int, E>) -> String:',
      '  match r:',
      '    case Ok(v): v.toString()',
      '    case Err(e): e.toString()',
      'fn shapes<T: Shape>(xs: Array<T>) -> Array<any(Shape)>: [for x in xs: x]',
      'live async fn main() -> (String, Int, Int, String):',
      '  const ok: Result<Int, Never> = Ok(1)',
      '  let xs: Array<Never> = []',
      '  xs.sort()',
      '  (describe(ok), shapes(xs).length(), xs.length(), show<Never>([]))',
      'fn show<T: Stringable & Comparable>(xs: Array<T>) -> String:',
      '  let out = ""',
      '  for x in xs: out = out + x.toString()',
      '  out',
    ].join('\n');
    expect(codesOf(source)).toEqual([]);
    expect(await runSource(source)).toEqual(['1', 0, 0, '']);
  });

  it('requiring a field, which no value of it is there to read', async () => {
    const source = givenNever(
      'trait Named { name: String }',
      ['fn use<T: Named>(xs: Array<T>) -> Int:', '  for x in xs: _ = x.name', '  xs.length()'].join(
        '\n',
      ),
    );
    expect(codesOf(source)).toEqual([]);
    expect(await runSource(source)).toBe(0);
  });
});

describe("Never doesn't meet a trait", () => {
  it("requiring a static function no function declared for Never meets, whatever other types' functions are", () => {
    const source = givenNever(
      'trait Z { fn Self.z() -> Self }\nstruct P { n: Int }\nfn P.z() -> P: P{n: 1}',
      'fn use<T: Z>(xs: Array<T>) -> Int: xs.length()',
    );
    expect(codesOf(source)).toEqual([notConforming.code]);
  });

  it('requiring a static function, which would run', () => {
    for (const bound of ['Default', 'json.Decodable', 'Monoid']) {
      const source = givenNever(
        `import * as json from '/std/json'\ntrait Monoid { fn Self.zero() -> Self, fn combine(self: Self, other: Self) -> Self }`,
        `fn use<T: ${bound}>(xs: Array<T>) -> Int: xs.length()`,
      );
      expect(codesOf(source), bound).toEqual([notConforming.code]);
    }
  });

  it("whose associated type's bound Never doesn't meet, as Default", () => {
    const source = givenNever(
      'trait Keyed { type Key: Default, fn key(self: Self) -> Self.Key }',
      'fn use<T: Keyed>(xs: Array<T>) -> Int: xs.length()',
    );
    expect(codesOf(source)).toEqual([notConforming.code]);
  });

  it('requiring a member-bounded associated type, since Never gives no member', () => {
    const source = givenNever(
      'trait Moded { type Mode in Persistence, fn run(self: Self) -> Int }',
      'fn use<T: Moded>(xs: Array<T>) -> Int: xs.length()',
    );
    expect(codesOf(source)).toEqual([notConforming.code]);
  });
});

/** A parameter's type, written in a requirement, and whether it holds no value at `Self = Never`. */
const parameterTypes = [
  ['Self', true],
  ['&Self', true],
  ['(Self, Int)', true],
  ['Int', false],
  ['Self?', false],
  ['Array<Self>', false],
  ['Box<Self>', true],
  ['Result<Self, Int>', false],
  ['Map<Self, Int>', false],
  ['fn(Self) -> Int', false],
] as const;

describe('a requirement runs without a value', () => {
  it('exactly when none of its parameters is empty with Self as Never (Rule 8)', () => {
    const requirements = fc.array(
      fc.array(fc.constantFrom(...parameterTypes), { minLength: 0, maxLength: 3 }),
      { minLength: 1, maxLength: 3 },
    );
    fc.assert(
      fc.property(requirements, (shapes) => {
        const functions = shapes.map((parameters, index) => {
          const written = parameters.map(([type], at) => `p${at}: ${type}`).join(', ');
          return `fn f${index}(${written}) -> Int`;
        });
        const source = givenNever(
          `struct Box<T> { v: T }\ntrait Shaped { ${functions.join(', ')} }`,
          'fn use<T: Shaped>(xs: Array<T>) -> Int: xs.length()',
        );
        const met = shapes.every((parameters) => parameters.some(([, empty]) => empty));
        expect(codesOf(source)).toEqual(met ? [] : [notConforming.code]);
      }),
      { numRuns: 40 },
    );
  });
});
