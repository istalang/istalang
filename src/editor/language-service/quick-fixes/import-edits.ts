/**
 * The imports an edit needs so a module can name the types it writes (§13.1): each type the
 * module's top level doesn't see by its name, imported by that name from the module declaring it.
 * A fix writing types the module may not see asks it.
 *
 * - A name is added to an import of that module the text already has, after its last item;
 *   else new imports follow the module's last one, or open the text where it has none.
 * - The path is the module's canonical one (`/std/time`, `/pkg/shapes`), which names it from
 *   anywhere: a relative path would have to be worked out from the importer's folder for nothing.
 * - A name the module's top level gives something else, or one its declaring module doesn't
 *   export under it, is unnameable: no import can make it name the type, which its caller says.
 */

import { boundTypeEntity } from '../../../compiler/binder/entities/types.ts';
import type { Checker } from '../../../compiler/checker/check.ts';
import type { NamedDeclaration } from '../../../compiler/checker/types/text/naming.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import type { ProgramModule } from '../../../compiler/program/program.ts';
import { nameDeclaredBy } from '../../../compiler/syntax/declarations/index.ts';
import type { ImportDeclaration } from '../../../compiler/syntax/declarations/module-directives.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { spelledDirective } from '../../../formatter/imports.ts';
import { importPathOf } from '../../../foundation/language/names/import-paths.ts';
import { type Edit, insertion } from '../../../foundation/text/edits.ts';

/**
 * What makes `module` name each of `named` by its name: the edits importing those its top level
 * doesn't name, and the names no import can make it name (the banner).
 */
export interface Imports {
  readonly edits: readonly Edit[];
  readonly unnameable: readonly string[];
}

/** The imports `module` needs to name each of `named` by its name (the banner). */
export function importsFor(
  checker: Checker,
  module: ModuleId,
  named: readonly NamedDeclaration[],
): Imports {
  const { wanted, unnameable } = namesWanted(checker, module, named);
  return { edits: importEdits(programModule(checker.program, module), wanted), unnameable };
}

/**
 * Of `named`, the names `module` must import, by the module exporting each, and those no import
 * can make it name.
 */
function namesWanted(
  { bindings }: Checker,
  module: ModuleId,
  named: readonly NamedDeclaration[],
): { readonly wanted: ReadonlyMap<ModuleId, ReadonlySet<string>>; readonly unnameable: string[] } {
  const wanted = new Map<ModuleId, Set<string>>();
  const unnameable: string[] = [];
  for (const type of new Set(named.map(boundTypeEntity))) {
    const name = nameDeclaredBy(type.declaration).text;
    const seen = bindings.topLevelNamed(module, name);
    const importable =
      seen === undefined &&
      bindings.exportsOf(type.module).get(name) === type &&
      importPathOf(type.module) !== undefined;
    if (importable) {
      wanted.set(type.module, (wanted.get(type.module) ?? new Set()).add(name));
    } else if (seen !== type) {
      unnameable.push(name);
    }
  }
  return { wanted, unnameable };
}

/** The edits importing `wanted` into the module `tree` (the banner). */
function importEdits(
  { tree, directiveTargets }: ProgramModule,
  wanted: ReadonlyMap<ModuleId, ReadonlySet<string>>,
): readonly Edit[] {
  const imports = tree.root.items.filter(
    (item): item is ImportDeclaration => item.kind === 'ImportDeclaration',
  );
  const added: string[] = [];
  const edits: Edit[] = [];
  for (const [from, names] of wanted) {
    const listed = [...names].join(', ');
    const existing = imports.findLast((each) => directiveTargets.get(each) === from)?.items.at(-1);
    if (existing === undefined) {
      added.push(spelledDirective('ImportDeclaration', `'${from}'`, listed).join(''));
    } else {
      edits.push(insertion(spanIn(tree, existing.span).end, `, ${listed}`));
    }
  }
  const last = imports.at(-1);
  if (added.length > 0) {
    const at = last === undefined ? 0 : spanIn(tree, last.span).end;
    const lines = added.join('\n');
    edits.push(insertion(at, last === undefined ? `${lines}\n` : `\n${lines}`));
  }
  return edits;
}
