/** Imports and re-exports retain a binding’s contributors. A test can also name a private
 * declaration of a directly imported module, in the import list or through its namespace (§13.1). */
import { type ModuleId, mayImportPrivate, type Program } from '../../program/program.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { Bindings, BoundName } from '../bindings.ts';
import { asBinding, declaredName } from '../bindings.ts';
import { binderDiagnostics } from '../diagnostics.ts';
import type { ModuleBindings } from '../module/bind-module.ts';
import type { ModuleLinks } from './module-links.ts';

export interface LinkedModules
  extends Pick<Bindings, 'primitiveNamed' | 'exportsOf' | 'publicationsOf'> {
  readonly program: Program;
  readonly locals: ReadonlyMap<ModuleId, ModuleBindings>;
}

export function importedName(
  modules: LinkedModules,
  links: ModuleLinks,
  source: ModuleId,
  name: Identifier,
): BoundName | undefined {
  const privateEntity = modules.locals.get(source)?.privates.get(name.text);
  if (privateEntity !== undefined && mayImportPrivate(modules.program, links.module, source)) {
    return declaredName(privateEntity);
  }
  return exportedName(modules, links, source, name);
}

export function exportedName(
  modules: LinkedModules,
  links: ModuleLinks,
  source: ModuleId,
  name: Identifier,
): BoundName | undefined {
  const pub = modules.publicationsOf(source).get(name.text);
  if (pub !== undefined) {
    return asBinding(pub);
  }
  const label = modules.program.modules.get(source)?.tree.source.path ?? source;
  links.diagnostics.push(
    modules.locals.get(source)?.privates.has(name.text)
      ? binderDiagnostics.privateExport(name.span, label, name.text)
      : binderDiagnostics.missingExport(name.span, label, name.text),
  );
  return undefined;
}
