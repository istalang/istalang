/**
 * The type a variable holds, read where its declaring module checks its name, so a feature reading
 * it from another module (a completion list, a place `&` starts) sees what that module's checker
 * gave the name.
 */

import type { VariableEntity } from '../../../compiler/binder/entities/variables.ts';
import type { Checker } from '../../../compiler/checker/check.ts';
import type { Type } from '../../../compiler/checker/types/type/index.ts';

/** The type `entity` holds; undefined for a variable outside every checked module. */
export function variableType(checker: Checker, entity: VariableEntity): Type | undefined {
  const module = checker.bindings.moduleOf(entity);
  return module === undefined
    ? undefined
    : checker.lookup.denotationsOf(module, entity.name)[0]?.type;
}
