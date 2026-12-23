/**
 * Field defaults (§5.2) and variant constructors (§5.3): the fields of a struct with a default, or
 * of a variant with any, read as the parameters of a function of their own, each with its type and
 * default, so a field is held to a parameter's rules (§6.1): a default sees the fields before it, a
 * field without a written type takes its default's, a default reaching its own field is a cycle,
 * and a rest is last, an array, with no default. Its parameters are the fields as declared, which
 * the value lays out by name (§5.2 "Field order"), and it gives the value its fields make. A literal
 * leaving fields out calls its entry, which computes them before building the value, as a call
 * leaving a parameter out does.
 *
 * A variant's is also its constructor, `fn E.V<P…>(fields) -> E<P…>`: calling the variant calls it,
 * binding arguments as any call's (§6.1), so it exists for every variant with fields, while a
 * struct's exists only to hold its defaults: a struct is never called.
 *
 * Each such function is made once from its declaration's own nodes and is checked and lowered as a
 * written one is, but where it differs it says whose fields it reads (`fieldsOwner`): a struct's
 * defaults needn't trail, since only a literal gives its fields, by name, while a variant's do, as
 * a call gives them in order (§5.3, constructs/declarations/functions/signatures.ts); its result
 * is its owner's type, never written; and its entries are named after the struct or variant, not a
 * static function's owner type.
 */

import { staticName } from '../../../foundation/language/names/static-names.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Parameter } from '../expressions/closures/parameters.ts';
import { unqualified } from '../tokens/words/qualifiers.ts';
import { type Invalid, isMissingName } from '../tree/node.ts';
import type { TypeNode } from '../types/index.ts';
import { unparenthesizedType } from '../types/readings.ts';
import { type DeclaredField, hasDefault, validFields } from './fields.ts';
import { declaredFunctions, type FunctionDeclaration } from './functions.ts';
import type { Declaration, Module } from './index.ts';
import type { DeclaredStruct } from './structs.ts';
import type { EnumDeclaration, Variant } from './type-declarations.ts';

/**
 * Whose fields a fields function's parameters are: a struct's, or one variant's of an enum. It is
 * plain data with no `kind`, so a walk over the function's fields never takes it, or the owner it
 * holds, for a child node (../tree/index.ts).
 */
type FieldsOwner = { readonly struct: DeclaredStruct } | ConstructedVariant;

/** The variant a constructor builds: its enum, and which of its variants. */
interface ConstructedVariant {
  readonly enumeration: EnumDeclaration;
  readonly variant: Variant;
}

/** The function a declaration's fields read as: made from them, never written. */
export interface FieldsFunction extends FunctionDeclaration {
  readonly fieldsOwner: FieldsOwner;
}

const fieldsFunctions = new WeakMap<DeclaredStruct | Variant, FieldsFunction | undefined>();

/** The functions `module` runs code in: its top-level `fn`s, then those its fields read as. */
export function functionsOf(module: Pick<Module, 'items'>): readonly FunctionDeclaration[] {
  return [...declaredFunctions(module), ...module.items.flatMap(fieldsFunctionsOf)];
}

/** A written row keeps field evaluation order, including a variant's parameter order. */
interface WrittenFieldGroup {
  readonly name: string;
  readonly fields: readonly DeclaredField[];
  readonly defaults: () => FieldsFunction | undefined;
}

export type FieldedDeclaration = DeclaredStruct | EnumDeclaration;

const writtenGroups = new WeakMap<FieldedDeclaration, readonly WrittenFieldGroup[]>();

/** The rows as written, with field defaults evaluated only by a caller that needs them. */
export function writtenFieldGroups(declaration: FieldedDeclaration): readonly WrittenFieldGroup[] {
  return memo(writtenGroups, declaration, () => {
    const row = (
      owner: DeclaredStruct | Variant,
      defaults: WrittenFieldGroup['defaults'],
    ): WrittenFieldGroup => ({
      name: owner.name.text,
      fields: validFields(owner.fields),
      defaults,
    });
    return declaration.kind === 'EnumDeclaration'
      ? declaration.variants.flatMap((variant) =>
          variant.kind === 'Variant'
            ? [row(variant, () => fieldsFunctionOf(declaration, variant))]
            : [],
        )
      : [row(declaration, () => fieldsFunctionOf(declaration))];
  });
}

/** A struct's one row, or the row of the variant of an enum `variant` names. */
export function writtenFieldGroupOf(declaration: DeclaredStruct): WrittenFieldGroup;
export function writtenFieldGroupOf(
  declaration: FieldedDeclaration,
  variant?: string,
): WrittenFieldGroup | undefined;
export function writtenFieldGroupOf(
  declaration: FieldedDeclaration,
  variant?: string,
): WrittenFieldGroup | undefined {
  const groups = writtenFieldGroups(declaration);
  return declaration.kind === 'EnumDeclaration'
    ? groups.find((each) => each.name === variant)
    : (groups[0] ?? unreachable('A struct declares one field group.'));
}

