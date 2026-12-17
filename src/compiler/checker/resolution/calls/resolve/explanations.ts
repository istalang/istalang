/**
 * Why a call no candidate takes isn't made, as precisely as its candidates allow: with one
 * candidate, what exactly doesn't fit it, as choosing decided it, so an explanation never disagrees
 * with the choice; a call to run later that no candidate can take, that alone (§6.5); else no
 * overload taking what it was given.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { primitiveOnceSpelled } from '../../../../../foundation/language/primitives.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { calledName, endsInShortForm } from '../../../../syntax/expressions/calls/readings.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { concerning } from '../../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  type FunctionNaming,
  isCalling,
  type ResolvedSite,
} from '../../../surface/calls/call-sites.ts';
import { memberUnionOf } from '../../../types/conditions/reading/guarantees.ts';
import { misfitOf } from '../../../types/fitting/fit/index.ts';
import { memberMismatch } from '../../../types/fitting/member-arguments.ts';
import { isPlaceholder } from '../../../types/inference/variables.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { argumentListText } from '../../applying/argument-fit.ts';
import { explainedCaptures } from '../../applying/captured-sends.ts';
import type { BindingFailure } from '../../choosing/binding/binding.ts';
import type { Inapplicability, Misfit } from '../../choosing/binding/call-arguments.ts';
import type { CallRequest, WrittenArgument } from './index.ts';

/**
 * With one function, the report says what exactly doesn't fit: the `reason` it was refused for.
 */
export function explain(
  context: BodyContext,
  request: ExplainedCall,
  reason: Inapplicability,
): void {
  const { site, name } = request;
  switch (reason.kind) {
    case 'arity':
    case 'unnamed':
    case 'twice':
    case 'missing':
    case 'spread':
    case 'packNamed':
    case 'takesNoTrailing':
      context.report(bindingReport(request, reason));
      return;
    case 'pack':
      context.report(packReport(request, reason));
      return;
    case 'packTypeArgument':
    case 'typeArgumentCount':
      context.report(
        typeArgumentsReport(site.span, name, reason, request.typeArguments?.length ?? 0),
      );
      return;
    case 'reference': {
      const at = request.arguments[reason.index]?.node.span ?? site.span;
      context.report(checkerDiagnostics.passing(at, name, reason.index + 1, reason.reference));
      return;
    }
    case 'conflict':
      context.report(checkerDiagnostics.cannotInfer(site.span, name, reason.parameter.name.text));
      return;
    case 'severalMembers':
      context.report(severalMembersReport(context, request, reason));
      return;
    case 'arguments':
      explainMisfits(context, request, reason.misfits);
      return;
    default: {
      const unexplained: never = reason;
      unreachable(`No explanation for ${JSON.stringify(unexplained)}.`);
    }
  }
}

/** Reports why no candidate takes the call: the refusal meant (`meantReason`), else that none does. */
export function explainNone(
  context: BodyContext,
  request: CallRequest,
  reasons: readonly Inapplicability[],
): void {
  const { site, name, candidates } = request;
  const reason = meantReason(candidates.length, reasons);
  if (reason !== undefined) {
    explain(context, request, reason);
  } else if (candidates.length === 0 && request.form === 'call') {
    const primitive = primitiveOnceSpelled(name);
    context.report(
      primitive === undefined
        ? checkerDiagnostics.noFunctionNamed(site.span, name)
        : checkerDiagnostics.lowercaseConversion(site.span, name, primitive),
    );
  } else if (request.form === 'operator') {
    context.report(
      checkerDiagnostics.operatorTypes(
        site.span,
        name,
        request.arguments.map(({ type }) => (type === undefined ? '_' : typeText(type))),
      ),
    );
  } else {
    const [first] = request.arguments;
    const onUnion = first?.type?.kind === 'union';
    context.report(noOverloadTakes(request, onUnion));
  }
}

/**
 * The refusal that says why the call fails, when one does: its one candidate's; that it passes a
 * trailing lambda, where no candidate takes one, whatever else each refuses; or, of several, the
 * one candidate that takes the call's shape, its arguments' count, names and type arguments, as
 * Swift and Rust single it out (B239). Undefined when several might be meant.
 */
function meantReason(
  candidates: number,
  reasons: readonly Inapplicability[],
): Inapplicability | undefined {
  const [first] = reasons;
  if (candidates === 1 && reasons.length === 1) {
    return first;
  }
  if (reasons.length > 0 && reasons.every(({ kind }) => kind === 'takesNoTrailing')) {
    return first;
  }
  const shaped = reasons.filter((reason) => !refusesShape(reason));
  const [only] = shaped;
  return shaped.length === 1 && reasons.length === candidates ? only : undefined;
}

/** Whether `reason` refuses the call's shape, rather than what its arguments are. */
function refusesShape({ kind }: Inapplicability): boolean {
  switch (kind) {
    case 'arity':
    case 'unnamed':
    case 'twice':
    case 'missing':
    case 'spread':
    case 'packNamed':
    case 'takesNoTrailing':
    case 'typeArgumentCount':
    case 'packTypeArgument':
      return true;
    case 'reference':
    case 'conflict':
    case 'severalMembers':
    case 'pack':
    case 'arguments':
      return false;
    default: {
      const unexplained: never = kind;
      return unreachable(`No shape reading for ${unexplained}.`);
    }
  }
}

/** That no function of the call's name takes its arguments, about their types. */
function noOverloadTakes(request: ExplainedCall, onUnion = false): Diagnostic<AnchoredSpan> {
  const { site, name, arguments: given } = request;
  const diagnostic = checkerDiagnostics.noMatchingOverload(
    site.span,
    name,
    argumentListText(given),
    onUnion,
  );
  return concerning(diagnostic, { involves: given.flatMap(({ type }) => type ?? []) });
}

