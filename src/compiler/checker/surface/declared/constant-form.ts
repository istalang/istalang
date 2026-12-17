/**
 * Values compile time computes (§4.2, §5.1): what the checker hands lowering for a top-level
 * constant or a duration literal, so lowering only maps types to table indexes. With check.ts, this
 * is the checker's surface for later phases; it holds value constructors, so it can't sit in
 * check.ts, which the checker's own modules import.
 */

import { decimalKey, sameDecimal } from '../../../../foundation/language/values/decimal.ts';
import { type MapOf, ValueSemantics } from '../../../../foundation/language/values/index.ts';
import { sameEntries, sameItems } from '../../../../foundation/structures/equality.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type { Annotation } from '../../../syntax/items.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import type { NumericValue } from '../../types/fitting/fit/numeric/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { sameNormalFormSpelled } from '../../types/parts/spellings.ts';
import { laidOut, namedValues } from '../../types/type/fields/field-order.ts';
import type {
  AnyType,
  FieldMember,
  FunctionType,
  NominalType,
  StructValueType,
  Type,
  UnionType,
} from '../../types/type/index.ts';
import { type FunctionCall, sameWitness } from '../calls/resolved-call.ts';
import type { FunctionInstance } from '../calls/witness-closing/index.ts';
import type { TargetStep } from '../patterns/checked-steps.ts';

/** The checked body supplying a constant closure's code and specialization. */
export type ConstantClosureOwner =
  | { readonly kind: 'constant'; readonly declaration: VariableDeclaration }
  | { readonly kind: 'annotation'; readonly module: ModuleId; readonly annotation: Annotation }
  | { readonly kind: 'defaults'; readonly instance: FunctionInstance };

/**
 * The code a function value computed at compile time runs, each a closure that captures nothing
 * (§6.4): a lambda, with the checked body supplying its code; a function named as a value, the call
 * its closure makes, closed where it was named; or another function value converted to a function
 * type it fits (§6.4, §8.1), whose layout lowering decides, wrapping it where the conversion changes
 * it, as it does a value converted at run time.
 */
export type ConstantCode =
  | { readonly kind: 'lambda'; readonly lambda: Lambda; readonly owner: ConstantClosureOwner }
  | { readonly kind: 'named'; readonly call: FunctionCall }
  | {
      readonly kind: 'converted';
      readonly from: FunctionType;
      readonly to: FunctionType;
      readonly value: ConstantForm;
    };

/**
 * Struct fields follow layout order and variant fields follow declaration order. A union records
 * the selected member, and an `any` type the type of the value it holds (§8.3): never an `any`
 * type or a union, a literal's base (rules/computation/forms.ts builds it), so whatever reads it
 * adds no rule of its own. Both name their type `holder`, so what treats them alike reads one
 * shape. A function value records its code (`ConstantCode`).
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
      readonly holder: UnionType;
      readonly member: Type;
      readonly value: ConstantForm;
    }
  | {
      readonly kind: 'any';
      readonly holder: AnyType;
      readonly member: Type;
      readonly value: ConstantForm;
    }
  | { readonly kind: 'function'; readonly code: ConstantCode };

/**
 * The types `form`'s value is built of, each a type lowering gives an entry (lowering/tables/
 * constants.ts): a struct's or enum's type, a union or `any` type and its member, and a closure's
 * specialization. The type of a field or function annotation is fixed across instances (§5.5).
 */
export function typesIn(form: ConstantForm): readonly Type[] {
  return [...formsIn(form)].flatMap(ownTypesOf);
}

/** The types `form` names itself, its parts' left to `formsIn`. */
function ownTypesOf(form: ConstantForm): readonly Type[] {
  switch (form.kind) {
    case 'decimal':
    case 'struct':
    case 'variant':
      return [form.type];
    case 'member':
    case 'any':
      return [form.holder, form.member];
    case 'function':
      return codeTypesIn(form.code);
    case 'tuple':
    case 'array':
    case 'map':
    case 'primitive':
      return [];
    default: {
      const unhandled: never = form;
      return unhandled;
    }
  }
}

/** The code of each function value `form` holds, at any depth: what the value's starts run. */
export function functionsIn(form: ConstantForm): readonly ConstantCode[] {
  switch (form.kind) {
    case 'function':
      return [form.code];
    case 'map':
      return form.entries.flatMap(([key, value]) => [...functionsIn(key), ...functionsIn(value)]);
    default:
      return partsOf(form).flatMap(functionsIn);
  }
}

/**
 * The lambda a function value runs, through every conversion taking it as a wider function type;
 * undefined for a named function's value, which runs that function.
 */
