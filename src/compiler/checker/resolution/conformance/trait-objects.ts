/**
 * How a value becomes an `any` type's (§8.3): a type converts into `any(A & B)` when it meets each
 * constraint, its own type standing for the constraint's `Self`, or an instantiation of its trait
 * that the trait's variance lets stand for it (met-instantiations/index.ts), and an `any` type
 * converts into another whose constraints its own stand for so. A union meets the trait as it does
 * for a call (§8.2): one with a function declared for it converts whole, its own functions run on
 * its values (`enteredAs`); any other converts when each member does, as whichever member it is.
 *
 * Meeting is decided once per type and constraint, wherever it is asked (coherence, §8.2), so a
 * conversion records no witnesses: lowering finds them again for each type a value converts from,
 * through the instantiation it meets, with the types what a call takes and gives converts between
 * (`traitObjectsOf`).
 *
 * Membership in an `any` type is one rule, `canHold`, which sees variance (proposal 21, Rule 1): the
 * algebra reads it through the seam (`membership`, `TypeRules.meets`), so an `any` member of a
 * union takes whole every member whose values it holds, through variance too (Rule 4), and a type
 * test through an `any` type, alone or as a union's member, finds a value converted into it through
 * variance by its own type. Entering an `any` type takes one witness more, which fitting asks of
 * `metInstantiation`.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { type FunctionDeclaration, typeParametersOf } from '../../../syntax/declarations/index.ts';
import type { MemberConversion, TraitObjects } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { hostSite, searchSite, type UseSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { isBelow } from '../../types/algebra/questions.ts';
import { meetsEach } from '../../types/fitting/fit/any-entry.ts';
import { sameConstraint } from '../../types/identity/identity.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import {
  constraintOn,
  type Substitution,
  substitute,
  substitutionFor,
  traitAsAny,
} from '../../types/parts/substitution.ts';
import { constraintText, typeText } from '../../types/text/type-text.ts';
import {
  constraintSubstitution,
  requiredFieldType,
  requirementType,
} from '../../types/traits/constraints.ts';
import { type Answer, answerFor, mustHold, pendingAnswer } from '../../types/type/answers.ts';
import type { AnyType, Constraint, FunctionType, Type } from '../../types/type/index.ts';
import { membersOf, soleConstraint } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/primitives.ts';
import { meets, witnessesFor } from './conformance.ts';
import { declaresWitness } from './declared-witness.ts';
import { memberConstraint } from './met-instantiations/index.ts';

/**
 * Reports at `site` the first constraint of `target` that `found`, or a member of it, doesn't meet;
 * whether there was one. An `any` type meeting none is left to read as the misfit it is, a type of
 * traits it doesn't have; meeting several, none closer, it is as ambiguous as any type.
 */
export function reportUnmet(site: UseSite, found: Type, target: AnyType): boolean {
  const entered = site.checker.fitting.enteredAs(found, target);
  if (entered.length !== 1 || entered[0] !== found) {
    return entered.some((member) => reportUnmet(site, member, target));
  }
  return target.constraints.some((constraint) => {
    const own = constraintOn(constraint, found, site.checker.typeRules);
    const met = site.checker.fitting.metInstantiation(found, own);
    switch (met.kind) {
      case 'met':
        return false;
      case 'several':
        site.report((at) =>
          checkerDiagnostics.severalInstantiations(
            at,
            typeText(found),
            met.fitting.map(constraintText),
            constraintText(own),
          ),
        );
        return true;
      default:
        return found.kind !== 'any' && !meets(site, found, own);
    }
  });
}

/**
 * The types a value of `found` enters `target` as (`Fitting.enteredAs`): a union with a function
 * declared for it meeting one of `target`'s traits whole, as it meets the trait (§8.2), so its own
 * functions run on its values, `none` included; any other value as whichever member it is.
 */
export function enteredAs(checker: CheckerContext, found: Type, target: AnyType): readonly Type[] {
  const whole =
    found.kind === 'union' &&
    target.constraints.some((constraint) =>
      declaresWitness(checker, found, constraintOn(constraint, found, checker.typeRules)),
    );
  return whole ? [found] : membersOf(found);
}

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
  const memberFieldTypes: TraitObjects['memberFieldTypes'] = (through, member, field) =>
    converting(memberConstraints(checker, { through, member }), (each) =>
      requiredFieldType(checker, each, field, member),
    );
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
      requiredSubstitution(calledConstraint(checker, { through, member: on }), on, call),
    memberFieldTypes,
    // Read as an `any` value of the trait alone reads it, through the instantiation the type meets.
    fieldMeeting: (type, constraint, field) => {
      const through = traitAsAny(constraint, type);
      return {
        witnesses: () => memberWitnesses(through, type),
        types: memberFieldTypes(through, type, field),
      };
    },
    canHold: (type, target) => mustHold(checker.typeRules.meets(type, target), 'fails'),
    holds: (type, target) => holds(checker, type, target),
    enteredAs: (found, target) => enteredAs(checker, found, target),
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
  met: Constraint,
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
function memberConstraints(checker: CheckerContext, asked: Member): MemberConversion<Constraint> {
  const called = calledConstraint(checker, asked);
  return { called, met: memberConstraint(checker, asked.member, called) };
}

/** The constraint a call through `through` on a value of `member` is made at. */
function calledConstraint(checker: CheckerContext, { through, member }: Member): Constraint {
  return constraintOn(soleConstraint(through), member, checker.typeRules);
}

/** Whether `member` meets the one trait of `through`: not where a mistake put it in. */
function meetsMember(checker: CheckerContext, asked: Member): boolean {
  const called = calledConstraint(checker, asked);
  return checker.fitting.metInstantiation(asked.member, called).kind !== 'none';
}

/** What `shape` makes of each of `constraints`; undefined where the member meets the one called. */
function converting<Shape>(
  constraints: MemberConversion<Constraint>,
  shape: (constraint: Constraint) => Shape,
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
