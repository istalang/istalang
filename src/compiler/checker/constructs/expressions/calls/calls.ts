/**
 * Calls (§6.1, §6.2, §8.2): the callee names a set of candidates, and the arguments' types choose
 * one (resolution/). A callee is written as:
 *
 * - a function's name, plain or through a namespace (`m.f()`), which looks only in that module,
 *   with no argument-dependent lookup (§13.1);
 * - a type and a static function (`Duration.zero()`, `T.zero()`, `time.Duration.zero()`);
 * - a type alone, a conversion (`Float(3)`), which calls the type's static `from` (§8.4);
 * - a variant with fields, bare or qualified (`Ok(v)`, `Verdict.Rejected(by: "legal")`), which
 *   calls its constructor (structs/variants.ts, §5.3), its one candidate, as any generic call.
 *   A function value's parameters are known before its arguments, so each argument by position
 *   is checked against its parameter's type (expressions/calls/value-calls.ts).
 *
 * - a method called on a receiver (`x.f()`): a function whose first parameter is `self`, found by
 *   its name where the call is written and through the receiver's type (argument-dependent
 *   lookup), with the receiver as its first argument (§6.2). Which overload the receiver's type
 *   picks decides whether `self` is a reference, and only then must the receiver be a place that
 *   may change.
 * - a function value: a variable, a field of the receiver or what its getter or keyed index gives
 *   (§5.2, §10.2), or any other expression of a function type
 *   (constructs/expressions/calls/value-calls.ts), or of an optional one, called as `f?.(…)`, a
 *   link of an optional chain (access/optionals.ts). `x.f()` naming both a field or a getter and a
 *   method of `x`'s type is ambiguous, so it is reported; `(x.f)()` calls what the field holds or
 *   the getter gives.
 *
 * An argument written `&x` passes the place `x` by reference, which must be a place that may change
 * (resolution/calls/places.ts). A named argument fills the parameter of its name, and a spread a
 * rest parameter (§6.1, resolution/choosing/binding/binding.ts). An argument given by position
 * after a named one was reported by the parser, so it counts as the error type: the call still
 * checks its arguments and records the candidates a tool shows while the call is being written, and
 * reports nothing more.
 *
 * A call may give a trailing lambda after its arguments (`Call.trailing`, §6.5), which binding
 * gives the function's last parameter, so every form of callee above may take one.
 */

import { staticName } from '../../../../../foundation/language/names/static-names.ts';
import { conversionFunction } from '../../../../../foundation/language/well-known/implicit-calls.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { isOptionallyChained } from '../../../../syntax/expressions/access/chains.ts';
import type { MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import { misplacedArgument } from '../../../../syntax/expressions/calls/arguments.ts';
import type { Call } from '../../../../syntax/expressions/calls/index.ts';
import {
  calledName,
  callTypeArguments,
  writtenArgumentsOf,
} from '../../../../syntax/expressions/calls/readings.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  resolveCall,
  type WrittenArgument,
  type WrittenCall,
} from '../../../resolution/calls/resolve/index.ts';
import { staticTargetOf } from '../../../resolution/choosing/argument-homes.ts';
import { callableThrough } from '../../../resolution/choosing/candidates.ts';
import { valuedMember } from '../../../resolution/choosing/members/member-clashes.ts';
import { staticCandidates } from '../../../resolution/choosing/static-candidates.ts';
import { mentionsError } from '../../../types/parts/type-parts.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { accessOwner, namedType } from '../../../types/written/names/named-types.ts';
import { variantsSharingName } from '../../variants/bare-variants.ts';
import { namedCandidates } from '../access/function-values/named-candidates.ts';
import { insideOptional } from '../access/inside-optional.ts';
import { keyMissed, missedStatic, readsNothing, recordFieldRead } from '../access/member-access.ts';
import { stoppedOperation } from '../stopped-operations.ts';
import { checkVariantCall } from '../structs/variants.ts';
import { writtenArgument } from './call-arguments.ts';
import { type CalleeRead, calleeRead, type MemberRead, type NamedEntity } from './callee-reads.ts';
import { methodsFor } from './method-receivers.ts';
import { checkValueCall, valueParameterTypes } from './value-calls.ts';

