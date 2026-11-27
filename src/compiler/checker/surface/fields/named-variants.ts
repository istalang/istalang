/**
 * Which variant a name or a call names (§5.3), as checking decided it: a qualified name's own
 * variant, or the one a bare name chose by the type expected of it; and which variant of an enum a
 * name is, by its position. The checker, lowering and their tests read it here, so none tells a
 * call of a variant from a function's, or finds a variant's position, another way.
 */

import { boundTypeEntity, type VariantEntity } from '../../../binder/entities/types.ts';
import { constructedVariant } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { typeParametersOf } from '../../../syntax/declarations/type-parameters.ts';
import { calledName } from '../../../syntax/expressions/calls/readings.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Checker } from '../../check.ts';
import { entityInBody, type NameScope } from '../../contexts/body/chosen-names.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { outerLayoutOf } from '../../types/type/computed-types.ts';
import { type FieldMember, nominalType, parameterType, type Type } from '../../types/type/index.ts';
import type { VariantMember } from '../declared/checked-layout.ts';

/**
 * The variant a bare or qualified read or direct call names, including an expected-type choice;
 * undefined for any other expression.
 */
export function variantOfName(scope: NameScope, read: Expression): VariantEntity | undefined {
  if (read.kind === 'Call' && read.isOptional) {
    return undefined;
  }
  const target = read.kind === 'Call' ? calledName(read) : read;
  const named = target.kind === 'TypeApplication' ? target.target : target;
  const name = named.kind === 'MemberAccess' ? named.member : named;
  if (name.kind !== 'Identifier') {
    return undefined;
  }
  const entity = entityInBody(scope, name);
  return entity?.kind === 'variant' ? entity : undefined;
}

/** A variant of an enum, and its position among the enum's variants, which a test or a value names. */
interface IndexedVariant {
  readonly index: number;
  readonly variant: VariantMember;
}

/** The variant `name` of the enum `type`; undefined where `type` has no such variant. */
export function variantNamedIn(
  checker: Pick<Checker, 'variantsOf'>,
  type: Type,
  name: string,
): IndexedVariant | undefined {
  const variants = type.kind === 'nominal' ? checker.variantsOf(type) : undefined;
  const index = variants?.findIndex((candidate) => candidate.name === name) ?? -1;
  const variant = variants?.[index];
  return variant === undefined ? undefined : { index, variant };
}

/**
 * The fields of the variant `variant` of the enum `instance` is, as that instance has them, read
 * through a recursive type's layout; none where it has no such variant.
 */
export function variantFieldsOf(
  checker: Pick<Checker, 'variantsOf'>,
  instance: Type,
  variant: string,
): readonly FieldMember[] {
  return variantNamedIn(checker, outerLayoutOf(instance), variant)?.variant.fields ?? [];
}

/**
 * The field `label` of the variant `variant` of `instance`, and its position among the variant's
 * fields: the field the label of a constructor call selects in one instantiation (a field loop can
 * have several).
 */
export function variantFieldAt(
  checker: Pick<Checker, 'variantsOf'>,
  instance: Type | undefined,
  { variant, label }: { readonly variant: string; readonly label: string },
): { readonly member: FieldMember; readonly index: number } | undefined {
  const fields = instance === undefined ? [] : variantFieldsOf(checker, instance, variant);
  const index = fields.findIndex((field) => field.name === label);
  const member = fields[index];
  return member === undefined ? undefined : { member, index };
}

/** Where a field lies in a variant: the variant, and the field's position among its fields. */
export interface VariantFieldAt {
  readonly variant: string;
  readonly index: number;
}

/** A field every one of some variants has, with one type, and where it lies in each. */
export interface SharedField {
  readonly member: FieldMember;
  readonly at: readonly VariantFieldAt[];
}

/**
 * The fields every variant of `variants` of the enum `instance` has, by name, with one type: what a
 * value tests proved holds one of them reads (proposal 19, Rule 3), each where it lies in each
 * variant, the variants in their declaration's order; none for a variant `instance` has not.
 */
export function fieldsSharedBy(
  checker: Pick<Checker, 'variantsOf'>,
  instance: Type,
  variants: ReadonlySet<string>,
): readonly SharedField[] {
  const enumType = outerLayoutOf(instance);
  const declared = enumType.kind === 'nominal' ? (checker.variantsOf(enumType) ?? []) : [];
  const [first, ...others] = declared.filter(({ name }) => variants.has(name));
  if (first === undefined || others.length + 1 < variants.size) {
    return [];
  }
  return first.fields.flatMap((member, index) => {
    const at = [{ variant: first.name, index }];
    for (const other of others) {
      const found = other.fields.findIndex(({ name }) => name === member.name);
      const same = other.fields[found];
      if (same === undefined || !sameNormalForm(same.type, member.type)) {
        return [];
      }
      at.push({ variant: other.name, index: found });
    }
    return [{ member, at }];
  });
}

/** A written argument on a constructor selects a field. Completion can read the still-open row. */
export function constructorField(
  checker: Pick<Checker, 'variantsOf'>,
  declaration: FunctionDeclaration,
  name: string,
  instance?: Type,
): FieldMember | undefined {
  const built = constructedVariant(declaration);
  if (built === undefined) {
    return undefined;
  }
  const owner =
    instance ??
    nominalType(
      boundTypeEntity(built.enumeration),
      typeParametersOf(built.enumeration.typeParameters).map(parameterType),
    );
  return variantFieldAt(checker, owner, { variant: built.variant.name.text, label: name })?.member;
}
