/**
 * Reading a value of a flow (checker surface/flow/flow-ir.ts) out of another: a part a step reaches
 * (checker surface/patterns/checked-pattern.ts), the value behind a handle or inside an optional, a
 * field a key names, and what a top-level, extern or context constant holds, read as it is stored:
 * its value, its extern's reader, its accessor.
 *
 * - A field of a struct is read at its position in the layout the instantiation made (§5.2); one a
 *   trait requires as the type the instance knows has it, its stored field or its getter's call,
 *   and of an `any` value through the dispatch reading it so from each member (§8.3).
 * - A union's member is taken out as it is held (values/members/index.ts), as is the value of a pattern's
 *   name narrowed from a union or an `any`.
 * - A field a key of several names names is read in each case of a switch on the key (§10.2).
 */

import type { Place as DefinitionPlace } from '../../../../definition/instructions/places.ts';
import type { Register } from '../../../../definition/operands.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../../checker/check.ts';
import { structFieldOf } from '../../../checker/surface/fields/checked-field.ts';
import { variantNamedIn } from '../../../checker/surface/fields/named-variants.ts';
import type { Part, ValueId } from '../../../checker/surface/flow/flow-ir.ts';
import type { PartStep } from '../../../checker/surface/patterns/checked-steps.ts';
import { traitAsAny } from '../../../checker/types/parts/substitution.ts';
import { unfolded } from '../../../checker/types/type/computed-types.ts';
import type { FieldMember, Type } from '../../../checker/types/type/index.ts';
import { isPrimitive } from '../../../checker/types/type/primitives.ts';
import { tupleElements } from '../../../checker/types/type/tuples.ts';
import { arrayElement, wellKnownArguments } from '../../../checker/types/type/well-known.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/emit-call.ts';
import type { CodeContext, TypedValue } from '../../context.ts';
import { fittedIn } from '../../functions/fits/index.ts';
import { constantValue } from '../../tables/constants.ts';
import { readHeld } from '../../values/members/held-steps.ts';
import { eachMember, eachMemberOrSelf, outOfUnion } from '../../values/members/index.ts';
import { insideOptional } from '../../values/optionals.ts';
import { readMetField } from '../../values/required-fields.ts';
import { rebuiltAs } from '../../values/struct-values.ts';
import { concreteType } from '../variables.ts';
import type { FlowWriter } from '../writer.ts';
import { readKeyed } from './keyed-fields.ts';
import { loadAt } from './locations.ts';

/** The part `part` of `from`, read at `site` into `into`. */
export function partRead(
  writer: FlowWriter,
  { from, into, part }: { readonly from: ValueId; readonly into: ValueId; readonly part: Part },
  site: NodeOf<string>,
): Register {
  const { context } = writer;
  const { span } = site;
  const value = writer.typed(from);
  const resultType = () => context.tables.types.reference(writer.typeOf(into));
  switch (part.kind) {
    case 'step':
      return stepRead(
        writer,
        { value, step: part.step, result: writer.recordedTypeOf(into) },
        span,
      );
    case 'required': {
      const { traitBound, getter } = part.required;
      // Read as an `any` value of the trait alone reads it, through the instantiation the type
      // meets.
      const through = traitAsAny(traitBound, value.type);
      if (value.type.kind !== 'any') {
        const meeting = context.checker.traitObjects.memberFieldMeeting(
          through,
          value.type,
          getter,
        );
        const result = writer.typeOf(into);
        return readMetField(context, { value, result }, meeting, span);
      }
      const callee = context.tables.index({
        kind: 'anyField',
        on: value.type,
        through,
        getter,
        result: writer.typeOf(into),
      });
      return emitCall(context, { span, callee, arguments: [value.register] }, resultType());
    }
    case 'behind':
      return readBehind(context, value, writer.typeOf(into), span);
    case 'inside':
      return insideOptional(context, { ...value, to: writer.typeOf(into) }, span);
    case 'given':
      return unreachable('What a future gave is its own value.');
    case 'keyed':
      return keyedRead(
        writer,
        { container: value, key: writer.typed(part.key), result: writer.typeOf(into) },
        span,
      );
    case 'item':
      return unreachable('An item is only ever appended.');
    case 'element':
      return elementRead(writer, { container: value, key: part.key, into }, span);
    default: {
      const unhandled: never = part;
      return unhandled;
    }
  }
}

/**
 * The element of `container` at `key`, read where it stands (§10.2): a key no element stands at
 * panics, as `op_index` does.
 */
