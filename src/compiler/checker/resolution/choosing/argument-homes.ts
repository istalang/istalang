/** An argument's module comes from the outer type alone. Calls, trait witnesses, static lookup and declaration-time clashes use the same homes (§13.1). */

import type { NamedFunction } from '../../../binder/bindings.ts';
import { namedFunctions } from '../../../binder/function-names.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { type ComputedType, isComputed } from '../../types/type/computed/computed-types.ts';
import { type Type, typeParameterOf } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';
import { type StaticOwner, staticOwnerOf } from '../../types/written/names/static-owners.ts';

/**
 * What a static call is made through: a declared type, a primitive or an anonymous struct, with the
 * module declaring it, which an anonymous struct has none of; or a type known only per
 * instantiation, a type parameter or a type computed from one (`R.Data`, §5.2), through its
 * constraints.
 */
export type StaticTarget =
  | {
      readonly kind: 'owner';
      readonly owner: StaticOwner;
      readonly module: ModuleId | undefined;
    }
  | { readonly kind: 'constrained'; readonly on: TypeBinder | ComputedType };

/** Which functions a lookup wants: those of one name, as a call's, or every one, as a listing's. */
export type Wanted = { readonly kind: 'named'; readonly name: string } | { readonly kind: 'every' };

/** The functions `wanted` the modules declaring `argumentTypes` export (§13.1). */
export function argumentDependent(
  checker: CheckerContext,
  wanted: Wanted,
  argumentTypes: readonly Type[],
): readonly NamedFunction[] {
  return argumentTypes.flatMap((argument) => {
    const module = declaringModule(checker, argument);
    return module === undefined ? [] : exportedFunctions(checker, module, wanted);
  });
}

/** The functions `wanted` that `module` exports. */
export function exportedFunctions(
  checker: CheckerContext,
  module: ModuleId,
  wanted: Wanted,
): readonly NamedFunction[] {
  const published = checker.bindings.publicationsOf(module);
  const entries =
    wanted.kind === 'named' ? [[wanted.name, published.get(wanted.name)] as const] : [...published];
  return entries.flatMap(([name, group]) =>
    group?.entity?.kind === 'functions' ? namedFunctions(name, group.bindings) : [],
  );
}

/**
 * The module declaring `type`: a nominal type's own, a literal or primitive's standard home; none
 * for others, an anonymous struct among them (§13.1).
 */
export function declaringModule(checker: CheckerContext, type: Type): ModuleId | undefined {
  const target = staticTargetOf(checker, baseOf(type));
  return target?.kind === 'owner' ? target.module : undefined;
}

/** What static calls through `type` look at; undefined for a type with no static functions. */
export function staticTargetOf(checker: CheckerContext, type: Type): StaticTarget | undefined {
  if (type.kind === 'parameter') {
    const on = typeParameterOf(type);
    return on === undefined ? undefined : { kind: 'constrained', on };
  }
  if (isComputed(type)) {
    return { kind: 'constrained', on: type };
  }
  const owner = staticOwnerOf(type);
  if (owner === undefined) {
    return undefined;
  }
  if (type.kind === 'nominal') {
    return { kind: 'owner', owner, module: checker.moduleOf(type.entity.declaration) };
  }
  if (type.kind === 'primitive') {
    return { kind: 'owner', owner, module: checker.bindings.primitiveNamed(type.name)?.module };
  }
  return { kind: 'owner', owner, module: undefined };
}

/** The modules whose declarations `module` sees: its own, those it imports, and the prelude. */
export function modulesSeenFrom(
  checker: Pick<CheckerContext, 'inputs'>,
  module: ModuleId,
): readonly ModuleId[] {
  const { inputs } = checker;
  const prelude = inputs.role('prelude');
  return [module, ...inputs.importedBy(module), ...(prelude === undefined ? [] : [prelude])];
}

export const everyFunction: Wanted = { kind: 'every' };

/** Whether `wanted` takes a function named `name`. */
export function wants(wanted: Wanted): (name: string) => boolean {
  return wanted.kind === 'every' ? () => true : (name) => name === wanted.name;
}
