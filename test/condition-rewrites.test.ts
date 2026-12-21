/**
 * `ista fmt`'s rewrites of conditions (proposal 22, decision 23) keep their meaning: whatever a
 * program writes after a binder or in a shape's entry, `any`'s included, its formatted text is met
 * by exactly the subjects its input is, and formatting it again changes nothing. A subject meets a condition where
 * instantiating a function at it reports nothing on its line, so the judge is the checker's own
 * `meets`, the subjects every kind of type: declared and anonymous structs, a generic instance, a
 * union, literals, an enum, `any(C)` and `Never`.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../src/compiler/binder/bind.test-kit.ts';
import { diagnosedMain } from '../src/compiler/checker/check.test-kit.ts';
import { formattingOf } from '../src/compiler/compile.ts';
import { programModule } from '../src/compiler/program/modules.ts';
import { idOf } from '../src/compiler/program/program.test-kit.ts';
import { formatCheckedModule } from '../src/formatter/format.ts';
import { isError } from '../src/foundation/diagnostics/diagnostic.ts';
import { lineEndAt } from '../src/foundation/text/line-map.ts';
import { longTestTimeout } from './timeouts.ts';

const declarations = [
  'trait Named { fn get name(self: Self) -> String }',
  'trait Ranked { fn get rank(self: Self) -> Int }',
  'shape HasId { id: Int }',
  'struct Point { id: Int, x: Int }',
  'struct User { id: Int, name: String, rank: Int }',
  'struct Box<T> { value: T }',
  'enum Status { On, Off }',
];

/** The subjects, each instantiated on a line of its own. */
const subjects = [
  'Int',
  'String',
  'Int?',
  'Int | String',
  'Point',
  'User',
  '{ id: Int }',
  'Box<Int>',
  'Box<Int?>',
  '"a"',
  '1',
  'Status',
  'any(Named)',
  'Never',
];

const keywordsOfTypes = ['', 'within ', 'exactly '];
const keywordsOfStructs = ['', 'extends ', 'within ', 'exactly '];
const keywordsOfConditions = ['', 'extends '];

/** Each operand with the relations its kind takes, so most of what is generated checks. */
const operands: readonly (readonly [string, readonly string[]])[] = [
  ['Named', keywordsOfConditions],
  ['Ranked', keywordsOfConditions],
  ['HasId', keywordsOfConditions],
  ['Named & HasId', keywordsOfConditions],
  ['{ id: Int }', keywordsOfConditions],
  ['Point', keywordsOfStructs],
  ['struct { id: Int }', keywordsOfStructs],
  ['Int', keywordsOfTypes],
  ['String', keywordsOfTypes],
  ['Int?', keywordsOfTypes],
  ['Int | String', keywordsOfTypes],
  ['Box<Int>', keywordsOfTypes],
  ['Box<struct { id: Int }>', keywordsOfTypes],
  ['Status', [...keywordsOfTypes, 'in ']],
  ['_', ['']],
];

const part = fc
  .constantFrom(...operands)
  .chain(([operand, relations]) =>
    fc.constantFrom(...relations).map((relation) => `${relation}${operand}`),
  );

/** Alternatives of `term`s: `a and b or c`. */
function conditionOf(term: fc.Arbitrary<string>): fc.Arbitrary<string> {
  return fc
    .array(fc.array(term, { minLength: 1, maxLength: 2 }), { minLength: 1, maxLength: 2 })
    .map((alternatives) => alternatives.map((terms) => terms.join(' and ')).join(' or '));
}

/** A condition whose terms are parts, or groups of parts: `(a or b) and c`. */
const condition = conditionOf(
  fc.oneof(
    { weight: 3, arbitrary: part },
    { weight: 1, arbitrary: conditionOf(part).map((inner) => `(${inner})`) },
  ),
);

const startsWithKeyword = /^(?:extends|within|exactly) /u;

/** What a type `match`'s case writes: a condition, a binder-less keyword, a nested one or an `infer`. */
const casePattern = fc.oneof(
  condition,
  part.map((written) => (startsWithKeyword.test(written) ? `_ ${written}` : written)),
  part.map((written) => `Box<${written}>`),
  fc
    .constantFrom(...operands.filter(([operand]) => operand !== '_'))
    .chain(([operand, relations]) =>
      fc
        .constantFrom(...relations)
        .map((relation) =>
          relation === '' ? `Box<infer V: ${operand}>` : `Box<infer V ${relation}${operand}>`,
        ),
    ),
);

