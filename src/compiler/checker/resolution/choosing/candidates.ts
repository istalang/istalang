/**
 * Which functions a call may mean (§6.2, §8.2, §13.1), before its arguments choose one:
 *
 * - the functions its name denotes where it is written, the prelude's joined (the binder's set);
 * - argument-dependent lookup: the exported functions of that name in the modules declaring the
 *   arguments' own types, not their type arguments' (including primitive homes);
 * - the functions the trait bounds on a type parameter require, for every type parameter the
 *   arguments mention, so generic code calls `op_add(x, y)` on `T: Addable` like any other; and
 *   so for every `any` type they mention, whose value's own type decides the function (§8.3);
 * - for a call written in a module on a union, the functions of its name that the traits visible
 *   there require (../conformance/union-traits.ts), which choosing tries only where no function
 *   takes the union whole (§8.2): a union has no module, so argument-dependent lookup finds nothing
 *   for it.
 *
 * A static function, and a witness of a trait's requirement, is chosen as static-candidates.ts
 * says, from the sources this file and argument-homes.ts give.
 *
 * A listing asks for every name at once (`receiverCandidates`, and static-candidates.ts's): each
 * source gives what a lookup wants (`Wanted`), one name's functions or every one, so what a listing
 * offers is what a call may choose.
 *
 * Through a receiver, a function is reached as a method, called `x.f(…)`, or as a getter, read
 * `x.f` (§5.2, §6.2): `receiverMembers` tells them apart once, for reading, calling and listing.
 */

