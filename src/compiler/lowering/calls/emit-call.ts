/**
 * The one place lowering writes a `call` instruction (docs/arch/definition.md, "Decisions"): to a
 * function-table entry or a function value, with each argument a value or a place passed by `&`.
 *
 * A resolved call (`emitFunctionCall`) runs its function's entry with every parameter in order:
 * the ones the call passes, and each one it leaves out passed as omitted, which the entry computes
 * from its default in its prologue (§5.2, §6.1), so a default runs in the function however the call
 * gave the parameters before it. An extern computes nothing, so a call leaving its defaults out runs
 * the extern's entry computing them (tables/tables.ts `leavingOutIndex`). A dispatch on an `any`
 * value's own type binds the required function's parameters the same way, then runs its dispatch
 * entry (§8.2). A variant's constructor called with every field runs no entry: its parameters are
 * the fields of the variant it builds in place (§5.3, values/variant-values.ts); one leaving a
 * field out runs the constructor's entry, which computes it. A primitive operation's extern
 * (tables/instances/own-entries.ts) is that operation, written inline, never a call.
 *
 * This is the one place a rest parameter is made of what a call passes: an array of its items, a
 * spread's spliced in, or, for a pack, its items as single parameters and a spread's tuple as its
 * elements, as the instantiation flattens the pack (packs.ts), an array collected of items, a
 * witness's pack taking a required rest parameter whole, as its element.
 */

import type { Argument, Callee } from '../../../definition/instructions/calls.ts';
import type { PrimitiveOp } from '../../../definition/instructions/primitive-ops.ts';
import type { Register } from '../../../definition/operands.ts';
import type { FunctionId } from '../../../definition/table-ids.ts';
import type { TypeReference } from '../../../definition/tables/types.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { SignatureParameter } from '../../checker/check.ts';
import type { RestItem } from '../../checker/surface/calls/call-bindings.ts';
import { ownsParameter } from '../../checker/surface/declared/owned-parameters.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { arrayElement } from '../../checker/types/type/well-known.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';
import { handedArgument } from '../functions/owned-parameters.ts';
import { ownEntryOf } from '../tables/instances/own-entries.ts';
import { buildConstructed } from '../values/variant-values.ts';
import { type ClosedCall, calledParameters, resultOfCall } from './closed-calls.ts';
import { packElements, packElementsOf } from './packs.ts';

/** A call to write: where it is written, what it calls, and its arguments. */
interface CallToEmit {
  readonly span: AnchoredSpan;
  /** A function-table entry, or a callee as the Definition writes it. */
  readonly callee: FunctionId | Callee;
  /** Each argument: a register, passed by value, or an argument as the Definition writes it. */
  readonly arguments: readonly (Register | Argument)[];
}

/** A primitive operation to write inline: where it is written, which, and its operands. */
interface PrimitiveToEmit {
  readonly span: AnchoredSpan;
  readonly op: PrimitiveOp;
  readonly operands: readonly Register[];
}

/** Writes `call`, giving a value of `result`; `dst` holds it. */
export function emitCall(
  context: CodeContext,
  call: CallToEmit,
  result: TypeReference,
  dst: Register = context.code.allocate(result),
): Register {
  context.code.emit({
    kind: 'call',
    span: call.span,
    dst,
    callee:
      typeof call.callee === 'number' ? { kind: 'entry', function: call.callee } : call.callee,
    arguments: call.arguments.map((each) =>
      typeof each === 'number' ? { kind: 'value', register: each } : each,
    ),
  });
  return dst;
}

/** A closed call of a resolved function to write: where, the call, and the arguments it passes. */
export interface FunctionCallToEmit {
  readonly span: AnchoredSpan;
  readonly call: ClosedCall;
  /** Numbered as the call's binding numbers them: a method's receiver first, then as written. */
  readonly arguments: readonly (Register | Argument)[];
}

/**
 * Writes `toEmit`, its parameters bound as its binding says first, giving what the callee gives
 * (`resultOfCall`), or `narrowed`, a type the checker knows its value has, laid out alike (a
 * literal as its base); calls/fitted-calls.ts converts it into a type it is only within. A dispatch
 * takes the required function's parameters, which have no defaults (§8.2).
 */
export function emitFunctionCall(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  narrowed?: Type,
): Register {
  const { span, call } = toEmit;
  const result = context.tables.types.reference(narrowed ?? resultOfCall(context, call));
  const parameters = boundParameters(context, toEmit);
  if (call.kind === 'dispatch') {
    const callee = context.tables.index({ kind: 'dispatch', dispatch: call.dispatch });
    return emitCall(context, { span, callee, arguments: parameters }, result);
  }
  const { instance } = call;
  if (parameters.some(isOmitted)) {
    // A code entry, computing what the call leaves out (tables/tables.ts `leavingOutIndex`).
    const callee = context.tables.leavingOutIndex(instance);
    const handed = handedTo(context, toEmit, parameters);
    return emitCall(context, { span, callee, arguments: handed }, result);
  }
  const own = ownEntryOf(context, instance);
  switch (own.kind) {
    case 'constructor':
      return buildConstructed(context, { instance, fields: parameters.map(registerOf) }, span);
    case 'clone':
      return context.code.cloned(
        registerOf(parameters[0] ?? unreachable('`clone` takes a value.')),
        span,
      );
    case 'primitive': {
      const operands = parameters.map(registerOf);
      return emitPrimitive(context, { span, op: own.op, operands }, result);
    }
    case 'native': {
      const callee = context.tables.index({ kind: 'instance', instance });
      return emitCall(context, { span, callee, arguments: parameters }, result);
    }
    default: {
      const callee = context.tables.index({ kind: 'instance', instance });
      const handed = handedTo(context, toEmit, parameters);
      return emitCall(context, { span, callee, arguments: handed }, result);
    }
  }
}

