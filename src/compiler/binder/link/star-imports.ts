/**
 * `import * from 'path'` (§13.1): every export of the module the path loaded, bound under its own
 * name, as if the import listed each. Its names are known only once the program is, so linking
 * binds them, and a free name finds them before the prelude's (index.ts).
 *
 * A name is ambiguous only where it is used, never where it is imported: a use finding two
 * different things, through two `*` imports, a `*` and the module's own declaration or import, or
 * a `*` and the prelude, is reported there (index.ts). An unused one costs nothing, so a module
 * adding an export breaks no importer that doesn't use it. Two ways to one entity are one, and a
 * function a `*` brings joins the prelude's overloads of its name, as one imported by name does
 * (top-level-rules.ts). A bare testing pattern also consults these candidates: hiding a module
 * constant must remain an error if another star export makes its spelling ambiguous (§11.3).
 *
 * Only exports are brought, never a private name, even into a test module, which names a private
 * declaration only by importing it by name (§18).
 */

import type { ModuleId } from '../../program/program.ts';
import type { ImportDeclaration } from '../../syntax/declarations/module-directives.ts';
import type { BoundName } from '../bindings.ts';
import { declaredName } from '../bindings.ts';
import { binderDiagnostics } from '../diagnostics.ts';
import type { Entity } from '../entities.ts';
import type { ModuleBindings } from '../module/bind-module.ts';
import type { LinkedModules } from './exported.ts';
import { type ModuleLinks, resolvedImport } from './module-links.ts';
import { reusesPrelude } from './top-level-rules.ts';

/** What one module's `*` imports read: the module an import loaded, and that module's exports. */
export interface StarImportSources {
  readonly loadedBy: (declaration: ImportDeclaration) => ModuleId | undefined;
  readonly exportsOf: (module: ModuleId) => ReadonlyMap<string, Entity> | undefined;
}

/** Per name, the distinct entities the `*` imports of the module `local` bound bind. */
export function linkStarImports(
  local: ModuleBindings,
  sources: StarImportSources,
): ReadonlyMap<string, readonly Entity[]> {
  const starred = new Map<string, Entity[]>();
  for (const { declaration } of local.starImports) {
    const module = sources.loadedBy(declaration);
    const exports = module === undefined ? undefined : sources.exportsOf(module);
    for (const [text, entity] of exports ?? []) {
      const known = starred.get(text);
      if (known === undefined) {
        starred.set(text, [entity]);
      } else if (!known.includes(entity)) {
        known.push(entity);
      }
    }
  }
  return starred;
}

/**
 * Per name, what a module sees past its own top level: the distinct entities its `*` imports bind,
 * with the prelude's beside them unless each joins it, else the prelude's alone. One entity is
 * what the name denotes; several make a use of it ambiguous (banner).
 */
export function beyondTopLevel(
  starred: ReadonlyMap<string, readonly Entity[]>,
  prelude: ReadonlyMap<string, Entity> | undefined,
): ReadonlyMap<string, readonly Entity[]> {
  const beyond = new Map<string, readonly Entity[]>(
    [...(prelude ?? [])].map(([text, entity]) => [text, [entity]]),
  );
  for (const [text, entities] of starred) {
    const preludeEntity = prelude?.get(text);
    const reuses = entities.some((entity) => reusesPrelude(text, entity, prelude));
    beyond.set(
      text,
      preludeEntity !== undefined && reuses ? including(entities, preludeEntity) : entities,
    );
  }
  return beyond;
}

/** The names of `beyond` that denote one entity, each with it. */
export function unambiguous(
  beyond: ReadonlyMap<string, readonly Entity[]>,
): ReadonlyMap<string, Entity> {
  return new Map(
    [...beyond].flatMap(([text, [only, ...rest]]) =>
      only === undefined || rest.length > 0 ? [] : [[text, only] as const],
    ),
  );
}

/**
 * Reports, and refuses, each use in `links`'s module of a name its own top level declares or
 * imports that a `*` import gives something else too.
 */
export function refuseAmbiguousUses(links: ModuleLinks): void {
  for (const use of links.local.topLevelUses) {
    const own = resolvedImport(links, links.local.entities.get(use));
    const stars = links.starred.get(use.text);
    if (own !== undefined && stars !== undefined && including(stars, own).length > 1) {
      links.diagnostics.push(binderDiagnostics.ambiguousName(use.span, use.text));
      links.refused.add(use);
    }
  }
}

/** A testing binder must not hide a unique or ambiguously visible module constant (§11.3). */
export function checkPatternConstants(
  links: ModuleLinks,
  beyond: (name: string) => readonly Entity[] | undefined,
): void {
  for (const name of links.local.patternBindings) {
    const candidates = patternCandidates(links, name.text, beyond);
    if (candidates.some((entity) => entity.kind === 'variable')) {
      links.diagnostics.push(
        candidates.length > 1
          ? binderDiagnostics.ambiguousName(name.span, name.text, 'pattern')
          : binderDiagnostics.patternHidesConstant(name.span, name.text),
      );
      links.refused.add(name);
    }
  }
}

/** Ordinary reads of a local declaration or named import also check competing star exports. */
function patternCandidates(
  links: ModuleLinks,
  text: string,
  beyond: (name: string) => readonly Entity[] | undefined,
): readonly Entity[] {
  const local = links.local.topLevel.get(text)?.entity;
  if (local === undefined) {
    return beyond(text) ?? [];
  }
  const own = resolvedImport(links, local);
  return own === undefined ? [] : including(links.starred.get(text) ?? [], own);
}

/** Paths to one declaration count once, regardless of how it came into scope. */
function including(entities: readonly Entity[], entity: Entity): readonly Entity[] {
  return entities.includes(entity) ? entities : [...entities, entity];
}

/** Recover the contributing bindings behind the unique entity selected outside the local scope. */
export function outerBinding(
  modules: LinkedModules,
  links: ModuleLinks,
  text: string,
  entity: Entity,
): BoundName {
  const targets = modules.program.modules.get(links.module)?.directiveTargets;
  const sources = links.local.starImports.flatMap(
    ({ declaration }) => targets?.get(declaration) ?? [],
  );
  const { prelude } = modules.program.roles;
  if (prelude !== undefined && prelude !== links.module) {
    sources.push(prelude);
  }
  const bindings = sources.flatMap((module) => {
    const pub = modules.publicationsOf(module).get(text);
    return pub?.entity === entity ? pub.bindings : [];
  });
  return bindings.length === 0 ? declaredName(entity) : { entity, bindings };
}
