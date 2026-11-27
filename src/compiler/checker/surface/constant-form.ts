/**
 * Values compile time computes (§4.2, §5.1): what the checker hands lowering for a top-level constant
 * or a duration literal, so lowering only maps types to table indexes. With check.ts, this is the
 * checker's surface for later phases; it holds value constructors, so it can't sit in check.ts,
 * which the checker's own modules import.
 */

import { decimalKey, sameDecimal } from '../../../foundation/language/values/decimal.ts';
import { type MapOf, ValueSemantics } from '../../../foundation/language/values/index.ts';
import { sameEntries, sameItems } from '../../../foundation/structures/equality.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Literal } from '../../syntax/expressions/literals/literals.ts';
import { defaultFloat } from '../../syntax/expressions/literals/numbers.ts';
import type { Annotation } from '../../syntax/items.ts';
import type { VariableDeclaration } from '../../syntax/statements/index.ts';
import type { NumericValue } from '../types/fitting/fit/numeric/index.ts';
import { sameNormalForm } from '../types/identity/identity.ts';
import { sameNormalFormSpelled } from '../types/parts/spellings.ts';
import { laidOut, namedValues } from '../types/type/fields/field-order.ts';
import type {
  FieldMember,
  NominalType,
  StructValueType,
  Type,
  UnionType,
} from '../types/type/index.ts';
import { floatType } from '../types/type/primitives.ts';
import type { TargetStep } from './checked-pattern.ts';
import type { ResolvedCall } from './resolved-call.ts';
import type { FunctionInstance } from './witness-closing.ts';

/** The checked body supplying a constant closure's code and specialization. */
export type ConstantClosureOwner =
  | { readonly kind: 'constant'; readonly declaration: VariableDeclaration }
  | { readonly kind: 'annotation'; readonly module: ModuleId; readonly annotation: Annotation }
  | { readonly kind: 'defaults'; readonly instance: FunctionInstance };

/**
 * Struct fields follow layout order and variant fields follow declaration order. A union records
 * the selected member. A capture-free lambda records the checked body supplying its code (§6.4).
 */
export type ConstantForm =
  | Extract<NumericValue, { kind: 'decimal' }>
  | { readonly kind: 'primitive'; readonly value: null | boolean | string | bigint | number }
  | {
      readonly kind: 'struct';
      readonly type: StructValueType;
      readonly fields: readonly ConstantForm[];
    }
  | {
      readonly kind: 'variant';
      readonly type: NominalType;
      readonly name: string;
      readonly fields: readonly ConstantForm[];
    }
  | { readonly kind: 'tuple'; readonly elements: readonly ConstantForm[] }
  | { readonly kind: 'array'; readonly elements: readonly ConstantForm[] }
  | MapOf<ConstantForm>
  | {
      readonly kind: 'member';
      readonly union: UnionType;
      readonly member: Type;
      readonly value: ConstantForm;
    }
  | { readonly kind: 'function'; readonly lambda: Lambda; readonly owner: ConstantClosureOwner };

/**
 * The types `form`'s value is built of, each a type lowering gives an entry (lowering/tables/
 * constants.ts): a struct's or enum's type, a union and its member, and a closure's
 * specialization. The type of a field or function annotation is fixed across instances (§5.5).
 */
export function typesIn(form: ConstantForm): readonly Type[] {
  switch (form.kind) {
    case 'decimal':
      return [form.type];
    case 'struct':
    case 'variant':
      return [form.type, ...form.fields.flatMap(typesIn)];
    case 'tuple':
    case 'array':
      return form.elements.flatMap(typesIn);
    case 'map':
      return form.entries.flatMap(([key, value]) => [...typesIn(key), ...typesIn(value)]);
    case 'member':
      return [form.union, form.member, ...typesIn(form.value)];
    case 'function':
      return form.owner.kind === 'defaults' ? form.owner.instance.typeArguments : [];
    case 'primitive':
      return [];
    default: {
      const unhandled: never = form;
      return unhandled;
    }
  }
}

