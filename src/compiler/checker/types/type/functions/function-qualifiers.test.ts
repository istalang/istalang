/**
 * `fnDefaults` restates the defaults the prelude's `Fn` declares (function-qualifiers.ts), which a
 * written `Fn<…>` takes.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { checkProgram } from '../../../check.ts';
import { fnDefaults } from './function-qualifiers.ts';

/** The type of the one parameter of a function whose parameter is written `written`. */
function parameterType(written: string) {
  const program = stdProgramOf({ 'main.ista': `fn f(g: ${written}):\n  ()\n` });
  const checker = checkProgram(program);
  const [f] = program.modules.get(idOf('main.ista'))?.tree.root.items ?? [];
  return checker.parametersOf(f as FunctionDeclaration)[0]?.type;
}

describe('fnDefaults', () => {
  it("are the kind and Send slots a written Fn<…> takes from the prelude's declaration", () => {
    expect(parameterType('Fn<(), Int>')).toMatchObject({ kind: 'function', ...fnDefaults });
  });
});
