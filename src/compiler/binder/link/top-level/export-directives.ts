/** Name both sides of each written export for tooling. Conflicts belong to the settled
 * publication, including conflicts that travel around a cycle without a usable export. */

import { isPrivate } from '../../../../foundation/language/names/naming.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { ImportedName } from '../../../syntax/declarations/module-directives.ts';
import { aliasName, introductionsOf } from '../../bindings.ts';
import { binderDiagnostics } from '../../diagnostics.ts';
import type { ModuleLinks } from '../module-links.ts';
import { exportedName, type LinkedModules } from './exported.ts';

export function checkReExports(modules: LinkedModules, links: ModuleLinks): void {
  reportConflicts(modules, links);
  for (const [directive, source] of modules.program.modules.get(links.module)?.directiveTargets ??
    []) {
    if (directive.kind === 'ExportDeclaration') {
      for (const item of directive.items) {
        if (item.kind === 'ImportedName') {
          bindExportName(modules, links, source, item);
        } else if (item.kind === 'ImportedNamespace') {
          links.diagnostics.push(binderDiagnostics.reexportNamespace(item.span));
        }
      }
    }
  }
}

function bindExportName(
  modules: LinkedModules,
  links: ModuleLinks,
  source: ModuleId,
  item: ImportedName,
): void {
  const bound = exportedName(modules, links, source, item.name);
  if (bound !== undefined) {
    links.resolved.set(item.name, bound);
  }
  if (item.alias !== undefined) {
    if (isPrivate(item.alias.text)) {
      links.diagnostics.push(
        binderDiagnostics.privateExport(item.alias.span, links.module, item.alias.text),
      );
    } else if (bound !== undefined) {
      links.resolved.set(item.alias, aliasName(bound, { module: links.module, name: item.alias }));
    }
  }
}

function reportConflicts(modules: LinkedModules, links: ModuleLinks): void {
  for (const [name, pub] of modules.publicationsOf(links.module)) {
    if (pub.entity === undefined) {
      for (const { site, added, earlier } of introductionsOf(pub)) {
        if ([...added, ...earlier].some((entity) => entity.kind !== 'functions')) {
          links.diagnostics.push(binderDiagnostics.conflictingExports(site.span, name));
          break;
        }
      }
    }
  }
}
