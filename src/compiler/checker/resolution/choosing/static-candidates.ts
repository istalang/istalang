/**
 * A static function (`Duration.zero()`, `T.zero()`) is chosen among those declared on its type and
 * visible where it is called: in the calling module, the type's module, the prelude, or a module
 * the caller imports (§6.2); on a type parameter, among its trait bounds' static requirements. An
 * anonymous struct has no module (§13.1), so argument-dependent lookup finds nothing for it, and
 * its static functions are those the caller sees (§4.6).
 *
 * A witness of a trait's requirement (§8.2), and a getter meeting a field it requires, is chosen
 * among the functions declared beside the types it takes, which argument-dependent lookup finds,
 * or beside the trait, never among what the use site sees, so a type meets a trait with the same
 * functions in every module that uses it: the coherence Rust's orphan rule gives. A module
 * declaring a trait declares its functions for types whose modules the trait author cannot change,
 * and no caller has to import them.
 *
 * A listing of every static function through a type (`staticCandidatesThrough`) asks for every name
 * at once, as candidates.ts's listings do.
 */

import { directFunction } from '../../../binder/function-names.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { Type } from '../../types/type/index.ts';
import { type Trait, traitModuleOf } from '../../types/type/traits/trait.ts';
import { requirementsOn } from '../conformance/known-requirements.ts';
import {
  declaringModule,
  everyFunction,
  exportedFunctions,
  modulesSeenFrom,
  type StaticTarget,
  staticTargetOf,
  type Wanted,
  wants,
} from './argument-homes.ts';
import {
  type Candidate,
  callCandidates,
  receiverMembers,
  requirementCandidate,
} from './candidates.ts';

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
  return receiverMembers(besideTypesOrTrait(checker, traitModuleOf(checker, trait), name, [type]))
    .getters;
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
