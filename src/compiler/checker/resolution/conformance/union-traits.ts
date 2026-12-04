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
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NamedFunction } from '../../../binder/bindings.ts';
import { directFunction } from '../../../binder/function-names.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { Failure } from '../../contexts/goals.ts';
import type { MembersRequirement } from '../../surface/calls/call-requirements.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import { anyOf } from '../../types/algebra/index.ts';
import { equivalent } from '../../types/algebra/questions.ts';
import { constraintOn, substitute, traitAsAny } from '../../types/parts/substitution.ts';
import { constraintSubstitution, type Requirement } from '../../types/traits/constraints/index.ts';
import { objectUnsafety } from '../../types/traits/object-safety.ts';
import { requiredFunctionsOf } from '../../types/traits/trait-record.ts';
import { mustHold } from '../../types/type/answers.ts';
import type { Shortfall } from '../../types/type/conditions/shortfalls.ts';
import type { AnyType, ParameterKey, TraitBound, Type, UnionType } from '../../types/type/index.ts';
import { parameterType } from '../../types/type/index.ts';
import { type Trait, traitParametersOf } from '../../types/type/traits/trait.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { defaultArgument } from '../../types/written/type-arguments.ts';
import { type Meeting, requiredOf } from './witnesses/meetings.ts';

/** A call through a union's trait, as a candidate: the required function, and how it is reached. */
interface MembersCall extends NamedFunction {
  readonly requirement: Requirement & { readonly origin: MembersRequirement };
}

/** A union meeting a required function of `through`'s trait through its members. */
export interface MembersMeeting {
  readonly union: UnionType;
  readonly through: AnyType;
  readonly declaration: FunctionDeclaration;
}

/** The one constraint of `through`, a trait as `any` takes it, as `type` meets it. */
export function traitMetBy(through: AnyType, type: Type, rules: TypeRules): TraitBound {
  const [written] = through.constraints;
  return written === undefined
    ? unreachable('A trait called through members is one constraint.')
    : constraintOn(written, type, rules);
}

/**
 * Why `union` can't meet `through`'s trait through its members, needing `declaration` declared
 * for it whole instead: the trait can't follow `any` (§8.3), or a member doesn't meet it, as
 * `memberMeets` says; undefined when it can.
 */
export function membersShortfall(
  checker: CheckerContext,
  { union, through, declaration }: MembersMeeting,
  memberMeets: (member: Type, constraint: TraitBound) => readonly Witness[] | Failure,
): Shortfall | undefined {
  const [written] = through.constraints;
  if (written === undefined) {
    return unreachable('A trait called through members is one constraint.');
  }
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
  const { type, constraint } = meeting;
  const through = traitAsAny(constraint, type);
  return membersCall(checker.typeRules, type, through, requiredOf(meeting, declaration))
    .requirement;
}

/**
 * The call of `declaration`, the `member`-th function of `through`'s trait, on the members of `on`,
 * a union or `Never`, the union of none; `inferred` are the trait's parameters `through` names as
 * themselves, which the call finds.
 */
function membersCall(
  rules: TypeRules,
  on: Type,
  through: AnyType,
  call: {
    readonly declaration: FunctionDeclaration;
    readonly member: number;
    readonly inferred?: readonly TypeBinder[];
  },
): MembersCall {
  const { declaration, member, inferred = [] } = call;
  const origin: MembersRequirement = { kind: 'members', on, through, member };
  const substitution = constraintSubstitution(traitMetBy(through, on, rules), on);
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

/** The union requirement a candidate calls through members; undefined for any other candidate. */
export function membersRequirementOf(candidate: {
  readonly requirement?: Requirement | undefined;
}): MembersRequirement | undefined {
  const origin = candidate.requirement?.origin;
  return origin?.kind === 'members' ? origin : undefined;
}

/**
 * The calls on `union` through `trait` of the names `named` takes: each function so named it
 * requires taking `Self` first.
 */
export function traitCallsOn(
  checker: CheckerContext,
  union: UnionType,
  trait: Trait,
  named: (name: string) => boolean,
): readonly MembersCall[] {
  const { written, inferred } = traitAsCalled(checker, trait);
  const through = anyOf([written], checker.typeRules);
  return requiredFunctionsOf(checker, trait).flatMap((declaration, member) =>
    named(declaration.name.text) && takesSelfFirst(checker, written, declaration)
      ? [membersCall(checker.typeRules, union, through, { declaration, member, inferred })]
      : [],
  );
}

/**
 * `trait` as a call on a union names it, as `any` takes it, with no type arguments written: each
 * parameter with a default takes it, and each without stands for itself, `inferred` by the call.
 */
function traitAsCalled(
  checker: CheckerContext,
  trait: Trait,
): { readonly written: TraitBound; readonly inferred: readonly TypeBinder[] } {
  const substitution = new Map<ParameterKey, Type>([[trait, parameterType(trait)]]);
  const typeArguments: Type[] = [];
  const inferred: TypeBinder[] = [];
  for (const parameter of traitParametersOf(trait)) {
    // A converted trait's parameter stands for itself: it requires no function a call infers it by.
    const declared = parameter.kind === 'ConvertedParameter' ? undefined : parameter;
    if (declared !== undefined && declared.defaultType === undefined) {
      inferred.push(declared);
    }
    const argument =
      declared?.defaultType === undefined
        ? parameterType(parameter)
        : defaultArgument(checker, declared, substitution);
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
  const taken = substitute(receiver.type, constraintSubstitution(written, self), rules);
  return mustHold(equivalent(taken, self, rules), 'fails');
}
