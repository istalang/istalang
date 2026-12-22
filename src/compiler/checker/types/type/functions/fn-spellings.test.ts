/**
 * One function type, `Fn<Args, Result, Mark, Send>` (§6.4, proposal 8, Rule 4): every other
 * spelling is its sugar, so each resolves to the type, key and text of its `Fn` spelling; `Args` is
 * a tuple, `(A,)` for one parameter, with `&T` items for parameters taken by reference; a type
 * whose slots are variables is written as `Fn`. What `Fn`s and mark heads check and refuse is a
 * conformance test, in test/conformance/06-functions/04-function-types-and-closures/ and
 * test/conformance/09-marks/02-mark-parameters/.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { TypeAliasDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';
import { typeKeys } from '../../identity/type-keys/index.ts';
import { typeText } from '../../text/type-text.ts';

/** Types a parameter or a result may be written as. */
const written = fc.constantFrom('Int', 'String', 'Int?', 'Array<Int>', '(Int, String)');

/** How an item may be passed, as written before its type. */
const writtenPassings = fc.constantFrom('', '&', 'mut ', 'esc ', 'mut esc ');

/** A parameter: a word written only on a type that takes one (§6.1), an `Int` never. */
const writtenParameter = fc
  .record({ type: written, passing: writtenPassings })
  .map(({ type, passing }) =>
    ['Array<Int>', '(Int, String)'].includes(type) || passing === '&'
      ? { type, passing }
      : { type, passing: '' },
  );

/** A function type's parts, from which both of its spellings are written. */
const parts = fc
  .record({
    parameters: fc.array(writtenParameter, { maxLength: 3 }),
    result: written,
    mark: fc.constantFrom('Never', 'Live', 'Ista'),
    send: fc.constantFrom(
      { set: 'Never', word: 'sendable' },
      { set: 'Tethered', word: 'inert' },
      { set: 'Captures', word: '' },
    ),
    isAsync: fc.boolean(),
  })
  .map((each) => ({ ...each, isAsync: each.isAsync && each.mark !== 'Never' }));

type Parts = typeof parts extends fc.Arbitrary<infer T> ? T : never;

function slots({ parameters }: Parts): readonly string[] {
  return parameters.map(({ type, passing }) => `${passing}${type}`);
}

/** `parts` written with the head's words, `sendable live async fn(A) -> R`. */
function sugar(each: Parts): string {
  const words = [
    each.send.word,
    each.mark === 'Never' ? '' : each.mark.toLowerCase(),
    each.isAsync ? 'async' : '',
  ].filter((word) => word !== '');
  return `${[...words, 'fn'].join(' ')}(${slots(each).join(', ')}) -> ${each.result}`;
}

/** `parts` written as `Fn<Args, Result, Mark, Send>`. */
function fnSpelling(each: Parts): string {
  const items = slots(each);
  const args = items.length === 1 ? `(${items[0]},)` : `(${items.join(', ')})`;
  const result = each.isAsync ? `Future<${each.result}, ${each.mark}>` : each.result;
  return `Fn<${args}, ${result}, ${each.mark}, ${each.send.set}>`;
}

/** The types top-level aliases of `spellings` stand for, and what checking them reported. */
function aliased(spellings: readonly string[]) {
  const source = spellings.map((type, index) => `type T${index} = ${type}`).join('\n');
  const program = stdProgramOf({ 'main.ista': `${source}\n` });
  const checker = checkProgram(program);
  const items = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
  return {
    types: items.map((item) => checker.aliasedType(item as TypeAliasDeclaration)),
    diagnostics: checker.diagnosticsOf(idOf('main.ista')),
  };
}

describe('every spelling of a function type', () => {
  it("is its Fn spelling's type, key and text, over parameters, marks and sendabilities", () => {
    fc.assert(
      fc.property(parts, (each) => {
        const { types, diagnostics } = aliased([sugar(each), fnSpelling(each)]);
        const [fromSugar, fromFn] = types;
        expect(diagnostics).toEqual([]);
        expect(fromSugar && typeKeys.typeKey(fromSugar)).toBe(fromFn && typeKeys.typeKey(fromFn));
        expect(fromSugar && typeText(fromSugar)).toBe(fromFn && typeText(fromFn));
      }),
      { numRuns: 40 },
    );
  });

  it('writes a type whose slots are variables as Fn', () => {
    const program = stdProgramOf({
      'main.ista': 'fn keep<T, M: Persistence, S: Captures>(f: Fn<(T,), T, M, S>): ()\n',
    });
    const checker = checkProgram(program);
    const [keep] = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
    const [f] = keep?.kind === 'FunctionDeclaration' ? checker.parametersOf(keep) : [];
    expect(f && typeText(f.type)).toBe('Fn<(T,), T, M, S>');
  });
});
