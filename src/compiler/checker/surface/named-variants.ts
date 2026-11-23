/**
 * Which variant a name or a call names (§5.3), as checking decided it: a qualified name's own
 * variant, or the one a bare name chose by the type expected of it; and which variant of an enum a
 * name is, by its position. The checker, lowering and their tests read it here, so none tells a
 * call of a variant from a function's, or finds a variant's position, another way.
 */

import { boundTypeEntity, type VariantEntity } from '../../binder/entities.ts';
import type { ModuleId } from '../../program/program.ts';
import { constructedVariant } from '../../syntax/declarations/field-defaults.ts';
import { type FunctionDeclaration, typeParametersOf } from '../../syntax/declarations/index.ts';
import type { Call, TypeApplication } from '../../syntax/expressions/calls.ts';
import type { MemberAccess } from '../../syntax/expressions/index.ts';
import { calledName } from '../../syntax/expressions/readings.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { Checker, VariantMember } from '../check.ts';
import { type FieldMember, nominalType, parameterType, type Type } from '../types/type/index.ts';

/** The bindings and expected-type choices of the module and body containing the name. */
interface VariantScope {
  readonly checker: Pick<Checker, 'bindings'>;
  readonly module: ModuleId;
  readonly body: { readonly chosenVariantOf: (name: Identifier) => VariantEntity | undefined };
}

/** The variant a bare or qualified read or direct call names, including an expected-type choice. */
export function variantOfName(
  { checker, module, body }: VariantScope,
  read: Call | Identifier | MemberAccess | TypeApplication,
): VariantEntity | undefined {
  if (read.kind === 'Call' && read.isOptional) {
    return undefined;
  }
  const target = read.kind === 'Call' ? calledName(read) : read;
  const named = target.kind === 'TypeApplication' ? target.target : target;
  const name = named.kind === 'MemberAccess' ? named.member : named;
  if (name.kind !== 'Identifier') {
    return undefined;
  }
  const entity = checker.bindings.entityOf(module, name);
  const chosen = entity?.kind === 'variants' ? body.chosenVariantOf(name) : entity;
  return chosen?.kind === 'variant' ? chosen : undefined;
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

/** The field selected by the label of a constructor call in one instantiation; a field loop can have several. */
export function variantFieldNamed(
  checker: Pick<Checker, 'variantsOf'>,
  instance: Type | undefined,
  variant: string,
  label: string,
): FieldMember | undefined {
  return (
    instance &&
    variantNamedIn(checker, instance, variant)?.variant.fields.find((field) => field.name === label)
  );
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
  return variantFieldNamed(checker, owner, built.variant.name.text, name);
}
