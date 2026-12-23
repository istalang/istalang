/**
 * One function type for both spellings of an async one (§6.4): `ista async fn(A) -> R` and
 * `fn(A) -> Future<R, Ista>` resolve to one type, one key and one text, whatever `A` and `R` are.
 * What async function types fit and refuse is a conformance test
 * (test/conformance/06-functions/04-function-types-and-closures/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';
import { typeKeys } from '../../identity/type-keys/index.ts';
import { typeText } from '../../text/type-text.ts';

/** Written types, a function type parenthesized wherever another type holds it. */
const written: fc.Arbitrary<string> = fc.letrec<{ type: string }>((tie) => ({
  type: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constantFrom('Int', 'String', 'Unit', 'Int?', 'Bool'),
    tie('type').map((type) => `Array<${type}>`),
    tie('type').map((type) => `Future<${type}, Ista>`),
    fc.tuple(tie('type'), tie('type')).map(([first, second]) => `(${first}, ${second})`),
    fc.tuple(tie('type'), tie('type')).map(([taken, given]) => `(fn(${taken}) -> ${given})`),
    fc
      .tuple(tie('type'), tie('type'))
      .map(([taken, given]) => `(sendable ista async fn(${taken}) -> ${given})`),
  ),
})).type;

/** The types of a function's parameters written `types`, and what checking it reported. */
function resolved(types: readonly string[]) {
  const parameters = types.map((type, index) => `p${index}: ${type}`).join(', ');
  const program = stdProgramOf({ 'main.ista': `fn f(${parameters}):\n  ()\n` });
  const checker = checkProgram(program);
  const [declaration] = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
  return {
    types: checker.parametersOf(declaration as FunctionDeclaration).map(({ type }) => type),
    diagnostics: checker.diagnosticsOf(idOf('main.ista')),
  };
}

describe('the two spellings of an async function type', () => {
  it('are one type, with one key and one text, in both kinds', () => {
    fc.assert(
      fc.property(fc.constantFrom('live', 'ista'), written, written, (kind, taken, given) => {
        const { types, diagnostics } = resolved([
          `${kind} async fn(${taken}) -> ${given}`,
          `${kind} fn(${taken}) -> Future<${given}, ${kind === 'live' ? 'Live' : 'Ista'}>`,
        ]);
        const [async, plain] = types;
        expect(diagnostics).toEqual([]);
        expect(async && typeKeys.typeKey(async)).toBe(plain && typeKeys.typeKey(plain));
        expect(async && typeText(async)).toBe(plain && typeText(plain));
      }),
      { numRuns: 30 },
    );
  });
});