/** `item` after the declarations, as a formatted module ends. */
function withDeclarations(item: string): string {
  return `${[...declarations, item].join('\n')}\n`;
}

/**
 * A program writing `written` after a binder, in a shape's entry and in an entry of a shape `any`
 * takes, then every subject.
 */
function programText(written: string): string {
  return [
    ...declarations,
    `fn bound<T: ${written}>(t: T) -> Int: 0`,
    `fn entry<T: { value: ${written} }>(t: T) -> Int: 0`,
    `fn held(p: any({ value: ${written} })) -> Int: 0`,
    ...subjects.flatMap((subject, index) => [
      `fn bound${index}(t: ${subject}) -> Int: bound<${subject}>(t)`,
      `fn entry${index}(t: Box<${subject}>) -> Int: entry<Box<${subject}>>(t)`,
      `fn held${index}(t: Box<${subject}>) -> Int: held(t)`,
    ]),
  ].join('\n');
}

/** A program writing `pattern` as a type `match`'s case, then every subject matched by it. */
function caseProgramText(pattern: string): string {
  return [
    ...declarations,
    `type Choose<T> = match T:\n  case ${pattern}: 1\n  case _: 0`,
    ...subjects.map((subject, index) => `fn case${index}(x: Choose<${subject}>) -> 1: x`),
  ].join('\n');
}

/**
 * The functions whose line reports an error, keyed by the function instantiating a subject, whose
 * body the formatter may put below its signature; the declarations' under `declarations`. Only
 * whether a subject meets is judged, never which error says it doesn't: respelling `or` as `|` may
 * name another code for the same refusal.
 */
