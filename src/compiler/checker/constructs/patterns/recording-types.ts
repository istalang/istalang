/**
 * Recording types (§10.2): a struct or enum whose own module declares any of the functions
 * `op_equal`, `op_less`, …, `op_and`, `op_or`, `op_not` taking it by value first, so its comparisons
 * and logic build something, as an SQL condition, rather than decide.
 *
 * - Only the declaring module's own functions count, so no import changes what `==` means for a
 *   type, and whether it records is known by its declaration alone, whatever its type arguments.
 * - None of these operators keeps its built-in meaning on such a type: one it doesn't declare, or
 *   not for the other operand, is an error, never a comparison of its fields.
 *
 * A probe: it chooses nothing and reports nothing, so asking leaves no trace.
 */

import { recordingFunctions } from '../../../../foundation/language/well-known/implicit-calls.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { RecordingFunction } from '../../../syntax/expressions/operators/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { exportedFunctions } from '../../resolution/choosing/argument-homes.ts';
import type { Candidate } from '../../resolution/choosing/candidates.ts';
import type { Type } from '../../types/type/index.ts';

/** The functions named `name` that `type`'s module declares for it; none for one not recording. */
export function recordingCandidates(
  checker: CheckerContext,
  type: Type,
  name: RecordingFunction,
): readonly Candidate[] {
  if (type.kind !== 'nominal') {
    return [];
  }
  const module = checker.moduleOf(type.entity.declaration);
  return exportedFunctions(checker, module, { kind: 'named', name }).filter(
    ({ declaration }) =>
      checker.moduleOf(declaration) === module && recordsFor(checker, declaration, type),
  );
}

/** Whether `declaration` takes by value, first, a type of the declaration `type` is of. */
function recordsFor(checker: CheckerContext, declaration: FunctionDeclaration, type: Type) {
  const [first] = checker.parametersOf(declaration);
  return (
    first?.passing.kind === 'value' &&
    first.type.kind === 'nominal' &&
    type.kind === 'nominal' &&
    first.type.entity.declaration === type.entity.declaration
  );
}

/** Whether `type` is a recording type (the banner). */
export function isRecording(checker: CheckerContext, type: Type): boolean {
  return Object.values(recordingFunctions).some(
    (name) => recordingCandidates(checker, type, name).length > 0,
  );
}
