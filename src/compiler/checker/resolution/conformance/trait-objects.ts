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
 * Membership in an `any` type is one rule, `mayHold`, which sees variance (proposal 21, Rule 1): the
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
import { sameConstraint } from '../../types/identity/identity.ts';
import { mentionsAnyVariable } from '../../types/inference/variables.ts';
import {
  constraintOn,
  type Substitution,
  substitute,
  substitutionFor,
} from '../../types/parts/substitution.ts';
import { constraintText, typeText } from '../../types/text/type-text.ts';
import {
  constraintSubstitution,
  requiredFieldType,
  requirementType,
  traitAsAny,
} from '../../types/traits/constraints.ts';
import { type Answer, answerFor, isYes, pendingAnswer } from '../../types/type/answers.ts';
import type { AnyType, Constraint, FunctionType, Type } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/primitives.ts';
import { meets, witnessesFor } from './conformance.ts';
import { memberConstraint } from './met-instantiations/index.ts';

/** Whether `found`, or each member of it, meets every constraint of `target` as `meetsOne` says. */
function meetsEach(
  checker: CheckerContext,
  { found, target }: { readonly found: Type; readonly target: AnyType },
  meetsOne: (type: Type, constraint: Constraint) => boolean,
): boolean {
  if (found.kind === 'union') {
    return found.members.every((member) => meetsEach(checker, { found: member, target }, meetsOne));
  }
  return target.constraints.every((constraint) =>
    meetsOne(found, constraintOn(constraint, found, checker.typeRules)),
  );
}

/**
 * Reports at `site` the first constraint of `target` that `found`, or a member of it, doesn't meet;
 * whether there was one. An `any` type meeting none is left to read as the misfit it is, a type of
 * traits it doesn't have; meeting several, none closer, it is as ambiguous as any type.
 */
export function reportUnmet(site: UseSite, found: Type, target: AnyType): boolean {
  if (found.kind === 'union') {
    return found.members.some((member) => reportUnmet(site, member, target));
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

/** How `checker`'s program calls, reads and takes apart values of `any` types (`TraitObjects`). */
export function traitObjectsOf(checker: CheckerContext): TraitObjects {
  const memberWitnesses: TraitObjects['memberWitnesses'] = (type, constraint, member) => {
    const asked = { type, constraint, member };
    if (meetsMember(checker, asked)) {
      return witnessesFor(searchSite(checker), member, memberConstraints(checker, asked).met);
    }
    // A disposable host type meets a codec trait only where it crosses to its host, as every
    // instance closed with one was made.
    return witnessesFor(hostSite(searchSite(checker)), member, calledConstraint(checker, asked));
  };
  const memberFieldTypes: TraitObjects['memberFieldTypes'] = (type, constraint, member, field) =>
    converting(memberConstraints(checker, { type, constraint, member }), (each) =>
      requiredFieldType(checker, each, field, member),
    );
  return {
    memberWitnesses,
    memberSignatures: (type, constraint, member, call) => {
      const signature = requirementType(checker, call.required);
      return converting(memberConstraints(checker, { type, constraint, member }), (each) =>
        functionTypeOf(
          substitute(signature, requiredSubstitution(each, member, call), checker.typeRules),
        ),
      );
    },
    callSubstitution: (type, constraint, on, call) =>
      requiredSubstitution(
        constraintOn(
          type.constraints[constraint] ??
            unreachable(`${typeText(type)} has no constraint ${constraint}.`),
          on,
          checker.typeRules,
        ),
        on,
        call,
      ),
    memberFieldTypes,
    // Read as an `any` value of the trait alone reads it, through the instantiation the type meets.
    fieldMeeting: (type, constraint, field) => {
      const through = traitAsAny(constraint, type);
      return {
        witnesses: () => memberWitnesses(through, 0, type),
        types: memberFieldTypes(through, 0, type, field),
      };
    },
    mayHold: (type, target) => isYes(checker.typeRules.meets(type, target)),
    holdingMember: (members, type) =>
      members.find(
        (member): member is AnyType =>
          member.kind === 'any' && isYes(checker.typeRules.meets(type, member)),
      ),
  };
}

/**
 * Whether every value of `type` is a value of `target` (`TypeRules.meets`, proposal 21, Rule 1):
 * as `mayHold` decides it, but not yet while either holds a variable not found yet.
 */
export function membership(checker: CheckerContext, type: Type, target: AnyType): Answer {
  return mentionsAnyVariable(type) || mentionsAnyVariable(target)
    ? pendingAnswer
    : answerFor(mayHold(checker, type, target));
}

/**
 * Whether a value of `type` may be inside `target` (`TraitObjects.mayHold`): a literal's as its
 * base's; never an `any` type's, which converts into another entry by entry.
 */
function mayHold(checker: CheckerContext, type: Type, target: AnyType): boolean {
  const holds = (found: Type) =>
    meetsEach(
      checker,
      { found, target },
      (each, constraint) => checker.fitting.metInstantiation(each, constraint).kind !== 'none',
    );
  return type.kind !== 'any' && (holds(type) || holds(baseOf(type)));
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

/** A value of `member` inside `type`, called through its `constraint`-th constraint. */
interface Member {
  readonly type: AnyType;
  readonly constraint: number;
  readonly member: Type;
}

/**
 * The constraint a call through `type` on a value of `member` is made at (`called`), its
 * `constraint`-th with `member` as its `Self`, and the instantiation `member` meets in its place.
 */
function memberConstraints(checker: CheckerContext, asked: Member): MemberConversion<Constraint> {
  const called = calledConstraint(checker, asked);
  return { called, met: memberConstraint(checker, asked.member, called) };
}

/** The constraint a call through `type` on a value of `member` is made at (`memberConstraints`). */
function calledConstraint(
  checker: CheckerContext,
  { type, constraint, member }: Member,
): Constraint {
  const own =
    type.constraints[constraint] ?? unreachable(`${typeText(type)} has no such constraint.`);
  return constraintOn(own, member, checker.typeRules);
}

/** Whether `member` meets `type`'s `constraint`-th constraint: not where a mistake put it in. */
function meetsMember(checker: CheckerContext, { type, constraint, member }: Member): boolean {
  const own = type.constraints[constraint];
  return (
    own !== undefined &&
    checker.fitting.metInstantiation(member, constraintOn(own, member, checker.typeRules)).kind !==
      'none'
  );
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
