/**
 * Choosing among overloads (§6.3): which overload each call chooses is a conformance test
 * (test/conformance/06-functions/03-overloading/overload-choice.ista); here, that the choice never
 * depends on the order the overloads are declared in, as a property shuffling that module's
 * declarations, and that ranking asks how an argument fits only to break a tie earlier ranks leave.
 */

import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { conformanceFiles } from '../../../../../test/conformance/harness/tree.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { parseText } from '../../../parser/parse.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { extentIn } from '../../../syntax/tree/traversal.ts';
import { checkedApart, reported } from '../../check.test-kit.ts';
import { typeText } from '../../types/text/type-text.ts';

const choices =
  conformanceFiles.find(({ name }) => name.endsWith('03-overloading/overload-choice.ista'))?.text ??
  '';

/** The module's top-level items, each the whole text the parser has it cover, comments left out. */
function itemsOf(text: string): readonly string[] {
  const tree = parseText(text);
  return tree.root.items.map((item) => {
    const { start, end } = extentIn(tree, item);
    return text.slice(start, end);
  });
}

/** What checking `items` in this order reports, each diagnostic as its code and span text. */
function reportsOf(items: readonly string[]): readonly string[] {
  const { codes, spanTexts } = reported(items.join('\n'));
  return codes.map((code, at) => `${code} ${spanTexts[at]}`).sort();
}

describe('overload choice', () => {
  const items = itemsOf(choices);
  const declared = reportsOf(items);

  it('is read off the conformance module whole: its items, as declared, report what it does', () => {
    expect(items.length).toBeGreaterThan(100);
    expect(declared).toEqual(reportsOf([choices]));
  });

  it("doesn't depend on the order the overloads are declared in", () => {
    fc.assert(
      fc.property(fc.shuffledSubarray([...items], { minLength: items.length }), (shuffled) => {
        expect(reportsOf(shuffled)).toEqual(declared);
      }),
      { numRuns: 8 },
    );
  });
});

/** How often checking a call `f(5)` among `overloads` asks whether an `Int` fits a type. */
function intFitsAsked(overloads: readonly string[]): number {
  const source = [...overloads, 'fn main() -> String: f(5)'].join('\n');
  const checker = checkedApart(stdProgramOf({ 'main.ista': source }));
  const fitOf = vi.spyOn(checker, 'fitOf');
  checker.diagnosticsOf(idOf('main.ista'));
  return fitOf.mock.calls.filter(([found]) => typeText(found) === 'Int').length;
}

describe('ranking the candidates that apply', () => {
  it('asks how an argument fits only to break a tie the earlier ranks leave', () => {
    const alone = intFitsAsked(['fn f(a: Int) -> String: "c"']);
    const beatingGeneric = intFitsAsked([
      'fn f<T>(a: T) -> Bool: true',
      'fn f(a: Int) -> String: "c"',
    ]);
    expect(beatingGeneric).toBe(alone);
  });
});
