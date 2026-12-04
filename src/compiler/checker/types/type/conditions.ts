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
 * What a subject lacks to meet a condition (resolution/meets/) or a trait (resolution/conformance/):
 * a value its asker words (types/text/condition-text.ts `shortfallText`) of the subject it judged,
 * as the message it finishes needs. A shape known of a type lacks the same of another
 * (../conditions/implication.ts `shapeGap`), so one value says both; a search keeps one kind of
 * answer for what a goal lacks, a trait's or a shape's.
 */
export type Shortfall = ConditionShortfall | TraitLack;

/** What a subject lacks to meet a condition's relations and shapes. */
type ConditionShortfall =
  | { readonly kind: 'notOneMember'; readonly union: Type }
  | { readonly kind: 'notExactly'; readonly exactly: Type }
  | { readonly kind: 'notWithin'; readonly within: Type }
  /** It meets no alternative of an `or`: what it lacks for each. */
  | { readonly kind: 'noAlternative'; readonly each: readonly Shortfall[] }
  | { readonly kind: 'unmetTrait'; readonly bound: TraitBound }
  | { readonly kind: 'noStruct' }
  /** No field `field`; `inEveryPart`: none every part of a meet fixes. */
  | { readonly kind: 'noField'; readonly field: string; readonly inEveryPart: boolean }
  /** The fields no entry names aren't known to meet `asked`. */
  | { readonly kind: 'othersUnknown'; readonly asked: Condition }
  /** The field `field`, known only by its own entry, isn't known to meet `asked`. */
  | { readonly kind: 'entryUnknown'; readonly field: string; readonly asked: Condition }
  /** The field `field`, of type `type`, lacks `lacks` to meet its entry. */
  | {
      readonly kind: 'entry';
      readonly field: string;
      readonly type: Type;
      readonly lacks: Shortfall;
    };

/**
 * What a type lacks to meet a trait (§8.2), whatever its condition's parts: a required function or
 * field, a derived trait's property, an associated type, or a part it is met through.
 */
export type TraitLack =
  /** No function `name` as `bound`'s trait declares it. */
  | { readonly kind: 'noFunction'; readonly name: string; readonly bound: TraitBound }
  /** More than one function `name` meets the requirement. */
  | { readonly kind: 'manyFunctions'; readonly name: string; readonly bound: TraitBound }
  /** The function `name` declared gives `given`, where the requirement gives `wanted`. */
  | {
      readonly kind: 'wrongResult';
      readonly name: string;
      readonly wanted: Type;
      readonly given: Type;
    }
  /** No field or getter `name` of type `type`. */
  | { readonly kind: 'noGetter'; readonly name: string; readonly type: Type }
  /** `Never` runs with no value, so a function `name` must be declared for it. */
  | { readonly kind: 'neverRunsIt'; readonly name: string }
  | { readonly kind: 'unsendable' }
  | { readonly kind: 'uninert' }
  /** A `DataKind<wanted>` its value kinds `held` aren't among. */
  | { readonly kind: 'kindNotAmong'; readonly wanted: Type; readonly held: readonly Type[] }
  /** No associated type `name`; `union`: a union never has one, each member having its own. */
  | { readonly kind: 'noAssociated'; readonly name: string; readonly union: boolean }
  /**
   * Its associated type `name`, `type`, lacks `lacks` to meet the requirement's `condition`;
   * `defaultKind`: what it lacks is the kind bound nobody wrote.
   */
  | {
      readonly kind: 'associated';
      readonly name: string;
      readonly type: Type;
      readonly condition: Condition;
      readonly lacks: Shortfall;
      readonly defaultKind: boolean;
    }
  /** A union whose member `member` doesn't meet `bound`, which it meets through its members. */
  | { readonly kind: 'memberUnmet'; readonly member: Type; readonly bound: TraitBound }
  /** `bound` can't be met through a union's members (`unsafety`), so `name` must be declared. */
  | {
      readonly kind: 'notThroughMembers';
      readonly name: string;
      readonly bound: TraitBound;
      readonly unsafety: string;
    }
  /** A part `part` a derived codec reads doesn't meet `bound`. */
  | { readonly kind: 'partUnmet'; readonly part: string; readonly bound: TraitBound }
  /** No JSON form, as a type of kind `of` never has one. */
  | { readonly kind: 'noJsonForm'; readonly of: 'function' | 'any' | 'union' | 'handle' | 'host' }
  /** A variant's field `field` takes the JSON key `tag`, which names the variant. */
  | { readonly kind: 'tagTaken'; readonly tag: string; readonly field: string };
