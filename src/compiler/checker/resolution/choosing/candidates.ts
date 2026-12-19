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
 * A static function (`Duration.zero()`, `T.zero()`) is chosen among those declared on its type and
 * visible where it is called: in the calling module, the type's module, the prelude, or a module
 * the caller imports (§6.2); on a type parameter, among its trait bounds' static requirements. A
 * anonymous struct has no module (§13.1), so argument-dependent lookup finds nothing for it, and
 * its static functions are those the caller sees (§4.6).
 *
 * A witness of a trait's requirement (§8.2), and a getter meeting a field it requires, is chosen
 * among the functions declared beside the types it takes, which argument-dependent lookup finds,
 * or beside the trait, never among what the
 * use site sees, so a type meets a trait with the same functions in every module that uses it: the
 * coherence Rust's orphan rule gives. A module declaring a trait declares its functions for types
 * whose modules the trait author cannot change, and no caller has to import them.
 *
 * A listing asks for every name at once (`receiverCandidates`, `staticCandidatesThrough`): each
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
import { isMethod } from '../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { TraitDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import { isPlace } from '../../../syntax/expressions/access/places.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { awaits } from '../../../syntax/tokens/words/qualifiers.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { anyTypesIn, computedTypesIn, meetsIn, openKeysIn } from '../../types/parts/type-parts.ts';
import { keyedCandidates } from '../../types/traits/conditions/common-conditions.ts';
import type { Requirement } from '../../types/traits/trait-bounds/index.ts';
import type { ComputedType } from '../../types/type/computed-types.ts';
import type { AnyType, MeetType, Type } from '../../types/type/index.ts';
import { type Trait, traitModuleOf } from '../../types/type/traits/trait.ts';
import { requirementsOn } from '../conformance/known-requirements.ts';
import { type TraitCallOrigin, traitCallsOn } from '../conformance/union-traits.ts';
import {
  argumentDependent,
  declaringModule,
  exportedFunctions,
  modulesSeenFrom,
  type StaticTarget,
  staticTargetOf,
  type Wanted,
} from './argument-homes.ts';

/** A function a call may mean; a requirement is one a trait bound provides. */
export interface Candidate extends NamedFunction {
  readonly requirement?: Requirement;
}

const everyFunction: Wanted = { kind: 'every' };

