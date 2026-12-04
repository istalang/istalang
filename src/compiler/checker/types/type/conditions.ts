/**
 * The condition record (proposal 22, Rule 2): what a subject must meet, in normal form, the one
 * representation every bound resolves to. Representation only: building one, and every invariant
 * of its normal form, is ../conditions/condition/index.ts's, the one constructor.
 */

import type { OpenKey, TraitBound, Type } from './index.ts';

/** A condition on one subject, in normal form. Built only by `conditionOf` and its siblings. */
export interface Condition {
  /** Met when any alternative is (`or`). None: no type meets it. */
  readonly alternatives: readonly Conjunction[];
  /** Types the checker finds (`_`, `infer V`), each with its own condition. */
  readonly variables: readonly ConditionVariable[];
  /** Identity: two conditions with one key mean one thing. */
  readonly key: string;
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
  readonly key: string;
}

/** A field a shape names, and what its type must meet. */
export interface ShapeEntry {
  readonly field: string;
  readonly condition: Condition;
}

/** One relation of a conjunction, as `conditionOf` takes it. */
export type ConditionPart =
  | { readonly kind: 'memberOf' | 'within' | 'exactly'; readonly type: Type }
  | { readonly kind: 'trait'; readonly bound: TraitBound }
  | { readonly kind: 'shape'; readonly shape: Shape }
  | { readonly kind: 'condition'; readonly condition: Condition };

/**
 * How far a binder's condition is resolved: its bounds (`in`, `within`, `exactly` and traits),
 * resolved before its shapes, so a set question asked while a shape resolves reads them; or whole.
 */
export type ConditionStage = 'bounds' | 'whole';

/**
 * What a subject lacks to meet a condition (types/traits/conditions/shortfalls.ts): a value its
 * asker words (types/text/condition-text.ts `shortfallText`), as the message it finishes needs.
 */
export type Shortfall =
  | { readonly kind: 'notOneMember'; readonly union: Type }
  | { readonly kind: 'notExactly'; readonly exactly: Type }
  | { readonly kind: 'notWithin'; readonly within: Type }
  /** It meets no alternative of an `or`: what it lacks for each. */
  | { readonly kind: 'noAlternative'; readonly each: readonly Shortfall[] }
  | { readonly kind: 'unmetTrait'; readonly bound: TraitBound }
  | { readonly kind: 'noStruct'; readonly subject: Type }
  /** No field `field`; `inEveryPart`: none every part of a meet fixes. */
  | {
      readonly kind: 'noField';
      readonly subject: Type;
      readonly field: string;
      readonly inEveryPart: boolean;
    }
  /** The fields no entry names aren't known to meet `asked`. */
  | { readonly kind: 'othersUnknown'; readonly subject: Type; readonly asked: Condition }
  /** `owner`'s field `field`, known only by its own entry, isn't known to meet `asked`. */
  | {
      readonly kind: 'entryUnknown';
      readonly owner: Type;
      readonly field: string;
      readonly asked: Condition;
    }
  /** The field `field`, of type `type`, lacks `lacks` to meet its entry. */
  | {
      readonly kind: 'entry';
      readonly field: string;
      readonly type: Type;
      readonly lacks: Shortfall;
    };
