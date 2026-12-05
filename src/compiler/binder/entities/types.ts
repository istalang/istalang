/**
 * Type, `Self` and variant entities. A bare name that names no declaration may still be an enum
 * variant, which the expected type chooses (§5.3): it denotes the variants of that name in the
 * program, for the checker to pick from.
 */

import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type {
  AssociatedType,
  RequiredAssociatedType,
} from '../../syntax/declarations/associated-types.ts';
import type { TypeBinder } from '../../syntax/declarations/binders.ts';
import { nameDeclaredBy } from '../../syntax/declarations/index.ts';
import type {
  ExternStructDeclaration,
  SharedStructDeclaration,
  StructDeclaration,
} from '../../syntax/declarations/structs.ts';
import type {
  EnumDeclaration,
  ShapeDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
  Variant,
} from '../../syntax/declarations/type-declarations.ts';

type TypeDeclaration =
  | AssociatedType
  | RequiredAssociatedType
  | StructDeclaration
  | SharedStructDeclaration
  | ExternStructDeclaration
  | EnumDeclaration
  | TraitDeclaration
  | ShapeDeclaration
  | TypeAliasDeclaration
  | TypeBinder;

export interface TypeEntity {
  readonly kind: 'type';
  /** The module whose bindings made it (module/bind-module.ts). */
  readonly module: ModuleId;
  readonly declaration: TypeDeclaration;
}

export function typeEntity(module: ModuleId, declaration: TypeDeclaration): TypeEntity {
  return memo(types, declaration, () => ({ kind: 'type', module, declaration }));
}

/** The entity binding made for `declaration`, which a program's bindings declared. */
export function boundTypeEntity(declaration: TypeDeclaration): TypeEntity {
  return (
    types.get(declaration) ??
    unreachable(`No bindings declared ${nameDeclaredBy(declaration).text}.`)
  );
}

const types = new WeakMap<TypeDeclaration, TypeEntity>();

/** A declaration that defines `Self`, the type meeting it. */
type SelfOwner = TraitDeclaration | ShapeDeclaration;

/**
 * `Self` inside a trait or a shape: the type that satisfies the trait (§8.2), or the struct type
 * meeting the shape (proposal 22, Rule 1).
 */
export interface SelfEntity {
  readonly kind: 'self';
  /** The module whose bindings made it (module/bind-module.ts). */
  readonly module: ModuleId;
  readonly owner: SelfOwner;
}

const selves = new WeakMap<SelfOwner, SelfEntity>();

/** `Self` in `owner`. */
export function selfEntity(module: ModuleId, owner: SelfOwner): SelfEntity {
  return memo(selves, owner, () => ({ kind: 'self', module, owner }));
}

export interface VariantEntity {
  readonly kind: 'variant';
  /** The module whose bindings made it (module/bind-module.ts). */
  readonly module: ModuleId;
  readonly enum: EnumDeclaration;
  readonly variant: Variant;
}

/**
 * A bare name of `module` that may be a variant so named of an enum its module loads; the expected
 * type decides.
 */
export interface VariantsEntity {
  readonly kind: 'variants';
  readonly module: ModuleId;
  readonly name: string;
}

/** What a name denotes when it names variants: one, qualified, or the candidates of a bare name. */
export type VariantNaming = VariantEntity | VariantsEntity;

const variants = new WeakMap<Variant, VariantEntity>();

export function variantEntity(
  module: ModuleId,
  declaration: EnumDeclaration,
  variant: Variant,
): VariantEntity {
  return memo(variants, variant, () => ({ kind: 'variant', module, enum: declaration, variant }));
}

/** The entity binding made for `variant`, which a program's bindings declared. */
export function boundVariantEntity(variant: Variant): VariantEntity {
  return variants.get(variant) ?? unreachable(`No bindings declared ${variant.name.text}.`);
}
