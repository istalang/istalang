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
 * - The ground must check too. A later example that declares a name otherwise can break an earlier one
 *   that uses it; its types would then be unknown, and silence what is wrong in the examples after it.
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
import { buildProgram } from '../compiler/program/program.ts';
import { spanIn } from '../compiler/syntax/tree/positions.ts';
import type { SideProgramRunner } from '../definition/run/side-programs.ts';
import { type DocumentSymbol, symbolsOf } from '../editor/language-service/outline/symbols.ts';
import { directiveText } from '../formatter/imports.ts';
import { compareDiagnostics, type Diagnostic } from '../foundation/diagnostics/diagnostic.ts';
import { isTestModulePath } from '../foundation/language/well-known/testing.ts';
import { applyEdits, type Edit } from '../foundation/text/edits.ts';
import { LineMap } from '../foundation/text/line-map.ts';
import { createSourceText } from '../foundation/text/source-text.ts';
import type { Span } from '../foundation/text/span.ts';
import { stdBase } from '../stdlib/std-base.ts';
import { stdEnvironment } from '../stdlib/stdlib-loader.ts';
import type { Example } from './examples.ts';

type Code = Pick<Example, 'form' | 'code' | 'title'>;
type Found = Diagnostic<Span, string>;

/** What the compiler reports of an example and of the setup beside it. */
interface Reported {
  /** What it reports in the example, at offsets of its code. */
  readonly inExample: readonly Found[];
  /** What it reports in the ground, and the line it stands on (`Ground.lines`). */
  readonly inGround: readonly { readonly line: string; readonly diagnostic: Found }[];
  /** The ground without what the example declares in its place. */
  readonly kept: Ground;
}

/** What an example stands on (banner). */
export interface Ground {
  readonly text: string;
  /** What each line of `text` is to the page's writer: `setup line 2`, or `line 14` of the page. */
  readonly lines: readonly string[];
}

/** The ground of a page's first example: its setup alone. */
export function setupGround(setup: string): Ground {
  return { text: setup, lines: setup.split('\n').map((_, index) => `setup line ${index + 1}`) };
}

/**
 * What the examples after `example` stand on, where it stood on `ground` and `kept` is left of that:
 * it too, unless it is refused, as it should be or not, or is a test module, which nothing imports.
 */
export function groundAfter(
  { example, refusal }: { readonly example: Example; readonly refusal: string | undefined },
  ground: Ground,
  kept: Ground,
): Ground {
  if (
    example.form !== 'module' ||
    example.error !== undefined ||
    refusal !== undefined ||
    isTestExample(example)
  ) {
    return ground;
  }
  const code = withoutDocstring(example.code);
  const lines = code.split('\n').map((_, index) => `line ${example.line + index}`);
  return { text: `${code}\n${kept.text}`, lines: [...lines, ...kept.lines] };
}

/** `code` without its module's docstring, which stands only at a module's start; its lines kept. */
function withoutDocstring(code: string): string {
  const tree = parsed(code);
  const { doc } = tree.root;
  if (doc === undefined) {
    return code;
  }
  const span = spanIn(tree, doc.span);
  return applyEdits(code, [{ span, text: lineBreaksOf(textAt(code, span)) }]);
}

/** An example's code as the module it is checked as, which the setup follows. */
interface Composed {
  readonly text: string;
  /** The offset in the example's code that `offset` of `text` stands for. */
  readonly inCode: (offset: number) => number;
}

const moduleName = 'example';

/** The function statements stand in: a name no page declares, since what it declares stands beside it. */
const statementsName = 'statementsOfExample';

/** The module an example is checked as; a message may name it. */
export const exampleModule = { id: projectModuleId(moduleName), path: `${moduleName}.ista` };

/**
 * What the compiler reports of `example`, on `ground`, its constants' calls run on `sideRunner`, as
 * a build runs them: an example is what a reader will build.
 */
export function reportedOf(example: Code, ground: Ground, sideRunner: SideProgramRunner): Reported {
  const { text, inCode } = composed(example);
  const checking = { isTest: isTestExample(example), sideRunner };
  const keptText =
    example.form === 'module' ? withoutClashes(text, ground.text, checking) : ground.text;
  const diagnostics = diagnosed(text + keptText, checking);
  const alone = parsed(text).diagnostics.filter(
    (own) => !diagnostics.some((each) => compareDiagnostics(own, each) === 0),
  );
  const isExamples = ({ start }: Span) => start < text.length;
  const placed = ({ start, end }: Span): Span => ({ start: inCode(start), end: inCode(end) });
  const keptLines = new LineMap(keptText);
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
    inGround: diagnostics
      .filter(({ span }) => !isExamples(span))
      .map((diagnostic) => {
        const { line } = keptLines.positionAt(diagnostic.span.start - text.length);
        return { line: ground.lines[line] ?? '', diagnostic };
      }),
    kept: { text: keptText, lines: ground.lines },
  };
}

const isTestExample = ({ title }: Code): boolean => isTestModulePath(title ?? '');

const parsed = (text: string) => parseSource(createSourceText(exampleModule.path, text));

/** How a module is checked: as a test module or not, and what runs its constants' calls. */
interface Checking {
  readonly isTest: boolean;
  readonly sideRunner: SideProgramRunner;
}

function diagnosed(text: string, { isTest, sideRunner }: Checking): readonly Found[] {
  const program = buildProgram(
    {
      roots: [{ id: exampleModule.id, label: exampleModule.path, isTest, read: () => text }],
      ...environment,
      sideRunner,
    },
    stdBase(),
  );
  return diagnoseModule(program, exampleModule.id).diagnostics;
}

const environment = stdEnvironment();

const indent = '  ';

function composed({ form, code }: Code): Composed {
  if (form === 'module') {
    return { text: `${code}\n`, inCode: (offset) => Math.min(offset, code.length) };
  }
  const head = `${form === 'statements live' ? 'live' : 'ista'} async fn ${statementsName}():\n`;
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
function withoutClashes(text: string, ground: string, checking: Checking): string {
  const own = new Set(broughtIn(text));
  if (!broughtIn(ground).some((name) => own.has(name))) {
    return ground;
  }
  const clashes = diagnosed(text + ground, checking).filter(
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
