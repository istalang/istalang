/**
 * How a value becomes an `any` type's (§8.3): a type converts into `any(A & B)` when it meets each
 * trait bound, its own type standing for the trait bound's `Self`, or an instantiation of its trait
 * that the trait's variance lets stand for it (met-instantiations/index.ts), and an `any` type
 * converts into another whose trait bounds its own stand for so. A union converts when each of its
 * members does (§8.2), since a value inside an `any` type is a value of its own type, never of a
 * union: one converts as whichever member it is.
 *
 * Meeting is decided once per type and trait bound, wherever it is asked (coherence, §8.2), so a
 * conversion records no witnesses: lowering finds them again for each type a value converts from,
 * through the instantiation it meets, with the types what a call takes and gives converts between
 * (`traitObjectsOf`).
 *
 * Membership in an `any` type is one rule, `canHold`, which sees variance (proposal 21, Rule 1):
 * the algebra reads it through the seam (`membership`, `TypeRules.meets`), so an `any` member of a
 * union takes whole every member whose values it holds, through variance too (Rule 4), and a type
 * test through an `any` type, alone or as a union's member, finds a value converted into it through
 * variance by its own type. Entering an `any` type takes one witness more, which fitting asks of
 * `metInstantiation`.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { TraitObjects } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { lookupSite } from '../../contexts/use-site.ts';
import { instanceOf, substitutionOf } from '../../surface/calls/witness-closing/index.ts';
import { isBelow } from '../../types/algebra/questions.ts';
import { resultFitBetween } from '../../types/fitting/conversion-parts.ts';
import { meetsEach } from '../../types/fitting/fit/conversions/any-entry.ts';
import { sameTraitBound } from '../../types/identity/identity.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import { isKnown } from '../../types/parts/knowing.ts';
import { type Substitution, substitute, substitutionFor } from '../../types/parts/substitution.ts';
import { typeText } from '../../types/text/type-text.ts';
import { traitBoundSubstitution } from '../../types/traits/trait-bounds/index.ts';
import { positionOf } from '../../types/traits/trait-record.ts';
import {
  type Answer,
  mustHold,
  noAnswer,
  pendingAnswer,
  yesAnswer,
} from '../../types/type/answers.ts';
import type { AnyType, TraitBound, Type } from '../../types/type/index.ts';
import { membersOf, soleTraitBound } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';
import { traitNameOf } from '../../types/type/traits/trait.ts';
import { instantiationsOf, memberTraitBound } from './met-instantiations/index.ts';
import { traitMetBy } from './union-traits.ts';
import { witnessesFor } from './witnesses/root-goals.ts';

/** How `checker`'s program calls, reads and takes apart values of `any` types (`TraitObjects`). */
export function traitObjectsOf(checker: CheckerContext): TraitObjects {
  // A lookup, judging nothing: the instance or value was judged where it was made, a disposable
  // host type given a codec trait where it crosses to its host among them (`lookupSite`). The
  // instantiation is the one it meets in the trait bound's place, as `meetsMember` judges; else the
  // trait bound itself: where a mistake put it in, which finds none, and for a disposable host type's
  // codec trait, which `meetsMember` judges with its Sendable and so refuses, a trait with no
  // parameters, so the bound is the instantiation.
  const memberWitnesses: TraitObjects['memberWitnesses'] = (through, member) => {
    const asked = { through, member };
    const traitBound = meetsMember(checker, asked)
      ? memberTraitBounds(checker, asked).met
      : calledTraitBound(checker, asked);
    return witnessesFor(lookupSite(checker), member, traitBound);
  };
  return {
    memberWitnesses,
    meetsThroughVariance: (through, member) => {
      const { called, met } = memberTraitBounds(checker, { through, member });
      return !sameTraitBound(called, met);
    },
    callSubstitution: (through, on, call) =>
      callSubstitution(checker, { through, member: on }, call),
    resolvesFuture: (witness, through, on, call) => {
      const substitution = callSubstitution(checker, { through, member: on }, call);
      const wanted = substitute(checker.resultOf(call.required), substitution, checker.typeRules);
      const given = substitute(
        checker.resultOf(witness.function),
        substitutionOf(instanceOf(witness)),
        checker.typeRules,
      );
      return resultFitBetween(checker, given, wanted)?.kind === 'resolved';
    },
    memberFieldMeeting: (through, member, getter) => {
      const { trait } = soleTraitBound(through);
      const position = positionOf(checker.traitRecordOf(trait), 'getter', getter.name);
      return {
        witness: () =>
          memberWitnesses(through, member)?.[position] ??
          unreachable(
            `${typeText(member)} meets ${traitNameOf(trait)} without its field '${getter.name}'.`,
          ),
      };
    },
    canHold: (type, target) => mustHold(checker.typeRules.meets(type, target), 'fails'),
    holds: (type, target) => holds(checker, type, target),
    holdingMembers: (members, type) =>
      members.filter(
        (member): member is AnyType => member.kind === 'any' && holds(checker, type, member),
      ),
  };
}

