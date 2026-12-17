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
 *   export under it, is left: no import can make it name the type.
 */

import type { TypeEntity } from '../../../compiler/binder/entities/types.ts';
import type { Checker } from '../../../compiler/checker/check.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import { nameDeclaredBy } from '../../../compiler/syntax/declarations/index.ts';
import type { ImportDeclaration } from '../../../compiler/syntax/declarations/module-directives.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { importPathOf } from '../../../foundation/language/names/import-paths.ts';
import type { Edit } from '../../../foundation/text/edits.ts';

/** The edits importing into `module` each of `types` its top level doesn't name (the banner). */
export function importEditsFor(
  checker: Checker,
  module: ModuleId,
  types: readonly TypeEntity[],
): readonly Edit[] {
  const { bindings, program } = checker;
  const { tree, directiveTargets } = programModule(program, module);
  const wanted = new Map<ModuleId, Set<string>>();
  for (const type of types) {
    const name = nameDeclaredBy(type.declaration).text;
    const named = bindings.topLevelNamed(module, name);
    const exported = bindings.exportsOf(type.module).get(name) === type;
    if (named === undefined && exported && importPathOf(type.module) !== undefined) {
      wanted.set(type.module, (wanted.get(type.module) ?? new Set()).add(name));
    }
  }
  const imports = tree.root.items.filter(
    (item): item is ImportDeclaration => item.kind === 'ImportDeclaration',
  );
  const added: string[] = [];
  const edits: Edit[] = [];
  for (const [from, names] of wanted) {
    const listed = [...names].join(', ');
    const existing = imports.findLast((each) => directiveTargets.get(each) === from)?.items.at(-1);
    if (existing === undefined) {
      added.push(`import ${listed} from '${from}'`);
    } else {
      const { end } = spanIn(tree, existing.span);
      edits.push({ span: { start: end, end }, text: `, ${listed}` });
    }
  }
  const last = imports.at(-1);
  if (added.length > 0) {
    const at = last === undefined ? 0 : spanIn(tree, last.span).end;
    const lines = added.join('\n');
    edits.push({
      span: { start: at, end: at },
      text: last === undefined ? `${lines}\n` : `\n${lines}`,
    });
  }
  return edits;
}
