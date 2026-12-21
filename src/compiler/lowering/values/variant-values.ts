/**
 * Enum values built by their variant (§5.3): `variant` of an enum type by the index of the variant
 * named, its fields laid out in name order (§5.2 "Field order"), as a struct's are, which a call of
 * a variant's constructor, the constructor's own entry and code the compiler writes (a propagated
 * error, a decoded value) all build through, so none of them imports another to build one. A union's or an `any` type's value
 * is a variant of its enum, built here too (members/holdings.ts), and branched or switched on by
 * its variant here, beneath every module reading one.
 *
 * A variant's constructor (syntax/declarations/field-defaults.ts) has no code of its own to run:
 * its parameters are the variant's fields as declared, so a call of it builds the variant where it
 * stands, laying them out by name, and its entry, for what is handed an entry to call later,
 * builds it the same way.
 */

import type { Register } from '../../../definition/operands.ts';
import { variantValue } from '../../../definition/values/builders.ts';
import type { Value } from '../../../definition/values/values.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import {
  type FunctionInstance,
  substitutionOf,
} from '../../checker/surface/calls/witness-closing/index.ts';
import { variantNamedIn } from '../../checker/surface/fields/named-variants.ts';
import { laidOut, namedValues } from '../../checker/types/type/fields/field-order.ts';
import type { AnyType, NominalType, Type, UnionType } from '../../checker/types/type/index.ts';
import { isLiteralOrNone } from '../../checker/types/type/literals.ts';
import { constructedVariant } from '../../syntax/declarations/field-defaults.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext, TypedValue } from '../context.ts';
import type { DeclaredTypes } from '../declared-types.ts';
import type { Branch } from '../functions/code/written-code.ts';
import type { DefinitionTables } from '../tables/tables.ts';

/**
 * The constant a union `holder` is holding `value`, a constant of its member `member`: the variant
 * of the union's enum standing for the member, holding nothing for a literal or `none` (§4.2).
 */
export function memberConstant(
  tables: DefinitionTables,
  { holder, member }: { readonly holder: UnionType; readonly member: Type },
  value: Value,
): Value {
  const fields = isLiteralOrNone(member) ? [] : [value];
  return variantValue(
    tables.types.index(holder),
    tables.types.unionVariant(holder, member),
    fields,
  );
}

/** A value of an enum to build: its type, its variant's name, and the variant's fields. */
interface VariantValue {
  readonly type: NominalType;
  readonly name: string;
  readonly fields: readonly Register[];
}

/** Builds `value` in `dst`. */
export function buildVariant(
  context: CodeContext,
  { type, name, fields }: VariantValue,
  span: AnchoredSpan,
  dst: Register = context.code.allocate(context.tables.types.reference(type)),
): Register {
  const variant = variantIndexOf(context.tables.declared, type, name);
  return variantAt(context, { type, variant, fields }, span, dst);
}

/** The `variant`-th variant of the enum `type` is, a union's or an `any` type's too, of `fields`. */
interface VariantAt {
  readonly type: NominalType | UnionType | AnyType;
  readonly variant: number;
  readonly fields: readonly Register[];
}

/** Builds the variant `VariantAt` says in `dst`. */
export function variantAt(
  context: CodeContext,
  { type, variant, fields }: VariantAt,
  span: AnchoredSpan,
  dst: Register = context.code.allocate(context.tables.types.reference(type)),
): Register {
  const { code } = context;
  code.emit({
    kind: 'variant',
    span,
    dst,
    variant,
    fields: fields.map((field) => code.take(field, span)),
  });
  return dst;
}

/** The index of the variant `name` of the enum `type`. */
export function variantIndexOf(declared: DeclaredTypes, type: Type, name: string): number {
  return (
    variantNamedIn(declared, type, name)?.index ??
    unreachable(`No variant '${name}'; the checker should have said so.`)
  );
}

/** A call of a variant's constructor: the instance called, and its parameters, the fields as declared. */
interface ConstructorCall {
  readonly instance: FunctionInstance;
  readonly fields: readonly Register[];
}

/**
 * The value `call` builds, in `dst`: the variant of the enum its constructor gives, in that
 * instance, holding the fields.
 */
export function buildConstructed(
  context: CodeContext,
  { instance, fields }: ConstructorCall,
  span: AnchoredSpan,
  dst?: Register,
): Register {
  const { declaration } = instance;
  const constructed = constructedVariant(declaration);
  const type = context.tables.declared.resultOf(declaration, substitutionOf(instance));
  if (constructed === undefined || type.kind !== 'nominal') {
    return unreachable(`'${declaration.name.text}' is no variant's constructor.`);
  }
  const name = constructed.variant.name.text;
  const { variant } =
    variantNamedIn(context.tables.declared, type, name) ??
    unreachable(`No variant '${name}'; the checker should have said so.`);
  const laid = laidOut(variant.fields, namedValues(variant.declared, fields));
  return buildVariant(context, { type, name, fields: laid }, span, dst);
}

