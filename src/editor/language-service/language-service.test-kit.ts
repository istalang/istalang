/**
 * Small programs for the service's own tests of what each feature makes of them, and edits of one
 * program made as an editor makes them, for a test probing many.
 */

import { stdProgramOf } from '../../compiler/binder/bind.test-kit.ts';
import { editedProgramOf } from '../../compiler/compile.test-kit.ts';
import { parse, scan } from '../../compiler/parser/parse.ts';
import type { ModuleId } from '../../compiler/program/module-ids.ts';
import { programModule } from '../../compiler/program/modules.ts';
import { idOf } from '../../compiler/program/program.test-kit.ts';
import type { Program } from '../../compiler/program/program.ts';
import type { SyntaxTree } from '../../compiler/syntax/tree/index.ts';
import { createSourceText } from '../../foundation/text/source-text.ts';

/** `lines` joined as a module's text, parsed. */
export function treeOf(...lines: readonly string[]): SyntaxTree {
  const source = createSourceText('main.ista', `${lines.join('\n')}\n`);
  return parse(source, scan(source));
}

/** Where a test's cursor stands in its text; the mark is taken out. */
const cursor = '‸';

/** A program whose root is `main.ista`, beside the std modules: that module, and its tree. */
export interface MainProgram {
  readonly program: Program;
  readonly module: ModuleId;
  readonly tree: SyntaxTree;
}

/** `text` as `main.ista` beside the std modules. */
export function mainProgram(text: string): MainProgram {
  const program = stdProgramOf({ main: text });
  const module = idOf('main');
  return { program, module, tree: programModule(program, module).tree };
}

/**
 * `text`, an edit of `original`, as `main.ista` beside the std modules, made as an editor makes it
 * after `original` (compile.test-kit.ts `editedProgramOf`).
 */
export function editedMainProgram(text: string, original: string): MainProgram {
  const program = editedProgramOf({ main: text }, { main: original });
  const module = idOf('main');
  return { program, module, tree: programModule(program, module).tree };
}

/** `lines` as `main.ista` beside the std modules, and the offset the cursor mark stood at. */
export function programAt(...lines: readonly string[]): MainProgram & { readonly offset: number } {
  const marked = `${lines.join('\n')}\n`;
  const offset = marked.indexOf(cursor);
  if (offset === -1) {
    throw new Error(`No cursor mark (${cursor}) in the text.`);
  }
  return { ...mainProgram(marked.replace(cursor, '')), offset };
}
