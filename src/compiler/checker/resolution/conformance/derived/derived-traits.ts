/**
 * The traits the compiler derives (§5.2, §8.2): met by a rule over what a type is, where no
 * function declared for it meets them. Conformance consults this one table for every trait bound
 * (../conformance.ts) rather than testing for each trait. Each rule decides by the kind of type it
 * is given (types/traits/derived/sendability.ts, rules/boundary/json-forms.ts), so a new kind of
 * type is one case in each rule and nothing here or in conformance.
 *
 * - `Sendable` and `Inert` require no function, so their rule is all there is to meeting them, the
 *   one level a type's parts join to (types/traits/derived/sendability.ts); so does `DataKind<K>`,
 *   whose rule reads `K` from the trait bound.
 * - `Encodable` and `Decodable` each imply Sendable, since JSON written and read back is a copy
 *   sent, except where values cross to the host, which a disposable host type does unsendable
 *   (use-site.ts). A type declaring no codec of its own is met by the one the compiler derives
 *   from its JSON form.
 */

import {
  type WellKnownDeclaration,
  wellKnown,
} from '../../../../../foundation/language/well-known/index.ts';
import type { Sendability } from '../../../../../foundation/language/well-known/marks.ts';
import type { CheckerContext, ValueSendability } from '../../../contexts/context.ts';
import type { Asking } from '../../../contexts/goals.ts';
import { meetingEveryBoundAt, type UseSite } from '../../../contexts/use-site.ts';
import {
  type DerivedCodec,
  type JsonDirection,
  jsonTraits,
} from '../../../surface/declared/json-form.ts';
import { lackedKind } from '../../../types/traits/derived/data-kind.ts';
import { letsCapture, sendabilityOfValues } from '../../../types/traits/derived/sendability.ts';
import type { TraitLack } from '../../../types/type/conditions/shortfalls.ts';
import { sendType } from '../../../types/type/functions/function-qualifiers.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';
import type { Trait } from '../../../types/type/traits/trait.ts';
import { isWellKnownTrait } from '../../../types/type/well-known.ts';

/** How a derived trait is met: what it asks of every type, and what it derives for one. */
export interface Derivation {
  /**
   * What `type` lacks to meet `traitBound`, a trait bound of the trait, at `site`, whatever
   * functions are declared for it; undefined when nothing.
   */
  readonly lacking: (site: UseSite, type: Type, traitBound: TraitBound) => TraitLack | undefined;
  /**
   * The witness of the trait's function derived for `type`, which declares none, or what `type`
   * lacks to have one, its parts judged by `meets` within the search asking; absent for a trait
   * requiring no function.
   */
  readonly derive?: (site: UseSite, type: Type, asking: Asking) => DerivedCodec;
}

/** What `type` lacks to be sendable; undefined when it is. */
function unsendable(site: UseSite, type: Type): TraitLack | undefined {
  return wordLetsCapture(site, 'sendable', type) ? undefined : { kind: 'unsendable' };
}

/** What `type` lacks to be inert; undefined when it is. */
function uninert(site: UseSite, type: Type): TraitLack | undefined {
  return wordLetsCapture(site, 'inert', type) ? undefined : { kind: 'uninert' };
}

/** Whether a function `word` names may capture values of `type` at `site`. */
function wordLetsCapture(site: UseSite, word: Sendability, type: Type): boolean {
  const { checker } = site;
  return letsCapture(checker, sendabilityAt(site, type), sendType(checker.typeRules, word));
}

/**
 * What values of `type` let a capturing function be at `site`, where a type parameter taken as
 * meeting every bound holds nothing, so is sendable and inert (use-site.ts).
 */
function sendabilityAt(site: UseSite, type: Type): ValueSendability {
  const { checker } = site;
  return (site.meetingEveryBound ?? []).length === 0
    ? checker.sendabilityOf(type)
    : sendabilityOfValues(checker, type, (part) => meetingEveryBoundAt(site, part) !== undefined);
}

/** The derivation of the trait a value crosses as JSON by in `direction`. */
function codecDerivation(direction: JsonDirection): Derivation {
  return {
    lacking: (site, type) => (site.codecsAlone ? undefined : unsendable(site, type)),
    derive: (site, type, asking) => site.checker.json.derivedOf(type, direction, asking),
  };
}

/** Each derived trait, by its declaration, with how it is derived. */
const derivations: ReadonlyMap<WellKnownDeclaration, Derivation> = new Map<
  WellKnownDeclaration,
  Derivation
>([
  [wellKnown.sendable, { lacking: unsendable }],
  [wellKnown.inert, { lacking: uninert }],
  [
    wellKnown.dataKind,
    { lacking: (site, type, traitBound) => lackedKind(site.checker, type, traitBound) },
  ],
  [jsonTraits.write, codecDerivation('write')],
  [jsonTraits.read, codecDerivation('read')],
]);

/** How `trait` is derived; undefined for a trait met by declared functions alone. */
export function derivationOf(checker: CheckerContext, trait: Trait): Derivation | undefined {
  for (const [declaration, derivation] of derivations) {
    if (isWellKnownTrait(checker, trait, declaration)) {
      return derivation;
    }
  }
  return undefined;
}
