/**
 * A trait's `extends` (§8.2) joins what its parts require to its own: a type falling short of a part
 * is reported in that part's own wording, `@OnUnmet` included, and what is printed names the trait
 * as written, never the parts it adds.
 */

import { describe, expect, it } from 'vitest';
import { diagnosedMain } from '../../../../check.test-kit.ts';

/** The message of each diagnostic `main` reports. */
function messagesOf(main: readonly string[]): readonly string[] {
  return diagnosedMain(main).diagnostics.map(({ message }) => message);
}

const declarations = [
  '@OnUnmet{message: "{Self} can\'t be shown", note: "declare toString for it"}',
  'trait Shows { fn toString(self: Self) -> String }',
  'trait Ranked extends Shows { fn rank(self: Self) -> Int }',
  'fn rankOf<T: Ranked>(item: T) -> Int: item.rank()',
  'struct Plain { n: Int }',
  'fn rank(self: Plain) -> Int: self.n',
];

describe('a trait extending another', () => {
  it("reports a part's unmet requirement in the part's own wording", () => {
    const byExtended = messagesOf([...declarations, 'fn f() -> Int: rankOf(Plain { n: 1 })']);
    const byPart = messagesOf([
      ...declarations,
      'fn shownOf<T: Shows>(item: T) -> Int: 0',
      'fn f() -> Int: shownOf(Plain { n: 1 })',
    ]);
    expect(byExtended).toEqual(byPart);
    expect(byExtended).toEqual(["Plain can't be shown"]);
  });

  it.each([
    ['fn f(item: any(Ranked & Shows)) -> Int: item', 'Expected Int, found any(Ranked).'],
    ['fn f(item: any(Shows & Ranked)) -> Int: item', 'Expected Int, found any(Ranked).'],
  ])('prints %s as the trait extending the other, in either order', (text, message) => {
    expect(messagesOf([...declarations, text])).toEqual([message]);
  });
});
