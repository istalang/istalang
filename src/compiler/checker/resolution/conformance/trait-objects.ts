/**
 * How a value becomes an `any` type's (§8.3): a type converts into `any(A & B)` when it meets each
 * constraint, its own type standing for the constraint's `Self`, or an instantiation of its trait
 * that the trait's variance lets stand for it (met-instantiations/index.ts), and an `any` type
 * converts into another whose constraints its own stand for so. A union converts when each of its
 * members does (§8.2), since a value inside an `any` type is a value of its own type, never of a
 * union: one converts as whichever member it is.
 *
 * Meeting is decided once per type and constraint, wherever it is asked (coherence, §8.2), so a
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
import type { MemberConversion, TraitObjects } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { hostSite, searchSite } from '../../contexts/use-site.ts';
import { instanceOf, substitutionOf } from '../../surface/calls/witness-closing.ts';
import { isBelow } from '../../types/algebra/questions.ts';
import { resultFitBetween } from '../../types/fitting/conversion-parts.ts';
import { meetsEach } from '../../types/fitting/fit/conversions/any-entry.ts';
import { sameConstraint } from '../../types/identity/identity.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import {
  constraintOn,
  type Substitution,
  substitute,
  substitutionFor,
  traitAsAny,
} from '../../types/parts/substitution.ts';
import { typeText } from '../../types/text/type-text.ts';
import { constraintSubstitution, requirementType } from '../../types/traits/constraints/index.ts';
import { positionOf } from '../../types/traits/trait-record.ts';
import { type Answer, answerFor, mustHold, pendingAnswer } from '../../types/type/answers.ts';
import type { AnyType, FunctionType, TraitBound, Type } from '../../types/type/index.ts';
import { soleConstraint } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';
import { traitNameOf } from '../../types/type/traits/trait.ts';
import { memberConstraint } from './met-instantiations/index.ts';
import { witnessesFor } from './witnesses/root-goals.ts';

/** How `checker`'s program calls, reads and takes apart values of `any` types (`TraitObjects`). */
export function traitObjectsOf(checker: CheckerContext): TraitObjects {
  const memberWitnesses: TraitObjects['memberWitnesses'] = (through, member) => {
    const asked = { through, member };
    if (meetsMember(checker, asked)) {
      return witnessesFor(searchSite(checker), member, memberConstraints(checker, asked).met);
    }
    // A disposable host type meets a codec trait only where it crosses to its host, as every
    // instance closed with one was made.
    return witnessesFor(hostSite(searchSite(checker)), member, calledConstraint(checker, asked));
  };
  const memberFieldMeeting: TraitObjects['memberFieldMeeting'] = (through, member, getter) => {
    const { trait } = soleConstraint(through);
    const position = positionOf(checker.traitRecordOf(trait), 'getter', getter.name);
    return {
      witness: () =>
        memberWitnesses(through, member)?.[position] ??
        unreachable(
          `${typeText(member)} meets ${traitNameOf(trait)} without its field '${getter.name}'.`,
        ),
    };
  };
  return {
    memberWitnesses,
    memberSignatures: (through, member, call) => {
      const signature = requirementType(checker, call.required);
      return converting(memberConstraints(checker, { through, member }), (each) =>
        functionTypeOf(
          substitute(signature, requiredSubstitution(each, member, call), checker.typeRules),
        ),
      );
    },
    callSubstitution: (through, on, call) =>
      callSubstitution(checker, { through, member: on }, call),
    resolvesFuture: (witness, { through, on, required, typeArguments }) => {
      const substitution = callSubstitution(
        checker,
        { through, member: on },
        { required, typeArguments },
      );
      const wanted = substitute(checker.resultOf(required), substitution, checker.typeRules);
      const given = substitute(
        checker.resultOf(witness.function),
        substitutionOf(instanceOf(witness)),
        checker.typeRules,
      );
      return resultFitBetween(checker, given, wanted)?.kind === 'resolved';
    },
    memberFieldMeeting,
    // Read as an `any` value of the trait alone reads it, through the instantiation the type meets.
    fieldMeeting: (type, { constraint, getter }) =>
      memberFieldMeeting(traitAsAny(constraint, type), type, getter),
    canHold: (type, target) => mustHold(checker.typeRules.meets(type, target), 'fails'),
    holds: (type, target) => holds(checker, type, target),
    holdingMember: (members, type) =>
      members.find(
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
 * as `canHold` decides it, but not yet while either holds a variable not found yet.
 */
export function membership(checker: CheckerContext, type: Type, target: AnyType): Answer {
  return mentionsAnyVariable(type) || mentionsAnyVariable(target)
    ? pendingAnswer
    : answerFor(canHold(checker, type, target));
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
 * How a call of `required`, with its own `typeArguments`, through `met`, a constraint on `self`
 * (`constraintOn`), on a value of `self` maps the required function's types: the trait's parameters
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
    ...constraintSubstitution(met, self),
    ...substitutionFor(typeParametersOf(required.typeParameters), typeArguments),
  ]);
}

/** A value of `member` called through `through`, an `any` type of one trait. */
interface Member {
  readonly through: AnyType;
  readonly member: Type;
}

/**
 * The constraint a call through `through` on a value of `member` is made at (`called`), its trait
 * with `member` as its `Self`, and the instantiation `member` meets in its place.
 */
function memberConstraints(checker: CheckerContext, asked: Member): MemberConversion<TraitBound> {
  const called = calledConstraint(checker, asked);
  return { called, met: memberConstraint(checker, asked.member, called) };
}

/** The constraint a call through `through` on a value of `member` is made at. */
function calledConstraint(checker: CheckerContext, { through, member }: Member): TraitBound {
  return constraintOn(soleConstraint(through), member, checker.typeRules);
}

/** What a call of a requirement of `asked.through`'s trait substitutes, made on its member. */
function callSubstitution(
  checker: CheckerContext,
  asked: Member,
  call: { readonly required: FunctionDeclaration; readonly typeArguments: readonly Type[] },
): Substitution {
  return requiredSubstitution(calledConstraint(checker, asked), asked.member, call);
}

/** Whether `member` meets the one trait of `through`: not where a mistake put it in. */
function meetsMember(checker: CheckerContext, asked: Member): boolean {
  const called = calledConstraint(checker, asked);
  return checker.fitting.metInstantiation(asked.member, called).kind !== 'none';
}

/** What `shape` makes of each of `constraints`; undefined where the member meets the one called. */
function converting<Shape>(
  constraints: MemberConversion<TraitBound>,
  shape: (constraint: TraitBound) => Shape,
): MemberConversion<Shape> | undefined {
  const { called, met } = constraints;
  return sameConstraint(called, met) ? undefined : { called: shape(called), met: shape(met) };
}

/** `type`, a function type a substitution kept one. */
function functionTypeOf(type: Type): FunctionType {
  return type.kind === 'function'
    ? type
    : unreachable(`A requirement substituted is a function type, not ${typeText(type)}.`);
}
