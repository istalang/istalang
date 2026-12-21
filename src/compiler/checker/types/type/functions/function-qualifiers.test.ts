/**
 * `isFnDefault` restates the defaults the prelude's `Fn` declares (function-qualifiers.ts), which a
 * written `Fn<…>` takes.
 */

import { assert, describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { checkProgram } from '../../../wiring/program/program-checking.ts';
import { isFnDefault } from './function-qualifiers.ts';

/** The type of the one parameter of a function whose parameter is written `written`. */
function parameterType(written: string) {
  const program = stdProgramOf({ 'main.ista': `fn f(g: ${written}):\n  ()\n` });
  const checker = checkProgram(program);
  const [f] = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
  return checker.parametersOf(f as FunctionDeclaration)[0]?.type;
}

describe('isFnDefault', () => {
  it("holds of the kind and Send slots a written Fn<…> takes from the prelude's declaration", () => {
    const type = parameterType('Fn<(), Int>');
    assert(type?.kind === 'function');
    expect([isFnDefault('mark', type.mark), isFnDefault('send', type.send)]).toEqual([true, true]);
  });
});
