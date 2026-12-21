/**
 * A constant constructor follows the field sources or parameter binding already chosen by checking.
 * Variant calls compute supplied arguments in written order. Both kinds of constructor compute
 * omitted defaults in field order, in the scope of the declaration (§5.2, §5.3). A call of any
 * other function binds its arguments alike (`boundForms`), its callee's parameters for fields.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { constructedVariant } from '../../../syntax/declarations/field-defaults.ts';
import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import { argumentValue } from '../../../syntax/expressions/calls/arguments.ts';
import type { Call, TypeApplication } from '../../../syntax/expressions/calls/index.ts';
import { writtenArgumentsOf } from '../../../syntax/expressions/calls/readings.ts';
import type { Spread } from '../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { StructLiteral } from '../../../syntax/expressions/structs/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { FieldSource } from '../../surface/body/checked-body.ts';
import { passedOf } from '../../surface/calls/call-bindings.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import { type ConstantForm, formAt } from '../../surface/declared/constants/constant-form.ts';
import { variantNamedIn, variantOfName } from '../../surface/fields/named-variants.ts';
import { laidOut, namedValues } from '../../types/type/fields/field-order.ts';
import type { Type } from '../../types/type/index.ts';
import { computed, itemsOf, type Outcome, refused, unknown } from './forms.ts';
import type { ComputationScope } from './scope.ts';

/** The forms a call binds its callee's parameters to (`boundForms`), or why there are none. */
type Bound =
  | { readonly kind: 'bound'; readonly forms: readonly ConstantForm[] }
  | Exclude<Outcome, { readonly kind: 'computed' }>;

/** What computing a constructor or a call reads of the walk (index.ts). */
export interface FieldComputation {
  readonly scope: ComputationScope;
  readonly of: (node: Expression) => Outcome;
  readonly spread: (node: Spread) => Outcome;
  readonly defaultAt: (
    site: Expression,
    call: FunctionCall,
    earlier: readonly ConstantForm[],
  ) => Outcome;
  /** What a call of a function that constructs nothing computes to (calls.ts). */
  readonly functionCall: (node: Call, call: FunctionCall) => Outcome;
}

/** A fieldless variant's tag, also when named with type arguments or called with parentheses. */
export function fieldlessForm(
  scope: ComputationScope,
  read: Call | Identifier | MemberAccess | TypeApplication,
): Outcome | undefined {
  const chosen = variantOfName(scope, read);
  if (chosen?.variant.fields.length !== 0) {
    return undefined;
  }
  const type = scope.body.typeOf(read);
  return type?.kind === 'nominal'
    ? computed({ kind: 'variant', type, name: chosen.variant.name.text, fields: [] })
    : unknown;
}

/**
 * A variant's call builds a value; any other function's call is the owner's to compute
 * (calls.ts), given the forms it binds the callee's parameters to.
 */
export function variantCall(node: Call, walk: FieldComputation): Outcome {
  const { scope } = walk;
  const call = scope.body.resolved.get(node);
  if (call?.kind !== 'function') {
    return fieldlessForm(scope, node) ?? refused(node);
  }
  const constructed = constructedVariant(call.function);
  if (constructed === undefined) {
    return walk.functionCall(node, call);
  }
  const type = scope.body.typeOf(node);
  if (type?.kind !== 'nominal') {
    return unknown;
  }
  const bound = boundForms(node, call, walk);
  if (bound.kind !== 'bound') {
    return bound;
  }
  const name = constructed.variant.name.text;
  return computed({
    kind: 'variant',
    type,
    name,
    fields: laidOutVariant(scope, type, name, bound.forms),
  });
}

/**
 * The forms `call`, written at `node`, binds its callee's parameters to, in order (§6.1): its
 * arguments computed as passed, a method's receiver first, then as written; a rest's items
 * gathered; an omitted one's default computed in the callee's scope; or why there are none. A
 * receiver an optional chain steps to, and a context only a running caller gives, are refused.
 */
