/**
 * Each operation of a flow as the instructions it is (writer.ts), one writer per kind.
 *
 * - `compute` and `make` build their value with the helpers synthesized code builds with; a
 *   `none` is the constant `null` put in the optional (or union, or `any`) it is made for. What a
 *   construction is built of is moved in, or copied where read again (`CodeWriter.take`). `==`
 *   compares its sides as values of one type (`comparedAlike`).
 * - A struct is built by its fields' names, whatever order its literal gives them in; its
 *   comprehension's parts are the fields its passes visit.
 * - A `copy` out of a variable at a name is the variable's value, read in place, and a `read`
 *   borrows a part (parts.ts), each held instead where something may change it before its last
 *   use (held-reads.ts); a copy into the field a key of several names names converts as the place
 *   is written (places.ts); any other is a move or copy into its own, or the conversion checking
 *   fitted.
 * - A call's `&` arguments are entered as places; a function value's pack spread passes its
 *   tuple's elements (§8.1). An `onAwait` gets the resolver of its case, and an `await` parks on
 *   its wait (flow-waits.ts).
 * - `keep` copies a held variable's value into its scope's array of its type, then lets go of it
 *   (§16); a scope ending lets go of those arrays instead.
 */

import type { Argument as DefinitionArgument } from '../../../definition/instructions/calls.ts';
import type { Register } from '../../../definition/operands.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { type ConstantForm, literalTypeForm } from '../../checker/surface/constant-form.ts';
import type { Argument, Operation, ValueId } from '../../checker/surface/flow-ir.ts';
import { mayBeNone } from '../../checker/types/algebra/index.ts';
import { testedFit } from '../../checker/types/fitting/fit/index.ts';
import { mayHold } from '../../checker/types/type/answers.ts';
import type { Type } from '../../checker/types/type/index.ts';
import type { SyntaxNode } from '../../syntax/tree/index.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import { emitCall, emitFunctionCall } from '../calls/emit-call.ts';
import { packElementsOf } from '../calls/packs.ts';
import { nestedSpanOf } from '../functions/bodies.ts';
import { constantValue } from '../tables/constants.ts';
import { ownEntryOf } from '../tables/own-entries.ts';
import { equal, negated, ordered } from '../values/operators.ts';
import { noneOf } from '../values/optionals.ts';
import { structValue, tupleOf } from '../values/struct-values.ts';
import { variantAt } from '../values/variant-values.ts';
import { awaited, caseResolverOf } from './flow-waits.ts';
import { globalRead, partRead } from './parts.ts';
import { passedArguments, rootKindOf, writePlace } from './places.ts';
import type { FlowWriter } from './writer.ts';

type Of<Op extends Operation['op']> = Extract<Operation, { readonly op: Op }>;

export const operationWriters: {
  readonly [Op in Operation['op']]: (writer: FlowWriter, operation: Of<Op>) => void;
} = {
  compute: (writer, operation) =>
    writer.define(operation.into, computed(writer, operation), operation.site.span, operation),
  make: (writer, operation) =>
    writer.define(operation.into, made(writer, operation), operation.site.span, operation),
  copy: copied,
  read: (writer, operation) => {
    const { into, from, part, site } = operation;
    const read =
      part.kind === 'given'
        ? writer.waits.givenBy(from, site.span)
        : partRead(writer, { from, into, part }, site);
    writer.define(into, read, site.span, operation);
  },
  write: writePlace,
  call: called,
  callValue: calledValue,
  suspend: awaited,
  keep: (writer, { values, until, site }) => {
    const { code } = writer.context;
    const { span } = site;
    for (const value of values) {
      const list = writer.holdLists.listOf(writer.context, until, writer.typeOf(value), span);
      const longer = code.allocate(code.typeOf(list));
      const item = code.copy(writer.registerOf(value), span);
      code.emit({
        kind: 'array',
        span,
        dst: longer,
        elements: [
          { value: list, spread: true },
          { value: item, spread: false },
        ],
      });
      code.letGo([list], span);
      code.emit({ kind: 'move', span, dst: list, src: longer });
    }
    writer.release(
      values.map((value) => writer.registerOf(value)),
      span,
    );
  },
  release: (writer, { values, site }) => writer.release(writer.registersEnding(values), site.span),
  unknown: ({ context }, { site }) =>
    unreachable(
      `A ${site.kind} at ${site.span.from} of module ${context.module}, which checking found a mistake in, is lowered.`,
    ),
};

function computed(
  writer: FlowWriter,
  { into, computation, operands, site }: Of<'compute'>,
): Register {
  const { context } = writer;
  const { span } = site;
  const [first] = operands.map((operand) => writer.registerOf(operand));
  switch (computation.kind) {
    case 'constant':
      return constantOf(writer, computation.form, writer.typeOf(into), span);
    case 'equal':
      return equal(context, span, comparedAlike(writer, operands, site), computation.negated);
    case 'not':
      return negated(context, first as Register, span);
    case 'order':
      return ordered(context, span, first as Register, computation.relation);
    case 'typeValue': {
      const type = writer.typeOf(into);
      const form = literalTypeForm(type);
      return form === undefined
        ? unreachable(`An instantiation makes ${type.kind} a literal type.`)
        : constantOf(writer, form, type, span);
    }
    default: {
      const unhandled: never = computation;
      return unhandled;
    }
  }
}

