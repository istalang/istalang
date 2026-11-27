/**
 * Values built and read through their type entry's declaration: a struct's fields and an enum's
 * variants by name, never by position, so a value and its declaration can't drift apart
 * unnoticed. Std natives build their results this way (stdlib/values/results.ts), and the runtime
 * reads values no instruction of its own made, such as a test's outcome, the same way.
 */

import { unionLayout } from '../../foundation/language/well-known/variants.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { TypeId } from '../table-ids.ts';
import type { TypeDefinition, TypeReference } from '../tables/types.ts';
import { isComposite, type Value } from './values.ts';

/** Fields given by name, as a struct or a variant is built. */
export type NamedFields = Readonly<Record<string, Value>>;

/** The type entry `reference` names; undefined when it names none, as a primitive doesn't. */
function namedTypeOf(reference: TypeReference | undefined): TypeId | undefined {
  return reference?.kind === 'named' ? reference.type : undefined;
}

/** The type entry `reference` names, which it must. */
export function namedType(reference: TypeReference | undefined): TypeId {
  return namedTypeOf(reference) ?? unreachable('Expected a named type.');
}

/** Type argument `position` of type entry `type`, a named type: `T` of an `Array<T>`. */
export function typeArgumentOf(
  types: readonly TypeDefinition[],
  type: TypeId,
  position: number,
): TypeId {
  return namedType(types[type]?.arguments[position]);
}

/**
 * `fields` in the order `declared` lists them: a composite is built through its declaration, never
 * by position, so a field this doesn't give fails loudly here.
 */
function inDeclaredOrder(
  declared: readonly { readonly name: string }[],
  fields: NamedFields,
): Value[] {
  return declared.map(({ name }) => {
    const given = Object.hasOwn(fields, name) ? fields[name] : undefined;
    // A `Unit` field holds `null`, so only a field left out is missing.
    return given === undefined ? unreachable(`No field '${name}' is given.`) : given;
  });
}

/** A struct of type entry `type` with `fields` by name. */
export function structOf(
  types: readonly TypeDefinition[],
  type: TypeId,
  fields: NamedFields,
): Value {
  const declared = types[type];
  if (declared?.kind !== 'struct') {
    unreachable(`Type ${type} isn't a struct.`);
  }
  return { kind: 'struct', type, fields: inDeclaredOrder(declared.fields, fields) };
}

/** The variant a value actually holds, as its type declares it. */
export function declaredVariant(types: readonly TypeDefinition[], value: Value | undefined) {
  if (value === undefined || !isComposite(value) || value.kind !== 'variant') {
    unreachable('Expected an enum.');
  }
  const declared = types[value.type];
  const shape = declared?.kind === 'enum' ? declared.variants[value.variant] : undefined;
  return shape ?? unreachable(`Type ${value.type} has no variant ${value.variant}.`);
}

/** Field `name` of a struct or variant value, read through its declared field order. */
export function fieldValueOf(
  types: readonly TypeDefinition[],
  value: Value | undefined,
  name: string,
): Value {
  if (
    value === undefined ||
    !isComposite(value) ||
    (value.kind !== 'struct' && value.kind !== 'variant')
  ) {
    unreachable('Expected a struct or enum variant.');
  }
  const declared = types[value.type];
  const structFields = declared?.kind === 'struct' ? declared.fields : [];
  const fields = value.kind === 'variant' ? declaredVariant(types, value).fields : structFields;
  const field = value.fields[fields.findIndex((each) => each.name === name)];
  return field === undefined ? unreachable(`Type ${value.type} has no field '${name}'.`) : field;
}

/** Where enum entry `type` has variant `name`, with its declared fields. */
function variantShape(types: readonly TypeDefinition[], type: TypeId, name: string) {
  const declared = types[type];
  const variants = declared?.kind === 'enum' ? declared.variants : [];
  const variant = variants.findIndex((each) => each.name === name);
  const shape = variants[variant];
  if (shape === undefined) {
    unreachable(`Type ${type} isn't an enum with a variant ${name}.`);
  }
  return { variant, fields: shape.fields };
}

/** The value optional `optional` holds, read by its declared variant; undefined for `none`. */
export function optionalValueOf(
  types: readonly TypeDefinition[],
  optional: Value | undefined,
): Value | undefined {
  if (optional === undefined || !isComposite(optional) || optional.kind !== 'variant') {
    unreachable('Expected an optional.');
  }
  const { variant } = variantShape(types, optional.type, unionLayout.noneVariant);
  return optional.variant === variant
    ? undefined
    : fieldValueOf(types, optional, unionLayout.valueField);
}