/**
 * `parameters`, those `toEmit` passes a code entry's owned parameters (functions/owned-parameters.ts)
 * handed over: moved in where nothing reads them again, else copied (`CodeWriter.take`).
 */
function handedTo(
  context: CodeContext,
  { span, call }: FunctionCallToEmit,
  parameters: readonly (Register | Argument)[],
): (Register | Argument)[] {
  const declared = calledParameters(context, call);
  return parameters.map((argument, index) => {
    const parameter = declared[index];
    return parameter !== undefined &&
      ownsParameter(parameter) &&
      call.binding[index]?.kind === 'argument'
      ? handedArgument(context.code, registerOf(argument), span)
      : argument;
  });
}

/** Writes the primitive operation `op` over `operands`, inline (primitive-ops.ts); `dst` holds it. */
export function emitPrimitive(
  context: CodeContext,
  { span, op, operands }: PrimitiveToEmit,
  result: TypeReference,
  dst: Register = context.code.allocate(result),
): Register {
  context.code.emit({ kind: 'primitive', span, dst, op, operands: [...operands] });
  return dst;
}

/** A parameter a call leaves out, which the callee computes from its default (§6.1). */
const omitted: Argument = { kind: 'omitted' };

function isOmitted(parameter: Register | Argument): boolean {
  return typeof parameter !== 'number' && parameter.kind === 'omitted';
}

/**
 * The parameters `toEmit` passes its function, in their order, as its binding says: an argument,
 * a rest parameter's array or a pack's elements, or a default, left out.
 */
function boundParameters(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
): (Register | Argument)[] {
  const { span, call } = toEmit;
  const parameters: (Register | Argument)[] = [];
  const passed = (index: number) =>
    toEmit.arguments[index] ?? unreachable(`Argument ${index} of a call isn't passed.`);
  const declaredParameters = calledParameters(context, call);
  for (const [parameter, source] of call.binding.entries()) {
    switch (source.kind) {
      case 'argument':
        parameters.push(passed(source.index));
        break;
      case 'rest': {
        const declared = declaredParameters[parameter];
        if (declared === undefined) {
          unreachable(`A rest source binds no parameter ${parameter}.`);
        }
        const rest = { span, declared, passed };
        parameters.push(...restParameters(context, rest, source.items));
        break;
      }
      case 'default':
        if (call.kind === 'dispatch') {
          unreachable('A required function has no defaults; checking refuses them.');
        }
        parameters.push(omitted);
        break;
      default: {
        const unhandled: never = source;
        return unhandled;
      }
    }
  }
  return parameters;
}

/** A rest parameter of a call to write, and the arguments the call passes, by number. */
interface Rest {
  readonly span: AnchoredSpan;
  readonly declared: SignatureParameter;
  readonly passed: (index: number) => Register | Argument;
}

/**
 * What the rest parameter `declared` takes of `items`: for an array's, one array of
 * them; for a pack's, each as a parameter of its own, a spread's tuple as its elements, and an
 * array collected of items as the element it stands for.
 */
function restParameters(
  context: CodeContext,
  rest: Rest,
  items: readonly RestItem[],
): readonly Register[] {
  const { span, declared, passed } = rest;
  const { type } = declared;
  if (declared.rest?.kind !== 'pack') {
    return [collectedArray(context, rest, { items, type })];
  }
  const elements = packElements(type);
  return items.flatMap((item, position) => {
    if (item.kind === 'collected') {
      const element = elements[position] ?? unreachable(`A pack has no element ${position}.`);
      return [collectedArray(context, rest, { items: item.items, type: element })];
    }
    const value = registerOf(passed(item.index));
    return item.isSpread ? packElementsOf(context, value, { type, span }) : [value];
  });
}

/** The array of `type` collected of `items`, a spread's array spliced in. */
function collectedArray(
  context: CodeContext,
  rest: Rest,
  { items, type }: { readonly items: readonly RestItem[]; readonly type: Type },
): Register {
  const { code, checker, tables } = context;
  const { span, passed } = rest;
  const element = arrayElement(checker, type) ?? unreachable('An array collects a rest item.');
  const elements = items.map((item) => {
    if (item.kind === 'collected') {
      const value = collectedArray(context, rest, { items: item.items, type: element });
      return { value, spread: false };
    }
    const value = registerOf(passed(item.index));
    return item.isSpread
      ? { value, spread: true }
      : { value: code.take(value, span), spread: false };
  });
  const dst = code.allocate(tables.types.reference(type));
  code.emit({ kind: 'array', span, dst, elements });
  return dst;
}

/**
 * The register of a value passed, which a rest parameter collects, a variant's field holds and a
 * primitive operation takes: never a place, nor a parameter left out, which only an entry computes.
 */
function registerOf(argument: Register | Argument): Register {
  if (typeof argument === 'number') {
    return argument;
  }
  if (argument.kind !== 'value') {
    unreachable('A rest parameter, a variant field or a primitive takes a value, never a place.');
  }
  return argument.register;
}

/** A reference, of `type`, to the whole value in the cell `cell`, as `&` passes it (§7.3). */
export function referenceTo(
  context: CodeContext,
  cell: Register,
  type: TypeReference,
  span: AnchoredSpan,
): Register {
  const dst = context.code.borrow({ kind: 'reference', to: type });
  context.code.emit({
    kind: 'reference',
    span,
    dst,
    place: { root: { kind: 'cell', register: cell }, path: [] },
  });
  return dst;
}