/** The constant `form`, of `type`: `null` where `None` is held is `none`. */
function constantOf(
  writer: FlowWriter,
  form: ConstantForm,
  type: Type,
  span: AnchoredSpan,
): Register {
  const { context } = writer;
  // A `null` is `none` wherever `none` may be held: a layout never decides past a not yet.
  const holdsNone = () => mayHold(mayBeNone(type, context.checker.typeRules), 'holds');
  return form.kind === 'primitive' && form.value === null && holdsNone()
    ? noneOf(context, type, span)
    : context.constant(constantValue(context.tables, form), type, span);
}

function made(writer: FlowWriter, { into, made: what, parts, site }: Of<'make'>): Register {
  const { context } = writer;
  const { code, tables } = context;
  const { span } = site;
  const type = writer.typeOf(into);
  if (what.kind === 'struct' || what.kind === 'handle') {
    return structMade(writer, type, { fields: what.fields, parts }, span);
  }
  const registers = parts.map((part) => writer.registerOf(part));
  switch (what.kind) {
    case 'tuple':
      return tupleOf(context, registers, span);
    case 'array': {
      const dst = code.allocate(tables.types.reference(type));
      const elements = registers.map((value, index) =>
        what.spreads.includes(index)
          ? { value, spread: true }
          : { value: code.take(value, span), spread: false },
      );
      code.emit({ kind: 'array', span, dst, elements });
      return dst;
    }
    case 'map': {
      const dst = code.allocate(tables.types.reference(type));
      code.emit({
        kind: 'map',
        span,
        dst,
        entries: mapEntries(writer, registers, what.spreads, span),
      });
      return dst;
    }
    case 'variant': {
      const { type: enumType, variant } = what;
      return enumType.kind === 'nominal'
        ? variantAt(context, { type: enumType, variant, fields: registers }, span)
        : unreachable(`A variant of a ${enumType.kind} type is made.`);
    }
    case 'closure':
      return closureMade(writer, what.function.root, registers, type);
    case 'function': {
      const dst = code.allocate(tables.types.reference(type));
      const callee = tables.callIndex(context.closed(what.call));
      code.emit({ kind: 'closure', span, dst, function: callee, captures: [] });
      return dst;
    }
    default: {
      const unhandled: never = what.kind;
      return unhandled;
    }
  }
}

/** The closure of the nested function `node`, of `type`, carrying `captures` (§6.4). */
function closureMade(
  writer: FlowWriter,
  node: SyntaxNode,
  captures: readonly Register[],
  type: Type,
): Register {
  const { context } = writer;
  const { code } = context;
  if (node.kind !== 'Lambda' && node.kind !== 'FunctionDeclaration') {
    return unreachable(`A closure of a ${node.kind} is made.`);
  }
  const dst = code.allocate(context.tables.types.reference(type));
  const span = nestedSpanOf(context.checker.program, context.module, node);
  const function_ = context.nestedIndex(node);
  const taken = captures.map((capture) => code.take(capture, span));
  code.emit({ kind: 'closure', span, dst, function: function_, captures: taken });
  return dst;
}

/** A `Map`'s entries of `registers`: each spread whole at `spreads`, any other two a pair. */
function mapEntries(
  writer: FlowWriter,
  registers: readonly Register[],
  spreads: readonly number[],
  span: AnchoredSpan,
) {
  const { code } = writer.context;
  const entries: (
    | { kind: 'spread'; value: Register }
    | { kind: 'entry'; key: Register; value: Register }
  )[] = [];
  for (let index = 0; index < registers.length; index += 1) {
    const key = registers[index] as Register;
    if (spreads.includes(index)) {
      entries.push({ kind: 'spread', value: key });
    } else {
      index += 1;
      const value = registers[index] as Register;
      entries.push({ kind: 'entry', key: code.take(key, span), value: code.take(value, span) });
    }
  }
  return entries;
}

/** A struct of `type` made of `registers`, each the field `fields` names (§5.2). */
function structMade(
  writer: FlowWriter,
  type: Type,
  {
    fields,
    parts,
  }: { readonly fields: readonly (string | undefined)[]; readonly parts: readonly ValueId[] },
  span: AnchoredSpan,
): Register {
  // A pass visiting no field is never written, so its part is never read.
  const named = new Map(
    fields.flatMap((name, index) =>
      name === undefined ? [] : [[name, writer.registerOf(parts[index] as ValueId)] as const],
    ),
  );
  return type.kind === 'nominal' || type.kind === 'anonymous'
    ? structValue(writer.context, type, named, span)
    : unreachable(`A struct of a ${type.kind} type is made.`);
}

