/**
 * A flow's calls as the instructions they are (writer.ts): a resolved call, its function's entry
 * run with its binding (calls/emit-call.ts), passing its caller's key where its callee takes
 * `__caller` (§6.1), and a function value's, by position, its context
 * placed as every call's is (calls/contexts.ts `withContext`). A call's `&` arguments are entered as
 * places; a function value's pack spread passes its tuple's elements (§8.1). An `onAwait` gets the
 * resolver of its case (waits/index.ts).
 */

import type { Argument as DefinitionArgument } from '../../../definition/instructions/calls.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type {
  Argument,
  ContextFill,
  OperationOf,
  ValueId,
} from '../../checker/surface/flow/flow-ir.ts';
import type { ParameterSlot, Type } from '../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import { emitCall } from '../calls/call-instructions.ts';
import { type ContextGiven, calledContext, withContext } from '../calls/contexts.ts';
import { emitFunctionCall } from '../calls/emit-call.ts';
import { emitWitnessCallInto } from '../calls/fitted-calls.ts';
import { packElementsOf } from '../calls/packs.ts';
import { fittedIn } from '../functions/fits/index.ts';
import { contextRebuilt } from '../functions/fits/wrapping.ts';
import { argumentPassed } from '../functions/owned-parameters.ts';
import { listKeyOfStart } from './key-of-starts.ts';
import { passedArguments } from './places/index.ts';
import { caseResolverOf } from './waits/index.ts';
import type { FlowWriter } from './writer.ts';

/**
 * The parameters a function value of `type` takes, whose words say which arguments its call hands
 * over (functions/owned-parameters.ts); none but a function type's.
 */
function calleeParameters(type: Type): readonly ParameterSlot[] {
  return type.kind === 'function' ? type.parameters : [];
}

export function called(writer: FlowWriter, operation: OperationOf<'call'>): void {
  const { into, call, role, arguments: given, site } = operation;
  const { context } = writer;
  const { span } = site;
  const closed = context.closed(call);
  listKeyOfStart(writer, { closed, given });
  const passed = passedArguments(writer, given);
  // A case hands its resolver to what it waits on, which keeps it if it is to decide the wait.
  const done =
    role === 'onAwait'
      ? caseResolverOf(writer, { future: awaitedIn(given, span), closed }, span)
      : undefined;
  const arguments_ = done === undefined ? passed.arguments : [...passed.arguments, done];
  const toEmit = {
    span,
    call: closed,
    arguments: arguments_,
    caller: () => context.checker.callers.keyAt(context.module, site),
    context: contextGiven(writer, operation.context, span),
  };
  const result = writer.typeOf(into);
  // A call's value has the type the checker gave it, a literal perhaps, laid out as what the callee
  // gives; a requirement's witness takes and gives as a function value fitting its type does
  // (proposal 22, Rule 1), converted.
  const passedAs = given.map((argument) =>
    argument.kind === 'value' ? writer.typeOf(argument.value) : undefined,
  );
  const dst =
    call.kind === 'requirement'
      ? emitWitnessCallInto(context, toEmit, { passedAs, wanted: result })
      : emitFunctionCall(context, toEmit, result);
  passed.leave();
  writer.define(into, dst, span, operation);
  if (done !== undefined) {
    writer.context.code.letGo([done], span);
  }
}

/**
 * What a call's flow says it fills its callee's context with (`ContextFill`): the context rebuilt
 * of the struct a spread gives, or what the functions around it provide, each fitted to its field.
 */
function contextGiven(writer: FlowWriter, fill: ContextFill, span: AnchoredSpan): ContextGiven {
  if (fill.kind === 'spread') {
    const given = writer.typed(fill.value);
    return {
      kind: 'rebuilt',
      rebuilt: (wanted) => contextRebuilt(writer.context, given, wanted, span),
    };
  }
  const provided = fill.fields.map(
    ({ name, value }) =>
      [
        name,
        (wanted: Type) => fittedIn(writer.context, writer.typed(value), wanted, span),
      ] as const,
  );
  return { kind: 'provided', provided: new Map(provided) };
}

/** What an `onAwait` call, given `given`, waits on: the future it is handed first. */
function awaitedIn(given: readonly Argument[], span: AnchoredSpan): ValueId {
  const [future] = given;
  return future?.kind === 'value'
    ? future.value
    : unreachable(`What an await at ${span.from} waits on is no value.`);
}

export function calledValue(writer: FlowWriter, operation: OperationOf<'callValue'>): void {
  const { into, callee, arguments: given, spreads, site } = operation;
  const { context } = writer;
  const { span } = site;
  const passed = passedArguments(writer, given);
  const calleeType = writer.typeOf(callee);
  const parameters = calleeParameters(calleeType);
  const arguments_ = passed.arguments.flatMap((argument, index): DefinitionArgument[] => {
    const value = given[index];
    if (spreads.includes(index) && argument.kind === 'value' && value?.kind === 'value') {
      return packElementsOf(context, argument.register, {
        type: writer.typeOf(value.value),
        span,
      }).map((register) => ({ kind: 'value', register }));
    }
    return [argumentPassed(context.code, { argument, passing: parameters[index]?.passing }, span)];
  });
  // A value's call fills its context as any call does, but no caller's key reaches it (§6.1).
  const filling = calleeType.kind === 'function' ? calleeType.context : undefined;
  const filledWith = contextGiven(writer, operation.context, span);
  const fill =
    filling === undefined
      ? undefined
      : () => calledContext(context, filling, { span, caller: undefined, given: filledWith });
  const target = { kind: 'value', register: writer.registerOf(callee) } as const;
  const result = context.tables.types.reference(writer.typeOf(into));
  const dst = withContext(context, { fill, span }, (laidOut) =>
    emitCall(context, { span, callee: target, arguments: laidOut(arguments_) }, result),
  );
  passed.leave();
  writer.define(into, dst, span, operation);
}
