/**
 * What a trait requires (§8.2), as one ordered list every rule reads: its required functions in
 * their order, then its getters, then its associated types. A requirement's position in the list
 * is its index everywhere (`RequirementOrigin.member`, a constraint's witnesses), so a call to one
 * and the witness meeting it find each other by it. Contract types alone: the record is resolved
 * and read in types/traits/trait-record.ts.
 *
 * - A getter requirement, `fn get x(self: Self) -> T` or its shorter `x: T` (proposal 22, Rule 1),
 *   requires a value read by `.x`, met by a field the type stores or by a getter giving it
 *   (resolution/conformance/witnesses/meetings.ts). Its result is resolved, in the trait's own
 *   parameters and `Self`, so no rule reads its syntax.
 * - Functions keep their declaration: a witness search and lowering call through it.
 * - An associated type keeps its declaration, whose binder `conditionOf` resolves.
 */

import type { RequiredAssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { FieldDeclaration } from '../../../../syntax/types/structs.ts';
import type { Type } from '../index.ts';

/** A trait's requirements, in their one order (§8.2). */
export interface TraitRecord {
  readonly requirements: readonly TraitRequirement[];
}

export type TraitRequirement = FunctionRequirement | GetterRequirement | AssociatedRequirement;

export interface FunctionRequirement {
  readonly kind: 'function';
  readonly name: string;
  readonly declaration: FunctionDeclaration;
}

/**
 * A value read by `.name`, of `result` in the trait's own parameters and `Self`; `declaration` is
 * the getter or field writing it, for tools and spans, never for rules, and none for a converted
 * trait's.
 */
export interface GetterRequirement {
  readonly kind: 'getter';
  readonly name: string;
  readonly result: Type;
  readonly declaration: FieldDeclaration | FunctionDeclaration | undefined;
}

export interface AssociatedRequirement {
  readonly kind: 'associated';
  readonly name: string;
  readonly declaration: RequiredAssociatedType;
}