/** Jumps to `matched` when the value holds one of the variants tested, else to `otherwise`. */
export function branchOnVariants(
  context: CodeContext,
  { register, variants }: VariantTest,
  { matched, otherwise }: Branch,
  span: AnchoredSpan,
): void {
  const targets = Array.from({ length: Math.max(...variants) + 1 }, (_, index) =>
    variants.includes(index) ? matched : otherwise,
  );
  context.code.switch(register, targets, span, otherwise);
}

/** Borrows the one field of the variant `tested` holds, an `Ok`'s or `Err`'s (§5.3, §12). */
export function payloadOf(
  context: CodeContext,
  { register, type, name }: VariantCase,
  span: AnchoredSpan,
): Register {
  const { tables, code } = context;
  const variant = variantIndexOf(tables.declared, type, name);
  const field =
    tables.declared.variantsOf(type)?.[variant]?.fields[0] ??
    unreachable(`'${name}' holds no field.`);
  return code.variantField(
    register,
    { variant, field: 0 },
    tables.types.reference(field.type),
    span,
  );
}

/**
 * Where `tested` holds its variant, continues with that variant's one field; else runs `otherwise`,
 * which writes what happens then and must leave the code: return, jump or panic.
 */
export function payloadOr(
  context: CodeContext,
  tested: VariantCase,
  otherwise: () => void,
  span: AnchoredSpan,
): Register {
  const { code } = context;
  const matched = code.newLabel();
  const unmatched = code.newLabel();
  const test = variantTestOf(context.tables.declared, tested.register, tested.type, tested.name);
  branchOnVariants(context, test, { matched, otherwise: unmatched }, span);
  code.place(unmatched);
  otherwise();
  code.place(matched);
  return payloadOf(context, tested, span);
}

/** The value of the enum `type` in `register`, tested for its variant `name`. */
function variantTestOf(
  declared: DeclaredTypes,
  register: Register,
  type: NominalType,
  name: string,
): VariantTest {
  return { register, variants: [variantIndexOf(declared, type, name)] };
}

/** A value of the enum `type` in `register`, tested for its variant `name`, which has one field. */
interface VariantCase extends TypedValue<NominalType> {
  readonly name: string;
}

/** The enum value in `register` tested for whether it holds one of `variants`. */
interface VariantTest {
  readonly register: Register;
  readonly variants: readonly number[];
}

/** What each member's case of a switch runs, and which members it never reaches. */
interface MemberCases {
  readonly each: (member: Type) => void;
  readonly runs?: ((member: Type) => boolean) | undefined;
}

/** What each member's case of a switch writes, and which members it never reaches. */
interface VariantCases {
  readonly result: Type;
  readonly each: (member: Type) => Register;
  readonly runs?: (member: Type) => boolean;
}

/**
 * Switches on `value`'s variant, each member's case giving what `each` writes for it, into one
 * register. A member `runs` rules out never runs: its variant goes where the first one kept does.
 * The answer's register owns it where several members are kept; with one there is nothing to switch
 * on, so it is that case's own register, a borrow where `each` borrows. A caller keeping the answer
 * takes it (`code.take`), never assuming it owns it.
 */
export function eachVariant(
  context: CodeContext,
  value: TypedValue<UnionType>,
  span: AnchoredSpan,
  { result: type, each, runs = () => true }: VariantCases,
): Register {
  const { code } = context;
  const [only, ...others] = keptMembers(context, value, runs);
  if (only !== undefined && others.length === 0) {
    return each(only);
  }
  const result = code.allocate(context.tables.types.reference(type));
  onEachMember(context, value, span, {
    each: (member) =>
      code.emit({ kind: 'move', span, dst: result, src: code.take(each(member), span) }),
    runs,
  });
  return result;
}

/**
 * Switches on `value`'s variant, each member's case running what `each` writes for it, then going
 * on past the switch. A member `runs` rules out never runs, as `eachVariant` says; with one member
 * kept, its case runs with no switch.
 */
export function onEachMember(
  context: CodeContext,
  value: TypedValue<UnionType>,
  span: AnchoredSpan,
  { each, runs = () => true }: MemberCases,
): void {
  const { code } = context;
  const [only, ...others] = keptMembers(context, value, runs);
  if (only !== undefined && others.length === 0) {
    each(only);
    return;
  }
  const members = context.tables.types.unionMembers(value.type);
  const kept = members.map((member) => (runs(member) ? code.newLabel() : undefined));
  const first = kept.find((label) => label !== undefined) ?? unreachable('A member is kept.');
  const end = code.newLabel();
  code.switch(
    value.register,
    kept.map((label) => label ?? first),
    span,
  );
  members.forEach((member, index) => {
    const label = kept[index];
    if (label === undefined) {
      return;
    }
    code.place(label);
    each(member);
    code.jump(end, span);
  });
  code.place(end);
}

/** The members of `value`'s union whose case `runs` keeps, in variant order. */
function keptMembers(
  context: CodeContext,
  value: TypedValue<UnionType>,
  runs: (member: Type) => boolean,
): readonly Type[] {
  return context.tables.types.unionMembers(value.type).filter(runs);
}
