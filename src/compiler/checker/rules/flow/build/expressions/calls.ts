/**
 * Calls (§6.1, §6.2, §6.4):
 * arguments evaluated in the order written, a method's receiver first; one passed by `&` (written
 * `&x`, or a receiver whose `self` takes a reference) passes its place, lent to the call as it
 * stands when the call runs (proposal 25B, rule 7). A call of a function value calls its callee's
 * value with its arguments in its parameters' order, as checking bound them; only one written `&x`
 * passes a place. A call naming a variant with no fields is that variant's value (§5.3). A
 * call's trailing lambda (`Call.trailing`, §6.5) is its last argument. A call of the prelude's
 * `annotation` calls nothing: its value is one the compiler decides from its type arguments (§5.5).
 * Its body is a call of itself, so a function value of it gives that value too.
 */

import { wellKnown } from '../../../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import { argumentValue } from '../../../../../syntax/expressions/calls/arguments.ts';
import type { Call } from '../../../../../syntax/expressions/calls/index.ts';
import {
  calledName,
  writtenArgumentsOf,
} from '../../../../../syntax/expressions/calls/readings.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type { SignatureParameter } from '../../../../check.ts';
import {
  argumentsInOrder,
  contextSpreadOf,
  parameterOfArgument,
} from '../../../../surface/calls/call-bindings.ts';
import type { ResolvedCall } from '../../../../surface/calls/resolved-call.ts';
import { isLanguageFunction } from '../../../../surface/declared/language-functions.ts';
import { variantOfName } from '../../../../surface/fields/named-variants.ts';
import type { Argument, Computation, ValueId } from '../../../../surface/flow/flow-ir.ts';
import type { FlowBuilder } from '../builder/flow-builder.ts';
import { callsAsyncValue, contextFill, resolvedCall, valueAt } from '../implicit-calls.ts';
import { enterPlace } from '../places.ts';
import { madeVariant } from '../variants.ts';
import { stepTarget } from './chains.ts';
import { spreadValue } from './literals.ts';
import { memberValue } from './member-values.ts';

/** `node`'s call, its value in a temporary of its own. */
export function callFlow(builder: FlowBuilder, node: Call): ValueId {
  const into = builder.temporaryOf(node);
  if (builder.body.valueCalls.has(node)) {
    const callee = calleeValue(builder, node);
    const passed = prepared(builder, node, undefined);
    const binding = builder.body.valueCalls.get(node)?.binding;
    const order = binding === undefined ? undefined : argumentsInOrder(binding);
    const ordered = order?.flatMap(({ index }) => passed[index] ?? []) ?? passed;
    const spreads = order?.flatMap(({ isSpread }, index) => (isSpread ? [index] : [])) ?? [];
    const async = callsAsyncValue(builder, callee);
    builder.emit({
      op: 'callValue',
      site: node,
      into,
      callee,
      arguments: ordered,
      context: contextFill(builder, { site: node, binding, passed }),
      spreads,
      async,
    });
    return into;
  }
  const call = builder.body.resolved.get(node);
  if (call === undefined) {
    return unresolved(builder, node, into);
  }
  const annotation = annotationComputation(builder, call);
  if (annotation !== undefined) {
    return builder.compute(into, node, annotation);
  }
  resolvedCall(builder, call, { site: node, passed: prepared(builder, node, call), into });
  return into;
}

/**
 * A call neither resolved nor of a value: a variant's with no fields, its value (§5.3); else a
 * mistake checking reported, whose parts run all the same.
 */
function unresolved(builder: FlowBuilder, node: Call, into: ValueId): ValueId {
  const { variant } = variantOfName(builder.inputs, node) ?? {};
  if (variant?.fields.length === 0) {
    const type = builder.body.typeOf(node);
    return madeVariant(builder, { site: node, type, name: variant.name.text }, [], into);
  }
  const callee = builder.expression(calledName(node));
  const operands = prepared(builder, node, undefined).map((argument) =>
    argument.kind === 'value' ? argument.value : valueAt(builder, argument.place),
  );
  builder.emit({ op: 'unknown', site: node, into, operands: [callee, ...operands] });
  return into;
}