/** Whether `wanted` takes a function named `name`. */
function wants(wanted: Wanted): (name: string) => boolean {
  return wanted.kind === 'every' ? () => true : (name) => name === wanted.name;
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
  if (receiver === undefined) {
    return [];
  }
  const kind = traitCallKind(checker, receiver);
  return kind === undefined
    ? []
    : visibleTraits(checker, module).flatMap((trait) =>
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
 * getter that doesn't read as one: its declaration's 5223 is its one report, never a read's misfit.
 */
export function receiverMembers(
  checker: Pick<CheckerContext, 'parametersOf'>,
  candidates: readonly Candidate[],
): ReceiverMembers {
  const reached = candidates.filter(({ declaration }) => isMethod(declaration));
  return {
    methods: reached.filter(({ declaration }) => !declaration.isGetter),
    getters: reached.filter(
      ({ declaration }) => declaration.isGetter && readsAsGetter(checker, declaration),
    ),
  };
}

/**
 * Whether `getter` reads as a field is (§5.2): it takes nothing beyond `self`, by value, and isn't
 * async, since a read passes it nothing else and gives a value, not a future.
 */
export function readsAsGetter(
  checker: Pick<CheckerContext, 'parametersOf'>,
  getter: FunctionDeclaration,
): boolean {
  const parameters = checker.parametersOf(getter);
  const [self] = parameters;
  return (
    self !== undefined &&
    isMethod(getter) &&
    parameters.length === 1 &&
    self.passing.kind !== 'reference' &&
    self.rest === undefined &&
    !awaits(getter.qualifiers)
  );
}

/** The candidates of a static call of `name` through `target`, seen from `module`. */
export function staticCandidates(
  checker: CheckerContext,
  module: ModuleId,
  target: StaticTarget,
  name: string,
): readonly Candidate[] {
  const modules = modulesSeenFrom(checker, module);
  return staticCandidatesIn(checker, modules, target, { kind: 'named', name });
}

/**
 * The candidates of a witness of `required`, a trait's requirement taking `parameterTypes`, for
 * `type`: the functions declared beside those types or the trait, a static one on `type` (whose
 * own module counts too), and on a type parameter or an `any` type its trait bounds' requirements.
 */
export function witnessCandidates(
  checker: CheckerContext,
  type: Type,
  {
    required,
    parameterTypes,
  }: { readonly required: FunctionDeclaration; readonly parameterTypes: readonly Type[] },
): readonly Candidate[] {
  const name = required.name.text;
  const home = checker.moduleOf(required);
  if (required.owner === undefined) {
    return besideTypesOrTrait(checker, home, name, parameterTypes);
  }
  const target = staticTargetOf(checker, type);
  const declaring = parameterTypes.flatMap((each) => declaringModule(checker, each) ?? []);
  return target === undefined
    ? []
    : staticCandidatesIn(checker, [home, ...declaring], target, { kind: 'named', name });
}

/**
 * The candidates of a getter meeting the field `name` `trait` requires, for `type` (§8.2): the
 * getters declared beside `type` or the trait, as a witness's are.
 */
export function fieldGetterCandidates(
  checker: CheckerContext,
  type: Type,
  { trait, name }: { readonly trait: Trait; readonly name: string },
): readonly Candidate[] {
  return receiverMembers(
    checker,
    besideTypesOrTrait(checker, traitModuleOf(checker, trait), name, [type]),
  ).getters;
}

/**
 * The functions `name` declared in `home`, a trait's module, or beside `parameterTypes`; beside them
 * alone for a trait with no module (a converted one).
 */
function besideTypesOrTrait(
  checker: CheckerContext,
  home: ModuleId | undefined,
  name: string,
  parameterTypes: readonly Type[],
): readonly Candidate[] {
  const exported =
    home === undefined ? [] : exportedFunctions(checker, home, { kind: 'named', name });
  return callCandidates(checker, exported, name, parameterTypes);
}

/** The candidates of every static call through `type`, seen from `module`, whatever its name. */
export function staticCandidatesThrough(
  checker: CheckerContext,
  module: ModuleId,
  type: Type,
): readonly Candidate[] {
  const target = staticTargetOf(checker, type);
  return target === undefined
    ? []
    : staticCandidatesIn(checker, modulesSeenFrom(checker, module), target, everyFunction);
}

/**
 * The candidates `wanted` of a static call through `target`: on a type, the static functions
 * declared in its own module or one of `modules`; on a type known per instantiation, its
 * trait bounds' static requirements.
 */
function staticCandidatesIn(
  checker: CheckerContext,
  modules: readonly ModuleId[],
  target: StaticTarget,
  wanted: Wanted,
): readonly Candidate[] {
  const named = wants(wanted);
  if (target.kind === 'constrained') {
    return requirementsOn(checker, target.on)
      .filter(({ declaration }) => declaration.owner !== undefined && named(declaration.name.text))
      .map(requirementCandidate);
  }
  return staticFunctionsAmong(checker, modules, target)
    .filter((declaration) => named(declaration.name.text))
    .map(directFunction);
}

/** The static functions on `target`'s type declared in its own module or one of `modules`. */
function staticFunctionsAmong(
  checker: Pick<CheckerContext, 'overloadSetsIn'>,
  modules: readonly ModuleId[],
  target: Extract<StaticTarget, { readonly kind: 'owner' }>,
): readonly FunctionDeclaration[] {
  const declaring = target.module === undefined ? [] : [target.module];
  return [...new Set([...modules, ...declaring])].flatMap((each) => {
    const onOwner = checker.overloadSetsIn(each).statics.get(target.owner);
    return [...(onOwner?.values() ?? [])].flat();
  });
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
