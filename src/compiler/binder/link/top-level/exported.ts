/** Imports and re-exports retain a binding’s contributors. A test can also name a private
 * declaration of a directly imported module, in the import list or through its namespace (§13.1). */

import type { ModuleId } from '../../../program/module-ids.ts';
import { mayImportPrivate } from '../../../program/modules.ts';
import type { Program } from '../../../program/program.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Bindings, BoundName } from '../../bindings.ts';
import { asBinding, declaredName } from '../../bindings.ts';
import { binderDiagnostics } from '../../diagnostics.ts';
import type { ModuleBindings } from '../../module/module-bindings.ts';
import type { ModuleLinks } from '../module-links.ts';

export interface LinkedModules
  extends Pick<Bindings, 'primitiveNamed' | 'exportsOf' | 'publicationsOf'> {
  readonly program: Program;
  readonly locals: ReadonlyMap<ModuleId, ModuleBindings>;
}

/** The same member selection for a source identifier (which reports a miss) or a read-only tool query. */
export function nameFrom(
  modules: LinkedModules,
  source: ModuleId,
  name: { readonly text: string; readonly missing?: (isPrivate: boolean) => void },
  reader?: ModuleId,
): BoundName | undefined {
  const hidden = modules.locals.get(source)?.privates.get(name.text);
  if (
    hidden !== undefined &&
    reader !== undefined &&
    mayImportPrivate(modules.program, reader, source)
  ) {
    return declaredName(hidden);
  }
  const published = modules.publicationsOf(source).get(name.text);
  if (published === undefined) {
    name.missing?.(hidden !== undefined);
  }
  return asBinding(published);
}

export function importedName(
  modules: LinkedModules,
  links: ModuleLinks,
  source: ModuleId,
  name: Identifier,
): BoundName | undefined {
  return nameFrom(modules, source, written(modules, links, source, name), links.module);
}

export function exportedName(
  modules: LinkedModules,
  links: ModuleLinks,
  source: ModuleId,
  name: Identifier,
): BoundName | undefined {
  return nameFrom(modules, source, written(modules, links, source, name));
}

function written(modules: LinkedModules, links: ModuleLinks, source: ModuleId, name: Identifier) {
  return {
    text: name.text,
    missing: (isPrivate: boolean) => {
      const label = modules.program.modules.get(source)?.tree.source.path ?? source;
      const rule = isPrivate ? binderDiagnostics.privateExport : binderDiagnostics.missingExport;
      links.diagnostics.push(rule(name.span, label, name.text));
    },
  };
}
