/**
 * A union and the traits it meets through its members (§8.2). A union has no module and no
 * functions of its own, so it meets a trait through functions declared for it, as an anonymous
 * struct does (conformance.ts), or else through its members: when every member meets the trait and
 * the trait could follow `any` (types/traits/object-safety.ts), its functions run the function of
 * whichever member a value is, as a value of `any` that trait would.
 *
 * - The trait is held as `any` takes it (`MembersRequirement.through`): `any(Stringable)`, an
 *   argument that is the union itself its trait's own `Self`. So the union and each member read it
 *   alike, and lowering finds each member's functions as it does for an `any` value's.
 * - A call on a union that no function takes whole calls the function of that name a trait visible
 *   at the call requires (choosing/candidates.ts), only one taking `Self` first. Nothing names the
 *   trait's arguments there, so a parameter with a default takes it, and one without is found from
 *   the call's arguments, as the function's own type parameters are (`Requirement.inferred`).
 *   Whether the union meets the trait is conformance's to say, where the call is chosen, or, for
 *   arguments found so, once they are (../applying/trait-calls.ts, ../applying/applied-call.ts).
 * - A type read from a known struct by a key not known yet is one of several types per
 *   instantiation, and a call on it is found the same way (`traitCallsOn`), as a computed type's
 *   (`ComputedRequirement`): every one of them meets the trait, and the witness is the one an
 *   instantiation names, chosen then.
 */

