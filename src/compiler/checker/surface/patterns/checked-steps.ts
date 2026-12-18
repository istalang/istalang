/** The steps a checked target takes a value apart by: struct fields, tuple and array items, and where an array part sits. */

import type { ArrayPattern } from '../../../syntax/patterns/index.ts';
import type { VariantCallPattern } from '../../../syntax/patterns/structs.ts';
import type { Type } from '../../types/type/index.ts';

/**
 * A step from a value to one of its parts (§11.3, §4.5): a struct's field by its name
 * (`StructStep`), whose position each struct type, as an instantiation makes it, decides (§5.2
 * "Field order"); a tuple's element by position; the field at `index` of the variant a test before
 * it found, of `type`; the value of `member` a part of `union` holds, past a member test or where a
 * pattern's name narrows its part (`own`, to a member or a narrower union, from a union or an `any`
 * type), which an instantiation may leave as the part itself, where the union collapsed into one
 * type, or inside the `any` member that took it whole (§4.2, §8.1; lowering derives which), `union`
 * being a type parameter's where the member is a meet with it (`TypeTest`); the value of type `to`
 * a part of an `any` type holds, past a downcast (§8.3), an `any` type's where an `any(X)` pattern
 * picks it out of another; or what an array pattern reads of an array, through the prelude calls the checker made at `site`:
 * its length, the item `offset` from its start, or from its end when negative, and the items
 * between the first `before` and the last `after`. A target never reads an array, since its length
 * can fail, nor tests a member, so its parts are positions and struct steps (`TargetStep`).
 */
export type PartStep =
  | number
  | MemberStep
  | {
      readonly kind: 'variantField';
      readonly variant: string;
      readonly name: string;
      readonly index: number;
      readonly type: Type;
    }
  | { readonly kind: 'downcast'; readonly to: Type }
  | ArrayStep
  | StructStep;

/** A step into the members of `union` a value narrowed to `member` holds. */
export interface MemberStep {
  readonly kind: 'member';
  readonly union: Type;
  readonly member: Type;
}

/**
 * A step into a struct: its field `name`, of the struct type `of`; or a rest (§11.3), the struct
 * `to` of the fields of `from` that the pattern doesn't name, built anew from them by name. A field
 * is named, never placed: where it lies is the concrete struct type's to say (§5.2 "Field order"),
 * which a struct whose fields aren't known yet (a type parameter with a struct constraint, §8.1)
 * only has once instantiated.
 */
export type StructStep =
  | FieldStep
  | { readonly kind: 'fieldRest'; readonly from: Type; readonly to: Type };

/** A step into a struct's field by its name (`StructStep`). */
export interface FieldStep {
  readonly kind: 'field';
  readonly of: Type;
  readonly name: string;
}

/** A step a target's part is reached by: a tuple element's position, or a struct step. */
export type TargetStep = number | StructStep;

/**
 * Where an array's items are matched, which its prelude calls are made at: an array pattern, or a
 * call pattern whose arguments past its variant's fixed fields match the rest field's (§11.3).
 */
export type ArraySite = ArrayPattern | VariantCallPattern;

/** A step an array pattern takes through a prelude call (`PartStep`). */
export type ArrayStep =
  | { readonly kind: 'length'; readonly site: ArraySite }
  | { readonly kind: 'item'; readonly site: ArraySite; readonly offset: number }
  | {
      readonly kind: 'rest';
      readonly site: ArraySite;
      readonly before: number;
      readonly after: number;
    };