/** A call as a report about it reads it: where, of what name, with what written. */
/** A call explained, or a naming of a function as a value, which no function taking none fits. */
type ExplainedCall = Pick<CallRequest, 'name' | 'arguments' | 'typeArguments'> & {
  readonly site: ResolvedSite | FunctionNaming;
};

/** The report saying why a call's arguments can't fill its one function's parameters (§6.1). */
function bindingReport(request: ExplainedCall, reason: BindingFailure): Diagnostic<AnchoredSpan> {
  const { site, name } = request;
  switch (reason.kind) {
    case 'arity': {
      const count = request.arguments.length;
      const expected = count > reason.maximum ? reason.maximum : reason.minimum;
      const atLeast = reason.maximum === Number.POSITIVE_INFINITY;
      return checkerDiagnostics.argumentCount(site.span, name, expected, count, atLeast);
    }
    case 'unnamed':
      return checkerDiagnostics.noParameterNamed(namedAt(request, reason.name), name, reason.name);
    case 'twice':
      return checkerDiagnostics.givenTwice(namedAt(request, reason.name), reason.name);
    case 'missing':
      return checkerDiagnostics.missingArgument(site.span, name, reason.name);
    case 'spread': {
      const spread = request.arguments.find((argument) => argument.isSpread === true);
      return checkerDiagnostics.spreadWithoutRest(spread?.node.span ?? site.span, name);
    }
    case 'packNamed':
      return checkerDiagnostics.packNamed(namedAt(request, reason.name), reason.name);
    case 'takesNoTrailing': {
      const at = isCalling(site) ? calledName(site).span : site.span;
      return endsInShortForm(site)
        ? checkerDiagnostics.missingComma(at)
        : checkerDiagnostics.takesNoTrailing(at, name);
    }
    default: {
      const unhandled: never = reason;
      return unhandled;
    }
  }
}

/** The report saying why a pack's arguments, or a written pack, don't fill it (§8.1). */
function packReport(
  request: ExplainedCall,
  reason: Extract<Inapplicability, { kind: 'pack' }>,
): Diagnostic<AnchoredSpan> {
  const { site } = request;
  const at = request.arguments[reason.index]?.node.span ?? site.span;
  const { expected, found } = reason;
  return found === undefined
    ? checkerDiagnostics.packArguments(at, typeText(expected))
    : checkerDiagnostics.packMismatch(at, typeText(expected), typeText(found));
}

/** Where the argument named `name` is written; the call, if none is. */
function namedAt(request: ExplainedCall, name: string): AnchoredSpan {
  const named = request.arguments.findLast((argument) => argument.name?.text === name);
  return named?.name?.span ?? request.site.span;
}

/**
 * Each argument that doesn't fit its parameter, reported as a mismatch; one its scope would have
 * checked once it knew what the call expects of it, a placeholder
 * (wiring/body/scopes/constraint-scope/index.ts), is checked against the type it didn't take, which
 * says why. With nothing reported that way, no function of the name takes the arguments.
 */
function explainMisfits(
  context: BodyContext,
  request: ExplainedCall,
  misfits: readonly Misfit[],
): void {
  const before = context.checker.errorCount();
  for (const { index, expected, memberOf } of misfits) {
    const argument = request.arguments[index];
    const found = argument?.literal ?? argument?.type;
    if (argument !== undefined && memberOf !== undefined && found !== undefined) {
      context.report(
        memberMismatch(argument.node.span, {
          parameter: typeText(expected),
          union: memberOf,
          found,
          several: false,
        }),
      );
    } else if (argument !== undefined) {
      explainMisfit(context, argument, expected);
    }
  }
  if (context.checker.errorCount() === before) {
    context.report(noOverloadTakes(request));
  }
}

/**
 * Why `argument` doesn't fit where `expected` is: a closure by what it captures, where that is why
 * (§6.4); else as its type misfits.
 */
function explainMisfit(context: BodyContext, argument: WrittenArgument, expected: Type): void {
  const { type, node } = argument;
  if (explainedCaptures(context, node, expected)) {
    return;
  }
  if (type !== undefined && !isPlaceholder(type)) {
    const { checker, module } = context;
    const producer = checker.producerOf(module, node, type);
    context.report(misfitOf(checker.fitting, node.span, producer, expected));
  } else {
    // Checked on its own, as nothing the scope holds tells it what to be.
    context.expectSettled(node, expected);
  }
}

/** The report that an argument gave a member parameter several members of its union (§8.1). */
function severalMembersReport(
  context: BodyContext,
  request: ExplainedCall,
  { index, parameter, found }: Extract<Inapplicability, { kind: 'severalMembers' }>,
): Diagnostic<AnchoredSpan> {
  const at = request.arguments[index]?.node.span ?? request.site.span;
  return memberMismatch(at, {
    parameter: parameter.name.text,
    union: memberUnionOf(context.checker.conditionOf(parameter)),
    found,
    several: true,
  });
}

/**
 * Why the `count` type arguments written for `name` don't suit it (`typeArgumentsInapplicability`):
 * too few or too many, the bound passed named, or one for a pack that isn't a tuple type.
 */
export function typeArgumentsReport(
  at: AnchoredSpan,
  name: string,
  reason: Extract<Inapplicability, { kind: 'typeArgumentCount' | 'packTypeArgument' }>,
  count: number,
): Diagnostic<AnchoredSpan> {
  if (reason.kind === 'packTypeArgument') {
    return checkerDiagnostics.packTypeArgument(
      at,
      reason.parameter.name.text,
      typeText(reason.type),
    );
  }
  const expected = count > reason.maximum ? reason.maximum : reason.minimum;
  return checkerDiagnostics.typeArgumentCount(at, name, expected, count);
}
