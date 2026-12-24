/**
 * A function named as a value, checked (§6.4): the one the name means where its value is wanted,
 * chosen as constructs/expressions/access/function-values/named-functions.ts chooses it, then
 * instantiated against what is expected of it, made a closure with no captures and recorded as a
 * site at the expression naming it, type arguments and all, a variant's constructor (§5.3) as any
 * function, which tools read the variant it builds from.
 *
 * - Type arguments written after the name are a call's (§8.1): with one function, type arguments
 *   it can't take are reported as its call would report them.
 * - A name none of whose functions is chosen is reported: as needing a function type where none
 *   is expected, else as fitting none of the one expected; a lone function that doesn't fit is its
 *   own value, which the expected type reports as any value's.
 * - A struct without fields named with type arguments is its value of that instance (§5.2), as
 *   bare it is the expected one's (../names.ts): `Holds<Int>`.
 * - Type arguments after a name of anything else are reported, once the name is checked as it
 *   would be alone; a type's or a variant's without fields, which only a literal or a call gives
 *   type arguments (§5.2, §5.3), isn't checked alone, where type arguments would be asked of the
 *   type or enum.
 */

import { qualifiedPath } from '../../../../../syntax/expressions/access/index.ts';
import type { TypeApplication } from '../../../../../syntax/expressions/calls/index.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { bodySite } from '../../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { judgedOnceSettled } from '../../../../resolution/applying/call-marks.ts';
import { explain } from '../../../../resolution/calls/resolve/explanations.ts';
import { callMade } from '../../../../resolution/choosing/calls-made.ts';
import type { Application } from '../../../../resolution/choosing/choice.ts';
import type { FunctionNaming } from '../../../../surface/calls/call-sites.ts';
import { expectedFunction, writtenNominal } from '../../../../types/fitting/expected/index.ts';
import type { Admits } from '../../../../types/fitting/expected/member-taken.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { type FunctionType, isNominalEntity, type Type } from '../../../../types/type/index.ts';
import { errorType, expectsError } from '../../../../types/type/primitives.ts';
import { checkKeyArguments } from '../../../../types/written/keys/key-types.ts';
import { fieldlessStructOf } from '../../../../types/written/names/named-types.ts';
import {
  chosenValue,
  findsParameters,
  functionsAccepted,
  instantiatedValue,
  type MadeValue,
  meantFunctions,
} from './named-functions.ts';
import { type NamedFunctions, namedFunctions } from './naming.ts';
import { ownChoice } from './own-choice.ts';

/** The type of the function `named` names as a value; the error type after a report. */
export function checkFunctionValue(
  context: BodyContext,
  named: NamedFunctions,
  expected: Type | undefined,
): Type {
  const { site } = named;
  const shape = expectedFunction(expected);
  const application = chosenValue(context, named, shape);
  if (application === undefined) {
    if (!expectsError(expected)) {
      reportUnchosen(context, named, shape);
    }
    return errorType;
  }
  const at = bodySite(context, site);
  return recordedValue(
    context,
    site,
    application,
    instantiatedValue(context, application, at, shape?.result),
  );
}

/**
 * The type of the function value `site` names, `application` made as `made`, recorded as the
 * site's call; the error type when it couldn't be made, which its site reported.
 */
export function recordedValue(
  context: BodyContext,
  site: FunctionNaming,
  application: Application,
  made: MadeValue | undefined,
): Type {
  if (made === undefined) {
    return errorType;
  }
  // A function named as a value calls nothing yet (Rule 4: holding isn't calling).
  if (site.kind === 'TypeApplication') {
    checkKeyArguments(
      context,
      application.candidate.declaration,
      site.typeArguments,
      made.instantiation.typeArguments,
    );
  }
  context.calls.recordValue(site, callMade(application, made.instantiation));
  // Its type arguments a local's uses still decide are judged once they have, as a call's are.
  judgedOnceSettled(context, bodySite(context, site), {
    signature: application.signature,
    typeArguments: made.instantiation.typeArguments,
  });
  return made.type;
}

/**
 * The type of `node`, a name given type arguments, as a value: the function it names, instantiated
 * with them (§8.1), or the struct without fields it names, of that instance (§5.2); the error type
 * after a report.
 */
export function checkAppliedFunction(
  context: BodyContext,
  node: TypeApplication,
  expected: Type | undefined,
): Type {
  const named = namedFunctions(context, node);
  if (named !== undefined && named.candidates(expected).length > 0) {
    return checkFunctionValue(context, named, expected);
  }
  const { target } = node;
  const lastWritten = target.kind === 'Identifier' ? target : target.member;
  const entity = context.entityOf(lastWritten);
  if (
    entity?.kind === 'type' &&
    isNominalEntity(entity) &&
    fieldlessStructOf(context.checker, entity) !== undefined
  ) {
    const written = node.typeArguments.map((argument) => context.resolveType(argument));
    return writtenNominal(context, node.span, entity, {
      types: written,
      nodes: node.typeArguments,
    });
  }
  const isNamedAlone = entity?.kind !== 'variant' && entity?.kind !== 'type';
  if (!isNamedAlone || context.expression(target, expected).kind !== 'error') {
    const name = (qualifiedPath(target) ?? [lastWritten]).map(({ text }) => text).join('.');
    context.report(checkerDiagnostics.typeArgumentsOnValue(target.span, name));
  }
  return errorType;
}

/**
 * Which types the functions `node` names can take as an argument when the call decides which
 * (`functionsAccepted`); undefined when it names none, or a function of one type of its own.
 */
export function namedFunctionsAccepted(
  context: BodyContext,
  node: FunctionNaming,
): Admits | undefined {
  const functions = namedFunctions(context, node);
  return functions === undefined ? undefined : functionsAccepted(context, functions);
}

/**
 * Reports why `named` gives no value where `shape` is expected: the type arguments written for its
 * one function, which it can't take; else that it needs a function type; that several of its
 * functions may be a `shape` whose parameters a call is still finding, each named where declared,
 * a prelude one too (§6.4); or that it fits none of `shape`.
 */
function reportUnchosen(
  context: BodyContext,
  named: NamedFunctions,
  shape: FunctionType | undefined,
): void {
  const { site, name, written } = named;
  const [only, ...others] = named.candidates(shape);
  const isOne = written !== undefined && only !== undefined && others.length === 0;
  const choice = isOne ? ownChoice(context, only, named) : undefined;
  const [reason] = choice?.kind === 'none' ? choice.reasons : [];
  if (reason !== undefined) {
    explain(context, { site, name, arguments: [], typeArguments: written }, reason);
    return;
  }
  if (shape === undefined) {
    context.report(checkerDiagnostics.functionValueUnchosen(site.span, name));
    return;
  }
  const expected = typeText(shape);
  const isFinding = findsParameters(shape);
  const meant = isFinding ? meantFunctions(context, named, shape) : [];
  if (meant.length < 2) {
    context.report(checkerDiagnostics.functionValueMisfit(site.span, name, expected, isFinding));
    return;
  }
  const { checker, module } = context;
  checker.report(module, {
    ...checkerDiagnostics.functionValueUnchosen(site.span, name, expected),
    related: meant.map(({ declaration }) => ({
      message: `'${name}' may be this one`,
      module: checker.moduleOf(declaration),
      span: declaration.name.span,
    })),
  });
}
