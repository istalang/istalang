/**
 * Constraint nodes: `any` and struct constraints, with the field entries a constraint lists.
 */

import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { OperatorForm, TypeNode } from './index.ts';

/**
 * `any(X)`, `any(A & B)`, or bare `any A & B`: a value of any type conforming to the traits (§8.3).
 * A bare one keeps every `&`-joined name after it, traits or not, since only resolution tells
 * them apart: the grouping function (checker/types/written/) splits it at the first that isn't a
 * trait, so `any X & T` means `any(X) & T`, its `?` applying to the whole.
 */
export interface AnyType extends NodeOf<'AnyType'> {
  readonly form: OperatorForm;
  readonly traits: readonly TypeNode[];
}

/**
 * How many of each bare `any`'s names the `any` takes, the rest meeting it, where resolution
 * told: what the checker hands the formatter (compiler/compile).
 */
export type AnyGroupings = ReadonlyMap<AnyType, number>;

/**
 * `struct`, `struct { title: String, [_] is FormNode }`: a constraint on a struct's fields (§8.1),
 * met only by a struct type. It is a constraint, never a type, so it stands only where one does:
 * after `is`. Bare `struct` and `struct {}` are the same constraint, any struct.
 */
export interface StructConstraint extends NodeOf<'StructConstraint'> {
  readonly entries: readonly (FieldEntry | Invalid)[];
}

/** `[_]` in a struct constraint: every field the constraint's other entries don't name. */
export interface OtherFields extends NodeOf<'OtherFields'> {}

/** What an entry of a struct constraint constrains: one named field, or the others. */
export type EntryField = Identifier | OtherFields;

/** `title: String`, `[_]: Int`: the field, or each other field, has exactly that type. */
export interface FieldTypeEntry extends NodeOf<'FieldTypeEntry'> {
  readonly field: EntryField;
  readonly type: TypeNode;
}

/** `meta is struct { tag: String }`, `[_] is A & B`: the field, or each other one, meets each. */
export interface FieldConstraintEntry extends NodeOf<'FieldConstraintEntry'> {
  readonly field: EntryField;
  readonly constraints: readonly ConstraintNode[];
}

/** An entry of a struct constraint. */
export type FieldEntry = FieldTypeEntry | FieldConstraintEntry;

/** What stands after `is` (§8.1): a trait, as a type names it, or a struct constraint. */
export type ConstraintNode = TypeNode | StructConstraint;