/**
 * Checks a call in the current constraint scope (wiring/body/scopes/constraint-scope/index.ts); one
 * continuing an optional chain, whose value the chain carries and wraps (access/optionals.ts), in a
 * scope of its own, once what it is called on is read.
 */
export function checkCall(context: BodyContext, node: Call, expected: Type | undefined): Type {
  const read = calleeRead(context, node);
  const check = () => checkCallMade(context, node, expected, read);
  return isOptionallyChained(node) ? context.scopes.isolated(check) : check();
}

/**
 * Checks a call whose callee's value, if it has one, is read: its arguments, then what it calls.
 * One that can't be made gives the error type where its arguments go (`BodyContext.abandon`).
 */
function checkCallMade(
  context: BodyContext,
  node: Call,
  expected: Type | undefined,
  read: CalleeRead,
): Type {
  const misplaced = misplacedArgument(node.arguments);
  const typeArguments = callTypeArguments(node)?.map((argument) => context.resolveType(argument));
  const calleeType = read.kind === 'named' ? undefined : read.type;
  const known = valueParameterTypes(calleeType, node, typeArguments);
  const arguments_ = writtenArgumentsOf(node);
  const written = arguments_.map((argument, index): WrittenArgument => {
    if (argument === misplaced) {
      return { ...writtenArgument(context, argument, undefined), type: errorType };
    }
    if (argument.kind === 'Spread' && mayFillContext(calleeType, index === arguments_.length - 1)) {
      // A struct spread whole, which fills the context (context-spreads.ts), not its items.
      const type = context.expression(argument.expression);
      return { node: argument.expression, passing: 'value', type, isSpread: true };
    }
    return writtenArgument(context, argument, known[index]);
  });
  const call: WrittenCall = { node, expected, typeArguments, written };
  const type = calledBy(context, call, read);
  // Whatever refused the call: a callee that isn't a function or has no such member reports
  // before resolving, abandoning nothing; a resolved call's own abandoning, repeated, is a no-op.
  if (type.kind === 'error') {
    context.scopes.abandon(call.written.map((argument) => argument.type));
  }
  return type;
}

/**
 * Whether a call's spread, `isLast` of its arguments, may fill the context of a callee of
 * `calleeType`, a function value's taking one, rather than spread items (§6.1).
 */
function mayFillContext(calleeType: Type | undefined, isLast: boolean): boolean {
  return isLast && calleeType?.kind === 'function' && calleeType.context !== undefined;
}

/** What `call` calls, by what was read of its callee. */
function calledBy(context: BodyContext, call: WrittenCall, read: CalleeRead): Type {
  switch (read.kind) {
    case 'value':
      return checkValueCall(context, call, calledName(call.node), read.type);
    case 'member':
      return callMethod(context, call, read);
    default:
      return callNamed(context, call, read.callee, read.entity);
  }
}

/** A function named: plain, through a namespace, a type's static function or a variant. */
function callNamed(
  context: BodyContext,
  call: WrittenCall,
  callee: Identifier | MemberAccess,
  entity: NamedEntity | undefined,
): Type {
  if (callee.kind === 'Identifier') {
    return callEntity(context, call, callee, entity);
  }
  const nothing = readsNothing(context, call.node, callee);
  if (nothing !== undefined) {
    return nothing;
  }
  // Read even where the member names an entity: reading the type written records it, which tools
  // read (`Shape` of `Shape.Circle(1)`, completion's statics and variants).
  const owner = accessOwner(context, callee);
  if (entity !== undefined) {
    return callEntity(context, call, callee, entity);
  }
  return callStatic(
    context,
    call,
    owner ?? unreachable('A member call named reads a type or a namespace.'),
    callee.member.text,
  );
}

/**
 * `x.f(…)`: `f` called with `x` as its `self` (§6.2); also as a link of an optional chain, which
 * calls it on the value inside and never through `&self` (access/optionals.ts). A field or a getter
 * of that name gives a function value to call instead (§6.4), read before the arguments
 * (`calledValue`); either beside a method of that name is ambiguous.
 */
