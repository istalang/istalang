/**
 * Witness closing (§8.1, §8.2): a call the checker resolved inside a generic body, as one
 * instantiation of that body makes it. Lowering closes every call of an instance it compiles
 * (lowering/calls/closed-calls.ts), and an analysis summing a generic callee up at a call site
 * closes the callee's requirement calls with the witnesses that site gives: one algorithm, so the
 * two never disagree on what a call runs.
 *
 * - Type arguments naming the instance's own parameters are substituted, and a call to a
 *   requirement becomes the witness the instance was given for it, closed inside the requirement's
 *   own instance, its binding composed with the call's; a requirement on a type only an
 *   instantiation decides, a computed type or a difference over a type not known yet, takes the
 *   witness of the type the instantiation makes it, which the program gives (`Closer`).
 * - A requirement on a meet takes the function its instance meets the trait with itself (§6.3).
 * - A requirement on an `any` value, on a union's trait (§8.2), on a meet whose instance meets the
 *   trait only through its variance, or on another function's type parameters stays open: the
 *   value's own type, or that function's call, decides it later.
 * - A requirement on a type holding the error type stays open too: it is a mistake reported
 *   already, which the program never runs, though an analysis summing a callee up still closes it.
 * - Instances are keyed by their types alone: witnesses are coherent, the same for the same types
 *   wherever they are found (§8.2). So a trait bound's witness whose type argument an instantiation
 *   makes known is the one that type meets the bound with, as the program finds it for the type
 *   (`TraitObjects.memberWitnesses`), never the witness generic code chose, substituted: `T?`'s
 *   `Optional.fromJson<T>` at `T` a `String?` is `String?`'s own, `Optional.fromJson<String>`.
 *   Substituted, it would be `Optional.fromJson<String?>`, another body under the same key.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { type TypeBinder, typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Checker } from '../../../check.ts';
import { guaranteedBy } from '../../../types/conditions/reading/guarantees.ts';
import { sameTraitBound } from '../../../types/identity/identity.ts';
import { awaitsInstantiation } from '../../../types/parts/knowing.ts';
import {
  type Substitution,
  substitute,
  substituteAny,
  substituteTraitBound,
  substitutionFor,
  traitAsAny,
} from '../../../types/parts/substitution.ts';
import { mentionsError, openKeysIn } from '../../../types/parts/type-parts.ts';
import { traitBoundText, typeText } from '../../../types/text/type-text.ts';
import { membersOf, parameterType, type Type } from '../../../types/type/index.ts';
import type { MembersRequirement, TraitBoundRequirement } from '../call-requirements.ts';
import {
  type FunctionCall,
  mapMetCalls,
  type RequirementCall,
  type ResolvedCall,
  type Witness,
  type Witnesses,
  witnessCallAt,
} from '../resolved-call.ts';
import { composed } from './composed-bindings.ts';

/** A function as one instantiation runs it: its type arguments and its trait bounds' witnesses. */
export interface FunctionInstance {
  readonly declaration: FunctionDeclaration;
  readonly typeArguments: readonly Type[];
  readonly witnesses: Witnesses;
}

/**
 * What closing a call asks of the program: the rules its types are built by, and the witnesses a
 * type an instantiation made known meets a trait with, for a requirement on a computed type, and
 * whether one gives a value where its requirement gives a future of it.
 */
export type Closer = Pick<Checker, 'typeRules' | 'traitObjects'>;

/**
 * What closing reads of the body a call is closed inside: how it maps type parameters, and the
 * witnesses its instance was given. A constant's value is within no instance, so it maps no type
 * parameter; lowering adds the keys of the field loops a body is lowered in to its substitution.
 */
export interface Closing {
  readonly substitution: Substitution;
  readonly witnesses: Witnesses;
}

/** How the instance maps its declaration's type parameters. */
export function substitutionOf(
  instance: Pick<FunctionInstance, 'declaration' | 'typeArguments'>,
): Substitution {
  return substitutionFor(
    typeParametersOf(instance.declaration.typeParameters),
    instance.typeArguments,
  );
}

/**
 * How `call` instantiates its function's signature: its type arguments, and a requirement's `Self`
 * and trait type parameters too.
 */
export function callSubstitution(call: ResolvedCall): Substitution {
  const own = substitutionOf({ declaration: call.function, typeArguments: call.typeArguments });
  return call.kind === 'requirement' ? new Map([...call.substitution, ...own]) : own;
}

/** How calls are closed inside `instance`; inside none, nothing is substituted. */
export function closingIn(instance: FunctionInstance | undefined): Closing {
  return instance === undefined
    ? { substitution: new Map(), witnesses: new Map() }
    : { substitution: substitutionOf(instance), witnesses: instance.witnesses };
}

/** The instance `call` runs of its function. */
export function instanceOf({ function: declaration, typeArguments, witnesses }: FunctionCall) {
  return { declaration, typeArguments, witnesses } satisfies FunctionInstance;
}