function refusalsOf(text: string): ReadonlySet<string> {
  const { source, diagnostics } = diagnosedMain(text);
  const refused = new Set<string>();
  for (const diagnostic of diagnostics.filter(isError)) {
    const before = source.text.slice(0, lineEndAt(source.text, diagnostic.span.start));
    refused.add(
      [...before.matchAll(/^fn (?<name>(?:bound|entry|held|case)\d+)\(/gmu)].at(-1)?.groups?.name ??
        'declarations',
    );
  }
  return refused;
}

/** `text` as `ista fmt` writes it, with the facts its program resolves. */
function formatted(text: string): string | undefined {
  const program = stdProgramOf({ 'main.ista': text });
  const id = idOf('main.ista');
  return formatCheckedModule(programModule(program, id).tree, () => formattingOf(program, id));
}

describe('ista fmt rewriting a condition', () => {
  it.each([
    ['fn f<T extends Named>(t: T) -> Int: 0', 'fn f<T: Named>(t: T) -> Int: 0'],
    ['fn f<T: extends Named>(t: T) -> Int: 0', 'fn f<T: Named>(t: T) -> Int: 0'],
    ['fn f<T within Point>(t: T) -> Int: 0', 'fn f<T: Point>(t: T) -> Int: 0'],
    ['fn f<T: Named and Ranked>(t: T) -> Int: 0', 'fn f<T: Named & Ranked>(t: T) -> Int: 0'],
    ['fn f<T: Named or Int>(t: T) -> Int: 0', 'fn f<T: Named | Int>(t: T) -> Int: 0'],
    [
      'fn f<T within Int and within String>(t: T) -> Int: 0',
      'fn f<T: Int & String>(t: T) -> Int: 0',
    ],
    [
      'fn f<T: Named and Int | String>(t: T) -> Int: 0',
      'fn f<T: Named & (Int | String)>(t: T) -> Int: 0',
    ],
    ['fn f<T: _>(t: T) -> Int: 0', 'fn f<T>(t: T) -> Int: 0'],
    [
      'fn f<T within Box<{ id: Int }>>(t: T) -> Int: 0',
      'fn f<T: Box<struct { id: Int }>>(t: T) -> Int: 0',
    ],
    ['fn f<T: { id: within Int }>(t: T) -> Int: 0', 'fn f<T: { id: Int }>(t: T) -> Int: 0'],
    [
      'type M<T> = match T:\n  case within Int: Int\n  case _: String',
      'type M<T> = match T:\n  case Int: Int\n  case _: String',
    ],
    [
      'type M<T> = match T:\n  case Box<infer V: Int>: V\n  case _: String',
      'type M<T> = match T:\n  case Box<infer V within Int>: V\n  case _: String',
    ],
    [
      'type M<T> = match T:\n  case Box<infer V: Named>: V\n  case _: String',
      'type M<T> = match T:\n  case Box<infer V extends Named>: V\n  case _: String',
    ],
    ['trait Labeled { label: String }', 'trait Labeled { fn get label(self: Self) -> String }'],
  ])('writes %j as %j', (written, canonical) => {
    expect(formatted(withDeclarations(written))).toBe(withDeclarations(canonical));
  });

  it.each([
    'fn f<T extends struct { id: Int }>(t: T) -> Int: 0',
    'fn f<T exactly Int>(t: T) -> Int: 0',
    'fn f<T in Status>(t: T) -> Int: 0',
    'fn f<T: Box<within Int>>(t: T) -> Int: 0',
    'fn f<T within Missing>(t: T) -> Int: 0',
    'fn f<T: Named and Missing>(t: T) -> Int: 0',
    'fn f(p: any({ id: Int or String })) -> Int: 0',
  ])('keeps %j, which no other form says', (written) => {
    expect(formatted(withDeclarations(written))).toBe(withDeclarations(written));
  });

  it.each([
    '(Int | String or Named) and exactly Int | String or (Named)',
    'exactly Int | String and (Int or String)',
  ])('keeps the subjects meeting %j, an `or` beside exactly a union', (written) => {
    const text = programText(written);
    expect(refusalsOf(formatted(text) ?? '')).toEqual(refusalsOf(text));
  });

  it('keeps the subjects meeting an `and` no type meets, respelled as a meet', () => {
    const text = programText('(struct { id: Int }) or Int? and Box<struct { id: Int }>');
    expect(refusalsOf(formatted(text) ?? '')).toEqual(refusalsOf(text));
    const cased = caseProgramText('(Int? and Box<Int>) or Named');
    expect(refusalsOf(formatted(cased) ?? '')).toEqual(refusalsOf(cased));
  });

  it(
    'keeps the subjects meeting it',
    () => {
      fc.assert(
        fc.property(condition, (written) => {
          const text = programText(written);
          const output = formatted(text);
          fc.pre(output !== undefined);
          expect(refusalsOf(output)).toEqual(refusalsOf(text));
        }),
        { numRuns: 60 },
      );
    },
    longTestTimeout,
  );

  it(
    'keeps the subjects a type `match` case meets',
    () => {
      fc.assert(
        fc.property(casePattern, (pattern) => {
          const text = caseProgramText(pattern);
          const output = formatted(text);
          fc.pre(output !== undefined);
          expect(refusalsOf(output)).toEqual(refusalsOf(text));
        }),
        { numRuns: 60 },
      );
    },
    longTestTimeout,
  );

  it("writes a trait's field as a getter the same subjects meet", () => {
    const subjectsOfField = [
      'User',
      'Point',
      'Tagged',
      '{ name: String }',
      '{ name: Int }',
      'String',
    ];
    const program = (field: string) =>
      [
        field,
        'struct User { id: Int, name: String }',
        'struct Point { id: Int, x: Int }',
        'struct Tagged { id: Int }',
        'fn get name(self: Tagged) -> String: "tagged"',
        'fn bound<T: Titled>(t: T) -> Int: 0',
        ...subjectsOfField.map(
          (subject, index) => `fn bound${index}(t: ${subject}) -> Int: bound<${subject}>(t)`,
        ),
      ].join('\n');
    const written = program('trait Titled { name: String }');
    const output = formatted(written);
    expect(output).toContain('fn get name(self: Self) -> String');
    expect(refusalsOf(output ?? '')).toEqual(refusalsOf(written));
    expect(refusalsOf(written).size).toBeGreaterThan(0);
  });

  it.each(['(Named or Ranked) and HasId', 'Named and (Named)', '(extends Named) and Named'])(
    'formats %j to a fixed point in one pass',
    (written) => {
      const output = formatted(programText(written));
      expect(formatted(output ?? '')).toBe(output);
    },
  );

  it('formats again unchanged', () => {
    fc.assert(
      fc.property(condition, (written) => {
        const output = formatted(programText(written));
        fc.pre(output !== undefined);
        expect(formatted(output)).toBe(output);
      }),
      { numRuns: 200 },
    );
  });
});
