/**
 * Programs of in-memory modules beside the std modules, with their names found as written, so a
 * navigation test says where it asks, and what it expects, by the text it reads. Navigating reads
 * every module, so each program's checker takes over the std modules' results, checked once.
 */

import { stdProgramOf } from '../../../compiler/binder/bind.test-kit.ts';
import { entityInBody } from '../../../compiler/checker/surface/body/chosen-names.ts';
import { checkProgram } from '../../../compiler/checker/wiring/program/program-checking.ts';

import { type ModuleId, projectPathOf, stdNameOf } from '../../../compiler/program/module-ids.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import { idOf } from '../../../compiler/program/program.test-kit.ts';
import type { Program } from '../../../compiler/program/program.ts';
import type { Identifier } from '../../../compiler/syntax/tree/node.ts';
import { nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import { type NamePlace, spanOfUse } from './declarations.ts';
import { type NameEdit, renameEdits } from './rename.ts';

/**
 * A program of `files`, keyed by import path, and its names, the `nth` written as `text` in `key`.
 */
export function navigable(files: Readonly<Record<string, string>>) {
  const program = stdProgramOf(files);
  const named = (key: string, text: string, nth = 0): NamePlace => {
    const module = idOf(key);
    const { tree } = programModule(program, module);
    const found = nodesUnder(tree, tree.root).filter(
      (node): node is Identifier => node.kind === 'Identifier' && node.text === text,
    )[nth];
    if (found === undefined) {
      throw new Error(`No name '${text}' number ${nth} in ${key}.`);
    }
    return { module, name: found };
  };
  return { program, named };
}

/** Where `use` of `program` stands, as `key:offset` with `key` the module's import path. */
export function placeOf(program: Program, use: NamePlace): string {
  return `${keyOf(use.module)}:${spanOfUse(program, use).start}`;
}

/** Each module's text with `edits` made, by the module's import path. */
export function edited(
  program: Program,
  edits: readonly NameEdit[],
): Readonly<Record<string, string>> {
  const modules = new Set(edits.map(({ module }) => module));
  return Object.fromEntries(
    [...modules].map((module) => {
      const { text } = programModule(program, module).tree.source;
      const spelled = edits
        .filter((edit) => edit.module === module)
        .toSorted((first, second) => second.span.start - first.span.start)
        .reduce(
          (written, { span, text: replacement }) =>
            written.slice(0, span.start) + replacement + written.slice(span.end),
          text,
        );
      return [keyOf(module), spelled];
    }),
  );
}

function keyOf(module: ModuleId): string {
  return projectPathOf(module) ?? stdNameOf(module) ?? module;
}

/** The texts renaming `use` to `newName` makes, or why it is refused. */
export function renamed(program: Program, use: NamePlace, newName: string) {
  const renaming = renameEdits(program, use.module, spanOfUse(program, use).start, newName);
  return renaming?.kind === 'renamed' ? edited(program, renaming.edits) : renaming;
}

/**
 * Whether `use` reaches what `declaring` declares through a renaming import's or re-export's
 * alias, as the binder bound it: such a use is the alias's, not the export's (§13.1). Only the
 * route to `declaring`'s own entity counts, since one name may join several routes. Read of the
 * binder and checker, never of navigation, so the references a property expects aren't
 * navigation's own answer.
 */
export function isAliasUse(program: Program, declaring: NamePlace, use: NamePlace): boolean {
  if (declaring.name.kind !== 'Identifier' || use.name.kind !== 'Identifier') {
    return false;
  }
  const checker = checkProgram(program);
  const { module, name } = declaring;
  const declared = entityInBody(
    { checker, module, body: checker.lookup.bodyHolding(module, name) },
    name,
  );
  return checker.bindings
    .originsOf(use.module, use.name)
    .some(({ entity, spelling }) => entity === declared && spelling !== 'declaration');
}
