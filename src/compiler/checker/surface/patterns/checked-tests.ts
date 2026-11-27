/** The tests a checked pattern asks of a value to match: type tests, and the tests that never pass. */

import type { Relation } from '../../../syntax/expressions/operators/index.ts';
import type { LiteralPattern } from '../../../syntax/patterns/index.ts';
import type { CompareFieldPattern } from '../../../syntax/patterns/structs.ts';
import type { AnyType, Type } from '../../types/type/index.ts';
import type { CheckedPattern, PatternValue } from './checked-pattern.ts';
import type { ArraySite, PartStep } from './checked-steps.ts';

/**
 * One test a value must pass to match a pattern (§11.3), on its part at `path` (the steps from the
 * whole value, as for a binding). A pattern's tests run in order, so a variant's fields are read
 * only after its variant was tested, and an array's items after its length.
 *
 * - A `TypeTest`: what the part holds.
 * - `equal`: the part `==` a value: a literal or comparison's expression, a top-level constant's
 *   name, or an array pattern's fixed item count; `negated` for `!=`.
 * - `compare`: `op_compare(part, value)`, the implicit call recorded at `site`, is in `relation`: a
 *   struct pattern's field ordering, a range pattern's bound, or an array pattern's rest length.
 * - `or`: one of the alternatives matches, the first that does deciding what the names bind. An
 *   alternative its part's type rules out is left out of it.
 * - `never`: the part's type can't hold what the pattern matches there (§11.3), so the pattern
 *   never matches (`cantMatch`): a case is ruled out, an `is` always false.
 */
export type PatternTest =
  | ({ readonly path: readonly PartStep[] } & TypeTest)
  | {
      readonly kind: 'equal';
      readonly path: readonly PartStep[];
      readonly value: PatternValue;
      readonly negated: boolean;
    }
  | {
      readonly kind: 'compare';
      readonly path: readonly PartStep[];
      readonly site: CompareFieldPattern | LiteralPattern | ArraySite;
      readonly value: PatternValue;
      readonly relation: Relation;
    }
  | { readonly kind: 'or'; readonly alternatives: readonly CheckedPattern[] }
  | { readonly kind: 'never' };

/**
 * What a value holds, tested by its type, as a pattern tests a part and `?` and a loop test a
 * `Result` and a cursor's step:
 *
 * - `variant`: the value is its enum's `variant`-th variant.
 * - `downcast`: the value, of the `any` type `from`, holds a value of the type `to` (§8.3), which
 *   a pattern's tests after it reach through a `downcast` step.
 * - `member`: the value, of the union `union`, holds a value of one of `members` (§11.3); a
 *   pattern's tests after it reach the value of the one member through a `member` step. An
 *   instantiation may collapse the union into one type (§8.1, wiring/body/facts/instantiation.ts):
 *   the value is then that type's value itself, which the test passes when a member is that type,
 *   compares with when a member is a literal of it, and fails otherwise. `union` may also be a type
 *   only an instantiation makes a union or collapses, a type parameter's, and a member a meet with
 *   it (`T & String` of `T`, §11.3), which each instantiation reduces: to no member where the meet
 *   is empty, so the test fails.
 */
export type TypeTest =
  | { readonly kind: 'variant'; readonly variant: number }
  | { readonly kind: 'downcast'; readonly from: AnyType; readonly to: Type }
  | { readonly kind: 'member'; readonly union: Type; readonly members: readonly Type[] };

/** The test of a part whose type can't hold what the pattern matches there (§11.3). */
export const neverTest: PatternTest = { kind: 'never' };

/** Whether no value passes `tests`: one is `never`, or an `or` none of whose alternatives can. */
export function cantMatch(tests: readonly PatternTest[]): boolean {
  return tests.some(
    (each) =>
      each.kind === 'never' ||
      (each.kind === 'or' &&
        each.alternatives.every((alternative) => cantMatch(alternative.tests))),
  );
}
