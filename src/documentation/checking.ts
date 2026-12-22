/**
 * An example as the compiler checks it: composed into a module of its own beside the setup it stands
 * on, and what is reported there read back in the example's own text.
 *
 * - `statements` stand in the body of an `ista async fn`, where plain and durable code are both
 *   allowed, or, `statements live`, of a `live async fn`. A whole module stands as written.
 * - The setup, the declarations a page uses without showing, follows the example in the same module,
 *   so an example sees its imports as well as its names, and the example keeps its own positions.
 * - What a whole-module example declares or imports itself replaces the setup's: a page shows a
 *   struct once and goes on using it, and its setup holds it for the rest of the page. What clashes is
 *   the compiler's to say, so overloads stand side by side and an import loses only the name shown.
 *   Each clash is reported at the later of the two names, the setup's, which is then taken out.
 * - An example whose title names a `*.test.ista` file is a test module (§18), so a page can show one;
 *   its setup is then in one too, and what only a test may import stands in the example.
 * - An example's syntax is read on its own too, so one left unfinished is never completed by the
 *   setup's first lines.
 *
 * *Rejected: the setup as a module the example imports.* Its own imports wouldn't reach the example,
 * and a name both declare would be ambiguous (§13.1).
 */

import { binderDiagnostics } from '../compiler/binder/diagnostics.ts';
import { checkerDiagnostics } from '../compiler/checker/diagnostics/index.ts';
import { diagnoseModule } from '../compiler/compile.ts';
import { parseSource } from '../compiler/parser/parse.ts';
import { projectModuleId } from '../compiler/program/module-ids.ts';
import { buildProgram, type Program } from '../compiler/program/program.ts';
import { type DocumentSymbol, symbolsOf } from '../editor/language-service/outline/symbols.ts';
import { directiveText } from '../formatter/imports.ts';
import { compareDiagnostics, type Diagnostic } from '../foundation/diagnostics/diagnostic.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import { applyEdits, type Edit } from '../foundation/text/edits.ts';
import { LineMap } from '../foundation/text/line-map.ts';
import { createSourceText } from '../foundation/text/source-text.ts';
import type { Span } from '../foundation/text/span.ts';
import { stdEnvironment } from '../stdlib/stdlib-loader.ts';
import type { Example } from './examples.ts';

type Code = Pick<Example, 'form' | 'code' | 'title'>;
type Found = Diagnostic<Span, string>;

/** What the compiler reports of an example and of the setup beside it. */
interface Reported {
  /** What it reports in the example, at offsets of its code. */
  readonly inExample: readonly Found[];
  /** What it reports in the setup, with one-based lines of its text. */
  readonly inSetup: readonly { readonly line: number; readonly diagnostic: Found }[];
}

/** An example's code as the module it is checked as, which the setup follows. */
interface Composed {
  readonly text: string;
  /** The offset in the example's code that `offset` of `text` stands for. */
  readonly inCode: (offset: number) => number;
}

const moduleName = 'example';

/** The module an example is checked as; a message may name it. */
export const exampleModule = { id: projectModuleId(moduleName), path: `${moduleName}.ista` };

/** Whether an example's title names a test module (banner). */
const isTest = ({ title }: Code) => title?.endsWith('.test.ista') === true;

/** What the compiler reports of `example`, on `setup`. */
export function reportedOf(example: Code, setup: string): Reported {
  const { text, inCode } = composed(example);
  const reported = (whole: string) => diagnosed(whole, isTest(example));
  const kept = example.form === 'module' ? withoutClashes(text, setup, reported) : setup;
  const diagnostics = reported(text + kept);
  const alone = parsed(text).diagnostics.filter(
    (own) => !diagnostics.some((each) => compareDiagnostics(own, each) === 0),
  );
  const isExamples = ({ start }: Span) => start < text.length;
  const placed = ({ start, end }: Span): Span => ({ start: inCode(start), end: inCode(end) });
  const setupLines = new LineMap(kept);
  return {
    inExample: [...diagnostics.filter(({ span }) => isExamples(span)), ...alone]
      .sort(compareDiagnostics)
      .map((diagnostic) => ({
        ...diagnostic,
        span: placed(diagnostic.span),
        related: diagnostic.related
          .filter(({ module, span }) => module === exampleModule.id && isExamples(span))
          .map((related) => ({ ...related, span: placed(related.span) })),
      })),
    inSetup: diagnostics
      .filter(({ span }) => !isExamples(span))
      .map((diagnostic) => ({
        line: setupLines.positionAt(diagnostic.span.start - text.length).line + 1,
        diagnostic,
      })),
  };
}

