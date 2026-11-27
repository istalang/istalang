/** A function value chooses among visible overloads. Only a written call also searches by its arguments (§13.1). */
import type { NamedFunction } from '../../../../../binder/bindings.ts';
import type { FunctionsEntity } from '../../../../../binder/entities/functions.ts';
import { namedFunctions } from '../../../../../binder/function-names.ts';
import type { MemberAccess } from '../../../../../syntax/expressions/access/index.ts';
import type { Identifier } from '../../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { type Candidate, callCandidates } from '../../../../resolution/choosing/candidates.ts';
import type { Type } from '../../../../types/type/index.ts';

/** A namespace fixes the export set. A plain name also sees the prelude and the argument homes. */
export function visibleFunctions(
  { checker, module }: Pick<BodyContext, 'checker' | 'module'>,
  callee: Identifier | MemberAccess,
  functions: FunctionsEntity,
): readonly NamedFunction[] {
  if (
    callee.kind === 'Identifier' &&
    checker.bindings.topLevelNamed(module, callee.text) === functions
  ) {
    return checker.bindings.functionsNamed(module, callee.text);
  }
  const name = callee.kind === 'MemberAccess' ? callee.member : callee;
  return namedFunctions(name.text, checker.bindings.originsOf(module, name));
}

export function namedCandidates(
  context: Pick<BodyContext, 'checker' | 'module'>,
  callee: Identifier | MemberAccess,
  functions: FunctionsEntity,
  types: readonly (Type | undefined)[],
): readonly Candidate[] {
  const named = visibleFunctions(context, callee, functions);
  return callee.kind === 'MemberAccess'
    ? named
    : callCandidates(context.checker, named, callee.text, types);
}