/**
 * The function value a value call calls: the one inside an optional for `f?.()`, the field read
 * from `x` for `x.f(…)`, of its field's type, or what its getter gives, else its callee's value.
 */
function calleeValue(builder: FlowBuilder, node: Call): ValueId {
  const callee = calledName(node);
  if (node.isOptional) {
    return stepTarget(builder, node, callee);
  }
  if (callee.kind !== 'MemberAccess') {
    return builder.expression(callee);
  }
  const into = () => builder.temporary(callee, builder.body.typeOf(callee));
  return memberValue(builder, { link: node, access: callee }, into) ?? builder.expression(callee);
}

/** `node`'s receiver and written arguments, as written: each by `&` where its parameter takes one. */
function prepared(builder: FlowBuilder, node: Call, call: ResolvedCall | undefined): Argument[] {
  const parameterAt = parametersOf(builder, call);
  const passed: Argument[] = [];
  const pass = (argument: Expression, index: number) => {
    const place = argument.kind === 'Reference' ? argument.expression : undefined;
    const byReference = parameterAt(index)?.passing.kind === 'reference';
    if (place !== undefined || byReference) {
      passed.push({ kind: 'place', place: enterPlace(builder, place ?? argument) });
    } else {
      passed.push({ kind: 'value', value: builder.expression(argument) });
    }
  };
  const receiver = call?.receiver;
  if (receiver !== undefined) {
    if (receiver === calledName(node) && parameterAt(0)?.passing.kind !== 'reference') {
      passed.push({ kind: 'value', value: calleeValue(builder, node) });
    } else if (builder.body.chainOf(node) === undefined) {
      pass(receiver, 0);
    } else {
      passed.push({ kind: 'value', value: stepTarget(builder, node, receiver) });
    }
  }
  const offset = receiver === undefined ? 0 : 1;
  for (const [position, argument] of writtenArgumentsOf(node).entries()) {
    if (argument.kind === 'Spread') {
      // A pack's or a struct filling the context passes whole (call-bindings.ts `ParameterSource`).
      const whole =
        call === undefined ||
        parameterAt(position + offset)?.rest?.kind === 'pack' ||
        contextSpreadOf(call.binding) === position + offset;
      passed.push({ kind: 'value', value: spreadValue(builder, argument, whole) });
    } else {
      pass(argumentValue(argument), position + offset);
    }
  }
  return passed;
}

/** The parameter of `call`'s function each argument, by number, fills; none for a value call. */
function parametersOf(
  builder: FlowBuilder,
  call: ResolvedCall | undefined,
): (index: number) => SignatureParameter | undefined {
  if (call === undefined) {
    return () => undefined;
  }
  const parameters = builder.inputs.checker.parametersOf(call.function);
  const parameterOf = parameterOfArgument(call.binding);
  return (index) => {
    const parameter = parameterOf.get(index);
    return parameter === undefined ? undefined : parameters[parameter];
  };
}

/** What a call of the prelude's `annotation` computes, of its type arguments `A`, `S` and `K`. */
function annotationComputation(
  builder: FlowBuilder,
  call: ResolvedCall,
): Extract<Computation, { readonly kind: 'annotation' }> | undefined {
  if (
    call.kind !== 'function' ||
    !isLanguageFunction(builder.inputs.checker, wellKnown.annotation, call.function)
  ) {
    return undefined;
  }
  const [annotation, subject, key] = call.typeArguments;
  return annotation === undefined || subject === undefined
    ? unreachable('A call of `annotation` resolves with its type arguments.')
    : {
        kind: 'annotation',
        annotation,
        subject,
        target: key === undefined ? { kind: 'declaration' } : { kind: 'field', key },
      };
}