/** The instance `call`, a call to a function, runs once closed inside `within`. */
export function closedFunctionCall(
  call: FunctionCall,
  within: Closing,
  program: Closer,
): FunctionInstance {
  return instanceOf({
    ...call,
    typeArguments: call.typeArguments.map((type) =>
      substitute(type, within.substitution, program.typeRules),
    ),
    witnesses: closedWitnesses(call, within, program),
  });
}

/**
 * `call`'s witnesses inside `within`, as the banner says: each trait bound's met by its type
 * argument's own where the instantiation makes that argument known, else closed inside `within`.
 */
function closedWitnesses(call: ResolvedCall, within: Closing, program: Closer): Witnesses {
  const own = callSubstitution(call);
  return new Map(
    [...call.witnesses].map(([parameter, constraints]) => {
      const argument = own.get(parameter);
      const known =
        argument === undefined ? undefined : madeKnown(argument, within.substitution, program);
      const closed =
        known === undefined
          ? constraints.map((met) =>
              mapMetCalls(met, (each) => closedInside(each, within, program)),
            )
          : constraints.map((_, position) =>
              ownWitnesses(known, { parameter, position, own, within }, program),
            );
      return [parameter, closed] as const;
    }),
  );
}

/**
 * What `known`, the type `parameter` stands for in an instance, meets the parameter's trait bound
 * at `position` with, the bound mapped by the call's own substitution and then `within`'s.
 */
function ownWitnesses(
  known: Type,
  bound: {
    readonly parameter: TypeBinder;
    readonly position: number;
    readonly own: Substitution;
    readonly within: Closing;
  },
  program: Closer,
): readonly Witness[] {
  const { parameter, position, own, within } = bound;
  const { typeRules } = program;
  const traitBound =
    traitBoundsOf(parameter, typeRules)[position] ??
    unreachable(`'${parameter.name.text}' has no trait bound ${position}.`);
  const mapped = substituteTraitBound(
    substituteTraitBound(traitBound, own, typeRules),
    within.substitution,
    typeRules,
  );
  return (
    program.traitObjects.memberWitnesses(traitAsAny(mapped, known), known) ??
    unreachable(`${typeText(known)} meets ${traitBoundText(mapped)} without a witness.`)
  );
}

/**
 * `argument` as `substitution` makes it, where that makes it known: it named a type parameter the
 * substitution maps, and names none left open, nor the error type; undefined otherwise.
 */
function madeKnown(argument: Type, substitution: Substitution, program: Closer): Type | undefined {
  if (!openKeysIn(argument).some((key) => substitution.has(key))) {
    return undefined;
  }
  const known = substitute(argument, substitution, program.typeRules);
  return openKeysIn(known).length > 0 || mentionsError(known) ? undefined : known;
}

/**
 * `resolved` inside `within`: type arguments substituted, and a requirement on one of the
 * instance's type parameters the witness the instance was given for it, closed inside the
 * requirement's own instance. A requirement on another function's type parameters, such as one a
 * generic required function's own trait bounds make, stays open until that function's call closes
 * it, so an instance's witnesses may hold one.
 */
export function closedInside(
  resolved: ResolvedCall,
  within: Closing,
  program: Closer,
): ResolvedCall {
  const { substitution } = within;
  if (resolved.kind === 'function') {
    const { typeArguments, witnesses } = closedFunctionCall(resolved, within, program);
    return { ...resolved, typeArguments, witnesses };
  }
  const typeArguments = resolved.typeArguments.map((type) =>
    substitute(type, substitution, program.typeRules),
  );
  const witnesses = closedWitnesses(resolved, within, program);
  const origin = resolved.requirement;
  if (origin.kind === 'computed' || origin.kind === 'keyed') {
    const on = substitute(origin.on, substitution, program.typeRules);
    const through = substituteAny(origin.through, substitution, program.typeRules);
    if (awaitsInstantiation(on) || mentionsError(on)) {
      return { ...resolved, requirement: { ...origin, on, through }, typeArguments, witnesses };
    }
    const witness =
      memberWitness(program, { through, member: origin.member }, on) ??
      unreachable(`${typeText(on)} meets its bound without '${resolved.function.name.text}'.`);
    return closedThrough(witness, { ...resolved, typeArguments, witnesses }, program);
  }
  if (origin.kind === 'members') {
    const through = substituteAny(origin.through, substitution, program.typeRules);
    const on = substitute(origin.on, substitution, program.typeRules);
    const own =
      origin.on.kind === 'meet' ? ownWitness(program, { ...origin, on, through }) : undefined;
    if (own !== undefined) {
      return closedThrough(own, { ...resolved, typeArguments, witnesses }, program);
    }
    return { ...resolved, requirement: { ...origin, on, through }, typeArguments, witnesses };
  }
  const { on, traitBound } = origin;
  if (on.kind === 'any') {
    const closed = {
      ...origin,
      on: substituteAny(on, substitution, program.typeRules),
      traitBound: substituteTraitBound(traitBound, substitution, program.typeRules),
    };
    return { ...resolved, requirement: closed, typeArguments, witnesses };
  }
  const witness = givenWitness({ ...origin, on }, within, program);
  const call = { ...resolved, typeArguments, witnesses };
  if (witness === undefined) {
    return call;
  }
  return closedGiven(
    { met: closedThrough(witness, call, program), call },
    { ...origin, on },
    within,
    program,
  );
}

