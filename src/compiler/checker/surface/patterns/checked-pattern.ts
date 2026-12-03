/**
 * Patterns and targets as checked (§11.3, §4.5): the tests a value passes to match, and what each
 * name a target binds takes from the value. A model `check.ts` names; one walk produces both
 * (constructs/patterns/walk/index.ts).
 */

import type { Parameter } from '../../../syntax/expressions/closures/parameters.ts';
import type { Comprehension, FieldHeader } from '../../../syntax/expressions/collections.ts';
import type { SelectCase } from '../../../syntax/expressions/control/select.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { StructPattern, VariantCallPattern } from '../../../syntax/patterns/structs.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import type { For } from '../../../syntax/statements/loops.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Type } from '../../types/type/index.ts';
import type { PartStep, TargetStep } from './checked-steps.ts';
import type { PatternTest } from './checked-tests.ts';

/**
 * What binds targets (§4.5): a declaration, a `for` or comprehension for each item, a parameter's
 * pattern for its argument (§6.1), or a select case's `as` for the value of its future (§15.4).
 */
export type TargetOwner =
  | VariableDeclaration
  | For
  | FieldHeader
  | Comprehension
  | Parameter
  | SelectCase;

/**
 * A pattern naming fields of what it takes apart: a struct pattern's items, a struct's or an
 * anonymous struct's fields, or a call pattern's arguments, its variant's.
 */
export type FieldsPattern = StructPattern | VariantCallPattern;

/**
 * A name that owns part of a destructured value (§4.5, §16), with the steps to reach its part.
 */
export interface TargetBinding {
  readonly name: Identifier;
  readonly type: Type;
  /** Tuple element positions and struct steps from the whole value, outermost first. */
  readonly path: readonly TargetStep[];
}

/** A name a pattern binds: its part's type, and the steps to it from the whole value (§11.3). */
export interface PartBinding {
  readonly name: Identifier;
  readonly type: Type;
  /** The steps from the whole value to the part, outermost first. */
  readonly path: readonly PartStep[];
  /**
   * The type the part's value is of, when `type` holds only some of its values (§11.3): a union
   * as checked, or what an instantiation collapsed it into (§8.1), whose literals `type` may be.
   */
  readonly own?: Type | undefined;
}

/** What an `equal` or `compare` test compares the part with. */
export type PatternValue =
  | { readonly kind: 'expression'; readonly node: Expression }
  | { readonly kind: 'int'; readonly value: bigint };

/**
 * A `match` case's or `is`'s pattern as checked: its tests, then the names it binds outside its
 * or-patterns, whose alternatives bind their own.
 */
export interface CheckedPattern {
  readonly tests: readonly PatternTest[];
  readonly bindings: readonly PartBinding[];
}

/** Every name `pattern` binds, each once: an or-pattern's by its first alternative's. */
export function namesBound(pattern: CheckedPattern): readonly PartBinding[] {
  return [
    ...pattern.bindings,
    ...pattern.tests.flatMap((test) => {
      const [first] = test.kind === 'or' ? test.alternatives : [];
      return first === undefined ? [] : namesBound(first);
    }),
  ];
}
