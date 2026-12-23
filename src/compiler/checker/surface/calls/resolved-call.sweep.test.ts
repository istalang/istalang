/**
 * A body's calls as lowering reads them (CheckedBody), through the passes of the field loops
 * around them, over every corpus run program: every call a clean program writes resolves to a
 * function or is recorded as a call of a function value, so lowering never reads a missing record
 * as either; but for `Expired()`, which names a variant without fields, its value (§5.3), and is
 * neither.
 */

import { describe, expect, it } from 'vitest';
import { runPrograms } from '../../../../../test/conformance/harness/tree.ts';
import { isError } from '../../../../foundation/diagnostics/diagnostic.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import type { Call } from '../../../syntax/expressions/calls/index.ts';
import { bodyOf } from '../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { Checker } from '../../check.ts';
import { checkProgram } from '../../wiring/program/program-checking.ts';
import type { JoinedBody } from '../denotation.ts';
import { variantOfName } from '../fields/named-variants.ts';

/** Whether `call` names a variant without fields, bare or qualified, as checking chose it. */
function namesFieldlessVariant(checker: Checker, body: JoinedBody, call: Call): boolean {
  return variantOfName({ checker, module: idOf('main'), body }, call)?.variant.fields.length === 0;
}

describe('a checked body', () => {
  it.each(runPrograms)('records each call $name writes as resolved or a value call', ({ text }) => {
    const program = stdProgramOf({ main: text });
    const checker = checkProgram(program);
    const { tree } = programModule(program, idOf('main'));
    const unrecorded = functionsOf(tree.root).flatMap((declaration) => {
      const written = bodyOf(tree, declaration);
      if (checker.bodyOf(declaration) === undefined || written === undefined) {
        return [];
      }
      // A call inside a field loop is recorded per pass, as lowering reads it.
      return nodesUnder(tree, written).filter((node) => {
        const body = checker.lookup.bodyHolding(idOf('main'), node);
        return (
          node.kind === 'Call' &&
          body !== undefined &&
          body.callsAt(node).length > 0 === body.valueCalls.has(node) &&
          !namesFieldlessVariant(checker, body, node)
        );
      });
    });
    // A run program may carry warnings its markers name; only an error refuses it.
    expect(checker.diagnosticsOf(idOf('main')).filter(isError)).toEqual([]);
    expect(unrecorded.map(({ span }) => span.from)).toEqual([]);
  });
});
