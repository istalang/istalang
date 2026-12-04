/**
 * A trait by identity (§8.2): what a bound names, what keys its `Self`, and what its record is kept
 * by (`CheckerContext.traitRecordOf`). Rules read a trait only through the readers here and its
 * record, never as syntax, so a trait with no declaration of its own (one converted from a struct
 * type or a shape, proposal 22 Rule 1) can stand wherever a trait does.
 *
 * - Its name and type parameters are read here, cheaply, never through the record: the record
 *   resolves its getters' types, which may name the trait again.
 * - Where it is written (`traitOriginOf`) serves tools, spans and the placement of what lowering
 *   synthesizes for it, never a rule.
 * - A converted trait (`ConvertedTrait`) is one field of a shape (proposal 22, Rule 1): it requires
 *   the getter of that field, giving its one parameter, so the field's type is its argument and
 *   `any({ x: Int, y: Int })` is `any` of the traits of `x` and of `y`, each at `Int`. One per field
 *   gives a shape one normal form whichever way its fields are joined, `any({ x: Int } & { y: Int })`
 *   or `any({ x: Int }) & any({ y: Int })`; substitution, variance (its parameter given), keys,
 *   implication and `any`'s normalization treat it as any trait.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { type TypeBinder, typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';

/** A trait by identity: a declared one, or one converted from a shape. */
export type Trait = TraitDeclaration | ConvertedTrait;

/** The trait of one field of a shape (proposal 22, Rule 1): the getter of `field`. */
export interface ConvertedTrait {
  readonly kind: 'ConvertedTrait';
  readonly field: string;
  readonly parameter: ConvertedParameter;
}

/** A converted trait's parameter: the type its getter gives. */
export interface ConvertedParameter {
  readonly kind: 'ConvertedParameter';
  readonly trait: ConvertedTrait;
}

/** A parameter of a trait, which a bound's argument maps. */
export type TraitParameter = TypeBinder | ConvertedParameter;

const convertedTraits = new Map<string, ConvertedTrait>();

/** The trait of the field `field`, one per name. */
export function convertedTrait(field: string): ConvertedTrait {
  return memo(convertedTraits, field, () => {
    // The trait and its parameter refer to each other, so one is reached through a getter.
    const trait: ConvertedTrait = {
      kind: 'ConvertedTrait',
      field,
      get parameter() {
        return parameter;
      },
    };
    const parameter: ConvertedParameter = { kind: 'ConvertedParameter', trait };
    return trait;
  });
}

/** Whether `key`, a type parameter's key or a varied declaration, is a trait: its `Self`, or itself. */
export function isTrait(key: { readonly kind: string }): key is Trait {
  return key.kind === 'TraitDeclaration' || key.kind === 'ConvertedTrait';
}

/** `trait`'s name, as messages spell it; a converted one by its field. */
export function traitNameOf(trait: Trait): string {
  return trait.kind === 'ConvertedTrait' ? `{ ${trait.field} }` : trait.name.text;
}

/** A converted trait's parameter as keys and messages spell it: its trait's name, then its field. */
export function convertedParameterNameOf({ trait }: ConvertedParameter): string {
  return `${traitNameOf(trait)}.${trait.field}`;
}

/** The parameters of `trait`, which a bound's arguments map in order. */
export function traitParametersOf(trait: Trait): readonly TraitParameter[] {
  return trait.kind === 'ConvertedTrait'
    ? [trait.parameter]
    : typeParametersOf(trait.typeParameters);
}

/**
 * Where `trait` is written: its declaration, or none for a converted trait. For tools and placement
 * only (the banner).
 */
export function traitOriginOf(trait: Trait): TraitDeclaration | undefined {
  return trait.kind === 'ConvertedTrait' ? undefined : trait;
}

/**
 * The module `trait` is written in: where its witnesses may be declared beside a type's, and where
 * lowering places what it synthesizes for it; none for a converted trait, met by fields and getters
 * found beside the types alone.
 */
export function traitModuleOf(
  checker: { readonly moduleOf: (declaration: TraitDeclaration) => ModuleId },
  trait: Trait,
): ModuleId | undefined {
  const origin = traitOriginOf(trait);
  return origin === undefined ? undefined : checker.moduleOf(origin);
}
