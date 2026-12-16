/**
 * Each operation of a flow as the instructions it is (writer.ts), one writer per kind.
 *
 * - `compute` and `make` build their value with the helpers synthesized code builds with; a
 *   `none` is the constant `null` put in the optional (or union, or `any`) it is made for. What a
 *   construction is built of is moved in, or copied where read again (`CodeWriter.take`). `==`
 *   compares its sides as values of one type (`compareOperands`).
 * - A struct is built by its fields' names, whatever order its literal gives them in; its
 *   comprehension's parts are the fields its passes visit.
 * - A `copy` out of a variable at a name is the variable's value, read in place, and a `read`
 *   borrows a part (places/parts.ts), each held instead where something may change it before its
 *   last use (checker surface/flow/held-reads.ts); a copy into the field a key of several names names converts as
 *   the place is written (places/index.ts); any other is a move or copy into its own, or the
 *   conversion checking fitted.
 * - A call's `&` arguments are entered as places; a function value's pack spread passes its
 *   tuple's elements (§8.1). An `onAwait` gets the resolver of its case, and an `await` parks on
 *   its wait (waits/index.ts).
 * - `keep` copies a held variable's value into its scope's array of its type, then lets go of it
 *   (§16); a scope ending lets go of those arrays instead.
 */

import type { Argument as DefinitionArgument } from '../../../definition/instructions/calls.ts';
import type { Register } from '../../../definition/operands.ts';
import type { HandlersBy } from '../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { isKeyedFit } from '../../checker/surface/body/checked-fit.ts';
import { equalityFit } from '../../checker/surface/body/equality-fit.ts';
import type { ConstantForm } from '../../checker/surface/declared/constant-form.ts';
import { literalTypeForm } from '../../checker/surface/declared/literal-forms.ts';
import { handsOver } from '../../checker/surface/declared/owned-parameters.ts';
import type {
  Argument,
  Operation,
  OperationOf,
  ValueId,
} from '../../checker/surface/flow/flow-ir.ts';
import { mayBeNone } from '../../checker/types/algebra/index.ts';
import { mayHold } from '../../checker/types/type/answers.ts';
import type { ParameterSlot, Type } from '../../checker/types/type/index.ts';
import type { SyntaxNode } from '../../syntax/tree/index.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import { emitCall, emitFunctionCall } from '../calls/emit-call.ts';
import { emitWitnessCallInto } from '../calls/fitted-calls.ts';
import { packElementsOf } from '../calls/packs.ts';
import { nestedSpanOf } from '../functions/bodies.ts';
import { handedArgument } from '../functions/owned-parameters.ts';
import { constantValue } from '../tables/constants.ts';
import { equal, negated, ordered } from '../values/operators.ts';
import { noneOf } from '../values/optionals.ts';
import { structValue, tupleOf } from '../values/struct-values.ts';
import { variantAt } from '../values/variant-values.ts';
import { storeFields } from './field-loops/comprehensions.ts';
import { listKeyOfStart } from './key-of-starts.ts';
import { passedArguments, rootKindOf, writePlace } from './places/index.ts';
import { globalRead, partRead } from './places/parts.ts';
import { awaited, caseResolverOf } from './waits/index.ts';
import type { FlowWriter } from './writer.ts';

export const operationWriters: HandlersBy<'op', FlowWriter, Operation, [], void> = {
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
  release: (writer, { values, namedReads, site, reason }) =>
    writer.context.code.letGo(
      writer.registersEnding([
        ...(reason === 'end' ? writer.endingAtScope(values) : values),
        ...writer.heldReadsEnding(namedReads),
      ]),
      site.span,
    ),
  unknown: ({ context }, { site }) =>
    unreachable(
      `A ${site.kind} at ${site.span.from} of module ${context.module}, which checking found a mistake in, is lowered.`,
    ),
};

