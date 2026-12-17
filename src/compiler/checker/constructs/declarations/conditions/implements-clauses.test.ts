/**
 * An `implements` clause reports a type falling short as the bound it asserts would (§8.2): the
 * same diagnostic, worded alike, a trait's `@OnUnmet` included, at the clause's part.
 */

import { describe, expect, it } from 'vitest';
import { diagnosedMain } from '../../../check.test-kit.ts';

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

  it('words an unmet trait with its `@OnUnmet`', () => {
    const [[, message] = [0, '']] = reportsOf([
      ...declarations,
      'struct Plain implements Shows { n: Int }',
    ]);
    expect(message).toContain("Plain can't be shown");
  });
});