export function boundForms(node: Call, call: FunctionCall, walk: FieldComputation): Bound {
  const { receiver } = call;
  if (receiver !== undefined && walk.scope.body.chainOf(node) !== undefined) {
    return refused(node);
  }
  const passed: ConstantForm[] = [];
  for (const argument of [
    ...(receiver === undefined ? [] : [receiver]),
    ...writtenArgumentsOf(node),
  ]) {
    const part =
      argument.kind === 'Spread' ? walk.spread(argument) : walk.of(argumentValue(argument));
    if (part.kind !== 'computed') {
      return part;
    }
    passed.push(part.form);
  }
  const argumentAt = (index: number) =>
    passed[index] ?? unreachable('A bound argument was computed.');
  const bound: ConstantForm[] = [];
  for (const source of call.binding) {
    switch (source.kind) {
      case 'argument':
        bound.push(argumentAt(source.index));
        break;
      case 'rest': {
        const elements = source.items
          .map(passedOf)
          .flatMap(({ index, isSpread }) =>
            isSpread ? itemsOf(argumentAt(index)) : [argumentAt(index)],
          );
        bound.push({ kind: 'array', elements });
        break;
      }
      case 'default': {
        const part = walk.defaultAt(node, call, bound);
        if (part.kind !== 'computed') {
          return part;
        }
        bound.push(part.form);
        break;
      }
      case 'context':
        return refused(node);
      default: {
        const unhandled: never = source;
        return unhandled;
      }
    }
  }
  return { kind: 'bound', forms: bound };
}

/** A variant's `fields`, computed as declared, as the defaults read them, laid out as its value is. */
function laidOutVariant(
  scope: ComputationScope,
  type: Type,
  name: string,
  fields: readonly ConstantForm[],
): ConstantForm[] {
  const { variant } =
    variantNamedIn(scope.checker, type, name) ?? unreachable(`A variant '${name}' is built.`);
  return laidOut(variant.fields, namedValues(variant.declared, fields));
}

/** Compute source fields in declaration order, then lay them out in the struct's field order. */
export function structForm(node: StructLiteral, walk: FieldComputation): Outcome {
  const { scope } = walk;
  const sources = node.items.some((item) => item.kind === 'Invalid')
    ? undefined
    : scope.body.sourcesOf(node);
  if (sources === undefined) {
    return unknown;
  }
  const type = scope.body.typeOf(node);
  const fields = type === undefined ? undefined : scope.checker.fieldsOf(type);
  if (
    type === undefined ||
    fields === undefined ||
    (type.kind !== 'nominal' && type.kind !== 'anonymous')
  ) {
    return unknown;
  }
  const forms = new Map<string, ConstantForm>();
  for (const source of sources) {
    if (source.kind === 'comprehension') {
      return refused(node);
    }
    if (source.kind === 'rest') {
      // Only a struct whose fields are known per instantiation has one, which no constant is.
      return unknown;
    }
    const part = structField(walk, node, source, forms);
    if (part.kind !== 'computed') {
      return part;
    }
    forms.set(source.field, part.form);
  }
  return computed({ kind: 'struct', type, fields: laidOut(fields, forms) });
}

function structField(
  walk: FieldComputation,
  literal: StructLiteral,
  source: Exclude<FieldSource, { readonly kind: 'comprehension' | 'rest' }>,
  earlier: ReadonlyMap<string, ConstantForm>,
): Outcome {
  switch (source.kind) {
    case 'value':
      return walk.of(source.value);
    case 'default':
      return walk.defaultAt(literal, source.call, [...earlier.values()]);
    case 'spread': {
      const whole = walk.of(source.from);
      if (whole.kind !== 'computed' || whole.form.kind !== 'struct') {
        return whole.kind === 'computed' ? unknown : whole;
      }
      const step = { kind: 'field', of: whole.form.type, name: source.field } as const;
      const field = formAt(whole.form, [step], (type) => walk.scope.checker.fieldsOf(type));
      return field === undefined ? unknown : computed(field);
    }
    default: {
      const unhandled: never = source;
      return unhandled;
    }
  }
}
