/**
 * Lowering's one reader of declared types and its one substitution (§8.1): every type lowering lays
 * out from a declaration, or makes from a call's or an instance's substitution, is made concrete
 * here (`concreteIn`), so what a checked type becomes for lowering is decided in one place. It
 * exports only concrete readers, so no type lowering reads of a declaration is left for a caller to
 * make concrete:
 *
 * - a read of a concrete type's members (its fields, its variants, a handle's value), which the
 *   checker gives substituted already, passes them through `concreteIn` with no substitution;
 * - a read of a possibly generic declaration (a function's parameters, its result) takes the
 *   substitution its instance or call makes.
 *
 * The checker's own readers keep the types as written, which hovers and messages show.
 */

import { sameItems } from '../../foundation/structures/equality.ts';
import type { Checker, SignatureParameter, VariantMember } from '../checker/check.ts';
import {
  noSubstitution,
  type Substitution,
  substitute,
} from '../checker/types/parts/substitution.ts';
import type {
  AnonymousStructType,
  FieldMember,
  NominalType,
  Type,
} from '../checker/types/type/index.ts';
import type { FunctionDeclaration } from '../syntax/declarations/index.ts';

/** What reading declared types asks of the checker. */
export type DeclarationReader = Pick<
  Checker,
  'fieldsOf' | 'variantsOf' | 'sharedValueOf' | 'parametersOf' | 'resultOf' | 'typeRules'
>;

/** `type` made concrete for lowering by `substitution`, a call's or an instance's. */
export function concreteIn(
  checker: Pick<Checker, 'typeRules'>,
  substitution: Substitution,
  type: Type,
): Type {
  return substitute(type, substitution, checker.typeRules);
}

/** The fields of the struct type `type`, concrete; undefined for a type with none declared. */
export function concreteFieldsOf(
  checker: DeclarationReader,
  type: Type,
): readonly FieldMember[] | undefined {
  const fields = checker.fieldsOf(type);
  return fields === undefined ? undefined : concreteFields(checker, fields);
}

/** The variants of the enum type `type`, their fields concrete; undefined for no enum. */
export function concreteVariantsOf(
  checker: DeclarationReader,
  type: NominalType,
): readonly VariantMember[] | undefined {
  const variants = checker.variantsOf(type);
  return variants === undefined
    ? undefined
    : kept(variants, (variant) => {
        const fields = concreteFields(checker, variant.fields);
        return fields === variant.fields ? variant : { ...variant, fields };
      });
}

/** The shape the handle type `type` holds, its fields concrete; undefined for no handle. */
export function concreteSharedValueOf(
  checker: DeclarationReader,
  type: Type,
): AnonymousStructType | undefined {
  const value = checker.sharedValueOf(type);
  if (value === undefined) {
    return undefined;
  }
  const fields = concreteFields(checker, value.fields);
  return fields === value.fields ? value : { ...value, fields };
}

/** The parameters of `declaration`, each type made concrete by `substitution`. */
export function concreteParametersOf(
  checker: DeclarationReader,
  declaration: FunctionDeclaration,
  substitution: Substitution,
): readonly SignatureParameter[] {
  return kept(checker.parametersOf(declaration), (parameter) => {
    const type = concreteIn(checker, substitution, parameter.type);
    return type === parameter.type ? parameter : { ...parameter, type };
  });
}

/** The result of `declaration`, made concrete by `substitution`. */
export function concreteResultOf(
  checker: DeclarationReader,
  declaration: FunctionDeclaration,
  substitution: Substitution,
): Type {
  return concreteIn(checker, substitution, checker.resultOf(declaration));
}

/** `fields` with each type concrete, a checker's type substituted already. */
function concreteFields(
  checker: DeclarationReader,
  fields: readonly FieldMember[],
): readonly FieldMember[] {
  return kept(fields, (field) => {
    const type = concreteIn(checker, noSubstitution, field.type);
    return type === field.type ? field : { ...field, type };
  });
}

/** `items` mapped by `map`, the very array where `map` changed none of them. */
function kept<Item>(items: readonly Item[], map: (item: Item) => Item): readonly Item[] {
  const mapped = items.map(map);
  return sameItems<Item>()(mapped, items) ? items : mapped;
}
