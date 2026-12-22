/**
 * An example as the compiler checks it: composed into a module of its own beside the setup it stands
 * on, and what is reported there read back in the example's own text.
 *
 * - `statements` stand in the body of an `ista async fn`, where plain and durable code are both
 *   allowed, or, `statements live`, of a `live async fn`. A whole module stands as written.
 * - One whose title is a test module's file is checked as one, which alone may import `testing` (§18).
 * - What an example stands on, its ground, follows it in the same module, so an example sees its
 *   imports as well as its names, and the example keeps its own positions. The ground is what the page's
 *   earlier whole-module examples declare, the latest first, then the setup, the declarations the page
 *   uses without showing: a page shows a struct once and goes on using it.
 * - What a whole-module example declares or imports itself replaces the ground's. What clashes is
 *   the compiler's to say, so overloads stand side by side and an import loses only the name shown.
 *   Each clash is reported at the later of the two names, the ground's, which is then taken out.
 * - What is reported in an earlier example is passed over: it was checked where it stands, and a later
 *   one may have replaced what it uses.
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
import { isTestModulePath } from '../foundation/language/well-known/testing.ts';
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
  /** What the page's later examples stand on, once this one is found to check. */
  readonly groundAfter: Ground;
}

/** What an example stands on (banner). */
export interface Ground {
  readonly text: string;
  /** The zero-based line of `text` its setup starts on, below what earlier examples declare. */
  readonly setupLine: number;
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

/** What the compiler reports of `example`, on `ground`. */
export function reportedOf(example: Code, ground: Ground): Reported {
  const { text, inCode } = composed(example);
  const isTest = isTestModulePath(example.title ?? '');
  const kept = example.form === 'module' ? withoutClashes(text, ground.text, isTest) : ground.text;
  const diagnostics = diagnosed(text + kept, isTest);
  const alone = parsed(text).diagnostics.filter(
    (own) => !diagnostics.some((each) => compareDiagnostics(own, each) === 0),
  );
  const isExamples = ({ start }: Span) => start < text.length;
  const placed = ({ start, end }: Span): Span => ({ start: inCode(start), end: inCode(end) });
  const keptLines = new LineMap(kept);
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
        line: keptLines.positionAt(diagnostic.span.start - text.length).line - ground.setupLine + 1,
        diagnostic,
      }))
      .filter(({ line }) => line > 0),
    groundAfter:
      example.form === 'module' && !isTest
        ? { text: text + kept, setupLine: ground.setupLine + text.split('\n').length - 1 }
        : ground,
  };
}

const parsed = (text: string) => parseSource(createSourceText(exampleModule.path, text));

function diagnosed(text: string, isTest: boolean): readonly Found[] {
  const program = buildProgram(
    {
      roots: [{ id: exampleModule.id, label: exampleModule.path, isTest, read: () => text }],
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
 * `ground` without what the module `text` declares or imports in its place, its lines kept. A clash of
 * the ground with itself stays, to be reported.
 */
function withoutClashes(text: string, ground: string, isTest: boolean): string {
  const own = new Set(broughtIn(text));
  if (!broughtIn(ground).some((name) => own.has(name))) {
    return ground;
  }
  const clashes = diagnosed(text + ground, isTest).filter(
    ({ code, span }) => clashCodes.has(code) && span.start >= text.length,
  );
  const isReplaced = ({ name, nameSpan }: DocumentSymbol) =>
    own.has(name) && clashes.some(({ span }) => span.start - text.length === nameSpan.start);
  const edits = symbolsOf(parsed(ground)).flatMap((item): readonly Edit[] => {
    const imported = item.kind === 'module' ? item.children : [];
    const replaced = imported.filter(isReplaced);
    if (imported.length > replaced.length && replaced.length > 0) {
      return [{ span: item.span, text: importWithout(ground, item, replaced) }];
    }
    return isReplaced(item) || replaced.length > 0
      ? [{ span: item.span, text: lineBreaksOf(textAt(ground, item.span)) }]
      : [];
  });
  // A destructuring constant is an item of several names, each a symbol: it goes once, whole.
  return applyEdits(ground, [...new Map(edits.map((edit) => [edit.span.start, edit])).values()]);
}

/** The names the module `text` declares or imports. */
const broughtIn = (text: string): readonly string[] =>
  symbolsOf(parsed(text)).flatMap(({ kind, name, children }) =>
    kind === 'module' ? children.map((imported) => imported.name) : [name],
  );

/** The import `item` of `ground` bringing in all it does but `dropped`. */
function importWithout(
  ground: string,
  item: DocumentSymbol,
  dropped: readonly DocumentSymbol[],
): string {
  const kept = item.children.filter((imported) => !dropped.includes(imported));
  const names = kept.map(({ span }) => textAt(ground, span));
  return `${directiveText('ImportDeclaration', item.name, names)}${lineBreaksOf(textAt(ground, item.span))}`;
}

const textAt = (text: string, { start, end }: Span): string => text.slice(start, end);

const lineBreaksOf = (text: string): string => text.replace(/[^\n]/gu, '');
