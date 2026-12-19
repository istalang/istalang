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
import { spellingDigest } from '../../../definition/keys/digests.ts';
import type { Register } from '../../../definition/operands.ts';
import type { FunctionId } from '../../../definition/table-ids.ts';
import type { TypeReference } from '../../../definition/tables/types.ts';
import { externValue } from '../../../definition/values/builders.ts';
import { wellKnown } from '../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { SignatureParameter } from '../../checker/check.ts';
import type { Binding, RestItem } from '../../checker/surface/calls/call-bindings.ts';
import type { FunctionInstance } from '../../checker/surface/calls/witness-closing/index.ts';
import { handsOverParameter } from '../../checker/surface/flow/hand-overs.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { arrayElement } from '../../checker/types/type/well-known.ts';
import {
  type FunctionDeclaration,
  isCallerParameter,
} from '../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';
import { handedArgument } from '../functions/owned-parameters.ts';
import { ownEntryOf } from '../tables/instances/own-entries.ts';
import { buildConstructed, memberConstant } from '../values/variant-values.ts';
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
  /**
   * The key, spelled, of the function the call is written in, which a callee's `__caller` takes
   * where the call leaves it out (§6.1), asked only then; none for a call no keyed function writes.
   */
  readonly caller?: (() => string | undefined) | undefined;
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
  return emitWithBoundParameters(context, toEmit, (parameters) =>
    emitBoundCall(context, toEmit, parameters, narrowed),
  );
}

/**
 * What `write` gives, passed the parameters `toEmit` passes its function, bound as its binding says
 * (`emitFunctionCall`): a parameter left out an omitted one, those made for it let go once written.
 */
export function emitWithBoundParameters(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  write: (parameters: readonly (Register | Argument)[]) => Register,
): Register {
  const made: Register[] = [];
  const given = write(boundParameters(context, toEmit, made));
  context.code.letGo(made, toEmit.span);
  return given;
}

/** Writes `toEmit` passing `parameters`, its parameters bound (`emitFunctionCall`). */
function emitBoundCall(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  parameters: readonly (Register | Argument)[],
  narrowed: Type | undefined,
): Register {
  const { span, call } = toEmit;
  const result = context.tables.types.reference(narrowed ?? resultOfCall(context, call));
  if (call.kind === 'dispatch') {
    const callee = context.tables.index({ kind: 'dispatch', dispatch: call.dispatch });
    return emitCall(context, { span, callee, arguments: parameters }, result);
  }
  const { instance } = call;
  if (parameters.some(isOmitted)) {
    // A code entry, computing what the call leaves out (tables/tables.ts `leavingOutIndex`).
    const callee = context.tables.leavingOutIndex(instance);
    const handed = handedTo(context, { span, instance, binding: call.binding }, parameters);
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
      const handed = handedTo(context, { span, instance, binding: call.binding }, parameters);
      return emitCall(context, { span, callee, arguments: handed }, result);
    }
  }
}

/**
 * `parameters`, those a call of `instance` bound by `binding` hands over (the checker's
 * `handsOverParameter`) handed: moved in where nothing reads them again, else copied
 * (`CodeWriter.take`).
 */
function handedTo(
  context: CodeContext,
  {
    span,
    instance,
    binding,
  }: {
    readonly span: AnchoredSpan;
    readonly instance: FunctionInstance;
    readonly binding: Binding;
  },
  parameters: readonly (Register | Argument)[],
): (Register | Argument)[] {
  const call = { kind: 'function', binding, function: instance.declaration } as const;
  const parametersOf = (declaration: FunctionDeclaration) =>
    context.tables.declared.writtenSignatureOf(declaration).parameters;
  return parameters.map((argument, index) =>
    handsOverParameter(call, index, parametersOf)
      ? handedArgument(context.code, registerOf(argument), span)
      : argument,
  );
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

export function isOmitted(parameter: Register | Argument): boolean {
  return typeof parameter !== 'number' && parameter.kind === 'omitted';
}

/**
 * The parameters `toEmit` passes its function, in their order, as its binding says: an argument,
 * a rest parameter's array or a pack's elements, or a default, left out but for `__caller`, whose
 * value it makes, put in `made` to let go of once called.
 */
function boundParameters(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  made: Register[],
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
        parameters.push(defaultParameter(context, toEmit, declaredParameters[parameter], made));
        break;
      default: {
        const unhandled: never = source;
        return unhandled;
      }
    }
  }
  return parameters;
}

/**
 * What a call passes a parameter it leaves to its default: its caller's key for `__caller`, where
 * the call knows it (§6.1), the constant of the parameter's `Caller?` holding it, put in `made`;
 * else nothing, for the callee to compute.
 */
function defaultParameter(
  context: CodeContext,
  { span, caller }: FunctionCallToEmit,
  declared: SignatureParameter | undefined,
  made: Register[],
): Register | Argument {
  const key = declared !== undefined && isCallerParameter(declared.node) ? caller?.() : undefined;
  if (key === undefined || declared === undefined) {
    return omitted;
  }
  const { tables } = context;
  const member = context.checker.wellKnownType(wellKnown.caller) ?? unreachable('No `Caller`.');
  const holder = declared.type.kind === 'union' ? declared.type : unreachable('`Caller?` is one.');
  const keyValue = externValue(tables.types.index(member), spellingDigest(key));
  const passed = context.constant(
    memberConstant(tables, { holder, member }, keyValue),
    holder,
    span,
  );
  made.push(passed);
  return passed;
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