function elementRead(
  writer: FlowWriter,
  {
    container,
    key,
    into,
  }: { readonly container: TypedValue; readonly key: ValueId; readonly into: ValueId },
  span: AnchoredSpan,
): Register {
  const { context } = writer;
  const place: DefinitionPlace = {
    root: { kind: 'register', register: container.register },
    path: [{ kind: 'element', key: writer.registerOf(key) }],
  };
  const element = slotElementType(context.checker, container.type);
  const read = loadAt(writer, { kind: 'place', place, behind: false }, element, span);
  return fittedIn(context, { register: read, type: element }, writer.typeOf(into), span);
}

/**
 * The part of `value` `step` reaches, a value of `result` where checking recorded the read's type,
 * read at `span` (checker surface/patterns/checked-pattern.ts).
 */
function stepRead(
  writer: FlowWriter,
  {
    value,
    step,
    result,
  }: { readonly value: TypedValue; readonly step: PartStep; readonly result: Type | undefined },
  span: AnchoredSpan,
): Register {
  const { context } = writer;
  const { code, tables } = context;
  const typed = (type: Type) => tables.types.reference(concreteType(context, type));
  if (typeof step === 'number') {
    return itemRead(writer, { value, index: step, result }, span);
  }
  switch (step.kind) {
    case 'field': {
      // A union's members each name the field (proposal 22 decision 35): read from the one it is.
      const of = unfolded(concreteType(context, step.of));
      const read = (struct: TypedValue) =>
        readAs(context, structFieldRead(writer, struct, step.name, span), result, span);
      if (of.kind !== 'union') {
        return read({ register: value.register, type: of });
      }
      const into =
        result ?? unreachable(`A read of '${step.name}' through a union records its type.`);
      return eachMember(
        context,
        { register: value.register, type: of },
        { result: into, span },
        read,
      );
    }
    case 'variantField': {
      const enumType = unfolded(value.type);
      const variant =
        enumType.kind === 'nominal'
          ? variantNamedIn(writer.context.tables.declared, enumType, step.variant)?.index
          : undefined;
      return code.variantField(
        value.register,
        {
          variant: variant ?? unreachable(`No variant '${step.variant}' of ${enumType.kind}.`),
          field: step.index,
        },
        typed(step.type),
        span,
      );
    }
    case 'downcast':
      return readHeld(context, value, concreteType(context, step.to), span);
    case 'member':
      return memberRead(context, value.register, step, span);
    case 'fieldRest':
      return step.to.kind === 'nominal' || step.to.kind === 'anonymous'
        ? rebuiltAs(context, value.register, { from: step.from, to: step.to }, span)
        : unreachable("A rest's struct type reached lowering unreduced.");
    case 'length':
    case 'item':
    case 'rest':
      return unreachable('An array step is a call of its own.');
    default: {
      const unhandled: never = step;
      return unhandled;
    }
  }
}

/**
 * What `register`, a value of `step`'s union, holds of its member, which a test made sure it is;
 * itself where an instantiation emptied the member, `T & Int` at `T = String`, never there to read.
 */
function memberRead(
  context: FlowWriter['context'],
  register: Register,
  step: Extract<PartStep, { readonly kind: 'member' }>,
  span: AnchoredSpan,
): Register {
  const union = concreteType(context, step.union);
  const member = concreteType(context, step.member);
  return isPrimitive(member, 'Never')
    ? register
    : outOfUnion(context, { register, type: union }, member, span);
}

/**
 * The item at `index` of the tuple `value`, a recursive alias's as the tuple it unfolds to (§4.6),
 * as the `result` it gives (`readAs`).
 */
function itemRead(
  writer: FlowWriter,
  {
    value,
    index,
    result,
  }: { readonly value: TypedValue; readonly index: number; readonly result: Type | undefined },
  span: AnchoredSpan,
): Register {
  const { context } = writer;
  const element = concreteType(
    context,
    tupleElements(unfolded(value.type))?.[index] ?? unreachable(`No element ${index}.`),
  );
  const reference = context.tables.types.reference(element);
  const item = context.code.tupleItem(value.register, index, reference, span);
  return readAs(context, { register: item, type: element }, result, span);
}

/**
 * `read`, an item or field as its container is laid out, as the `result` the read gives where
 * checking recorded it: a meet's item or field is typed by its parts (§4.2), which an instance may
 * narrow, so `x.1` of `(Int, Int?) & T` at `T = (Int, Int)` holds an `Int`, read as the `Int?` it
 * gives.
 */
function readAs(
  context: CodeContext,
  read: TypedValue,
  result: Type | undefined,
  span: AnchoredSpan,
): Register {
  return result === undefined ? read.register : fittedIn(context, read, result, span);
}

/**
 * The value behind the shared struct `handle` is, its cell's; behind a union of them, the one
 * behind whichever it holds (proposal 22 decision 38); as a value of `result`, which an open
 * handle's bound may make a union of several.
 */