/**
 * The witnesses a call on a union's trait (§8.2) runs once its members are known, one for each
 * member, closed inside the requirement's own instance as the dispatch lowering writes runs them;
 * none while the union awaits instantiation.
 */
export function dispatchedWitnesses(
  call: RequirementCall,
  program: Closer,
): readonly ResolvedCall[] {
  const origin = call.requirement;
  if (origin.kind !== 'members' || awaitsInstantiation(origin.on)) {
    return [];
  }
  return membersOf(origin.on).flatMap((member) => {
    const witness = memberWitness(program, origin, member);
    return witness === undefined ? [] : [closedThrough(witness, call, program)];
  });
}

/**
 * The call `type`, a member of `origin.through`, meets `origin`'s function with, as the dispatch
 * through that `any` type runs it; undefined where it meets none.
 */
export function memberWitness(
  { traitObjects }: Pick<Checker, 'traitObjects'>,
  origin: Pick<MembersRequirement, 'through' | 'member'>,
  type: Type,
): ResolvedCall | undefined {
  return witnessCallAt(traitObjects.memberWitnesses(origin.through, type), origin.member);
}

/**
 * `met`, the witness a type argument was given for `origin`, called in place of `call`; `call` a
 * dispatch where `met` is plain and the requirement async, since only an async entry returning its
 * value makes the future it gives (§6.4; lowering/synthesized/trait-objects.ts).
 */
function closedGiven(
  { met, call }: { readonly met: ResolvedCall; readonly call: RequirementCall },
  origin: TraitBoundRequirement & { readonly on: TypeBinder },
  { substitution }: Closing,
  program: Closer,
): ResolvedCall {
  const type = substitute(parameterType(origin.on), substitution, program.typeRules);
  const through = traitAsAny(
    substituteTraitBound(origin.traitBound, substitution, program.typeRules),
    type,
  );
  const resolves =
    met.kind === 'function' &&
    program.traitObjects.resolvesFuture(met, through, type, {
      required: call.function,
      typeArguments: call.typeArguments,
    });
  return resolves
    ? { ...call, requirement: { kind: 'members', on: type, through, member: origin.member } }
    : met;
}

/**
 * `witness`, meeting the requirement `call` calls, closed inside the requirement's own instance,
 * its binding composed with the call's.
 */
function closedThrough(
  witness: ResolvedCall,
  call: Extract<ResolvedCall, { readonly kind: 'requirement' }>,
  program: Closer,
): ResolvedCall {
  const { function: declaration, typeArguments, witnesses } = call;
  const met = closedInside(witness, closingIn({ declaration, typeArguments, witnesses }), program);
  return { ...met, binding: composed(met.binding, call.binding) };
}

/**
 * The function a meet's instance meets the trait with itself (§6.3), so `x.describe()` on `A & B`
 * at `A = B = Int?` runs `describe(self: Int?)`; undefined while the instance isn't known, or where
 * it meets the trait only through its variance, whose call converts as a union member's does:
 * `x.take("s")` on `any(Takes<String>) & T` at `T = Either`, a `Takes<Int | String>`.
 */
function ownWitness(program: Closer, origin: MembersRequirement): ResolvedCall | undefined {
  const { on, through } = origin;
  if (awaitsInstantiation(on)) {
    return undefined;
  }
  return program.traitObjects.meetsThroughVariance(through, on)
    ? undefined
    : memberWitness(program, origin, on);
}

/**
 * The witness `instance` was given for `origin`, a requirement on one of its function's type
 * parameters, as `instance`'s call meets it; undefined where the parameter is another function's.
 */
export function instanceWitness(
  origin: TraitBoundRequirement & { readonly on: TypeBinder },
  instance: FunctionInstance,
  program: Closer,
): ResolvedCall | undefined {
  return givenWitness(origin, closingIn(instance), program);
}

/**
 * The witness `within`'s instance was given for `origin`, a requirement on a type parameter: its
 * witnesses are per trait bound, in the parameter's order; none where the parameter is another
 * function's.
 */
function givenWitness(
  { on, traitBound, member }: TraitBoundRequirement & { readonly on: TypeBinder },
  within: Closing,
  program: Closer,
): ResolvedCall | undefined {
  const given = within.witnesses.get(on);
  if (given === undefined) {
    return undefined;
  }
  const position = traitBoundsOf(on, program.typeRules).findIndex((each) =>
    sameTraitBound(each, traitBound),
  );
  return position === -1
    ? unreachable(`'${on.name.text}' has no trait bound ${traitBoundText(traitBound)}.`)
    : witnessCallAt(given[position], member);
}

/** `parameter`'s trait bounds, in its order: the order an instance's witnesses for it are given in. */
function traitBoundsOf(parameter: TypeBinder, typeRules: Closer['typeRules']) {
  return guaranteedBy(typeRules.knownBoundsOf(parameterType(parameter))).traits;
}
