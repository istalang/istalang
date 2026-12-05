/**
 * The condition record (proposal 22, Rule 2): what a subject must meet, in normal form, the one
 * representation every bound resolves to. Representation only: building one, and every invariant
 * of its normal form, is ../../conditions/condition/index.ts's, the one constructor.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { DeclaringField } from '../../../../syntax/declarations/fields.ts';
import type { ShapeDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { OpenKey, TraitBound, Type } from '../index.ts';

/** A condition on one subject, in normal form. Built only by `conditionOf` and its siblings. */
export interface Condition {
  /**
   * Met when any alternative is (`or`). None: no type meets it. A reader of every alternative's
   * relations reads them distributed (../../conditions/reading/distributed.ts `distributedOf`).
   */
  readonly alternatives: readonly Alternative[];
  /** Identity: two conditions with one key mean one thing. */
  readonly key: string;
  /**
   * Set where an `and` would distribute to more alternatives than the checker works out (§8.5),
   * which met a part by what it guarantees instead, so the alternatives ask less than written. A
   * condition holding one is one too, until the site writing it reports it, which reads it as a
   * mistake from there on.
   */
  readonly tooLarge?: true;
}

/** One alternative of a condition: relations on the subject, or an exact type and an `or` beside. */
export type Alternative = Conjunction | ExactAlternative;

/**
 * An exact type and the `or` it meets further: two alternatives or more, none an exact type's,
 * kept whole beside `exactly`, which they don't distribute over: `exactly` is asked of the subject
 * whole, and a union meets what stands beside it member by member (§8.5). An exact type with one
 * alternative beside it is a `Conjunction`, its relations asked of it whole, which is the same
 * question: a union is within a type, or meets a trait, as each of its members does.
 */
export interface ExactAlternative {
  readonly exactly: Type;
  readonly rest: Condition;
}

/** `and` of relations on the subject. An empty one is met by every type. */
export interface Conjunction {
  /** `in U`: exactly one member of `U`. */
  readonly memberOf?: Type | undefined;
  /** Inclusion in a type. */
  readonly within?: Type | undefined;
  /** Identity with a type. */
  readonly exactly?: Type | undefined;
  /** Traits to meet, once each, in the order written. */
  readonly traits: readonly TraitBound[];
  /** The fields a struct must store, several shapes met into one. */
  readonly shape?: Shape | undefined;
  /**
   * Types the checker finds meeting this alternative (`_`, `infer V`), each with its own
   * condition: an alternative binds only those it writes (tracker Q186).
   */
  readonly variables: readonly ConditionVariable[];
}

/**
 * A type the checker finds, with what it must meet: an `infer V` keyed by its binder, since the
 * case's type names it by that key; `_` and a nested position by an inference variable.
 */
export interface ConditionVariable {
  readonly variable: OpenKey;
  /** `infer V`'s name; undefined for `_` and a nested condition. */
  readonly name: string | undefined;
  readonly condition: Condition;
}

/** What a struct's fields must meet: an entry per field named, in name order, and the others'. */
export interface Shape {
  readonly entries: readonly ShapeEntry[];
  /** What every field no entry names must meet (`[_]`); undefined where nothing is asked. */
  readonly others: Condition | undefined;
  /**
   * The shape declaration whose `Self` its entries name for the struct type meeting it, until a
   * subject replaces it (`shapeOnSubject`); undefined where no entry names one.
   */
  readonly self: ShapeDeclaration | undefined;
  readonly key: string;
}

/**
 * A field a shape names, and what its type must meet; `declared`, for tools only, where the field
 * was declared, never part of what the shape means or its key.
 */
export interface ShapeEntry {
  readonly field: string;
  readonly condition: Condition;
  readonly declared?: FieldSource | undefined;
}

/**
 * Where a field a condition reads was declared: the struct type's field a shape was converted from
 * (proposal 22, Rule 1), or the entry written in braces. Navigation follows it; no rule reads it.
 */
export interface FieldSource {
  readonly node: DeclaringField;
  readonly module: ModuleId;
}

/** Some of one alternative's relations, as `conditionOf` joins them: `{ exactly: T }`, `{ traits: [b] }`. */
export type Relations = Partial<Conjunction>;

/** What `conditionOf` joins by `and`: a condition, distributed over its alternatives, or relations. */
export type ConditionPart = Condition | Relations;

/**
 * How far a binder's condition is resolved: its bounds (`in`, `within`, `exactly` and traits),
 * resolved before its shapes, so a set question asked while a shape resolves reads them; or whole.
 */
export type ConditionStage = 'bounds' | 'whole';

/** The conjunction asking nothing, an alternative every subject meets. */
export const emptyConjunction: Conjunction = { traits: [], variables: [] };
