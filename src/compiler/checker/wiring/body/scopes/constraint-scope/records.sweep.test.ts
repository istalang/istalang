/**
 * A body's records hold no variable of the constraint scopes that made them, over every program of
 * the conformance tree, valid or not.
 */

import { describe, expect, it } from 'vitest';
import {
  invalidPrograms,
  runPrograms,
} from '../../../../../../../test/conformance/harness/tree.ts';
import { longTestTimeout } from '../../../../../../../test/timeouts.ts';
import { stdProgramOf } from '../../../../../binder/bind.test-kit.ts';
import { programModule } from '../../../../../program/modules.ts';
import { idOf } from '../../../../../program/program.test-kit.ts';
import { functionsOf } from '../../../../../syntax/declarations/field-defaults.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type { SyntaxNode } from '../../../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../../../syntax/tree/traversal.ts';
import { expressionHandlers } from '../../../../constructs/expressions/expressions.ts';
import { mentionsAnyVariable } from '../../../../types/inference/variables.ts';
import { checkProgram } from '../../../program/program-checking.ts';

describe('records', () => {
  /** Whether `node` is an expression, whose type a body records. */
  const isExpression = (node: SyntaxNode): node is Expression =>
    Object.hasOwn(expressionHandlers, node.kind);

  it('never keep a variable, over the corpus', { timeout: longTestTimeout }, () => {
    for (const { text } of [...runPrograms, ...invalidPrograms]) {
      const program = stdProgramOf({ 'main.ista': text });
      const checker = checkProgram(program);
      const { tree } = programModule(program, idOf('main.ista'));
      for (const declaration of functionsOf(tree.root)) {
        const body = checker.bodyOf(declaration);
        const open = nodesUnder(tree, declaration)
          .filter(isExpression)
          .filter((node) =>
            [body?.typeOf(node), body?.expectedOf(node)].some(
              (type) => type !== undefined && mentionsAnyVariable(type),
            ),
          );
        expect(open.map((node) => node.kind)).toEqual([]);
      }
    }
  });
});