import type { NamedFunction } from '../../../binder/bindings.ts';
import { directFunction, uniqueFunctions } from '../../../binder/function-names.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { isMethod, readsAsGetter } from '../../../syntax/declarations/function-roles.ts';
import type { TraitDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { isPlace } from '../../../syntax/expressions/access/places.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { anyTypesIn, computedTypesIn, meetsIn, openKeysIn } from '../../types/parts/type-parts.ts';
import { keyedCandidates } from '../../types/traits/conditions/common-conditions.ts';
import type { Requirement } from '../../types/traits/trait-bounds/index.ts';
import type { ComputedType } from '../../types/type/computed/computed-types.ts';
import type { AnyType, MeetType, Type } from '../../types/type/index.ts';
import { requirementsOn } from '../conformance/known-requirements.ts';
import { type TraitCallOrigin, traitCallsOn } from '../conformance/union-traits.ts';
import { argumentDependent, everyFunction, type Wanted, wants } from './argument-homes.ts';

/** A function a call may mean; a requirement is one a trait bound provides. */
export interface Candidate extends NamedFunction {
  readonly requirement?: Requirement;
}

/**
 * The candidates of a call of `name` written in `module` without a namespace, as an operator's
 * and a method's are.
 */
export function topLevelCandidates(
  checker: CheckerContext,
  module: ModuleId,
  name: string,
  argumentTypes: readonly (Type | undefined)[],
): readonly Candidate[] {
  return candidatesSeen(checker, module, { kind: 'named', name }, argumentTypes);
}

/** The candidates of every call through a receiver of `type` written in `module`, whatever its name. */
export function receiverCandidates(
  checker: CheckerContext,
  module: ModuleId,
  type: Type,
): readonly Candidate[] {
  return candidatesSeen(checker, module, everyFunction, [type]);
}

/**
 * The candidates `wanted` of a call written in `module` without a namespace: the functions its top
 * level sees, then ADL's, then on a union its visible traits'.
 */
function candidatesSeen(
  checker: CheckerContext,
  module: ModuleId,
  wanted: Wanted,
  argumentTypes: readonly (Type | undefined)[],
): readonly Candidate[] {
  return [
    ...candidatesWith(checker, seenAtTopLevel(checker, module, wanted), wanted, argumentTypes),
    ...traitCallCandidates(checker, module, wanted, argumentTypes),
  ];
}

/** The functions `wanted` that the top level of `module` sees. */
function seenAtTopLevel(
  checker: CheckerContext,
  module: ModuleId,
  wanted: Wanted,
): readonly NamedFunction[] {
  return wanted.kind === 'named'
    ? checker.bindings.functionsNamed(module, wanted.name)
    : checker.bindings
        .topLevelNames(module)
        .flatMap((name) => checker.bindings.functionsNamed(module, name));
}

/**
 * The calls `wanted` on a union, the first of `argumentTypes`, or on a type one of several per
 * instantiation (`keyedCandidates`), through the traits visible in `module`; none for a call on
 * anything else.
 */
function traitCallCandidates(
  checker: CheckerContext,
  module: ModuleId,
  wanted: Wanted,
  argumentTypes: readonly (Type | undefined)[],
): readonly Candidate[] {
  const [receiver] = argumentTypes;
  return receiver === undefined
    ? []
    : traitCallsThrough(checker, visibleTraits(checker, module), wanted, receiver);
}

/**
 * The calls `wanted` on `receiver` through `traits`: through a union's members, or through
 * whichever type one of several an instantiation makes it; none on any other type.
 */
export function traitCallsThrough(
  checker: CheckerContext,
  traits: readonly TraitDeclaration[],
  wanted: Wanted,
  receiver: Type,
): readonly Candidate[] {
  const kind = traitCallKind(checker, receiver);
  return kind === undefined
    ? []
    : traits.flatMap((trait) =>
        traitCallsOn(checker, { kind, on: receiver }, trait, wants(wanted)),
      );
}

/**
 * How a call on `receiver` goes through a trait: through a union's members, or, `keyed`, through
 * whichever type one of several an instantiation makes it; undefined for any other type.
 */
function traitCallKind(
  checker: CheckerContext,
  receiver: Type,
): TraitCallOrigin['kind'] | undefined {
  if (receiver.kind === 'union') {
    return 'members';
  }
  return keyedCandidates(checker, receiver) === undefined ? undefined : 'keyed';
}

/**
 * The traits visible in `module` (§8.2): every trait its top level brings in, its own, imported or
 * the prelude's, two of one name through `*` imports both, and those a namespace it imports
 * exports; an imported module's other traits aren't.
 */
function visibleTraits(checker: CheckerContext, module: ModuleId): readonly TraitDeclaration[] {
  const { bindings } = checker;
  const named = bindings.topLevelEntities(module);
  const throughNamespaces = named.flatMap((entity) => {
    const namespaced = entity.kind === 'namespace' ? bindings.namespaceModule(entity) : undefined;
    return namespaced === undefined ? [] : [...bindings.exportsOf(namespaced).values()];
  });
  return [
    ...new Set(
      [...named, ...throughNamespaces].flatMap((entity) =>
        entity.kind === 'type' && entity.declaration.kind === 'TraitDeclaration'
          ? [entity.declaration]
          : [],
      ),
    ),
  ];
}

/** The candidates of a call of `name`: `named` in scope, then those its arguments bring. */
export function callCandidates(
  checker: CheckerContext,
  named: readonly NamedFunction[],
  name: string,
  argumentTypes: readonly (Type | undefined)[],
): readonly Candidate[] {
  return candidatesWith(checker, named, { kind: 'named', name }, argumentTypes);
}

/** The candidates `wanted`: `inScope`, then those the arguments bring. */
function candidatesWith(
  checker: CheckerContext,
  inScope: readonly NamedFunction[],
  wanted: Wanted,
  argumentTypes: readonly (Type | undefined)[],
): readonly Candidate[] {
  const given = argumentTypes.filter((type) => type !== undefined);
  const functions = uniqueFunctions([...inScope, ...argumentDependent(checker, wanted, given)]);
  return [...functions, ...requirementCandidates(checker, wanted, given)];
}

/**
 * A receiver passed by reference must be a place (§7.3). Once overload resolution chooses a
 * candidate, resolution/calls/places.ts checks whether that place can change.
 */
export function callableThrough(
  checker: Pick<CheckerContext, 'parametersOf'>,
  callee: Expression,
  methods: readonly Candidate[],
): readonly Candidate[] {
  return isPlace(callee)
    ? methods
    : methods.filter(
        ({ declaration }) => checker.parametersOf(declaration)[0]?.passing.kind !== 'reference',
      );
}

/** The functions a receiver reaches among some candidates, by how it reaches them. */
export interface ReceiverMembers {
  /** Called on the receiver, `x.f(…)` (§6.2). */
  readonly methods: readonly Candidate[];
  /** Read on the receiver as fields are, `x.f` (§5.2). */
  readonly getters: readonly Candidate[];
}

/**
 * The methods and the getters among `candidates`; a function without `self` is neither, nor is a
 * getter that doesn't read as one (`readsAsGetter`): its declaration's 5223 is its one report.
 */
export function receiverMembers(candidates: readonly Candidate[]): ReceiverMembers {
  const reached = candidates.filter(({ declaration }) => isMethod(declaration));
  return {
    methods: reached.filter(({ declaration }) => !declaration.isGetter),
    getters: reached.filter(
      ({ declaration }) => declaration.isGetter && readsAsGetter(declaration),
    ),
  };
}

/** What brings the functions its trait bounds require as candidates (§8.2). */
type RequirementHolder = TypeBinder | AnyType | ComputedType | MeetType;

/** The type parameters, `any` types, computed types and meets `type` mentions. */
function requirementHoldersIn(type: Type): readonly RequirementHolder[] {
  return [
    ...openKeysIn(type).filter((parameter) => parameter.kind === 'TypeBinder'),
    ...anyTypesIn(type),
    ...computedTypesIn(type),
    ...meetsIn(type),
  ];
}

/** What `wanted` trait bounds require on the arguments' holders; a static one is called by type. */
function requirementCandidates(
  checker: CheckerContext,
  wanted: Wanted,
  argumentTypes: readonly Type[],
): readonly Candidate[] {
  const named = wants(wanted);
  return requirementsMentioned(checker, argumentTypes)
    .filter(({ declaration }) => declaration.owner === undefined && named(declaration.name.text))
    .map(requirementCandidate);
}

/** The candidate a trait bound's `requirement` provides. */
export function requirementCandidate(requirement: Requirement): Candidate {
  return { ...directFunction(requirement.declaration), requirement };
}

/**
 * Every function the trait bounds require on the type parameters, `any` types and computed types
 * `types` mention, in that order, each holder once (an `any`, computed or meet type by its key).
 */
function requirementsMentioned(
  checker: CheckerContext,
  types: readonly Type[],
): readonly Requirement[] {
  const holders = types.flatMap(requirementHoldersIn);
  const parameters = new Set<TypeBinder>();
  const anyTypes = new Map<string, AnyType>();
  const madeKnown = new Map<string, ComputedType | MeetType>();
  for (const holder of holders) {
    if (holder.kind === 'TypeBinder') {
      parameters.add(holder);
    } else if (holder.kind === 'any') {
      anyTypes.set(checker.typeKeys.typeKey(holder), holder);
    } else {
      madeKnown.set(checker.typeKeys.typeKey(holder), holder);
    }
  }
  return [...parameters, ...anyTypes.values(), ...madeKnown.values()].flatMap((holder) =>
    requirementsOn(checker, holder),
  );
}
