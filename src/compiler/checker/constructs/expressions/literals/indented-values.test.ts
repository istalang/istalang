/**
 * Indented values (proposal 5 §1, note 11): the commutation property against brace and bracket
 * literals, over generated values. What each indented value builds and refuses is a conformance
 * test (test/conformance/03-literals-and-values/02-indented-values/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../../../../test/timeouts.ts';
import { reportedNothing } from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { lines } from '../../../../parser/parse.test-kit.ts';
import { programModule } from '../../../../program/modules.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import { reported } from '../../../check.test-kit.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import type { Type } from '../../../types/type/index.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';

function constantTypeOf(source: string, name = 'target'): Type | undefined {
  const program = stdProgramOf({ 'main.ista': source });
  const checker = checkProgram(program);
  const module = idOf('main.ista');
  const { tree } = programModule(program, module);
  const identifier = nodesUnder(tree, tree.root).find(
    (each): each is Identifier => each.kind === 'Identifier' && each.text === name,
  );
  return identifier === undefined ? undefined : checker.constantNamed(module, identifier)?.type;
}

describe('commutation property: indented values vs brace and bracket literals (§1, note 11)', () => {
  interface GeneratedValue {
    readonly type: string;
    readonly braced: string;
    readonly indented: (depth: number) => string;
  }

  const leafValues: fc.Arbitrary<GeneratedValue> = fc.oneof(
    fc
      .integer({ min: -50, max: 50 })
      .map((n) => ({ type: 'Int', braced: String(n), indented: () => String(n) })),
    fc
      .constantFrom('"alpha"', '"beta"', '""')
      .map((s) => ({ type: 'String', braced: s, indented: () => s })),
    fc.boolean().map((b) => ({ type: 'Bool', braced: String(b), indented: () => String(b) })),
  );

  const nestedValues: fc.Arbitrary<GeneratedValue> = fc.letrec<{ val: GeneratedValue }>((tie) => ({
    val: fc.oneof(
      { depthSize: 'small' },
      leafValues,
      fc.tuple(tie('val'), tie('val')).map(
        ([first, second]): GeneratedValue => ({
          type: `{ a: ${first.type}, b: ${second.type} }`,
          braced: `struct{a: ${first.braced}, b: ${second.braced}}`,
          indented: (depth: number) => {
            const pad = ' '.repeat(depth);
            return `\n${pad}a: ${first.indented(depth + 2)}\n${pad}b: ${second.indented(depth + 2)}`;
          },
        }),
      ),
      fc.array(leafValues, { minLength: 1, maxLength: 3 }).map((items): GeneratedValue => {
        const elemType = items[0]?.type ?? 'Int';
        const sameTyped = items.filter((item) => item.type === elemType);
        return {
          type: `Array<${elemType}>`,
          braced: `[${sameTyped.map((item) => item.braced).join(', ')}]`,
          indented: (depth: number) => {
            const pad = ' '.repeat(depth);
            return `\n${sameTyped.map((item) => `${pad}- ${item.indented(depth + 2)}`).join('\n')}`;
          },
        };
      }),
      fc.tuple(leafValues, leafValues).map(([first, second]): GeneratedValue => {
        const valType = first.type;
        const sec = second.type === valType ? second : first;
        return {
          type: `Map<String, ${valType}>`,
          braced: `["k1": ${first.braced}, "x-k2": ${sec.braced}]`,
          indented: (depth: number) => {
            const pad = ' '.repeat(depth);
            return `\n${pad}"k1": ${first.indented(depth + 2)}\n${pad}"x-k2": ${sec.indented(depth + 2)}`;
          },
        };
      }),
    ),
  })).val;

  it('checks to the same type and runs to the same value whether written indented or with braces/brackets', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(nestedValues, async (generated) => {
        const source = lines(
          `const firstVal: ${generated.type} = ${generated.braced}`,
          `const secondVal: ${generated.type} = ${generated.indented(2)}`,
        );
        expect(reported(source)).toEqual(reportedNothing);
        const typeA = constantTypeOf(source, 'firstVal');
        const typeB = constantTypeOf(source, 'secondVal');
        expect(typeA && typeB && sameNormalForm(typeA, typeB)).toBe(true);
        expect(await mainGives('Bool', 'firstVal == secondVal', source)).toBe(true);
      }),
      { numRuns: 35 },
    );
  });
});