export function lambdaRunBy(
  form: ConstantForm | undefined,
): Extract<ConstantCode, { kind: 'lambda' }> | undefined {
  if (form?.kind !== 'function') {
    return undefined;
  }
  const { code } = form;
  if (code.kind === 'converted') {
    return lambdaRunBy(code.value);
  }
  return code.kind === 'lambda' ? code : undefined;
}

/**
 * The types a function value's code names: its instance's, and a conversion's pair, whose value
 * is a part of its own (`partsOf`).
 */
function codeTypesIn(code: ConstantCode): readonly Type[] {
  switch (code.kind) {
    case 'lambda':
      return code.owner.kind === 'defaults' ? code.owner.instance.typeArguments : [];
    case 'named':
      return code.call.typeArguments;
    case 'converted':
      return [code.from, code.to];
    default: {
      const unhandled: never = code;
      return unhandled;
    }
  }
}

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
      return sameBody(first.code, second.code);
    }
    if ((first.kind === 'member' || first.kind === 'any') && second.kind === first.kind) {
      return (
        sameNormalForm(first.holder, second.holder) && sameNormalForm(first.member, second.member)
      );
    }
    return first.kind === second.kind;
  },
  headKey: (form) => (form.kind === 'decimal' ? decimalKey(form) : form.kind),
});

/**
 * Whether two function values run one body, as `==` tells closures apart (§6.4): one lambda, or
 * one named function whatever its instance; a converted value its pair's wrapper, whose capture,
 * the value it converts, is its part.
 */
function sameBody(first: ConstantCode, second: ConstantCode): boolean {
  switch (first.kind) {
    case 'lambda':
      return second.kind === 'lambda' && first.lambda === second.lambda;
    case 'named':
      return second.kind === 'named' && first.call.function === second.call.function;
    case 'converted':
      return (
        second.kind === 'converted' &&
        sameNormalForm(first.from, second.from) &&
        sameNormalForm(first.to, second.to)
      );
    default: {
      const unhandled: never = first;
      return unhandled;
    }
  }
}

/** Whether two struct types are one declaration's, or the same anonymous struct. */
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
    const leftParts = childrenOf(left);
    const rightParts = childrenOf(right);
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
      return right.kind === 'function' && sameCode(left.code, right.code);
    case 'member':
    case 'any':
      return (
        right.kind === left.kind &&
        sameNormalFormSpelled(left.holder, right.holder) &&
        sameNormalFormSpelled(left.member, right.member)
      );
    default:
      return left.kind === right.kind;
  }
}

const sameTypeArguments = sameItems(sameNormalFormSpelled);
// A chosen witness may change across revisions even when its parameter's type stays the same.
const sameWitnesses = sameEntries(sameItems(sameItems(sameWitness)));

/** Whether two function values are alike: one code, instantiated alike. */
function sameCode(left: ConstantCode, right: ConstantCode): boolean {
  switch (left.kind) {
    case 'lambda':
      return (
        right.kind === 'lambda' &&
        left.lambda === right.lambda &&
        sameOwner(left.owner, right.owner)
      );
    case 'named':
      return (
        right.kind === 'named' &&
        left.call.function === right.call.function &&
        sameTypeArguments(left.call.typeArguments, right.call.typeArguments) &&
        sameWitnesses(left.call.witnesses, right.call.witnesses)
      );
    case 'converted':
      return (
        right.kind === 'converted' &&
        sameNormalFormSpelled(left.from, right.from) &&
        sameNormalFormSpelled(left.to, right.to)
      );
    default: {
      const unhandled: never = left;
      return unhandled;
    }
  }
}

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

/** The forms directly inside `form`, in order: its parts, or a map's keys and values by entry. */
function childrenOf(form: ConstantForm): readonly ConstantForm[] {
  return form.kind === 'map' ? form.entries.flat() : partsOf(form);
}

/** `form` and every form inside it, at any depth, outermost first. */
export function* formsIn(form: ConstantForm): Iterable<ConstantForm> {
  const pending = [form];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    yield next;
    pending.push(...[...childrenOf(next)].reverse());
  }
}

/**
 * The parts of a form that isn't a primitive or a map, in order: a converted function's, the value
 * its wrapper captures.
 */
function partsOf(form: ConstantForm): readonly ConstantForm[] {
  switch (form.kind) {
    case 'function':
      return form.code.kind === 'converted' ? [form.code.value] : [];
    case 'struct':
    case 'variant':
      return form.fields;
    case 'tuple':
    case 'array':
      return form.elements;
    case 'member':
    case 'any':
      return [form.value];
    default:
      return [];
  }
}
