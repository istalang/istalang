/**
 * A local's type arguments its declaration didn't fix are decided by its uses (proposal 21, Rule 3):
 * what flows in bounds them from below, a place they are read into from above, and a receiver takes
 * them as they are; one nothing bounds is `Never` where its type stays in its function, error 5300 at
 * its literal where it flows out, and uses no one type allows are an error at the later one, naming
 * the earlier. Once a body has settled them, no fact it answers holds one: not a node's type, a
 * declared one, nor a call's type arguments as lowering closes them.
 */

import { describe, expect, it } from 'vitest';
import { runPrograms } from '../../../../../test/corpus/programs.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { programModule } from '../../../program/program.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import { bodyOf, nodesUnder } from '../../../syntax/tree/index.ts';
import { reported } from '../../check.test-kit.ts';
import { checkProgram } from '../../check.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { instantiatingTypesOf } from '../../surface/resolved-call.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { Type } from '../../types/type/index.ts';

const { emptyCollection, localUses } = checkerDiagnostics;

describe("a local's open type arguments", () => {
  it.each([
    [
      'pushed values join',
      'fn f() -> Array<Int?>:\n  let xs = []\n  xs.push(1)\n  xs.push(none)\n  xs',
    ],
    ['none bound is Never', 'fn f() -> Int:\n  const xs = []\n  xs.length()'],
    [
      'an upper bound takes what no join does',
      'fn takes(a: Array<Int | String>) -> Int: a.length()\nfn f() -> Int:\n  let xs = []\n  xs.push(1)\n  xs.push("a")\n  takes(xs)',
    ],
    [
      "a holder's mark is the least its uses allow",
      "import holder from 'lifetimes'\nista fn work() -> Int: 1\nista fn f():\n  const hold = holder()\n  hold.it work()",
    ],
  ])('are decided by their uses: %s', (_case, text) => {
    expect(reported(text).codes).toEqual([]);
  });

  it.each([
    ['into an inferred result', 'fn f():\n  const xs = []\n  xs', '[]'],
    ['as an inferred result', 'fn f(): []', '[]'],
    ["as a parameter's default", 'fn f(xs = [:]): xs.size()', '[:]'],
  ])('are error 5300 at the literal flowing out with no bound: %s', (_case, text, literal) => {
    expect(reported(text)).toEqual({ codes: [emptyCollection.code], spanTexts: [literal] });
  });

  it('report uses no one type allows at the later use', () => {
    const text = 'fn f():\n  let xs = []\n  const found = xs.includes("a")\n  xs.push(1)';
    expect(reported(text)).toEqual({ codes: [localUses.code], spanTexts: ['xs.push(1)'] });
  });
});

describe('a settled body', () => {
  it.each(runPrograms)('holds no open variable in $name', ({ text }) => {
    const program = stdProgramOf({ main: text });
    const checker = checkProgram(program);
    const { tree } = programModule(program, idOf('main'));
    const open = functionsOf(tree.root).flatMap((declaration) => {
      const body = checker.bodyOf(declaration);
      const written = bodyOf(tree, declaration);
      if (body === undefined || written === undefined) {
        return [];
      }
      const closed = (type: Type) => substitute(type, body.substitution, checker.typeRules);
      return nodesUnder(tree, written).flatMap((node) => {
        const types = [
          ...('kind' in node ? [body.typeOf(node as never)] : []),
          ...(node.kind === 'Identifier' ? [body.declaredTypeOf(node)] : []),
          ...[body.resolved.get(node as never)].flatMap((call) =>
            call === undefined ? [] : instantiatingTypesOf(call).map(closed),
          ),
        ];
        return types
          .filter((type): type is Type => type !== undefined && mentionsAnyVariable(type))
          .map((type) => `${'text' in node ? node.text : node.kind}: ${typeText(type)}`);
      });
    });
    expect(open).toEqual([]);
  });
});
