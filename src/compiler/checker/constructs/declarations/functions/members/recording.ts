/**
 * Declaring how a type records an operator (§10.2): `op_equal`, `op_and` and their kind. Whether a
 * type records is resolution/choosing/members/recording-types.ts; this is the declaration's rule.
 *
 * - Its first parameter takes by value a struct or an enum its module declares, so no other file
 *   changes what an operator means for a type.
 * - Its result is a type no `Bool` fits, whatever its type parameters stand for: so an operator
 *   giving a `Bool` always compares, and no recorded value passes for a condition.
 */

import { recordingFunctions } from '../../../../../../foundation/language/well-known/implicit-calls.ts';
import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { RecordingFunction } from '../../../../../syntax/expressions/operators/index.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { recordingCandidates } from '../../../../resolution/choosing/members/recording-types.ts';
import { areDisjoint } from '../../../../types/algebra/questions.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { mustHold } from '../../../../types/type/answers.ts';
import { boolType } from '../../../../types/type/primitives.ts';

const names: ReadonlySet<string> = new Set(Object.values(recordingFunctions));

function isRecordingFunction(name: string): name is RecordingFunction {
  return names.has(name);
}

/** What a declaration of `node`, of `module`, asks where it records an operator. */
export function checkRecording(
  checker: CheckerContext,
  module: ModuleId,
  node: FunctionDeclaration,
): void {
  const { name } = node;
  if (node.owner !== undefined || !isRecordingFunction(name.text)) {
    return;
  }
  const [first] = checker.parametersOf(node);
  const records =
    first !== undefined &&
    recordingCandidates(checker, first.type, name.text).some(
      ({ declaration }) => declaration === node,
    );
  if (!records && first?.type.kind !== 'error') {
    checker.report(
      module,
      checkerDiagnostics.recordingOperand(first?.node.span ?? name.span, name.text),
    );
  }
  const result = checker.resultOf(node);
  const takesBool =
    checker.fitOf(boolType, result) !== undefined ||
    !mustHold(areDisjoint(boolType, result, checker.typeRules), 'fails');
  if (result.kind !== 'error' && takesBool) {
    checker.report(
      module,
      checkerDiagnostics.recordingResult(
        node.returnType?.span ?? name.span,
        name.text,
        typeText(result),
      ),
    );
  }
}
