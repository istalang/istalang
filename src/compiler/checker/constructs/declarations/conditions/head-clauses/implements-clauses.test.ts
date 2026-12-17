/**
 * An `implements` clause reports a type falling short as the bound it asserts would (§8.2): the
 * same diagnostic, worded alike, a trait's `@OnUnmet` included, at the clause's part.
 */

import { describe, expect, it } from 'vitest';
import { codesOf, diagnosedMain } from '../../../../check.test-kit.ts';

/** The code and message of each diagnostic `main` reports. */
function reportsOf(main: readonly string[]): readonly (readonly [number, string])[] {
  return diagnosedMain(main).diagnostics.map(({ code, message }) => [code, message]);
}

const declarations = [
  '@OnUnmet{message: "{Self} can\'t be shown", note: "declare toString for it"}',
  'trait Shows { fn toString(self: Self) -> String }',
  'shape Priced { price: Float }',
  'struct Need<T: Shows> { v: T }',
  'struct NeedPriced<T: Priced> { v: T }',
];

describe('an implements clause', () => {
  it.each([
    ['Shows', 'Need'],
    ['Priced', 'NeedPriced'],
  ])('reports %s unmet as the bound would', (asserted, bounded) => {
    const byClause = reportsOf([...declarations, `struct Plain implements ${asserted} { n: Int }`]);
    const byBound = reportsOf([
      ...declarations,
      'struct Plain { n: Int }',
      `fn f(x: ${bounded}<Plain>): ()`,
    ]);
    expect(byClause).toEqual(byBound);
    expect(byClause).toHaveLength(1);
  });

  // Each unmet-bound diagnostic a bound can raise, by its own code, as the clause raises it.
  it.each([
    {
      what: 'an unconfined witness',
      code: 5188,
      declared: [
        'trait Pure { confined fn run(self: Self) -> Int }',
        'fn run(self: Plain) -> Int: 1',
      ],
      asserted: 'Pure',
    },
    {
      what: 'an ambiguous witness',
      code: 5101,
      declared: [
        'trait Run { fn run(self: Self) -> Int }',
        'fn run(self: Plain) -> Int: 1',
        'fn run(self: Plain) -> Int: 2',
      ],
      asserted: 'Run',
    },
    {
      what: 'a missing associated type',
      code: 5101,
      declared: [
        'trait Seq { type Item\nfn first(self: Self) -> Item }',
        'fn first(self: Plain) -> Int: 1',
      ],
      asserted: 'Seq',
    },
    {
      what: 'a shape with several entries',
      code: 5134,
      declared: ['shape Pair { a: Int, b: Int }'],
      asserted: 'Pair',
    },
  ])('reports $what as the bound would', ({ code, declared, asserted }) => {
    const byClause = reportsOf([...declared, `struct Plain implements ${asserted} { a: Int }`]);
    const byBound = reportsOf([
      ...declared,
      `struct Need<T: ${asserted}> { v: T }`,
      'struct Plain { a: Int }',
      'fn f(x: Need<Plain>): ()',
    ]);
    const ofCode = (reports: typeof byClause) => reports.filter(([each]) => each === code);
    expect(ofCode(byClause)).toHaveLength(1);
    expect(ofCode(byClause)).toEqual(ofCode(byBound));
  });

  it('reports a union of marks in a trait argument as the bound would (5615)', () => {
    const trait = 'trait Producer<K in Persistence> { K fn produce(self: Self) -> Int }';
    const byClause = reportsOf([trait, 'struct Plain implements Producer<Live | Ista> { n: Int }']);
    const byBound = reportsOf([trait, 'fn f<T: Producer<Live | Ista>>(x: T): ()']);
    expect(byClause.filter(([code]) => code === 5615)).toEqual(byBound);
  });

  it('judges a generic type at its own parameters only', () => {
    expect(codesOf(['struct Box<T> implements Sendable { v: T }'])).toEqual([5101]);
    expect(codesOf(['struct Box<T: Sendable> implements Sendable { v: T }'])).toEqual([]);
  });

  it('reports a clause once however often its type is used', () => {
    const main = [
      'struct A implements Stringable { n: Int }',
      'fn f(a: A, b: A, c: Array<A>, d: A?): ()',
    ];
    expect(codesOf(main)).toEqual([5101]);
  });

  it('words an unmet trait with its `@OnUnmet`', () => {
    const [[, message] = [0, '']] = reportsOf([
      ...declarations,
      'struct Plain implements Shows { n: Int }',
    ]);
    expect(message).toContain("Plain can't be shown");
  });
});
