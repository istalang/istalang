/**
 * What a module's top level must keep against the rest of the program, checked once its imports
 * are linked (§10.2, §13.1, §18): its names don't reuse the prelude's, but for functions, which join
 * its overloads; a module internal to a package is imported by that package's modules alone; and
 * only a test module imports `testing`, or another test module, so production
 * code can never install a mock.
 */

import { isPrimitiveName, primitiveNames } from '../../../../foundation/language/primitives.ts';
import { type ModuleId, packageOfModule } from '../../../program/module-ids.ts';
import { inOnePackage, isInternalModule, isTestModule } from '../../../program/modules.ts';
import type { Program } from '../../../program/program.ts';
import type { Bindings } from '../../bindings.ts';
import { binderDiagnostics } from '../../diagnostics.ts';
import type { Entity } from '../../entities/index.ts';

import { type ModuleLinks, resolvedImport } from '../module-links.ts';

// Programs built without a standard environment still have the language's intrinsic types.
export const intrinsicNames: ReadonlyMap<string, Entity> = new Map(
  primitiveNames.map((name) => [name, { kind: 'primitive', name }]),
);

/**
 * Reports each top-level name of `links`'s module that reuses one of `prelude`'s, as the module
 * sees it (`reusesPrelude`). An import that failed to resolve was reported already.
 */
export function meetPrelude(
  links: ModuleLinks,
  prelude: ReadonlyMap<string, Entity> | undefined,
  primitiveNamed: Bindings['primitiveNamed'],
): void {
  for (const [text, { name, entity }] of links.local.topLevel) {
    if (entity.kind === 'type' && isPrimitiveName(text)) {
      if (primitiveNamed(text) !== entity) {
        links.diagnostics.push(binderDiagnostics.builtInTypeName(name.span, text));
      }
    } else {
      const linked = resolvedImport(links, entity);
      const original = entity.kind === 'import' ? entity.imported.name.text : text;
      if (linked !== undefined && reusesPrelude(text, linked, prelude, original)) {
        links.diagnostics.push(binderDiagnostics.preludeClash(name.span, text));
      }
    }
  }
}

/**
 * Whether binding `entity` as `text` at a module's top level reuses one of `prelude`'s names,
 * unless both are functions of that name. An overload set joins the prelude's by its own name
 * (../index.ts `functionsNamed`), so a function an import renames to a prelude name joins nothing
 * and clashes.
 */
export function reusesPrelude(
  text: string,
  entity: Entity,
  prelude: ReadonlyMap<string, Entity> | undefined,
  original = text,
): boolean {
  const shared = prelude?.get(text);
  if (shared === undefined) {
    return false;
  }
  if (original !== text) {
    return true;
  }
  return shared !== entity && !(entity.kind === 'functions' && shared.kind === 'functions');
}

/**
 * Reports each import or re-export by `id` of a module internal to another package (proposal 18):
 * the path is what is refused, so a name a module of that package re-exports stays public.
 */
export function checkInternalImports(program: Program, id: ModuleId, links: ModuleLinks): void {
  const module = program.modules.get(id);
  for (const [declaration, imported] of module?.directiveTargets ?? []) {
    if (isInternalModule(imported) && !inOnePackage(id, imported)) {
      links.diagnostics.push(
        binderDiagnostics.internalImport(
          declaration.path.span,
          imported,
          packageOfModule(imported),
        ),
      );
    }
  }
}

/** Reports each import of `testing` or of a test module by `id`, unless `id` is a test module. */
export function checkTestImports(program: Program, id: ModuleId, links: ModuleLinks): void {
  const module = program.modules.get(id);
  if (module === undefined || isTestModule(program, id)) {
    return;
  }
  for (const [declaration, imported] of module.directiveTargets) {
    if (imported === program.roles.testing || isTestModule(program, imported)) {
      links.diagnostics.push(binderDiagnostics.testImport(declaration.path.span, imported));
    }
  }
}