function computed(
  writer: FlowWriter,
  { into, computation, operands, site }: OperationOf<'compute'>,
): Register {
  const { context } = writer;
  const { span } = site;
  const [first] = operands.map((operand) => writer.registerOf(operand));
  switch (computation.kind) {
    case 'constant':
      return constantOf(writer, computation.form, writer.typeOf(into), span);
    case 'equal':
      return compareOperands(writer, operands, site, computation.negated);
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
    : context.constant(constantValue(context, form), type, span);
}

function made(
  writer: FlowWriter,
  { into, made: what, parts, site }: OperationOf<'make'>,
): Register {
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
      code.emit({
        kind: 'closure',
        span,
        dst,
        instance: { kind: 'entry', function: callee },
        captures: [],
      });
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
  code.emit({
    kind: 'closure',
    span,
    dst,
    instance: { kind: 'entry', function: function_ },
    captures: taken,
  });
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
  // A pass visiting no field is never written, so its part is never read; a comprehension's parts
  // a field loop run at run time stored are in its struct already.
  const struct = writer.loops.comprehendedInto(parts);
  const named = new Map(
    fields.flatMap((name, index) => {
      const part = parts[index] as ValueId;
      return name === undefined || (struct !== undefined && writer.loops.comprehendedInto([part]))
        ? []
        : [[name, writer.registerOf(part)] as const];
    }),
  );
  if (type.kind !== 'nominal' && type.kind !== 'anonymous') {
    return unreachable(`A struct of a ${type.kind} type is made.`);
  }
  if (struct === undefined) {
    return structValue(writer.context, type, named, span);
  }
  storeFields(writer.context, { struct, type, named }, span);
  return struct;
}

function copied(writer: FlowWriter, operation: OperationOf<'copy'>): void {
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
  } else if (isKeyedFit(fit)) {
    writer.keyed.set(into, { from, numeric: fit.numeric });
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
 * The parameters a function value of `type` takes, whose words say which arguments its call hands
 * over (functions/owned-parameters.ts); none but a function type's.
 */
function calleeParameters(type: Type): readonly ParameterSlot[] {
  return type.kind === 'function' ? type.parameters : [];
}

/**
 * Compare in one representation. Fits on written expressions already ran in the flow. A fit on
 * an implicit pattern part or determined only by instantiation uses its register here (§10.2).
 */
function compareOperands(
  writer: FlowWriter,
  operands: readonly ValueId[],
  site: NodeOf<string>,
  isNegated: boolean,
): Register {
  const [left, right] = operands.map((operand) => ({
    register: writer.registerOf(operand),
    type: writer.typeOf(operand),
  }));
  if (left === undefined || right === undefined) {
    return unreachable('`==` compares two values.');
  }
  const { context } = writer;
  const match = equalityFit(context.checker, left, right);
  if (match === undefined) {
    return equal(context, site.span, [left.register, right.register], isNegated);
  }
  const source = match.side === 'right' ? right : left;
  const fitted = context.fitted(source.register, source.type, match.fit, site);
  const pair: [Register, Register] =
    match.side === 'right' ? [left.register, fitted] : [fitted, right.register];
  const result = equal(context, site.span, pair, isNegated);
  if (fitted !== source.register) {
    context.code.letGo([fitted], site.span);
  }
  return result;
}

function called(writer: FlowWriter, operation: OperationOf<'call'>): void {
  const { into, call, role, arguments: given, site } = operation;
  const { context } = writer;
  const { span } = site;
  const closed = context.closed(call);
  listKeyOfStart(context, writer.flow, { closed, given });
  const passed = passedArguments(writer, given);
  // A case hands its resolver to what it waits on, which keeps it if it is to decide the wait.
  const done =
    role === 'onAwait'
      ? caseResolverOf(writer, { future: awaitedIn(given, span), closed }, span)
      : undefined;
  const arguments_ = done === undefined ? passed.arguments : [...passed.arguments, done];
  const toEmit = { span, call: closed, arguments: arguments_ };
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

/** What an `onAwait` call, given `given`, waits on: the future it is handed first. */
function awaitedIn(given: readonly Argument[], span: AnchoredSpan): ValueId {
  const [future] = given;
  return future?.kind === 'value'
    ? future.value
    : unreachable(`What an await at ${span.from} waits on is no value.`);
}

function calledValue(writer: FlowWriter, operation: OperationOf<'callValue'>): void {
  const { into, callee, arguments: given, spreads, site } = operation;
  const { context } = writer;
  const { span } = site;
  const passed = passedArguments(writer, given);
  const parameters = calleeParameters(writer.typeOf(callee));
  const arguments_ = passed.arguments.flatMap((argument, index): DefinitionArgument[] => {
    const value = given[index];
    if (spreads.includes(index) && argument.kind === 'value' && value?.kind === 'value') {
      return packElementsOf(context, argument.register, {
        type: writer.typeOf(value.value),
        span,
      }).map((register) => ({ kind: 'value', register }));
    }
    const passing = parameters[index]?.passing;
    return argument.kind === 'value' && passing !== undefined && handsOver(passing)
      ? [handedArgument(context.code, argument.register, span)]
      : [argument];
  });
  const target = { kind: 'value', register: writer.registerOf(callee) } as const;
  const result = context.tables.types.reference(writer.typeOf(into));
  const dst = emitCall(context, { span, callee: target, arguments: arguments_ }, result);
  passed.leave();
  writer.define(into, dst, span, operation);
}
