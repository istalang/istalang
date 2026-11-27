/**
 * The type of each part a flow reads (§4.5; proposal 21, Rule 6): a tuple item read through a
 * difference or a recursive type has the type of the tuple the value is laid out as.
 */

import { describe, expect, it } from 'vitest';
import type { FlowFunction } from '../../../surface/flow/flow-ir.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { subjectFlow } from './flow.test-kit.ts';

/** The type of each tuple item `flow` reads, in order. */
function itemTypesRead(flow: FlowFunction): readonly string[] {
  return flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation) => {
      if (operation.op !== 'read' || operation.part.kind !== 'step') {
        return [];
      }
      if (typeof operation.part.step !== 'number') {
        return [];
      }
      const type = flow.values[operation.into]?.type;
      return [type === undefined ? 'unknown' : typeText(type)];
    }),
  );
}

const pair = 'fn pair() -> (Int, Int) - (0, 0): (1, 2)';
const list = 'type List = (Int, List?)\nfn list() -> List: (1, none)';

describe("a flow's tuple item reads", () => {
  it("reads a difference's items as its left side's (bug 4)", () => {
    const flow = subjectFlow('const t = pair()\nconst (a, b) = t', [pair]);
    expect(itemTypesRead(flow)).toEqual(['Int', 'Int']);
  });

  it("reads a recursive type's items as it unfolds", () => {
    const flow = subjectFlow('const t = list()\nconst (a, b) = t', [list]);
    expect(itemTypesRead(flow)[0]).toBe('Int');
  });

  it.each([
    ['a difference', pair, 'pair()'],
    ['a recursive type', list, 'list()'],
  ])('reads an item of %s as the item it is (control)', (_, declaration, made) => {
    const flow = subjectFlow(`const t = ${made}\nconst a = t.0`, [declaration]);
    expect(itemTypesRead(flow)).toEqual(['Int']);
  });
});
