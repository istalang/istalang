/**
 * A statically guaranteed struct supplies the first argument of an ordinary op_call (§6.2).
 * Shared structs have identity, while value structs expose their fields through the row model.
 * The overload resolver owns the same call facts and conversions as for an explicit operator.
 */

import { operatorFunctions } from '../../../../../foundation/language/well-known/implicit-calls.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { isOptionallyChained } from '../../../../syntax/expressions/access/chains.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  resolveCall,
  type WrittenArgument,
  type WrittenCall,
} from '../../../resolution/calls/resolve/index.ts';
import { callableThrough, topLevelCandidates } from '../../../resolution/choosing/candidates.ts';
import { recordRowOfPart } from '../../../types/traits/fields/field-types.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { askLaidOut } from '../../../types/type/value-guarantees.ts';

/** A struct supplies the receiver of its ordinary operator overload (§6.2).
 * Returning undefined leaves the existing non-callable diagnostic to value-call checking. */
export function callStruct(
  context: BodyContext,
  call: WrittenCall,
  callee: Expression,
  type: Type,
): Type | undefined {
  const struct = askLaidOut(
    type,
    (part) =>
      (part.kind === 'nominal' && part.entity.declaration.kind === 'SharedStructDeclaration') ||
      recordRowOfPart(context.checker, part) !== undefined,
    (answers) => answers.some(Boolean),
  );
  if (!struct) {
    return undefined;
  }
  const name = operatorFunctions.call;
  const given: WrittenArgument[] = [{ node: callee, type, passing: 'receiver' }, ...call.written];
  const candidates = topLevelCandidates(
    context.checker,
    context.module,
    name,
    given.map((argument) => argument.type),
  );
  if (!candidates.some(({ declaration }) => declaredFor(context, declaration, type))) {
    return undefined;
  }
  const through = isOptionallyChained(call.node) ? call.node : callee;
  const callable = callableThrough(context.checker, through, candidates);
  if (callable.length === 0) {
    context.report(checkerDiagnostics.receiverNotPlace(callee.span, name));
    return errorType;
  }
  return resolveCall(context, {
    site: call.node,
    recorded: call.node,
    form: 'call',
    name,
    candidates: callable,
    arguments: given,
    receiver: callee,
    typeArguments: call.typeArguments,
    expected: call.expected,
  });
}

/**
 * Whether `declaration`, an `op_call`, is declared for a value of `type`: its `self` names a struct
 * `type` is laid out as, or is generic. A struct none is declared for is no callable value, even
 * where another struct's `op_call` is visible: its call reads as calling no function (§6.2), a
 * short form after it as an item missing its comma (§6.5). One fitting no instantiation of its own
 * struct's is resolution's to explain.
 */
function declaredFor(context: BodyContext, declaration: FunctionDeclaration, type: Type): boolean {
  const self = context.checker.parametersOf(declaration)[0]?.type;
  if (self?.kind !== 'nominal') {
    return true;
  }
  return askLaidOut(
    type,
    (part) => part.kind === 'nominal' && part.entity === self.entity,
    (answers) => answers.some(Boolean),
  );
}
