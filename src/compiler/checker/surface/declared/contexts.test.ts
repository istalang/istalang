/**
 * A function's solved context (contexts.ts) across edits: a body starting or stopping to read
 * `__caller` beside a written clause re-checks the context, as a fresh check gives it.
 */

import { expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { Program } from '../../../program/program.ts';
import { checkProgram } from '../../check.ts';
import { contextFieldsOf } from '../../types/fitting/fit/conversions/contexts.ts';

/** The names of the context `f`, `main`'s first item, takes in `program`, checked after `previous`. */
function contextNames(program: Program, previous: Program | undefined): readonly string[] {
  const checker = checkProgram(program, { previous });
  const [f] = programModule(program, idOf('main')).tree.root.items;
  if (f?.kind !== 'FunctionDeclaration') {
    throw new Error('A function is declared first.');
  }
  return (contextFieldsOf(checker.contextParameterOf(f)?.type) ?? []).map(({ name }) => name);
}

it('re-checks a clause beside which an edited body starts or stops reading __caller', () => {
  let previous: Program | undefined;
  for (const [body, names] of [
    ['none', ['g']],
    ['__caller', ['__caller', 'g']],
    ['none', ['g']],
  ] as const) {
    const main = `fn f() using{g: Int} -> Caller?: ${body}\n`;
    const program = stdProgramOf({ main }, previous);
    expect(contextNames(program, previous)).toEqual(names);
    expect(contextNames(program, previous)).toEqual(
      contextNames(stdProgramOf({ main }), undefined),
    );
    previous = program;
  }
});

it('declares a context of the head alone: written, inferred, or none for an extern', () => {
  const main = [
    'fn written() using{g: Int} -> Caller?: __caller',
    'fn inferred() -> Caller?: __caller',
    'extern fn host() -> Int',
  ].join('\n');
  const program = stdProgramOf({ main });
  const checker = checkProgram(program);
  const declared = programModule(program, idOf('main')).tree.root.items.flatMap((item) =>
    item.kind === 'FunctionDeclaration' ? [checker.declaredContextOf(item)] : [],
  );
  expect(declared.map((each) => each?.kind)).toEqual(['written', 'inferred', undefined]);
  const written = declared[0];
  expect(
    written?.kind === 'written' && contextFieldsOf(written.type)?.map(({ name }) => name),
  ).toEqual(['g']);
});
