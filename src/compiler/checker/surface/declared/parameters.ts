/**
 * How later phases and tools read a declared function's parameters: which positions reach and its
 * signature shows, all but the hidden ones (`SignatureParameter.hidden`); and which it owns, their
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
 * A function's hidden parameter is its `__context` (§6.1, proposal 24): the struct of its context,
 * derived from the parameter the parser added (parser/grammar/parts/implicit-contexts.ts)
 * wherever it is needed, never stored. It is what its `using` clause writes, with `__caller:
 * Caller?` beside its fields where a named function's body reads `__caller`, the prelude's `Caller`
 * given here rather than written, since a module may name another `Caller`. A clause naming a type
 * parameter has fields only an instantiation decides, so nothing can be put beside them: such a
 * function reading `__caller` is reported, its context the error type.
 */

import { callerParameter, wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import type { Checker, NestedParameter, SignatureParameter } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { optionalOf } from '../../types/algebra/index.ts';
import { anonymousStructType } from '../../types/type/fields/anonymous-structs.ts';
import type { Passing } from '../../types/type/functions/passing.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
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

/** A parameter a signature shows, with its index among all of them (`Checker.parametersOf`). */
export interface ShownParameter extends SignatureParameter {
  /** What a table over every parameter, such as `parameterDefaultsOf`, is indexed by. */
  readonly index: number;
}

/** The parameters of `declaration` positions reach and its signature shows: all but the hidden. */
export function shownParametersOf(
  checker: Pick<Checker, 'parametersOf'>,
  declaration: FunctionDeclaration,
): readonly ShownParameter[] {
  return checker
    .parametersOf(declaration)
    .flatMap((parameter, index) => (parameter.hidden ? [] : [{ ...parameter, index }]));
}

/** Whether `node`, a function's hidden `__context`, binds `__caller`, which its body reads. */
export function bindsCaller(node: Parameter): boolean {
  const { pattern } = node;
  return (
    pattern?.kind === 'StructPattern' &&
    pattern.fields.some(
      (field) => field.kind === 'BindFieldPattern' && field.field.text === callerParameter,
    )
  );
}

/** The type of `node`, a function's `__context` (the banner). */
export function contextStructOf(checker: CheckerContext, module: ModuleId, node: Parameter): Type {
  // The node is its function's or lambda's own field, beside the clause it holds.
  const owner = parentOf(checker.inputs.treeOf(module), node);
  const using =
    owner?.kind === 'FunctionDeclaration' || owner?.kind === 'Lambda'
      ? owner.using
      : unreachable('A function or a lambda holds its context.');
  const written =
    using === undefined
      ? undefined
      : clauseContext({ checker, module }, using, (shape) => checker.resolveType(module, shape));
  const caller: readonly FieldMember[] = bindsCaller(node)
    ? [{ name: callerParameter, type: callerType(checker) }]
    : [];
  if (written === undefined) {
    return anonymousStructType(node, caller);
  }
  if (caller.length === 0 || written.kind === 'error') {
    return written;
  }
  if (written.kind !== 'anonymous') {
    // Reported once, the error type its `__caller` then reads.
    checker.report(module, checkerDiagnostics.callerBesideOpenContext((using ?? node).span));
    return errorType;
  }
  return anonymousStructType(node, [...written.fields, ...caller]);
}

/** `Caller?`, the prelude's `Caller` (§6.1). */
function callerType(checker: Pick<CheckerContext, 'wellKnownType' | 'typeRules'>): Type {
  return optionalOf(checker.wellKnownType(wellKnown.caller) ?? errorType, checker.typeRules);
}