function readBehind(
  context: CodeContext,
  handle: TypedValue,
  result: Type,
  span: AnchoredSpan,
): Register {
  const laidOut = { register: handle.register, type: unfolded(handle.type) };
  return eachMemberOrSelf(context, laidOut, { result, span }, (one) => {
    const behind =
      context.tables.declared.sharedValueOf(one.type) ?? unreachable('A shared struct.');
    const value = { register: loadBehind(context, one.register, behind, span), type: behind };
    return fittedIn(context, value, result, span);
  });
}

/** The value in the cell of the handle `register` holds, borrowed as a value of `type`. */
function loadBehind(
  context: CodeContext,
  register: Register,
  type: Type,
  span: AnchoredSpan,
): Register {
  const dst = context.code.borrow(context.tables.types.reference(type));
  context.code.emit({
    kind: 'load',
    span,
    dst,
    place: { root: { kind: 'cell', register }, path: [] },
  });
  return dst;
}

/** The field `name` of the struct `struct` holds, read at its position in the struct's layout. */
function structFieldRead(
  writer: FlowWriter,
  struct: TypedValue,
  name: string,
  span: AnchoredSpan,
): TypedValue {
  const { context } = writer;
  const { member, read } = laidOutFieldOf(writer, struct.type, name);
  const type = concreteType(context, member.type);
  const register = context.code.structField(
    struct.register,
    read.index,
    context.tables.types.reference(type),
    span,
  );
  return { register, type };
}

/** The field `name` of the struct `type`, at its position in the layout the instantiation made. */
export function laidOutFieldOf(
  writer: FlowWriter,
  type: Type,
  name: string,
): { readonly member: FieldMember; readonly read: { readonly index: number } } {
  const found = structFieldOf(writer.context.checker, type, name);
  return found?.read.kind === 'position'
    ? { member: found.member, read: found.read }
    : unreachable(`'${name}' is no field of its struct.`);
}

/** The field of `container` `key` names: one name's, or the one its value names, switching on it. */
function keyedRead(
  writer: FlowWriter,
  {
    container,
    key,
    result,
  }: { readonly container: TypedValue; readonly key: TypedValue; readonly result: Type },
  span: AnchoredSpan,
): Register {
  const { context } = writer;
  const name = key.type.kind === 'literal' ? key.type.value : undefined;
  const { code, tables } = context;
  if (typeof name === 'string') {
    const { member, read } = laidOutFieldOf(writer, container.type, name);
    return code.structField(
      container.register,
      read.index,
      tables.types.reference(member.type),
      span,
    );
  }
  const readAt = (field: { readonly type: Type }, position: number) => ({
    register: code.structField(
      container.register,
      position,
      tables.types.reference(field.type),
      span,
    ),
    type: field.type,
  });
  return readKeyed(context, { keyed: { on: container.type, key }, result }, readAt, span);
}

/** What a top-level, extern or context constant holds, read where `span` reads it. */
export function globalRead(
  writer: FlowWriter,
  { entity, type }: Extract<ReturnType<FlowWriter['valueOf']>, { readonly kind: 'global' }>,
  span: AnchoredSpan,
): Register {
  const { context } = writer;
  const { owner } = entity;
  const known = concreteType(
    context,
    type ?? unreachable(`'${entity.name.text}' was never checked.`),
  );
  const result = context.tables.types.reference(known);
  if (owner.kind === 'ExternConstantDeclaration') {
    const callee = context.tables.index({
      kind: 'externConstant',
      declaration: owner,
      type: context.tables.declared.writtenTypeOf(owner),
    });
    return emitCall(context, { span, callee, arguments: [] }, result);
  }
  if (owner.kind === 'ContextConstantDeclaration') {
    const callee = context.tables.index({ kind: 'contextConstant', declaration: owner });
    return emitCall(context, { span, callee, arguments: [] }, result);
  }
  const { checker, tables } = context;
  const form =
    (owner.kind === 'VariableDeclaration'
      ? tables.declared.constantNamed(checker.moduleOf(owner), entity.name)?.form
      : undefined) ??
    unreachable(`'${entity.name.text}' has no value; the checker should have said so.`);
  return context.constant(constantValue(context.tables, form), known, span);
}

/** The type of the elements a slot of `container` holds (`isElementSlot`): a `Map`'s values or an `Array`'s items. */
export function slotElementType(checker: Pick<Checker, 'wellKnownType'>, container: Type): Type {
  const [, value] = wellKnownArguments(checker, wellKnown.map, container) ?? [];
  return value ?? arrayElement(checker, container) ?? unreachable('A slot of no Array or Map.');
}
