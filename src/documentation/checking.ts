/**
 * An example as the compiler checks it: composed into a module of its own beside the setup it stands
 * on, and what is reported there read back in the example's own text.
 *
 * - `statements` stand in the body of an `ista async fn`, where plain and durable code are both
 *   allowed, or, `statements live`, of a `live async fn`. A whole module stands as written.
 * - The setup, the declarations a page uses without showing, follows the example in the same module,
 *   so an example sees its imports as well as its names, and the example keeps its own positions.
 *   What a whole-module example declares itself replaces the setup's declaration of that name: a page
 *   shows a struct once and goes on using it, and its setup holds it for the rest of the page.
 *
 * *Rejected: the setup as a module the example imports.* Its own imports wouldn't reach the example,
 * and a name both declare would be ambiguous (§13.1).
 */

import { diagnoseModule } from '../compiler/compile.ts';
import { parse, scan } from '../compiler/parser/parse.ts';
import { projectModuleId } from '../compiler/program/module-ids.ts';
import { buildProgram, type Program } from '../compiler/program/program.ts';
import { symbolsOf } from '../editor/language-service/outline/symbols.ts';
import type { Diagnostic } from '../foundation/diagnostics/diagnostic.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import { LineMap } from '../foundation/text/line-map.ts';
import { createSourceText } from '../foundation/text/source-text.ts';
import type { Span } from '../foundation/text/span.ts';
import { stdEnvironment } from '../stdlib/stdlib-loader.ts';
import type { Fence } from './fences.ts';

/** What the compiler reports of an example and of the setup beside it. */
interface Reported {
  /** What it reports in the example, at offsets of its code. */
  readonly inExample: readonly Diagnostic<Span, string>[];
  /** What it reports in the setup, with one-based lines of its text. */
  readonly inSetup: readonly {
    readonly line: number;
    readonly diagnostic: Diagnostic<Span, string>;
  }[];
}

/** An example's code composed into a module, and where its text stands in it. */
interface Composed {
  readonly text: string;
  /** Where the setup starts. */
  readonly setupAt: number;
  /** The offset in the example's code that `offset`, one before the setup, stands for. */
  readonly inCode: (offset: number) => number;
}

/** What the compiler reports of `example`, on `setup`. */
export function reportedOf(example: Pick<Fence, 'form' | 'code'>, setup: string): Reported {
  const { text, setupAt, inCode } = composed(example, setup);
  const id = projectModuleId(moduleName);
  const { diagnostics } = diagnoseModule(programOf(text), id);
  const placed = (span: Span): Span => ({ start: inCode(span.start), end: inCode(span.end) });
  const setupLines = new LineMap(setup);
  return {
    inExample: diagnostics
      .filter(({ span }) => span.start < setupAt)
      .map((diagnostic) => ({
        ...diagnostic,
        span: placed(diagnostic.span),
        related: diagnostic.related
          .filter(({ module, span }) => module === id && span.start < setupAt)
          .map((related) => ({ ...related, span: placed(related.span) })),
      })),
    inSetup: diagnostics
      .filter(({ span }) => span.start >= setupAt)
      .map((diagnostic) => ({
        line: setupLines.positionAt(diagnostic.span.start - setupAt).line + 1,
        diagnostic,
      })),
  };
}

/** The module an example is checked as; a message may name it. */
const moduleName = 'example';

function programOf(text: string): Program {
  return buildProgram(
    {
      roots: [{ id: projectModuleId(moduleName), label: `${moduleName}.ista`, read: () => text }],
      ...environment,
    },
    memo(bases, environment, () => buildProgram({ roots: [], ...environment })),
  );
}

const environment = stdEnvironment();

/** A program of the std modules alone, whose trees every example's program reuses. */
const bases = new WeakMap<typeof environment, Program>();

const indent = '  ';

function composed({ form, code }: Pick<Fence, 'form' | 'code'>, setup: string): Composed {
  if (form === 'module') {
    const text = `${code}\n`;
    const setupAt = text.length;
    return {
      text: text + withoutDeclaredIn(code, setup),
      setupAt,
      inCode: (offset) => Math.min(offset, code.length),
    };
  }
  const head = `${form === 'statements live' ? 'live' : 'ista'} async fn ${moduleName}():\n`;
  const text = `${head}${code.replace(/^/gmu, indent)}\n`;
  const composedLines = new LineMap(text);
  const codeLines = new LineMap(code);
  return {
    text: text + setup,
    setupAt: text.length,
    inCode: (offset) => {
      const { line, column } = composedLines.positionAt(offset);
      // What is said of the function as a whole, at its head, is said of the example's start.
      const written = codeLines.lineSpan(Math.max(line - 1, 0));
      const into = line === 0 ? 0 : Math.max(column - indent.length, 0);
      return Math.min(written.start + into, written.end);
    },
  };
}

/** `setup` with every item blanked that declares or imports a name `code` does, its lines kept. */
function withoutDeclaredIn(code: string, setup: string): string {
  const declared = new Set(itemsOf(code).flatMap(({ names }) => names));
  let text = setup;
  for (const { names, span } of itemsOf(setup)) {
    if (names.some((name) => declared.has(name))) {
      const blanked = setup.slice(span.start, span.end).replace(/[^\n]/gu, ' ');
      text = text.slice(0, span.start) + blanked + text.slice(span.end);
    }
  }
  return text;
}

/** Each top-level item of `text` by where it stands, with the names it brings into its module. */
function itemsOf(
  text: string,
): readonly { readonly names: readonly string[]; readonly span: Span }[] {
  const source = createSourceText(moduleName, text);
  return symbolsOf(parse(source, scan(source))).map(({ kind, name, span, children }) => ({
    names: kind === 'module' ? children.map((imported) => imported.name) : [name],
    span,
  }));
}
