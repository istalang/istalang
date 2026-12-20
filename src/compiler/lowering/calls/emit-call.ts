/**
 * A resolved call written (docs/arch/definition.md, "Decisions"), through the one writer of `call`
 * instructions (call-instructions.ts).
 *
 * A resolved call (`emitFunctionCall`) runs its function's entry with every parameter, in its
 * entry's order (tables/entry-parameters.ts): the ones the call passes, its context the call fills
 * (contexts.ts), and each one it leaves out passed as omitted, which the entry computes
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

import type { Argument } from '../../../definition/instructions/calls.ts';
import type { Register } from '../../../definition/operands.ts';
import type { FunctionId } from '../../../definition/table-ids.ts';
import type { TypeReference } from '../../../definition/tables/types.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { SignatureParameter } from '../../checker/check.ts';
import type { Binding, RestItem } from '../../checker/surface/calls/call-bindings.ts';
import type { FunctionInstance } from '../../checker/surface/calls/witness-closing/index.ts';
import { handsOverParameter } from '../../checker/surface/flow/hand-overs.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { arrayElement } from '../../checker/types/type/well-known.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';
import { handedArgument } from '../functions/owned-parameters.ts';
import { ownEntryOf } from '../tables/instances/own-entries.ts';
import { buildConstructed } from '../values/variant-values.ts';
import { emitCall, emitPrimitive } from './call-instructions.ts';
import { type ClosedCall, calledParameters, resultOfCall } from './closed-calls.ts';
import { calledContext, type ProvidedValues, withContext } from './contexts.ts';
import { packElements, packElementsOf } from './packs.ts';

/** A closed call of a resolved function to write: where, the call, and the arguments it passes. */
export interface FunctionCallToEmit {
  readonly span: AnchoredSpan;
  readonly call: ClosedCall;
  /** Numbered as the call's binding numbers them: a method's receiver first, then as written. */
  readonly arguments: readonly (Register | Argument)[];
  /**
   * The key, spelled, of the function the call is written in, which a callee's `__caller` takes
   * from its context (§6.1), asked only then; none for a call no keyed function writes.
   */
  readonly caller?: (() => string | undefined) | undefined;
  /** The fields of the callee's context functions around the call provide (§6.1), by name. */
  readonly provided?: ProvidedValues | undefined;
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
  return emitWithBoundParameters(context, toEmit, (parameters, laidOut) =>
    emitBoundCall(context, { ...toEmit, laidOut }, parameters, narrowed),
  );
}

/**
 * What `write` gives, passed the written parameters `toEmit` passes its function, bound as its
 * binding says (`emitFunctionCall`), a parameter left out an omitted one, and how to lay them out
 * with the context its function takes, filled as a call fills it, let go once written (contexts.ts
 * `withContext`).
 */
export function emitWithBoundParameters(
  context: CodeContext,
  toEmit: FunctionCallToEmit,
  write: (parameters: readonly Passed[], laidOut: LaidOut) => Register,
): Register {
  const { span, call } = toEmit;
  const hidden = calledParameters(context, call).find((parameter) => parameter.hidden);
  const fill =
    hidden === undefined
      ? undefined
      : () =>
          calledContext(context, hidden.type, {
            span,
            caller: toEmit.caller?.(),
            provided: toEmit.provided,
          });
  return withContext(context, { fill, span }, (laidOut) =>
    write(boundParameters(context, toEmit), laidOut),
  );
}

/** What a call passes a parameter: a register's value, or an argument as the Definition writes it. */
type Passed = Register | Argument;

/** How a call lays out what it passes, its callee's context placed (contexts.ts `withContext`). */
type LaidOut = (written: readonly Passed[]) => readonly Passed[];

/**
 * Writes `toEmit` passing `parameters`, its written parameters bound, laid out with its context
 * (`emitFunctionCall`).
 */
function emitBoundCall(
  context: CodeContext,
  toEmit: FunctionCallToEmit & { readonly laidOut: LaidOut },
  parameters: readonly Passed[],
  narrowed: Type | undefined,
): Register {
  const { span, call, laidOut } = toEmit;
  const result = context.tables.types.reference(narrowed ?? resultOfCall(context, call));
  const entryCall = (callee: FunctionId, passed: readonly Passed[]) =>
    emitCall(context, { span, callee, arguments: laidOut(passed) }, result);
  if (call.kind === 'dispatch') {
    return entryCall(
      context.tables.index({ kind: 'dispatch', dispatch: call.dispatch }),
      parameters,
    );
  }
  const { instance } = call;
  if (parameters.some(isOmitted)) {
    // A code entry, computing what the call leaves out (tables/tables.ts `leavingOutIndex`).
    const callee = context.tables.leavingOutIndex(instance);
    return entryCall(
      callee,
      handedTo(context, { span, instance, binding: call.binding }, parameters),
    );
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
    case 'native':
      return entryCall(context.tables.index({ kind: 'instance', instance }), parameters);
    default: {
      const callee = context.tables.index({ kind: 'instance', instance });
      return entryCall(
        callee,
        handedTo(context, { span, instance, binding: call.binding }, parameters),
      );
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

/** A parameter a call leaves out, which the callee computes from its default (§6.1). */
const omitted: Argument = { kind: 'omitted' };

export function isOmitted(parameter: Register | Argument): boolean {
  return typeof parameter !== 'number' && parameter.kind === 'omitted';
}

/**
 * The written parameters `toEmit` passes its function, in the checker's order, as its binding
 * says: an argument, a rest parameter's array or a pack's elements, or a default, left out. Its context, the hidden parameter last, is
 * filled apart (`emitWithBoundParameters`).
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
      case 'context':
        // Filled apart, as every call's context is (`emitWithBoundParameters`).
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