function callMethod(context: BodyContext, call: WrittenCall, read: MemberRead): Type {
  const { checker } = context;
  const { access: callee, receiver: lookedUp, argument, members, clash } = read;
  const receiver = callee.target;
  const receiverType = lookedUp.type;
  const stopped = stoppedOperation(context, call.node, [{ node: receiver, type: receiverType }]);
  if (stopped !== undefined) {
    return stopped;
  }
  if (clash !== undefined) {
    context.report(clash);
    return errorType;
  }
  if (valuedMember(members) !== undefined) {
    if (members.field !== undefined) {
      recordFieldRead(context, callee, members.field);
    }
    const value = read.type ?? errorType;
    context.recordType(callee, value);
    return checkValueCall(context, call, callee, value);
  }
  const name = callee.member.text;
  const { methods, receiving } = methodsFor(context, name, lookedUp, call);
  const candidates = callableThrough(checker, callee, methods);
  const insideReceiver = () => insideOptional(receiver.span, receiving, '.');
  if (candidates.length === 0) {
    // A receiver settled by a choice made now that nothing decided yet was reported where it was
    // left open (Rule 2), as any other error it holds was where it arose.
    if (!mentionsError(receiving)) {
      context.report(
        methods.length > 0
          ? checkerDiagnostics.receiverNotPlace(receiver.span, name)
          : (insideReceiver() ??
              keyMissed(context, callee.member, receiving) ??
              checkerDiagnostics.noMember(callee.member.span, typeText(receiving), name)),
      );
    }
    return errorType;
  }
  return resolveCall(context, {
    site: call.node,
    recorded: call.node,
    name,
    candidates,
    arguments: [argument, ...call.written],
    typeArguments: call.typeArguments,
    expected: call.expected,
    form: 'call',
    receiver,
    hint: insideReceiver,
  });
}

function callEntity(
  context: BodyContext,
  call: WrittenCall,
  callee: Identifier | MemberAccess,
  entity: NamedEntity | undefined,
): Type {
  const name = callee.kind === 'Identifier' ? callee.text : callee.member.text;
  switch (entity?.kind) {
    case 'functions': {
      const candidates = namedCandidates(
        context,
        callee,
        entity,
        call.written.map((argument) => argument.type),
      );
      return resolve(context, call, name, candidates);
    }
    case undefined:
      return errorType;
    case 'variant':
    case 'variants':
      return checkVariantCall(context, call, callee, entity);
    case 'type':
    case 'primitive': {
      // A trait names no type, so nothing converts into it (§8.2): it can't be called.
      const owner = namedType(context, callee);
      if (owner !== undefined) {
        return callStatic(context, call, owner, conversionFunction);
      }
      break;
    }
    default:
      break;
  }
  context.report(checkerDiagnostics.notCallable(callee.span, name));
  return errorType;
}

/** A static call of `name` through the type `owner` (§6.2), a conversion being one (§8.4). */
function callStatic(context: BodyContext, call: WrittenCall, owner: Type, name: string): Type {
  const { checker, module } = context;
  const target = staticTargetOf(checker, owner);
  const candidates = target === undefined ? [] : staticCandidates(checker, module, target, name);
  if (candidates.length === 0) {
    const callee = calledName(call.node);
    const written = callee.kind === 'MemberAccess' ? callee.target : callee;
    const bare = written.kind === 'Identifier' ? written : undefined;
    const qualified =
      name === conversionFunction && bare !== undefined
        ? variantsSharingName(context, bare.text, call.expected)
        : [];
    if (bare !== undefined && qualified.length > 0) {
      // A bare name a variant shares with a type binds to the type (§5.3), whose conversion
      // was never meant.
      context.report(checkerDiagnostics.variantSharesTypeName(bare.span, bare.text, qualified));
      return errorType;
    }
    const missed = { node: call.node, written, name, at: call.node.span };
    return missedStatic(context, missed, owner);
  }
  return resolve(context, call, staticName(typeText(owner), name), candidates);
}

function resolve(
  context: BodyContext,
  call: WrittenCall,
  name: string,
  candidates: Parameters<typeof resolveCall>[1]['candidates'],
): Type {
  return resolveCall(context, {
    site: call.node,
    recorded: call.node,
    name,
    candidates,
    arguments: call.written,
    typeArguments: call.typeArguments,
    expected: call.expected,
    form: 'call',
  });
}
