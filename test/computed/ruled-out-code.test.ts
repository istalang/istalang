/**
 * Code a pass rules out (spec §11.2 field loops, §11.1 `if` and `match`): a loop over a struct with no
 * fields still checks its body once, as code that never runs, its key and value of type `Never`,
 * whose operations report nothing (§4.1), so a mistake that doesn't depend on a field is still found,
 * and nothing runs.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { codesOf } from '../../src/compiler/checker/check.test-kit.ts';
import { mainGives } from '../main-runs.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';
import { type GeneratedField, generatedFieldsArbitrary } from './computed.test-kit.ts';

/** Code that type-checks only for a field of `type`, reading its value `v`. */
function onlyFor(type: GeneratedField['type'], v: string): string {
  switch (type) {
    case 'Int':
      return `\`\${${v} + 1}\``;
    case 'String':
      return `\`\${${v}.length()}\``;
    default:
      return `\`\${not ${v}}\``;
  }
}

describe('the commute law for decided conditions', () => {
  it('agrees: a generic loop instantiated, the loop over the struct, and the body by hand', {
    timeout: longTestTimeout,
  }, async () => {
    const fieldsAndTarget = generatedFieldsArbitrary.chain((fields) =>
      fc.tuple(fc.constant(fields), fc.constantFrom(...fields.map((f) => f.name))),
    );
    await fc.assert(
      fc.asyncProperty(fieldsAndTarget, async ([fields, name]) => {
        const targetType = fields.find((f) => f.name === name)?.type ?? 'Int';
        const code = (v: string) => onlyFor(targetType, v);
        const constraint = fields.map((f) => `${f.name}: ${f.type}`).join(', ');
        const value = `Gen{${fields.map((f) => `${f.name}: ${f.value}`).join(', ')}}`;
        const declarations = [
          `struct Gen { ${constraint} }`,
          `fn generic<S: { ${constraint} }>(s: S) -> String:`,
          '  let out = "-"',
          '  for k, v in ...s:',
          `    if k == "${name}": out = ${code('v')}`,
          '  out',
          'fn concrete(s: Gen) -> String:',
          '  let out = "-"',
          '  for k, v in ...s:',
          `    if k == "${name}": out = ${code('v')}`,
          '  out',
          'fn byHand(s: Gen) -> String:',
          '  let out = "-"',
          ...fields
            .map((f) => f.name)
            .sort()
            .map((field) => `  if "${field}" == "${name}": out = ${code(`s.${field}`)}`),
          '  out',
        ];
        const body = `\`\${generic(${value})}|\${concrete(${value})}|\${byHand(${value})}\``;
        const [generic, concrete, byHand] = String(
          await mainGives('String', body, ...declarations),
        ).split('|');
        expect([generic, byHand]).toEqual([concrete, concrete]);
        expect(codesOf(...declarations).filter((each) => each !== 5421 && each !== 5009)).toEqual(
          [],
        );
      }),
      { numRuns: 12 },
    );
  });
});
