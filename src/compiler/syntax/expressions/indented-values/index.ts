/**
 * Indented value nodes (§3.2). What one builds, a struct, a map or an array, is decided in
 * forms.ts.
 */

import type { Invalid, NodeOf } from '../../tree/node.ts';
import type { NamedType } from '../../types/index.ts';
import type { Spread } from '../collections/index.ts';
import type { Expression } from '../index.ts';
import type { StringLiteral } from '../literals/literals.ts';
import type { FieldInitializer, StructComprehension } from '../structs/index.ts';

/**
 * `"x-region": "eu"`: an indented value's entry under a quoted key, which only a map takes (§3.2).
 */
export interface QuotedEntry extends NodeOf<'QuotedEntry'> {
  readonly key: StringLiteral;
  readonly value: Expression;
}

/** `- value`, an indented value's item (§3.2); `- ...xs` spreads another collection's items. */
export interface IndentedItem extends NodeOf<'IndentedItem'> {
  readonly value: Expression | Spread;
}

/**
 * One entry of an indented value, told apart by its first tokens: the struct literal's items (`key:
 * value`, the shorthand `name`, `...value`, a struct comprehension), a quoted key, or an item.
 */
export type IndentedEntry =
  | FieldInitializer
  | QuotedEntry
  | Spread
  | StructComprehension
  | IndentedItem
  | Invalid;

interface IndentedValueOf<Type extends NamedType | undefined> extends NodeOf<'IndentedValue'> {
  readonly type: Type;
  readonly entries: readonly IndentedEntry[];
}

/**
 * A struct, map or array value written as an indented block (§3.2): after `T:` or `new T:`, which
 * name its type, or after a line ending in `=`, `return`, a key's `:` or an item's `-`, when it
 * takes its type from the expected one. It reads alike whatever it builds: the type it is built as
 * decides that (syntax/expressions/indented-values/forms.ts), so it is one node for every block.
 */
export type IndentedValue =
  | (IndentedValueOf<NamedType> & { readonly isNew: boolean })
  | (IndentedValueOf<undefined> & { readonly isNew: false });
