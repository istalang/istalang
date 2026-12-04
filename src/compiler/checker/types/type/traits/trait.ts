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
 * - A converted trait (`ConvertedTrait`) requires one getter per field of the shape it converts,
 *   each giving one of its own parameters, so the field types are its arguments: `any({ x: Int })`
 *   is the trait of `x` at `Int`. Substitution, variance (every parameter given) and keys then
 *   treat it as any trait's arguments, and one interned per set of field names makes two shapes of
 *   the same fields one trait.
 */

import { compareOrdered } from '../../../../../foundation/language/values/order.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { type TypeBinder, typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';

/** A trait by identity: a declared one, or one converted from a shape. */
export type Trait = TraitDeclaration | ConvertedTrait;

/** A trait converted from a shape (proposal 22, Rule 1): a getter per field, `fields` in name order. */
export interface ConvertedTrait {
  readonly kind: 'ConvertedTrait';
  readonly fields: readonly string[];
  readonly parameters: readonly ConvertedParameter[];
}

/** A converted trait's parameter: the type its getter `field` gives. */
export interface ConvertedParameter {
  readonly kind: 'ConvertedParameter';
  readonly trait: ConvertedTrait;
  readonly field: string;
}

/** A parameter of a trait, which a bound's argument maps. */
export type TraitParameter = TypeBinder | ConvertedParameter;

const convertedTraits = new Map<string, ConvertedTrait>();

/** The trait converted from a shape of `fields`, one per set of names. */
export function convertedTrait(fields: readonly string[]): ConvertedTrait {
  const names = [...new Set(fields)].sort(compareOrdered);
  const key = names.join(',');
  const known = convertedTraits.get(key);
  if (known !== undefined) {
    return known;
  }
  const parameters: ConvertedParameter[] = [];
  const trait: ConvertedTrait = { kind: 'ConvertedTrait', fields: names, parameters };
  parameters.push(...names.map((field) => ({ kind: 'ConvertedParameter' as const, trait, field })));
  convertedTraits.set(key, trait);
  return trait;
}

/** Whether `key`, a type parameter's key or a varied declaration, is a trait: its `Self`, or itself. */
export function isTrait(key: { readonly kind: string }): key is Trait {
  return key.kind === 'TraitDeclaration' || key.kind === 'ConvertedTrait';
}

/** `trait`'s name, as messages spell it; a converted one by its fields. */
export function traitNameOf(trait: Trait): string {
  return trait.kind === 'ConvertedTrait' ? `{ ${trait.fields.join(', ')} }` : trait.name.text;
}

/** The parameters of `trait`, which a bound's arguments map in order. */
export function traitParametersOf(trait: Trait): readonly TraitParameter[] {
  return trait.kind === 'ConvertedTrait'
    ? trait.parameters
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