/** The functions the fields of `item` read as, in evaluation order. */
export function fieldsFunctionsOf(item: Declaration | Invalid): readonly FieldsFunction[] {
  switch (item.kind) {
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
    case 'EnumDeclaration':
      return writtenFieldGroups(item).flatMap((row) => row.defaults() ?? []);
    default:
      return [];
  }
}

/** Whether `declaration` is the function a declaration's fields read as, not a written one. */
export function isFieldsFunction(declaration: FunctionDeclaration): declaration is FieldsFunction {
  return 'fieldsOwner' in declaration;
}

/** The variant `declaration` builds, when it is a variant's constructor; undefined otherwise. */
export function constructedVariant(
  declaration: FunctionDeclaration,
): ConstructedVariant | undefined {
  return isFieldsFunction(declaration) && 'variant' in declaration.fieldsOwner
    ? declaration.fieldsOwner
    : undefined;
}

/**
 * Whether calls give `declaration`'s parameters in order, so its defaults trail (§6.1): any
 * function's but a struct's fields', which only a literal gives, by name.
 */
export function takesArgumentsInOrder(declaration: FunctionDeclaration): boolean {
  return !(isFieldsFunction(declaration) && 'struct' in declaration.fieldsOwner);
}

/**
 * The function whose parameters are the fields of a struct, or of an enum's `variant` (§5.2): a
 * struct's when one of its fields has a default, a variant's, its constructor, when it has fields.
 * A declaration the parser found no name for declares no type, so its fields make no value.
 */
export function fieldsFunctionOf(declaration: DeclaredStruct): FieldsFunction | undefined;
export function fieldsFunctionOf(
  declaration: EnumDeclaration,
  variant: Variant,
): FieldsFunction | undefined;
export function fieldsFunctionOf(
  declaration: DeclaredStruct | EnumDeclaration,
  variant?: Variant,
): FieldsFunction | undefined {
  const fieldsOwner = fieldsOwnerOf(declaration, variant);
  if (fieldsOwner === undefined || isMissingName(declaration.name)) {
    return undefined;
  }
  const owner = 'struct' in fieldsOwner ? fieldsOwner.struct : fieldsOwner.variant;
  return memo(fieldsFunctions, owner, () =>
    ('variant' in fieldsOwner ? owner.fields.length > 0 : owner.fields.some(hasDefault))
      ? {
          kind: 'FunctionDeclaration',
          span: owner.span,
          annotations: [],
          isConfined: false,
          isExtern: false,
          isGetter: false,
          qualifiers: unqualified,
          mark: undefined,
          owner: undefined,
          name: owner.name,
          typeParameters: declaration.typeParameters,
          parameters: owner.fields.map(fieldParameter),
          isLocal: false,
          using: undefined,
          returnType: undefined,
          fieldsOwner,
        }
      : undefined,
  );
}

function fieldsOwnerOf(
  declaration: DeclaredStruct | EnumDeclaration,
  variant: Variant | undefined,
): FieldsOwner | undefined {
  if (declaration.kind !== 'EnumDeclaration') {
    return { struct: declaration };
  }
  return variant === undefined ? undefined : { enumeration: declaration, variant };
}

/**
 * The parameter a field reads as. A field holds a value, never a place, so a `&T` the parser
 * refused on one (§7.3) reads as its referent, and its parameter takes no reference.
 */
function fieldParameter(field: DeclaredField | Invalid): Parameter | Invalid {
  if (field.kind === 'Invalid') {
    return field;
  }
  const { span, isRest, name, defaultValue } = field;
  const type = field.type === undefined ? undefined : valueType(field.type);
  return {
    kind: 'Parameter',
    span,
    words: undefined,
    isRest,
    name,
    pattern: undefined,
    type,
    defaultValue,
  };
}

/** `type` with any `&` before it, parentheses aside, left out. */
function valueType(type: TypeNode): TypeNode {
  const written = unparenthesizedType(type);
  return written.kind === 'ReferenceType' ? written.referent : type;
}

/** The struct or enum whose fields `declaration` reads. */
export function fieldsDeclarationOf({
  fieldsOwner,
}: FieldsFunction): DeclaredStruct | EnumDeclaration {
  return 'struct' in fieldsOwner ? fieldsOwner.struct : fieldsOwner.enumeration;
}

/**
 * A function's name as declared, with its owner type for a static function (`Slot.create`); a
 * fields function's is its struct's or variant's, the variant's with its enum (`Shape.Circle`).
 */
export function declaredFunctionName(declaration: FunctionDeclaration): string {
  if (isFieldsFunction(declaration)) {
    const { fieldsOwner } = declaration;
    return 'struct' in fieldsOwner
      ? fieldsOwner.struct.name.text
      : staticName(fieldsOwner.enumeration.name.text, fieldsOwner.variant.name.text);
  }
  const { owner, name } = declaration;
  return owner === undefined ? name.text : staticName(owner.text, name.text);
}
