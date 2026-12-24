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
import { membersOf, type Type } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';
import { isPrimitive } from '../../types/type/primitives.ts';
import { exportedFunctions } from './argument-homes.ts';
import type { Candidate } from './candidates.ts';

const names: ReadonlySet<string> = new Set(Object.values(recordingFunctions));

/** Whether `name` is one of the functions a type records an operator by. */
export function isRecordingFunction(name: string): name is RecordingFunction {
  return names.has(name);
}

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

/** Whether a value of `type` may be of a recording type: it is one, or a union holding one. */
export function mayRecord(checker: CheckerContext, type: Type): boolean {
  return membersOf(type).some((member) => isRecording(checker, member));
}

/**
 * The recording type a side of `and`, `or` or `not` holds, and whether it is always of it, rather
 * than a `Bool` at times, as `flag or c` is; undefined for a side of any other type.
 */
export interface RecordedSide {
  readonly type: Type;
  readonly always: boolean;
}

export function recordedSide(checker: CheckerContext, type: Type): RecordedSide | undefined {
  const members = membersOf(type);
  const others = members.filter((member) => !isPrimitive(baseOf(member), 'Bool'));
  const [recorded] = others;
  return recorded !== undefined && others.length === 1 && isRecording(checker, recorded)
    ? { type: recorded, always: members.length === 1 }
    : undefined;
}