import type { NamedFunction } from '../../../binder/bindings.ts';
import { directFunction } from '../../../binder/function-names.ts';
import { type TypeBinder, typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { TraitDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { Failure } from '../../contexts/goals.ts';
import type {
  ComputedRequirement,
  MembersRequirement,
} from '../../surface/calls/call-requirements.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import { anyOf } from '../../types/algebra/index.ts';
import { equivalent } from '../../types/algebra/questions.ts';
import { substitute, traitAsAny, traitBoundOn } from '../../types/parts/substitution.ts';
import { keyedCandidates } from '../../types/traits/conditions/common-conditions.ts';
import { objectUnsafety } from '../../types/traits/object-safety.ts';
import { type Requirement, traitBoundSubstitution } from '../../types/traits/trait-bounds/index.ts';
import { requiredFunctionsOf } from '../../types/traits/trait-record.ts';
import { mustHold } from '../../types/type/answers.ts';
import type { Shortfall } from '../../types/type/conditions/shortfalls.ts';
import type { AnyType, ParameterKey, TraitBound, Type, UnionType } from '../../types/type/index.ts';
import { parameterType, soleTraitBound } from '../../types/type/index.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { writtenDefaultArgument } from '../../types/written/type-arguments.ts';
import { type Meeting, requiredOf } from './witnesses/meetings.ts';

/**
 * A call through a trait visible at the call, on a type with no functions of its own to call: a
 * union, through its members, or a type one of several per instantiation, through whichever one
 * an instantiation makes it (`ComputedRequirement`).
 */
export type TraitCallOrigin = MembersRequirement | ComputedRequirement;

/** A call through a trait on a type with no functions of its own, as a candidate. */
interface TraitCall extends NamedFunction {
  readonly requirement: Requirement & { readonly origin: TraitCallOrigin };
}

/** A union meeting a required function of `through`'s trait through its members. */
export interface MembersMeeting {
  readonly union: UnionType;
  readonly through: AnyType;
  readonly declaration: FunctionDeclaration;
}

/** The one trait bound of `through`, a trait as `any` takes it, as `type` meets it. */
export function traitMetBy(through: AnyType, type: Type, rules: TypeRules): TraitBound {
  return traitBoundOn(soleTraitBound(through), type, rules);
}

/**
 * Why `union` can't meet `through`'s trait through its members, needing `declaration` declared
 * for it whole instead: the trait can't follow `any` (§8.3), or a member doesn't meet it, as
 * `memberMeets` says; undefined when it can.
 */
export function membersShortfall(
  checker: CheckerContext,
  { union, through, declaration }: MembersMeeting,
  memberMeets: (member: Type, traitBound: TraitBound) => readonly Witness[] | Failure,
): Shortfall | undefined {
  const written = soleTraitBound(through);
  const unsafety = objectUnsafety(checker, written);
  if (unsafety !== undefined) {
    return { kind: 'notThroughMembers', name: declaration.name.text, bound: written, unsafety };
  }
  for (const member of union.members) {
    const bound = traitMetBy(through, member, checker.typeRules);
    const met = memberMeets(member, bound);
    if (met === 'endless') {
      return { kind: 'endless', type: member, bound };
    }
    if (met === 'failed') {
      return { kind: 'memberUnmet', member, bound: written };
    }
  }
  return undefined;
}

/**
 * The requirement calling `declaration`, a function `meeting`'s trait requires, on the members of
 * the type met, a union or `Never`, the union of none: the function of whichever member a value
 * is, called through the trait as `any` takes it.
 */
export function membersRequirementFor(
  checker: Pick<CheckerContext, 'typeRules'>,
  meeting: Meeting,
  declaration: FunctionDeclaration,
): Requirement {
  const { type, traitBound } = meeting;
  const { member } = requiredOf(meeting, declaration);
  const origin = {
    kind: 'members',
    on: type,
    through: traitAsAny(traitBound, type),
    member,
  } as const;
  return traitCall(checker.typeRules, origin, declaration).requirement;
}

/**
 * The call of `declaration`, the function of `origin`'s trait it reaches; `inferred` are the
 * trait's parameters `origin.through` names as themselves, which the call finds.
 */
function traitCall(
  rules: TypeRules,
  origin: MembersRequirement | ComputedRequirement,
  declaration: FunctionDeclaration,
  inferred: readonly TypeBinder[] = [],
): TraitCall {
  const { on, through } = origin;
  const substitution = traitBoundSubstitution(traitMetBy(through, on, rules), on);
  return {
    ...directFunction(declaration),
    requirement: {
      declaration,
      substitution,
      origin,
      inferred: inferred.length === 0 ? undefined : inferred,
    },
  };
}

/**
 * `candidate`'s call through a trait on a type with no functions of its own (`TraitCallOrigin`);
 * undefined for any other candidate, including a computed type's call through its own bound.
 * Choosing, ranking and explaining such calls all ask it here, so a union and a keyed type agree.
 */
export function traitCallOriginOf(
  checker: CheckerContext,
  candidate: { readonly requirement?: Requirement | undefined },
): TraitCallOrigin | undefined {
  const origin = candidate.requirement?.origin;
  if (origin?.kind === 'members') {
    return origin;
  }
  return origin?.kind === 'computed' && keyedCandidates(checker, origin.on) !== undefined
    ? origin
    : undefined;
}

/**
 * The calls through `trait`, of the names `named` takes, on `on`: each function so named it requires
 * taking `Self` first, reached through a union's members, or, `computed`, through whichever type
 * one of several an instantiation makes `on` (`keyedCandidates`). Whether `on` meets the trait is
 * judged where the call is chosen (../applying/trait-calls.ts).
 */
export function traitCallsOn(
  checker: CheckerContext,
  { kind, on }: { readonly kind: 'members' | 'computed'; readonly on: Type },
  trait: TraitDeclaration,
  named: (name: string) => boolean,
): readonly TraitCall[] {
  const { written, inferred } = traitAsCalled(checker, trait);
  const through = anyOf([written], checker.typeRules);
  return requiredFunctionsOf(checker, trait).flatMap((declaration, member) =>
    named(declaration.name.text) && takesSelfFirst(checker, written, declaration)
      ? [traitCall(checker.typeRules, { kind, on, through, member }, declaration, inferred)]
      : [],
  );
}

/**
 * `trait` as a call on a union names it, as `any` takes it, with no type arguments written: each
 * parameter with a default takes it, and each without stands for itself, `inferred` by the call.
 */
function traitAsCalled(
  checker: CheckerContext,
  trait: TraitDeclaration,
): { readonly written: TraitBound; readonly inferred: readonly TypeBinder[] } {
  const substitution = new Map<ParameterKey, Type>([[trait, parameterType(trait)]]);
  const typeArguments: Type[] = [];
  const inferred: TypeBinder[] = [];
  for (const parameter of typeParametersOf(trait.typeParameters)) {
    const written = writtenDefaultArgument(checker, parameter, substitution);
    if (written === undefined) {
      inferred.push(parameter);
    }
    const argument = written ?? parameterType(parameter);
    substitution.set(parameter, argument);
    typeArguments.push(argument);
  }
  return { written: { trait, arguments: typeArguments }, inferred };
}

/**
 * Whether `declaration`, required by `written`'s trait, written as after `any`, is called on a
 * value: `Self` is its first parameter.
 */
function takesSelfFirst(
  checker: CheckerContext,
  written: TraitBound,
  declaration: FunctionDeclaration,
): boolean {
  const [receiver] = checker.parametersOf(declaration);
  if (receiver === undefined || declaration.owner !== undefined) {
    return false;
  }
  const self = parameterType(written.trait);
  const rules = checker.typeRules;
  const taken = substitute(receiver.type, traitBoundSubstitution(written, self), rules);
  return mustHold(equivalent(taken, self, rules), 'fails');
}
