/** Renaming a function participating in @AliasFor, or one of its parameters, requires updating two declarations. */

import { programModule } from '../../../compiler/program/modules.ts';
import type { Program } from '../../../compiler/program/program.ts';
import { parentOf } from '../../../compiler/syntax/tree/traversal.ts';
import type { DeclaredAt } from './declarations.ts';
import { participatesInAlias } from './references.ts';

export function aliasRenameRefusal(
  program: Program,
  { at, declared }: DeclaredAt,
): string | undefined {
  const { tree } = programModule(program, at.module);
  const parent = parentOf(tree, at.name);
  if (parent?.kind === 'ImportedName' && parent.alias === at.name) {
    return undefined;
  }
  const owner = parent?.kind === 'Parameter' ? parentOf(tree, parent) : undefined;
  const fn = declared.kind === 'function' ? declared.declaration : owner;
  if (fn?.kind !== 'FunctionDeclaration') {
    return undefined;
  }
  return participatesInAlias(program, fn)
    ? 'This function or argument label participates in @AliasFor. Rename its declarations and uses explicitly.'
    : undefined;
}
