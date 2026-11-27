/**
 * Namespace entities: what an imported module's name denotes.
 */

import { memo } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type {
  ImportDeclaration,
  ImportedNamespace,
} from '../../syntax/declarations/module-directives.ts';

/** `m` after `import * as m from 'path'`; the module is the one its import loaded. */
export interface NamespaceEntity {
  readonly kind: 'namespace';
  /** The module whose bindings made it (module/bind-module.ts). */
  readonly module: ModuleId;
  readonly imported: ImportedNamespace;
  readonly declaration: ImportDeclaration;
}

const namespaces = new WeakMap<ImportedNamespace, NamespaceEntity>();

/** The namespace `imported`, an item of `declaration`, binds in `module`. */
export function namespaceEntity(
  module: ModuleId,
  imported: ImportedNamespace,
  declaration: ImportDeclaration,
): NamespaceEntity {
  return memo(namespaces, imported, () => ({ kind: 'namespace', module, imported, declaration }));
}