const parsed = (text: string) => parseSource(createSourceText(exampleModule.path, text));

function diagnosed(text: string, isTestModule: boolean): readonly Found[] {
  const program = buildProgram(
    {
      roots: [
        { id: exampleModule.id, label: exampleModule.path, read: () => text, isTest: isTestModule },
      ],
      ...environment,
    },
    memo(bases, environment, () => buildProgram({ roots: [], ...environment })),
  );
  return diagnoseModule(program, exampleModule.id).diagnostics;
}

const environment = stdEnvironment();

/** A program of the std modules alone, whose trees every example's program reuses. */
const bases = new WeakMap<typeof environment, Program>();

const indent = '  ';

function composed({ form, code }: Code): Composed {
  if (form === 'module') {
    return { text: `${code}\n`, inCode: (offset) => Math.min(offset, code.length) };
  }
  const head = `${form === 'statements live' ? 'live' : 'ista'} async fn ${moduleName}():\n`;
  const text = `${head}${code.replace(/^/gmu, indent)}\n`;
  const composedLines = new LineMap(text);
  const codeLines = new LineMap(code);
  return {
    text,
    inCode: (offset) => {
      const { line, column } = composedLines.positionAt(offset);
      // What is said of the function as a whole, at its head, is said of the example's start.
      const written = codeLines.lineSpan(Math.max(line - 1, 0));
      const into = line === 0 ? 0 : Math.max(column - indent.length, 0);
      return Math.min(written.start + into, written.end);
    },
  };
}

/** What reports that one module brings in a name, or an overload of it, twice. */
const clashCodes: ReadonlySet<number> = new Set(
  [
    binderDiagnostics.duplicateDeclaration,
    binderDiagnostics.duplicateImport,
    binderDiagnostics.importClash,
    checkerDiagnostics.overloadClash,
  ].map(({ code }) => code),
);

/**
 * `setup` without what the module `text` declares or imports in its place, its lines kept. A clash of
 * the setup with itself stays, to be reported. `reported` is what the compiler says of a text here.
 */
function withoutClashes(
  text: string,
  setup: string,
  reported: (whole: string) => readonly Found[],
): string {
  const own = new Set(
    symbolsOf(parsed(text)).flatMap(({ kind, name, children }) =>
      kind === 'module' ? children.map((imported) => imported.name) : [name],
    ),
  );
  const clashes = reported(text + setup).filter(
    ({ code, span }) => clashCodes.has(code) && span.start >= text.length,
  );
  const isReplaced = ({ name, nameSpan }: DocumentSymbol) =>
    own.has(name) && clashes.some(({ span }) => span.start - text.length === nameSpan.start);
  const edits = symbolsOf(parsed(setup)).flatMap((item): readonly Edit[] => {
    const imported = item.kind === 'module' ? item.children : [];
    const replaced = imported.filter(isReplaced);
    if (imported.length > replaced.length && replaced.length > 0) {
      return [{ span: item.span, text: importWithout(setup, item, replaced) }];
    }
    return isReplaced(item) || replaced.length > 0
      ? [{ span: item.span, text: lineBreaksOf(textAt(setup, item.span)) }]
      : [];
  });
  // A destructuring constant is an item of several names, each a symbol: it goes once, whole.
  return applyEdits(setup, [...new Map(edits.map((edit) => [edit.span.start, edit])).values()]);
}

/** The import `item` of `setup` bringing in all it does but `dropped`. */
function importWithout(
  setup: string,
  item: DocumentSymbol,
  dropped: readonly DocumentSymbol[],
): string {
  const kept = item.children.filter((imported) => !dropped.includes(imported));
  const names = kept.map(({ span }) => textAt(setup, span));
  return `${directiveText('ImportDeclaration', item.name, names)}${lineBreaksOf(textAt(setup, item.span))}`;
}

const textAt = (text: string, { start, end }: Span): string => text.slice(start, end);

const lineBreaksOf = (text: string): string => text.replace(/[^\n]/gu, '');
