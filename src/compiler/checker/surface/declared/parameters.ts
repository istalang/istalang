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
 * A declared function's hidden parameter is its `__context` (proposal 24): the struct of its
 * context, derived from the parameter the parser added (parser/grammar/declarations/
 * implicit-contexts.ts) wherever it is needed, never stored. Its one field so far is
 * `__caller: Caller?`, the prelude's `Caller` given here rather than written, since a module may
 * name another `Caller` (§6.1).
 */

import { callerParameter, wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import type { Checker, NestedParameter, SignatureParameter } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { optionalOf } from '../../types/algebra/index.ts';
import { anonymousStructType } from '../../types/type/fields/anonymous-structs.ts';
import type { Passing } from '../../types/type/functions/passing.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';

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

/** The struct of the context `node`, a function's hidden `__context`, holds: a field per name. */
export function contextStructOf(
  checker: Pick<CheckerContext, 'wellKnownType' | 'typeRules'>,
  node: Parameter,
): Type {
  const fields = contextNames(node).map((name): FieldMember => {
    if (name !== callerParameter) {
      return unreachable('A context holds only `__caller` so far.');
    }
    const caller = checker.wellKnownType(wellKnown.caller) ?? errorType;
    return { name, type: optionalOf(caller, checker.typeRules) };
  });
  return anonymousStructType(node, fields);
}

/** Whether `declaration`'s context holds `__caller`, which its direct calls fill with a key. */
export function takesCaller(declaration: Pick<FunctionDeclaration, 'context'>): boolean {
  const { context } = declaration;
  return context !== undefined && contextNames(context).includes(callerParameter);
}

/** The names of the fields `node`, a function's hidden `__context`, binds. */
function contextNames(node: Parameter): readonly string[] {
  const { pattern } = node;
  if (pattern?.kind !== 'StructPattern') {
    return unreachable('A context parameter is the struct pattern the parser adds.');
  }
  return pattern.fields.map((field) =>
    field.kind === 'BindFieldPattern'
      ? field.field.text
      : unreachable('A context parameter binds each field by its name.'),
  );
}
