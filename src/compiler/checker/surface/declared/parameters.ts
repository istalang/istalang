/**
 * How later phases and tools read a declared function's parameters: which positions reach and its
 * signature shows, its written ones, its `__context` apart (`Checker.contextParameterOf`); and
 * which it owns, their
 * values handed over by the call (proposal 25B, rule 3; definition/instructions/calls.ts `handed`):
 * a `mut` or `esc` one, whose callee changes or keeps its own holder of the value, so a caller
 * passing its last use hands it over instead of keeping a second holder. The one rule lowering's
 * frames and calls and the checker's copy demands read.
 *
 * - **One a call may leave out too:** the call hands over what it gives; its prologue computes
 *   the default only where it gives none (§6.1), so the parameter owns its value on every path.
 * - **Never a rest parameter's,** which takes no word (§6.1), nor an extern's: a native holds what
 *   it keeps itself (§5.5), so its every argument is borrowed.
 *
 * A function's hidden parameter is its `__context` (§6.1, proposal 24), its context apart
 * (../../constructs/declarations/functions/contexts/contexts.ts), bound after its written ones.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { UnwrittenParameter } from '../../../syntax/expressions/closures/unwritten-parameters.ts';
import type { UsingClause } from '../../../syntax/types/signatures.ts';
import type { NestedParameter, SignatureParameter } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { optionalOf } from '../../types/algebra/index.ts';
import { type Passing, plainValue } from '../../types/type/functions/passing.ts';
import type { Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import { clauseContext } from '../../types/written/context-clauses.ts';

/** Whether a call passing `passing` hands its argument over (the banner). */
export function handsOver(passing: Passing): boolean {
  return passing.kind === 'value' && (passing.mut || passing.esc);
}

/** Whether a code entry owns `parameter`, its call handing its value over (the banner). */
export function ownsParameter(parameter: NestedParameter): boolean {
  return handsOver(parameter.passing) && parameter.rest === undefined;
}

/**
 * What a function's code binds as it starts, in its flow's order: its written `parameters`, then
 * its `__context` (§6.1), `context`, where it takes one.
 */
export function codeParameters<Written, Context>(
  parameters: readonly Written[],
  context: Context | undefined,
): readonly (Written | Context)[] {
  return context === undefined ? parameters : [...parameters, context];
}

/** A function's context as its head declares it (the banner). */
export type DeclaredContext =
  | { readonly kind: 'written'; readonly type: Type }
  | { readonly kind: 'inferred' };

/** `Caller?`, the prelude's `Caller`, the type a read of `__caller` takes (§6.1). */
export function callerType(checker: Pick<CheckerContext, 'wellKnownType' | 'typeRules'>): Type {
  return optionalOf(checker.wellKnownType(wellKnown.caller) ?? errorType, checker.typeRules);
}

/** A function's or a lambda's `__context`, held by the parameter binding makes for it. */
export type ContextParameter = SignatureParameter<UnwrittenParameter>;

/** A `__context` held by `holder`, of `type`. */
export function contextParameter(holder: UnwrittenParameter, type: Type): ContextParameter {
  return { node: holder, type, passing: plainValue, rest: undefined };
}

/** The context `clause`, a `using` clause in `module`, writes (types/written/context-clauses.ts). */
export function writtenClauseContext(
  checker: CheckerContext,
  module: ModuleId,
  clause: UsingClause,
): Type {
  return clauseContext({ checker, module }, clause, (shape) => checker.resolveType(module, shape));
}
