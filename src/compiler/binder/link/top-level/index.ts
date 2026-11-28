/** Re-exports have settled before imports resolve. Every module's imports settle before its free names (§13.1). */

import type { Entity } from '../../entities/index.ts';
import { namedFunctions } from '../../function-names.ts';
import type { ModuleBindings } from '../../module/module-bindings.ts';
import type { ModuleLinks } from '../module-links.ts';
import { localBinding } from '../module-links.ts';
import { checkReExports } from './export-directives.ts';
import { importedName, type LinkedModules } from './exported.ts';
import { checkInternalImports, checkTestImports, meetPrelude } from './rules.ts';
import { linkStarImports, outerBinding } from './star-imports.ts';

export function linkTopLevel(
  modules: LinkedModules,
  local: ModuleBindings,
  prelude: ReadonlyMap<string, Entity> | undefined,
): ModuleLinks {
  const id = local.module;
  const imports = modules.program.modules.get(id)?.directiveTargets;
  const starred = linkStarImports(local, {
    loadedBy: (declaration) => imports?.get(declaration),
    exportsOf: modules.exportsOf,
  });
  const links: ModuleLinks = {
    module: id,
    local,
    resolved: new Map(),
    imports: new Map(),
    starred,
    refused: new Set(),
    diagnostics: [],
  };
  for (const placeholder of local.imports) {
    const module = imports?.get(placeholder.declaration);
    const entity =
      module === undefined
        ? undefined
        : importedName(modules, links, module, placeholder.imported.name);
    if (entity !== undefined) {
      links.imports.set(placeholder, entity);
    }
  }
  checkReExports(modules, links);
  meetPrelude(links, prelude, modules.primitiveNamed);
  checkInternalImports(modules.program, id, links);
  checkTestImports(modules.program, id, links);
  return links;
}

/** Re-exporting adds no local binding. At a lexical use, join the declarations under the
 * written name with those published by the implicit prelude. */
export function scopeFunctions(
  modules: LinkedModules,
  links: ModuleLinks,
  name: string,
  functions: Entity | undefined,
) {
  if (functions?.kind !== 'functions') {
    return [];
  }
  const own =
    localBinding(links, links.local.topLevel.get(name)?.entity) ??
    outerBinding(modules, links, name, functions);
  const { prelude } = modules.program.roles;
  const joined =
    prelude !== undefined && prelude !== links.module
      ? modules.publicationsOf(prelude).get(name)
      : undefined;
  return namedFunctions(
    name,
    joined?.entity?.kind === 'functions' && joined.entity !== functions
      ? [...own.bindings, ...joined.bindings]
      : own.bindings,
  );
}
