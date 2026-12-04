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
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import { type TypeBinder, typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';

/** A trait by identity. */
export type Trait = TraitDeclaration;

/** Whether `key`, a type parameter's key or a varied declaration, is a trait: its `Self`, or itself. */
export function isTrait(key: { readonly kind: string }): key is Trait {
  return key.kind === 'TraitDeclaration';
}

/** `trait`'s name, as messages spell it. */
export function traitNameOf(trait: Trait): string {
  return trait.name.text;
}

/** The type parameters `trait` declares, which a bound's arguments map in order. */
export function traitParametersOf(trait: Trait): readonly TypeBinder[] {
  return typeParametersOf(trait.typeParameters);
}

/** Where `trait` is written: its declaration. For tools and placement only (the banner). */
export function traitOriginOf(trait: Trait): TraitDeclaration {
  return trait;
}

/**
 * The module `trait` is written in: where its witnesses may be declared beside a type's, and where
 * lowering places what it synthesizes for it.
 */
export function traitModuleOf(
  checker: { readonly moduleOf: (declaration: TraitDeclaration) => ModuleId },
  trait: Trait,
): ModuleId {
  return checker.moduleOf(traitOriginOf(trait));
}
