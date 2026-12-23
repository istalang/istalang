/**
 * Small programs for the service's own tests of what each feature makes of them, and edits of one
 * program made as an editor makes them, for a test probing many.
 */

import { stdProgramOf } from '../../compiler/binder/bind.test-kit.ts';
import { checkerDiagnostics } from '../../compiler/checker/diagnostics/index.ts';
import { checkProgram } from '../../compiler/checker/wiring/program/program-checking.ts';
import { editedProgramOf } from '../../compiler/compile.test-kit.ts';
import { parseText } from '../../compiler/parser/parse.test-kit.ts';
import type { ModuleId } from '../../compiler/program/module-ids.ts';
import { programModule } from '../../compiler/program/modules.ts';
import { idOf } from '../../compiler/program/program.test-kit.ts';
import type { Program } from '../../compiler/program/program.ts';
import { isTakingApart, patternHead } from '../../compiler/syntax/patterns/readings.ts';
import type { SyntaxNode, SyntaxTree } from '../../compiler/syntax/tree/index.ts';
import type { Identifier } from '../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../compiler/syntax/tree/positions.ts';
import { isError } from '../../foundation/diagnostics/diagnostic.ts';
import type { Span } from '../../foundation/text/span.ts';

/** `lines` joined as a module's text, parsed. */
export function treeOf(...lines: readonly string[]): SyntaxTree {
  return parseText(`${lines.join('\n')}\n`);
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

/** Whether a diagnostic warns of code its operands' types rule out (§11.3, §11.1). */
const rulesOut = ({ code }: { readonly code: number }) =>
  code === checkerDiagnostics.heldNoValue.code || code === checkerDiagnostics.decidedCondition.code;

/**
 * Whether a node of `main` lies inside an error its checker reports, or inside a pattern or
 * comparison its operands' types rule out: completion there offers what fits where the node is
 * written, which the program's own text needn't, so a property over a corpus leaves it aside.
 */
export function insideReportedError({
  program,
  module,
  tree,
}: MainProgram): (node: SyntaxNode) => boolean {
  const reported = checkProgram(program)
    .diagnosticsOf(module)
    .filter((each) => isError(each) || rulesOut(each));
  return (node) => {
    const { start, end } = spanIn(tree, node.span);
    return reported.some(({ span }) => span.start <= start && end <= span.end);
  };
}

/**
 * Whether a span of `tree` lies in a top-level item the parser reported an error in: what an editor
 * gives there follows the grammar, which a text it refused needn't, so a property over a corpus
 * leaves it aside, as `insideReportedError` does a checker's errors.
 */
export function insideMisparsedItem(tree: SyntaxTree): (span: Span) => boolean {
  // An item reaches to the next one's start, its body included, which its own span leaves out.
  const starts = tree.root.items.map((item) => spanIn(tree, item.span).start);
  const items = starts
    .map((start, index) => ({ start, end: starts[index + 1] ?? tree.source.text.length }))
    .filter((item) =>
      tree.diagnostics.some(({ span }) => item.start <= span.start && span.end <= item.end),
    );
  return ({ start, end }) => items.some((item) => item.start <= start && end <= item.end);
}

/**
 * The name a pattern's head writes bare with type arguments (`case Some<Int>(n)`), which select
 * among a union's instances of one enum where the name alone may match several (§11.3): a
 * pattern's start offers only names that select alone. Undefined for any other node.
 */
export function nameSelectedByTypes(node: SyntaxNode): Identifier | undefined {
  const head = node.kind === 'NamePattern' || isTakingApart(node) ? patternHead(node) : undefined;
  return head !== undefined && head.path.length === 1 && head.typeArguments.length > 0
    ? head.path[0]
    : undefined;
}