/** Whether `target` holds every value of `type` (`TraitObjects.holds`). */
function holds(checker: CheckerContext, type: Type, target: AnyType): boolean {
  const { typeRules } = checker;
  return mustHold(
    type.kind === 'any' ? isBelow(type, target, typeRules) : typeRules.meets(type, target),
    'fails',
  );
}

/**
 * Whether every value of `type` is a value of `target` (`TypeRules.meets`, proposal 21, Rule 1):
 * as `canHold` decides it, but not yet while either holds a variable not found yet, nor a "no"
 * while `target`'s traits hold a type not known yet, which an instantiation may make `type` meet
 * (`any(Takes<T>)` of an `Int`, §11.3), unless `type` meets none of them whatever it is.
 */
export function membership(checker: CheckerContext, type: Type, target: AnyType): Answer {
  if (mentionsAnyVariable(type) || mentionsAnyVariable(target)) {
    return pendingAnswer;
  }
  if (canHold(checker, type, target)) {
    return yesAnswer;
  }
  return isKnown(target) || neverHeld(checker, type, target) ? noAnswer : pendingAnswer;
}

/**
 * Whether no instantiation of `target`'s types not known yet lets it hold a value of `type`: a
 * member of it, a known type, meets no instantiation of one of its traits (`instantiationsOf`), as
 * `Bool`, with no `take`, meets no `Takes<…>`; a literal's base alike.
 */
function neverHeld(checker: CheckerContext, type: Type, target: AnyType): boolean {
  const meetsNone = (member: Type) =>
    isKnown(member) &&
    target.traitBounds.some(({ trait }) => instantiationsOf(checker, member, trait).length === 0);
  const neverHolds = (found: Type) => membersOf(found).some(meetsNone);
  return type.kind !== 'any' && neverHolds(type) && neverHolds(baseOf(type));
}

/**
 * Whether a value of `type` may be inside `target` (`TraitObjects.canHold`): a literal's as its
 * base's; never an `any` type's, which converts into another entry by entry.
 */
function canHold(checker: CheckerContext, type: Type, target: AnyType): boolean {
  const meetsAll = (found: Type) =>
    meetsEach({ found, target }, checker.fitting, (met) => met.kind !== 'none');
  return type.kind !== 'any' && (meetsAll(type) || meetsAll(baseOf(type)));
}

/**
 * How a call of `required`, with its own `typeArguments`, through `met`, a trait bound on `self`
 * (`traitBoundOn`), on a value of `self` maps the required function's types: the trait's parameters
 * and `Self`, then its own.
 */
function requiredSubstitution(
  met: TraitBound,
  self: Type,
  {
    required,
    typeArguments,
  }: { readonly required: FunctionDeclaration; readonly typeArguments: readonly Type[] },
): Substitution {
  return new Map([
    ...traitBoundSubstitution(met, self),
    ...substitutionFor(typeParametersOf(required.typeParameters), typeArguments),
  ]);
}

/** A value of `member` called through `through`, an `any` type of one trait. */
interface Member {
  readonly through: AnyType;
  readonly member: Type;
}

/** The trait bound a call through an `any` type is made at (`called`), and the one met (`met`). */
interface CalledAndMetBounds {
  readonly called: TraitBound;
  readonly met: TraitBound;
}

/**
 * The trait bound a call through `through` on a value of `member` is made at (`called`), its trait
 * with `member` as its `Self`, and the instantiation `member` meets in its place.
 */
function memberTraitBounds(checker: CheckerContext, asked: Member): CalledAndMetBounds {
  const called = calledTraitBound(checker, asked);
  return { called, met: memberTraitBound(checker, asked.member, called) };
}

/** The trait bound a call through `through` on a value of `member` is made at. */
function calledTraitBound(checker: CheckerContext, { through, member }: Member): TraitBound {
  return traitMetBy(through, member, checker.typeRules);
}

/** What a call of a requirement of `asked.through`'s trait substitutes, made on its member. */
function callSubstitution(
  checker: CheckerContext,
  asked: Member,
  call: { readonly required: FunctionDeclaration; readonly typeArguments: readonly Type[] },
): Substitution {
  return requiredSubstitution(calledTraitBound(checker, asked), asked.member, call);
}

/** Whether `member` meets the one trait of `through`: not where a mistake put it in. */
function meetsMember(checker: CheckerContext, asked: Member): boolean {
  const called = calledTraitBound(checker, asked);
  return checker.fitting.metInstantiation(asked.member, called).kind !== 'none';
}
