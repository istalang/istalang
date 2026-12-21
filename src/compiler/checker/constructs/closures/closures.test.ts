/**
 * Lambdas, local functions and function values (§6.4) through the checker. What each nested
 * function captures is a property over nesting: a variable is captured by exactly the functions
 * between its declaration and its use. What closures accept and refuse is a conformance test
 * (`test/conformance/06-functions/04-function-types-and-closures/`).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { Program } from '../../../program/program.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import { checkProgram } from '../../wiring/program/program-checking.ts';

/**
 * A function `f` whose body nests `depth` lambdas, each returning the next; `x` is declared as a
 * changing `let` at level `declared` (0 being `f`'s own body) and read by the innermost one.
 */
function nested(depth: number, declared: number): string {
  const levelBody = (level: number): string => {
    const inner = level === depth ? 'x' : `fn(): ${levelBody(level + 1)}`;
    return level === declared ? `{ let x = 0; x = 1; ${inner} }` : inner;
  };
  const own = declared === 0 ? '  let x = 0\n  x = 1\n' : '';
  return `fn f():\n${own}  const g = fn(): ${levelBody(1)}`;
}

/** Every lambda in the function `f` of `program`'s main module, outermost first. */
function lambdasIn(program: Program, f: FunctionDeclaration): readonly Lambda[] {
  const { tree } = programModule(program, idOf('main.ista'));
  return nodesUnder(tree, f).filter((node): node is Lambda => node.kind === 'Lambda');
}

describe('captures', () => {
  it('are exactly the functions between a declaration and its use, the variable in a cell', () => {
    fc.assert(
      fc.property(
        fc
          .integer({ min: 1, max: 5 })
          .chain((depth) => fc.tuple(fc.constant(depth), fc.integer({ min: 0, max: depth - 1 }))),
        ([depth, declared]) => {
          const program = stdProgramOf({ 'main.ista': nested(depth, declared) });
          const checker = checkProgram(program);
          const module = program.modules.get(idOf('main.ista'));
          const f = module?.tree.root.items[0] as FunctionDeclaration;
          const body = checker.bodyOf(f);
          const lambdas = lambdasIn(program, f);
          const captured = lambdas.map((lambda) =>
            (body?.functionOf(lambda)?.captures ?? []).find(
              ({ entity }) => entity.name.text === 'x',
            ),
          );
          expect(checker.diagnosticsOf(idOf('main.ista'))).toEqual([]);
          expect(captured.map((each) => each !== undefined)).toEqual(
            lambdas.map((_, index) => index + 1 > declared),
          );
          const innermost = captured.at(-1);
          expect(innermost !== undefined && body?.inCell(innermost.entity.name)).toBe(true);
        },
      ),
    );
  });
});

describe('captures across modules', () => {
  it('never take a top-level name, though another module declares it where the body stands', () => {
    const padding = `# ${'x'.repeat(100)}`;
    const other = `${padding}\nconst limit = 10`;
    const main = `from '/pkg/other' import limit\nfn f() -> Int:\n  const read = fn(): limit\n  const pad = "${'x'.repeat(other.length)}"\n  read()`;
    const program = stdProgramOf({ 'main.ista': main, 'other.ista': other });
    const checker = checkProgram(program);
    const f = program.modules.get(idOf('main.ista'))?.tree.root.items[1] as FunctionDeclaration;
    const [read] = lambdasIn(program, f);
    expect(checker.diagnosticsOf(idOf('main.ista'))).toEqual([]);
    expect(read !== undefined && checker.bodyOf(f)?.functionOf(read)?.captures).toEqual([]);
  });
});