/** What a duration literal is (§3.1): a `time.Duration`, whose one field is its milliseconds. */
function durationForm(type: NominalType, milliseconds: bigint): ConstantForm {
  return { kind: 'struct', type, fields: [{ kind: 'primitive', value: milliseconds }] };
}

/**
 * The value `literal` writes (§3.1), of `type`, the type checking gave it: `none` is the one value of
 * `None`, written as `null`, as `Unit`'s is; a duration is a `time.Duration`, undefined where its
 * type is no such struct.
 */
export function literalForm(literal: Literal, type: Type | undefined): ConstantForm | undefined {
  switch (literal.kind) {
    case 'FloatLiteral':
      return { kind: 'primitive', value: defaultFloat(literal.spelling) };
    case 'NoneLiteral':
      return unitForm;
    case 'DurationLiteral':
      return type?.kind === 'nominal' ? durationForm(type, literal.value) : undefined;
    default:
      return { kind: 'primitive', value: literal.value };
  }
}

/** The one value a literal type holds (§4.3); undefined for any other type. */
export function literalTypeForm(type: Type): ConstantForm | undefined {
  return type.kind === 'literal' ? { kind: 'primitive', value: type.value } : undefined;
}

export function numericType(value: NumericValue): Type {
  return value.kind === 'float' ? floatType : value.type;
}

/** The exact value selected for a numeric producer's destination. */
export function numericForm(value: NumericValue): ConstantForm {
  return value.kind === 'float' ? { kind: 'primitive', value: value.value } : value;
}

/** The one value of `Unit` and of `None`. */
export const unitForm: ConstantForm = { kind: 'primitive', value: null };

/**
 * The part of `form` at `path`, outermost first (§4.5): a field or element by position, a field
 * by its name in the struct `fieldsOf` lays out, or a struct pattern's rest, the struct of the
 * fields it takes (§11.3), built from `form`'s by name.
 */
export function formAt(
  form: ConstantForm,
  path: readonly TargetStep[],
  fieldsOf: (type: Type) => readonly FieldMember[] | undefined,
): ConstantForm | undefined {
  const [step, ...rest] = path;
  if (step === undefined) {
    return form;
  }
  const part = formStep(form, step, fieldsOf);
  return part === undefined ? undefined : formAt(part, rest, fieldsOf);
}

function formStep(
  form: ConstantForm,
  step: TargetStep,
  fieldsOf: (type: Type) => readonly FieldMember[] | undefined,
): ConstantForm | undefined {
  if (typeof step === 'number') {
    return partsOf(form)[step];
  }
  if (form.kind !== 'struct') {
    return undefined;
  }
  const named = namedValues(fieldsOf(form.type) ?? [], form.fields);
  if (step.kind === 'field') {
    return named.get(step.name);
  }
  const { to } = step;
  return to.kind === 'nominal' || to.kind === 'anonymous'
    ? { kind: 'struct', type: to, fields: laidOut(fieldsOf(to) ?? [], named) }
    : undefined;
}

/**
 * `==` and map keys over forms (§19.3, §10.2), by the rules the runtime's values follow too
 * (foundation/language/values/index.ts): a map constant's later entry for an equal key replaces the
 * earlier's. A head's text tells only kinds apart, since a struct's type has none of its own; equal
 * texts are confirmed by `==`. A nominal struct compares its declaration, never its instantiation,
 * as the runtime's values do (definition/values/equality.ts).
 */
export const formSemantics = new ValueSemantics<ConstantForm>({
  shapeOf: (form) => {
    switch (form.kind) {
      case 'primitive':
        return form;
      case 'map':
        return { kind: 'map', map: form };
      default:
        return { kind: 'composite', parts: partsOf(form) };
    }
  },
  sameHead: (first, second) => {
    if (first.kind === 'decimal' && second.kind === 'decimal') {
      return sameDecimal(first, second);
    }
    if (first.kind === 'struct' && second.kind === 'struct') {
      return sameStruct(first.type, second.type);
    }
    if (first.kind === 'variant' && second.kind === 'variant') {
      return (
        first.type.entity.declaration === second.type.entity.declaration &&
        first.name === second.name
      );
    }
    if (first.kind === 'function' && second.kind === 'function') {
      return first.lambda === second.lambda;
    }
    if (first.kind === 'member' && second.kind === 'member') {
      return (
        sameNormalForm(first.union, second.union) && sameNormalForm(first.member, second.member)
      );
    }
    return first.kind === second.kind;
  },
  headKey: (form) => (form.kind === 'decimal' ? decimalKey(form) : form.kind),
});

