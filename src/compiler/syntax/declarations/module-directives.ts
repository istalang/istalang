/**
 * Imports and re-exports share a path and selection syntax. Their directions give names different
 * scopes (§13.1).
 */
import { isPrivate } from '../../../foundation/language/names/naming.ts';
import type { StringLiteral } from '../expressions/literals/literals.ts';
import type { Annotatable } from '../items.ts';
import type { Identifier, Invalid, Missing, NodeOf } from '../tree/node.ts';

/**
 * `import a, * as m, b as c from 'path'`, or the same items in parentheses, a list that may span
 * lines (§13.1, §2.1). `import * as m from 'path'` is one with a single item.
 */
interface Directive<Kind extends 'ImportDeclaration' | 'ExportDeclaration'>
  extends NodeOf<Kind>,
    Annotatable {
  readonly items: readonly (ImportItem | Invalid)[];
  readonly isParenthesized: boolean;
  readonly path: StringLiteral | Missing;
}

export type ImportDeclaration = Directive<'ImportDeclaration'>;
type ExportDeclaration = Directive<'ExportDeclaration'>;
export type ModuleDirective = ImportDeclaration | ExportDeclaration;

export function isModuleDirective(node: NodeOf<string>): node is ModuleDirective {
  return node.kind === 'ImportDeclaration' || node.kind === 'ExportDeclaration';
}

/** What one item of an import binds: an export, the module as a namespace, or every export. */
export type ImportItem = ImportedName | ImportedNamespace | ImportedAll;

/** `a` or `a as b` in an import: the export `name` names, bound as `alias` where renamed. */
export interface ImportedName extends NodeOf<'ImportedName'> {
  readonly name: Identifier;
  readonly alias: Identifier | undefined;
}

/** `* as m` in an import: the module bound under a namespace, used as `m.name`. */
export interface ImportedNamespace extends NodeOf<'ImportedNamespace'> {
  readonly alias: Identifier;
}

/** `*` in an import: every export of the module bound under its own name. */
export type ImportedAll = NodeOf<'ImportedAll'>;

/** The name an imported name binds in its module: its alias, or the export's own. */
export function boundName({ name, alias }: ImportedName): Identifier {
  return alias ?? name;
}

/**
 * Whether a bare `*` from `name`'s path binds it too, so listing it beside one adds nothing: a
 * public export under its own name (§13.1).
 */
export function isBoundByAll(name: ImportedName): boolean {
  return boundName(name).text === name.name.text && !isPrivate(name.name.text);
}

/** The names an import lists, its namespaces, `*` and what recovery skipped aside. */
export function importedNames(declaration: ModuleDirective): readonly ImportedName[] {
  return declaration.items.filter((item) => item.kind === 'ImportedName');
}

/** The public spelling a re-export gives a name offered by its source module. */
export function reexportedAs(item: ImportItem, name: string): string | undefined {
  if (item.kind === 'ImportedAll') {
    return name;
  }
  if (item.kind !== 'ImportedName' || item.name.text !== name) {
    return undefined;
  }
  const exported = boundName(item).text;
  return isPrivate(exported) ? undefined : exported;
}
