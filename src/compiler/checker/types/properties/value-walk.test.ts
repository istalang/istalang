/**
 * The one walk over what a value holds (value-walk.ts) and the properties folded over it: a value
 * nested in its own declaration no deeper is walked whole, one growing inside it ends the walk, a
 * struct holds itself through any instantiation of another declaration, and every property gives
 * one answer whatever order a checker is asked in (proposal 21, phase 5).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkedApart, parameterTypesOf, reported } from '../../check.test-kit.ts';
import type { Checker } from '../../check.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { meetsTraitAt } from '../../resolution/conformance/witnesses/root-goals.ts';
import { jsonTraits } from '../../surface/declared/json-form.ts';
import type { ProgramChecker } from '../../wiring/program/program-checker.ts';
import { typeText } from '../text/type-text.ts';
import { wellKnownConstraint } from '../traits/constraints/index.ts';
import { isDisposable } from '../traits/derived/disposable.ts';
import type { Type } from '../type/index.ts';
import { heldView, typesHeld } from './value-walk.ts';

const program = stdProgramOf({
  'main.ista': [
    "import Encodable, Decodable from '/std/json'",
    'struct Box<T> { v: T }',
    'extern live struct Session',
    'shared struct Lease { n: Int }',
    'live fn dispose(self: Lease): ()',
    'struct A { b: B, u: Int | String }',
    'struct B { a: A? }',
    'struct L { next: L?, v: Int }',
    'struct Envelope { lease: Lease?, l: L }',
    'enum Shape:',
    '  Dot',
    '  Ring(inner: Shape?, radius: Float)',
    'fn types(a: A, b: B, l: L, holder: Envelope, lease: Lease, session: Session, shape: Shape, deep: Box<Box<Box<Box<Box<Box<Box<Box<Box<Session>>>>>>>>>, call: fn() -> Int): ()',
  ].join('\n'),
});

/** The types every property is asked of, each a parameter of `types`. */
const typesOf = (checker: Checker) => parameterTypesOf(checker, program, 'types');

/** What each property answers of a type, spelled so two answers compare as values. */
const properties: Readonly<Record<string, (checker: ProgramChecker, type: Type) => string>> = {
  sendability: (checker, type) => {
    const { level, relevance } = checker.sendabilityOf(type);
    return `${typeText(level)} ${relevance}`;
  },
  kinds: (checker, type) => checker.valueKindsOf(type).map(typeText).join(' | '),
  disposable: (checker, type) => String(isDisposable(checker, type)),
  ...Object.fromEntries(
    Object.entries(jsonTraits).map(([direction, trait]) => [
      direction,
      (checker: ProgramChecker, type: Type) =>
        String(meetsTraitAt(searchSite(checker), type, wellKnownConstraint(checker, trait))),
    ]),
  ),
};

/** Every question: a property of a type, by its position among `types`' parameters. */
const questions = Object.keys(properties).flatMap((property) =>
  typesOf(checkedApart(program)).map((_, position) => ({ property, position })),
);

/** The answers of a fresh checker asked `asked` in its order, by question. */
function answersIn(asked: readonly (typeof questions)[number][]): ReadonlyMap<string, string> {
  const checker = checkedApart(program);
  const types = typesOf(checker);
  return new Map(
    asked.map(({ property, position }) => [
      `${property} of ${position}`,
      properties[property]?.(checker, types[position] as Type) ?? '',
    ]),
  );
}

describe('the walk over what a value holds', () => {
  it('walks whole a value nested in its own declaration no deeper', () => {
    const checker = checkedApart(program);
    const deep = typesOf(checker)[7] as Type;
    expect(checker.valueKindsOf(deep).map(typeText)).toEqual(['"live"']);
  });

  it('ends where a declaration grows inside itself, which is refused', () => {
    const { codes } = reported(
      'struct Grows<T> { g: Grows<(T,)>?, v: T }\nfn hold(grows: Grows<Int>) -> Int: 0',
    );
    expect(codes.length).toBeGreaterThan(0);
  });

  it('walks whole a declaration holding a larger, finite instantiation of itself', () => {
    const declarations = [
      'extern live struct Session',
      'shared struct Lease { n: Int }',
      'live fn dispose(self: Lease): ()',
      'struct Box<T> { v: T }',
      'struct R<T> { t: T, r: R<Box<Session>>? }',
      'struct Q<T> { t: T, r: Q<Box<Lease>>? }',
      'struct F<T> { t: T, r: F<Box<fn() -> Int>>? }',
      'fn needs<T is Inert>(of: T? = none) -> Int: 1',
      'fn sends<T is Sendable>(of: T? = none) -> Int: 1',
    ];
    const codesWith = (line: string) => reported([...declarations, line].join('\n')).codes;
    expect(codesWith('fn hold(x: R<Int>) -> Int: 0')).toEqual([
      checkerDiagnostics.unmarkedHolds.code,
    ]);
    expect(codesWith('fn main() -> Int: needs<Q<Int>>()')).toEqual([
      checkerDiagnostics.notConforming.code,
    ]);
    expect(codesWith('fn main() -> Int: sends<F<Int>>()')).toEqual([
      checkerDiagnostics.notConforming.code,
    ]);
  });

  it('walks a part many values share once, not once per path to it', () => {
    const depth = 22;
    const shared = stdProgramOf({
      'main.ista': [
        ...Array.from(
          { length: depth },
          (_, at) => `struct S${at} { a: S${at + 1}, b: S${at + 1} }`,
        ),
        `struct S${depth} { x: Int }`,
        'fn hold(s: S0): ()',
      ].join('\n'),
    });
    const checker = checkedApart(shared);
    const [root] = parameterTypesOf(checker, shared, 'hold') as [Type];
    expect(typesHeld(heldView(checker), root).map(typeText)).toEqual([
      ...Array.from({ length: depth + 1 }, (_, at) => `S${at}`),
      'Int',
    ]);
  });

  it('finds a struct holding itself through any instantiation of another', () => {
    const { codes } = reported(
      'struct Wrap<A> { a: A }\nstruct Twice { x: (Wrap<Int>, Wrap<Twice>) }',
    );
    expect(codes).toEqual([checkerDiagnostics.recursiveField.code]);
  });
});

describe('every property of what a value holds', () => {
  it('gives one answer whatever order a checker is asked in', () => {
    const expected = answersIn(questions);
    fc.assert(
      fc.property(fc.shuffledSubarray(questions, { minLength: questions.length }), (order) => {
        expect(answersIn(order)).toEqual(expected);
      }),
      { numRuns: 10 },
    );
  });
});
