/**
 * A type known only per instantiation meets a struct constraint exactly when its own struct
 * constraints imply it (docs/proposals/4-computed-types.md §2, spec §8.1): each field the expected
 * constraint names is named by its own, with a rule implying the entry's; and, when the expected
 * one constrains its other fields, every field its own names beyond that and every field its own
 * leaves to its `[_]` entry meet it. Nested struct constraints imply alike, at any depth.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';
import { slowTestTimeout } from '../timeouts.ts';
import { codesOf } from '../written-types.test-kit.ts';

const traits = [
  'trait Show:',
  '  fn show(self: Self) -> String',
  'trait Size:',
  '  fn size(self: Self) -> Int',
  'fn show(self: Int) -> String: ""',
  'fn show(self: String) -> String: self',
  'fn size(self: Int) -> Int: self',
  'fn size(self: Bool) -> Int: 1',
];

/** The diagnostics of passing a value meeting `given` where `needed` is expected. */
function passing(given: string, needed: string): readonly number[] {
  return codesOf(
    ...traits,
    `fn needs<S: ${needed}>(s: S): ()`,
    `fn gives<S: ${given}>(s: S): needs(s)`,
  );
}

const refused = [checkerDiagnostics.unmetCondition.code];

describe('a struct constraint implied by another', () => {
  it('checks each extra field occurrence while recovering a declaration with duplicate names', () => {
    const p = stdProgramOf({
      'main.ista': [
        'struct Duplicate { x: Int, x: String }',
        'fn need<T: { [_]: Int }>(v: T): ()',
        'fn use(value: Duplicate): need(value)',
      ].join('\n'),
    });
    const errors = diagnosedAt(p, 'main.ista').diagnostics;
    expect(
      errors.find((error) => error.code === checkerDiagnostics.unmetCondition.code)?.message,
    ).toContain("Field 'x: String'");
  });

  it.each([
    ['{ a: Show, [_]: Show & Size }', '{ [_]: Show }'],
    ['{ a: exactly Int, [_]: Show }', '{ a: Show & Size, [_]: Show }'],
    ['{ a: Int } & { [_]: Show }', '{ a: Int, [_]: Show }'],
    ['{ [_]: { x: Int } }', '{ [_]: { x: Int } }'],
    ['{ [_]: { x: exactly Int, [_]: Show } }', '{ [_]: { [_]: Show } }'],
    ['{ a: { x: Int, y: Bool } }', '{ a: { y: Bool } }'],
    ['{ a: Int, b: String }', '{}'],
  ])('%s meets %s', (given, needed) => {
    expect(passing(given, needed)).toEqual([]);
  });

  it.each([
    ['{ a: Show }', '{ a: Size }'],
    ['{ a: Bool, [_]: Show }', '{ [_]: Show }'],
    ['{ a: Int }', '{ a: Int, b: Int }'],
    ['{ a: Int }', '{ [_]: Show }'],
    ['{ [_]: { x: Int } }', '{ [_]: { x: Int, [_]: Show } }'],
    ['{ a: { x: Int } }', '{ a: { x: String } }'],
  ])('%s is refused where %s is expected', (given, needed) => {
    expect(passing(given, needed)).toEqual(refused);
  });
});

/** A field's rule as a struct constraint entry writes it, from a few traits and exact types. */
const ruleArbitrary = fc.constantFrom(': Int', ': Bool', ': Show', ': Size', ': Show & Size');

/** A struct constraint over fields `a` and `b`, each maybe named, with maybe a `[_]` entry. */
const constraintArbitrary = fc
  .record({
    a: fc.option(ruleArbitrary, { nil: undefined }),
    b: fc.option(ruleArbitrary, { nil: undefined }),
    others: fc.option(ruleArbitrary, { nil: undefined }),
  })
  .map(({ a, b, others }) => {
    const entries = [
      ...(a === undefined ? [] : [`a${a}`]),
      ...(b === undefined ? [] : [`b${b}`]),
      ...(others === undefined ? [] : [`[_]${others}`]),
    ];
    return entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`;
  });

/** A struct value over fields `a`, `b` and `c`, each of a few types. */
const valueArbitrary = fc.subarray(['a', 'b', 'c']).chain((names) =>
  fc.tuple(...names.map(() => fc.constantFrom('1', 'true', '"s"'))).map((values) => {
    const fields = names.map((name, index) => `${name}: ${values[index]}`);
    return `struct{${fields.join(', ')}}`;
  }),
);

/** Whether the struct `value` meets the struct constraint `constraint`. */
function meets(constraint: string, value: string): boolean {
  const codes = codesOf(
    ...traits,
    `fn takes<S: ${constraint}>(s: S): ()`,
    `fn f(): takes(${value})`,
  );
  return codes.length === 0;
}

describe('implying a struct constraint', () => {
  it('is sound: every struct meeting the given constraint meets the needed one', {
    timeout: slowTestTimeout,
  }, () => {
    fc.assert(
      fc.property(
        constraintArbitrary,
        constraintArbitrary,
        fc.array(valueArbitrary, { minLength: 1, maxLength: 3 }),
        (given, needed, values) => {
          fc.pre(passing(given, needed).length === 0);
          const meeting = values.filter((value) => meets(given, value));
          expect(meeting.filter((value) => !meets(needed, value))).toEqual([]);
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('a trait implied by another', () => {
  it('meets Sendable through Encodable or Decodable, in an entry and in a case variable', () => {
    expect(
      codesOf(
        "import Encodable, Decodable from '/std/json'",
        'fn needSendable<S: { a: Sendable }>(s: S): ()',
        'fn fromEncodable<S: { a: Encodable }>(s: S): needSendable(s)',
        'fn fromDecodable<S: { a: Decodable }>(s: S): needSendable(s)',
      ),
    ).toEqual([]);
    expect(
      codesOf(
        "import Encodable from '/std/json'",
        'struct Box<T> { v: T }',
        'type UnboxSendable<D> = match D:',
        '  case Box<infer T extends Sendable>: T',
        '  case _: Never',
        'fn f<T: Encodable>(x: UnboxSendable<Box<T>>) -> T: x',
      ),
    ).toEqual([]);
  });

  it('names a trait with its arguments when one is missing', () => {
    const lines = [
      'trait Holds<T>:',
      '  fn held(self: Self) -> T',
      'fn needs<S: { [_]: Holds<Int> }>(s: S): ()',
      'fn gives<S: { [_]: Holds<String> }>(s: S): needs(s)',
    ];
    const { diagnostics } = diagnosedAt(
      stdProgramOf({ 'main.ista': lines.join('\n') }),
      'main.ista',
    );
    expect(diagnostics.map((each) => each.message).join('\n')).toContain('Holds<Int>');
  });
});

describe('a mapped struct type whose keys are not known yet', () => {
  it('states its named fields in name order, so the first one short is the first by name', () => {
    const lines = [
      ...traits,
      'fn needs<S: { [_]: Show }>(s: S): ()',
      'fn gives<S: { [_]: Int }>(s: { zeta: Bool, [F in "alpha" | keyof(S)]: Bool }): needs(s)',
    ];
    const { diagnostics } = diagnosedAt(
      stdProgramOf({ 'main.ista': lines.join('\n') }),
      'main.ista',
    );
    expect(diagnostics.map((each) => each.message).join('\n')).toContain("'alpha: Bool'");
  });
});
