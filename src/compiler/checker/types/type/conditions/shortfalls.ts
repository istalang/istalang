/**
 * What a subject lacks to meet a condition or a trait, as one union of values: judging builds them
 * and never words them, so a probe that fails costs no text, and its asker words the one it reports
 * (../../text/condition-text.ts). Representation only, beside the condition record (conditions.ts).
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { TraitBound, Type } from '../index.ts';
import type { Alternative, Condition } from './conditions.ts';

/**
 * What a subject lacks to meet a condition (resolution/meets/) or a trait
 * (resolution/conformance/): a value its asker words (resolution/conformance/shortfalls/wording.ts
 * `shortfallText`) of the subject it judged, as the message it finishes needs. A shape known of a
 * type lacks the same of another (../../conditions/implication.ts `shapeGap`), so one value says
 * both; a search keeps one kind of answer for what a goal lacks, a trait's or a shape's.
 */
export type Shortfall = ConditionShortfall | TraitLack | EndlessSearch;

/** What a subject lacks to meet a condition's relations and shapes. */
type ConditionShortfall =
  | { readonly kind: 'notOneMember'; readonly union: Type }
  | { readonly kind: 'notExactly'; readonly exactly: Type }
  | { readonly kind: 'notWithin'; readonly within: Type }
  /** It meets no alternative of an `or`: what it lacks for each. */
  | { readonly kind: 'noAlternative'; readonly each: readonly AlternativeLack[] }
  /** The type standing where the trait is asked, at the subject or a position inside it, lacks it. */
  | { readonly kind: 'unmetTrait'; readonly type: Type; readonly bound: TraitBound }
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

/** The kinds of type that have no JSON form (rules/boundary/json-forms.ts). */
export type JsonFormless = 'function' | 'any' | 'union' | 'handle' | 'host';

/**
 * Unknown: the search judging `type` meeting `bound` reached its depth bound, which is reported as
 * such, never worded as a lack (resolution/conformance/witnesses/witness-outcomes.ts).
 */
export interface EndlessSearch {
  readonly kind: 'endless';
  readonly type: Type;
  readonly bound: TraitBound;
}

/**
 * What a type lacks to meet a trait (§8.2), whatever its condition's parts: a required function or
 * field, a derived trait's property, an associated type, or a part it is met through.
 */
export type TraitLack =
  /** No function `name` as `bound`'s trait declares it. */
  | { readonly kind: 'noFunction'; readonly name: string; readonly bound: TraitBound }
  /** The function `witness` meets the requirement `name`, which is `confined`, and isn't (§6.1). */
  | {
      readonly kind: 'unconfined';
      readonly name: string;
      readonly bound: TraitBound;
      readonly witness: FunctionDeclaration;
    }
  /**
   * The function meeting the requirement `name` reads the context field `field`, of type `type`,
   * which the requirement's context doesn't give it (§6.1 "Fitting").
   */
  | {
      readonly kind: 'unprovidedContext';
      readonly name: string;
      readonly field: string;
      readonly type: Type;
    }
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
  | { readonly kind: 'kindNotAmong'; readonly wanted: Type; readonly held: Type }
  /** A `DataKind<wanted>` asked of the type parameter `parameter` it holds, which no bound gives a kind. */
  | { readonly kind: 'kindUnbounded'; readonly wanted: Type; readonly parameter: Type }
  /** No associated type `name`, which a union never has, each member having its own. */
  | { readonly kind: 'noAssociated'; readonly name: string }
  /** Its associated type `name`, `type`, lacks `lacks` to meet the requirement's bound. */
  | {
      readonly kind: 'associated';
      readonly name: string;
      readonly type: Type;
      readonly lacks: Shortfall;
    }
  /** A union whose member `member` doesn't meet `bound`, which it meets through its members. */
  | { readonly kind: 'memberUnmet'; readonly member: Type; readonly bound: TraitBound }
  /** `bound` can't be met through a union's members (`unsafety`), so `name` must be declared. */
  | {
      readonly kind: 'notThroughMembers';
      readonly name: string;
      readonly bound: TraitBound;
      readonly unsafety: Unsafety;
    }
  /** A part `part` a derived codec reads doesn't meet `bound`. */
  | { readonly kind: 'partUnmet'; readonly part: string; readonly bound: TraitBound }
  /** No JSON form, as a type of kind `of` never has one. */
  | { readonly kind: 'noJsonForm'; readonly of: JsonFormless }
  /** A variant's field `field` takes the JSON key `tag`, which names the variant. */
  | { readonly kind: 'tagTaken'; readonly tag: string; readonly field: string };

/** What a subject lacks to meet one alternative of an `or`, the message naming which. */
export interface AlternativeLack {
  readonly alternative: Alternative;
  readonly lacks: Shortfall;
}

/** Why a trait can't be met through values whose type is known only when they run (§8.3). */
export type Unsafety =
  /** A required field's type is built from `Self`. */
  | { readonly kind: 'selfField'; readonly field: string }
  /** A required function `any` can't call. */
  | { readonly kind: FunctionUnsafety; readonly function: string };

/**
 * Why a required function can't be called through `any`: it is static, doesn't take `Self` first,
 * takes `Self` after its receiver, or gives or is of a mark built from `Self`.
 */
export type FunctionUnsafety =
  | 'static'
  | 'notSelfFirst'
  | 'selfAfterReceiver'
  | 'selfResult'
  | 'selfMark';