function copied(writer: FlowWriter, operation: Of<'copy'>): void {
  const { into, from, fit, site } = operation;
  const source = writer.valueOf(from);
  const { span } = site;
  const { code } = writer.context;
  if (source.kind === 'global') {
    writer.define(into, globalRead(writer, source, span), span, operation);
  } else if (
    fit === undefined &&
    source.kind === 'variable' &&
    writer.valueOf(into).kind === 'temporary'
  ) {
    const register = writer.registerOf(from);
    const rootKind = rootKindOf(writer, from);
    if (rootKind === 'register' && writer.holds(into)) {
      writer.define(into, register, span, operation);
    } else if (rootKind === 'register') {
      writer.alias(into, register);
    } else {
      const read = code.borrow(writer.context.tables.types.reference(writer.typeOf(from)));
      const place = { root: { kind: rootKind, register }, path: [] };
      code.emit({ kind: 'load', span, dst: read, place });
      writer.define(into, read, span, operation);
    }
  } else if (fit === 'intoKeyedField') {
    writer.keyed.set(into, from);
  } else if (fit === undefined) {
    writer.define(into, writer.registerOf(from), span, operation);
  } else {
    const converted = writer.context.fitted(
      writer.registerOf(from),
      writer.typeOf(from),
      fit,
      site,
    );
    writer.define(into, converted, span, operation);
  }
}

/**
 * The two sides `==` compares, as values of one type (§10.2). Checking records the conversion of a
 * side it knows the type of, a flow `copy` that owns and releases what it makes; one it knows only
 * per instantiation, as `t == 5` on a `T`, it can't (checker/resolution/calls/equality.ts), so
 * where an instance leaves the sides of two types, the one fitting the other's converts into it,
 * the right side first as checking tries it, by `==`'s own fit (`testedFit`: no one-element tuple
 * is made or taken apart). Sides neither fits compare as they are, never equal; what a literal
 * converts into is never disposed of.
 */
function comparedAlike(
  writer: FlowWriter,
  operands: readonly ValueId[],
  site: NodeOf<string>,
): readonly [Register, Register] {
  const [left, right] = operands.map((operand) => ({
    register: writer.registerOf(operand),
    type: writer.typeOf(operand),
  }));
  if (left === undefined || right === undefined) {
    return unreachable('`==` compares two values.');
  }
  const { context } = writer;
  const into = (found: Type, expected: Type) => testedFit(context.checker.fitOf(found, expected));
  const intoLeft = into(right.type, left.type);
  if (intoLeft !== undefined) {
    return [left.register, context.fitted(right.register, right.type, intoLeft, site)];
  }
  const intoRight = into(left.type, right.type);
  const converted =
    intoRight === undefined
      ? left.register
      : context.fitted(left.register, left.type, intoRight, site);
  return [converted, right.register];
}

function called(writer: FlowWriter, operation: Of<'call'>): void {
  const { into, call, role, arguments: given, site } = operation;
  const { context } = writer;
  const { span } = site;
  const closed = context.closed(call);
  const native =
    closed.kind !== 'dispatch' && ownEntryOf(context, closed.instance).kind === 'native';
  const passed = passedArguments(writer, given, { site, native });
  // A case hands its resolver to what it waits on, which keeps it if it is to decide the wait.
  const done =
    role === 'onAwait'
      ? caseResolverOf(writer, { future: awaitedIn(given, span), closed }, span)
      : undefined;
  const arguments_ = done === undefined ? passed.arguments : [...passed.arguments, done];
  const result = context.tables.types.reference(writer.typeOf(into));
  const dst = emitFunctionCall(context, { span, call: closed, arguments: arguments_ }, result);
  passed.leave();
  writer.define(into, dst, span, operation);
  if (done !== undefined) {
    writer.release([done], span);
  }
}

/** What an `onAwait` call, given `given`, waits on: the future it is handed first. */
function awaitedIn(given: readonly Argument[], span: AnchoredSpan): ValueId {
  const [future] = given;
  return future?.kind === 'value'
    ? future.value
    : unreachable(`What an await at ${span.from} waits on is no value.`);
}

function calledValue(writer: FlowWriter, operation: Of<'callValue'>): void {
  const { into, callee, arguments: given, spreads, site } = operation;
  const { context } = writer;
  const { span } = site;
  const passed = passedArguments(writer, given, { site, native: false });
  const arguments_ = passed.arguments.flatMap((argument, index): DefinitionArgument[] => {
    const value = given[index];
    return spreads.includes(index) && argument.kind === 'value' && value?.kind === 'value'
      ? packElementsOf(context, argument.register, { type: writer.typeOf(value.value), span }).map(
          (register) => ({ kind: 'value', register }),
        )
      : [argument];
  });
  const target = { kind: 'value', register: writer.registerOf(callee) } as const;
  const result = context.tables.types.reference(writer.typeOf(into));
  const dst = emitCall(context, { span, callee: target, arguments: arguments_ }, result);
  passed.leave();
  writer.define(into, dst, span, operation);
}
