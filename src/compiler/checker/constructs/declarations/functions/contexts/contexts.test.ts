/**
 * A function's solved context (contexts.ts) across edits: a body starting or stopping to read
 * `__caller` beside a written clause re-checks the context, as a fresh check gives it; an edit to a
 * callee's body solves its callers' contexts again, cut off where the solution stays. And the two
 * passes a body is checked in (constructs/declarations/body-passes.ts) stay apart: a final pass
 * reading what its provisional one couldn't checks the body again, its lambdas capturing anew.
 */

import { expect, it } from 'vitest';
import { stdProgramOf } from '../../../../../binder/bind.test-kit.ts';
import { contextEntity } from '../../../../../binder/entities/implicit-parameters.ts';
import { programModule } from '../../../../../program/modules.ts';
import { idOf } from '../../../../../program/program.test-kit.ts';
import type { Program } from '../../../../../program/program.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import { nodesUnder } from '../../../../../syntax/tree/traversal.ts';
import type { Checker } from '../../../../check.ts';
import { contextFieldsOf } from '../../../../types/fitting/fit/conversions/contexts.ts';
import { checkProgram } from '../../../../wiring/program/program-checking.ts';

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
  const [written] = declared;
  expect(
    written?.kind === 'written' && contextFieldsOf(written.type)?.map(({ name }) => name),
  ).toEqual(['g']);
});

/** `main` checked after `previous`, with the functions whose body each pass checked, by pass. */
function revised(main: string, previous?: Program) {
  const program = stdProgramOf({ main }, previous);
  const checked: { readonly table: string; readonly name: string }[] = [];
  const checker = checkProgram(program, {
    previous,
    observe: (table, key) => {
      if (table === 'bodies' || table === 'provisional bodies') {
        checked.push({ table, name: (key as FunctionDeclaration).name.text });
      }
    },
  });
  checker.diagnosticsOf(idOf('main'));
  return { program, checker, checked };
}

/** `main`'s function `name` in `program`. */
function functionNamed(program: Program, name: string): FunctionDeclaration {
  const found = programModule(program, idOf('main')).tree.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === name,
  );
  if (found === undefined) {
    throw new Error(`'${name}' is declared.`);
  }
  return found;
}

/** The names of the context `name` takes, as `checker` solves it. */
function solvedNames(checker: Checker, program: Program, name: string): readonly string[] {
  const context = checker.contextParameterOf(functionNamed(program, name))?.type;
  return (contextFieldsOf(context) ?? []).map((field) => field.name);
}

it("solves a caller's context again where only its callee's body changed, cut off where it stays", () => {
  const head = 'fn reads() using{x: Int} -> Int: x\nfn f() -> Int: g()\n';
  const first = revised(`${head}fn g() -> Int: 1\n`);
  expect(solvedNames(first.checker, first.program, 'f')).toEqual([]);
  const needing = revised(`${head}fn g() -> Int: reads()\n`, first.program);
  expect(solvedNames(needing.checker, needing.program, 'f')).toEqual(['x']);
  const alike = revised(`${head}fn g() -> Int: reads() + 1\n`, needing.program);
  expect(solvedNames(alike.checker, alike.program, 'f')).toEqual(['x']);
  expect(alike.checked.filter(({ name }) => name === 'f')).toEqual([]);
});

it("solves a local function's callers again where only a callee's body changed", () => {
  // `h` is solved from records its enclosing body's pass keeps, which the edit leaves unchecked.
  const head = 'fn reads() using{x: Int} -> Int: x\nfn f() -> Int:\n  fn h() -> Int: g()\n  h()\n';
  let previous: Program | undefined;
  for (const [body, names] of [
    ['1', []],
    ['reads()', ['x']],
    ['1', []],
  ] as const) {
    const next = revised(`${head}fn g() -> Int: ${body}\n`, previous);
    expect(solvedNames(next.checker, next.program, 'f')).toEqual(names);
    previous = next.program;
  }
});

it('checks a body again where its provisional pass read an inferred context, apart', () => {
  const main =
    'fn reads() using{x: Int} -> Int: x\nfn f() -> Array<Int>: [1].map(fn(n): reads())\n';
  // The provisional pass captures no context its open frame would provide: only the final one does.
  const { program, checker } = revised(main);
  const f = functionNamed(program, 'f');
  const body = checker.bodyOf(f);
  const lambda = nodesUnder(programModule(program, idOf('main')).tree, f).find(
    (node) => node.kind === 'Lambda',
  );
  const captured = lambda?.kind === 'Lambda' ? body?.functionOf(lambda)?.captures : undefined;
  expect(captured?.map(({ entity }) => entity)).toEqual([contextEntity(idOf('main'), f)]);
});