/** Whether two struct types are one declaration's, or the same shape. */
function sameStruct(first: StructValueType, second: StructValueType): boolean {
  return first.kind === 'nominal' && second.kind === 'nominal'
    ? first.entity.declaration === second.entity.declaration
    : sameNormalForm(first, second);
}

/**
 * Whether two forms are alike part by part, in order, their struct types spelled alike: what
 * lowering emits alike, so a constant computed again to an equal form is the one before. Unlike
 * `==`, a map's entries count in order, and a lambda is itself.
 */
export function sameForm(first: ConstantForm, second: ConstantForm): boolean {
  const pending: [ConstantForm, ConstantForm][] = [[first, second]];
  for (let pair = pending.pop(); pair !== undefined; pair = pending.pop()) {
    const [left, right] = pair;
    const leftParts = left.kind === 'map' ? left.entries.flat() : partsOf(left);
    const rightParts = right.kind === 'map' ? right.entries.flat() : partsOf(right);
    if (!(sameHeads(left, right) && leftParts.length === rightParts.length)) {
      return false;
    }
    pending.push(
      ...leftParts.map((part, index) => [part, rightParts[index]] as [ConstantForm, ConstantForm]),
    );
  }
  return true;
}

/** Whether two forms agree but for their parts. */
function sameHeads(left: ConstantForm, right: ConstantForm): boolean {
  switch (left.kind) {
    case 'decimal':
      return (
        right.kind === 'decimal' &&
        sameDecimal(left, right) &&
        sameNormalFormSpelled(right.type, left.type)
      );
    case 'primitive':
      return right.kind === 'primitive' && Object.is(left.value, right.value);
    case 'struct':
      return right.kind === 'struct' && sameNormalFormSpelled(left.type, right.type);
    case 'variant':
      return (
        right.kind === 'variant' &&
        left.name === right.name &&
        sameNormalFormSpelled(left.type, right.type)
      );
    case 'function':
      return (
        right.kind === 'function' &&
        left.lambda === right.lambda &&
        sameOwner(left.owner, right.owner)
      );
    case 'member':
      return (
        right.kind === 'member' &&
        sameNormalFormSpelled(left.union, right.union) &&
        sameNormalFormSpelled(left.member, right.member)
      );
    default:
      return left.kind === right.kind;
  }
}

const sameTypeArguments = sameItems(sameNormalFormSpelled);
// A chosen witness may change across revisions even when its parameter's type stays the same.
const sameWitnesses = sameEntries(sameItems(sameItems<ResolvedCall>()));

/** A closure reused by incremental checking must keep the same body and instantiation. */
function sameOwner(left: ConstantClosureOwner, right: ConstantClosureOwner): boolean {
  switch (left.kind) {
    case 'constant':
      return right.kind === 'constant' && left.declaration === right.declaration;
    case 'annotation':
      return (
        right.kind === 'annotation' &&
        left.module === right.module &&
        left.annotation === right.annotation
      );
    case 'defaults':
      return (
        right.kind === 'defaults' &&
        left.instance.declaration === right.instance.declaration &&
        sameTypeArguments(left.instance.typeArguments, right.instance.typeArguments) &&
        sameWitnesses(left.instance.witnesses, right.instance.witnesses)
      );
    default: {
      const unhandled: never = left;
      return unhandled;
    }
  }
}

/** The parts of a form that isn't a primitive or a map, in order. */
function partsOf(form: ConstantForm): readonly ConstantForm[] {
  switch (form.kind) {
    case 'struct':
    case 'variant':
      return form.fields;
    case 'tuple':
    case 'array':
      return form.elements;
    case 'member':
      return [form.value];
    default:
      return [];
  }
}
