/**
 * What linking found for one module (index.ts): its free names and the later parts of its qualified
 * names resolved, its imports' targets and what its `*` imports bind, the names it refused, and what it reported. The linker's
 * parts share it, so none keeps a second record of what a name of a module denotes.
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { BoundName } from '../bindings.ts';
import { aliasName, declaredName } from '../bindings.ts';
import type { Entity } from '../entities/index.ts';
import type { ModuleBindings } from '../module/module-bindings.ts';
import type { ImportPlaceholder, LocalEntity } from '../module/scope.ts';

export interface ModuleLinks {
  /** The module linked. */
  readonly module: ModuleId;
  readonly local: ModuleBindings;
  /** Free names and the later parts of qualified names. */
  readonly resolved: Map<Identifier, BoundName>;
  readonly imports: Map<ImportPlaceholder, BoundName>;
  /** Per name, the distinct entities its `*` imports bind (top-level/star-imports.ts). */
  readonly starred: ReadonlyMap<string, readonly Entity[]>;
  /** Names that linking found denote nothing, though their tree resolved them or left them free. */
  readonly refused: Set<Identifier>;
  readonly diagnostics: Diagnostic<AnchoredSpan>[];
}

/** What a module-local entity denotes once linked: an import's target, or the entity itself. */
export function resolvedImport(
  links: ModuleLinks,
  entity: LocalEntity | undefined,
): Entity | undefined {
  return entity?.kind === 'import' ? links.imports.get(entity)?.entity : entity;
}

/** The export token before `as` reads the source binding; the alias and its uses read the local spelling. */
export function localBinding(
  links: ModuleLinks,
  local: LocalEntity | undefined,
  name?: Identifier,
): BoundName | undefined {
  if (local === undefined) {
    return undefined;
  }
  if (local.kind !== 'import') {
    return declaredName(local);
  }
  const bound = links.imports.get(local);
  const { imported } = local;
  return bound !== undefined && imported.name !== name && imported.alias !== undefined
    ? aliasName(bound, { module: links.module, name: imported.alias })
    : bound;
}
