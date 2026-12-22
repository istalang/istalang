/**
 * Istalang code in documentation, `istalang/documentation`: what anyone writing about the language
 * asks of the compiler, so a page never shows code nobody checked, colours it by a guess, or
 * describes a module by hand.
 *
 * - `examplesOf` reads a document's examples and `checkExample` really checks one. An example is
 *   refused unless it does what its fence says: checks without a problem, a warning included, since
 *   a reader copying it would meet that warning, or, under `error <code>`, is refused with that code
 *   and no other, so a typo can't pass for the lesson.
 * - `highlight` classifies code from its syntax alone, as an editor on `ista lsp` shows it.
 * - `describeModule` describes any module a package can import, a std one or a dependency's, by the
 *   units a hover uses.
 *
 * What a caller got wrong, a fence's unknown word or a path naming no module, throws.
 */

import { checkProgram } from '../compiler/checker/check.ts';
import { parse, scan } from '../compiler/parser/parse.ts';
import { importedModuleId, stdModuleId, unnamedModuleId } from '../compiler/program/module-ids.ts';
import { isInternalModule } from '../compiler/program/modules.ts';
import { buildProgram, type LocatedModule } from '../compiler/program/program.ts';
import { semanticTokensOf } from '../editor/language-service/semantic-tokens/semantic-tokens.ts';
import type { SemanticType } from '../editor/language-service/semantic-tokens/semantic-types.ts';
import { type Diagnostic, isError, isProblem } from '../foundation/diagnostics/diagnostic.ts';
import { stdModulePath } from '../foundation/language/well-known/std-paths.ts';
import { createSourceText } from '../foundation/text/source-text.ts';
import type { Span } from '../foundation/text/span.ts';
import { loadProject } from '../project/project.ts';
import { stdModuleSources } from '../stdlib/std-sources.ts';
import { stdEnvironment } from '../stdlib/stdlib-loader.ts';
import { reportedOf } from './checking.ts';
import { type DescribedModule, describedModule } from './declarations.ts';
import { type Fence, fencesOf } from './fences.ts';

/** An `ista` example of a document. */
export type Example = Fence;

/** The `ista` examples of `text`; `document` names it in what this throws. */
export function examplesOf(text: string, document = 'document'): readonly Example[] {
  return fencesOf(text, document);
}

/** The path of the file holding the setup of the document at `path`, beside it. */
export function setupPathOf(path: string): string {
  return path.replace(extension, setupSuffix);
}

const extension = /\.[^./]+$/u;
const setupSuffix = '.setup.ista';

export interface CheckedExample {
  /**
   * What the compiler reports in the example, at offsets of its code: what an `error` example shows,
   * and for any other what refuses it.
   */
  readonly diagnostics: readonly Diagnostic<Span, string>[];
  /** Why the example doesn't do what its fence says; undefined for one that does. */
  readonly refusal: string | undefined;
}

/** `example` checked on `setup`, the text declaring what its document uses without showing. */
export function checkExample(
  example: Pick<Example, 'form' | 'code' | 'error'>,
  setup = '',
): CheckedExample {
  if (example.form === 'fragment') {
    return { diagnostics: [], refusal: 'Nothing checks a fragment, so only the spec shows one.' };
  }
  const { inExample, inSetup } = reportedOf(example, setup);
  const diagnostics = inExample.filter(isProblem);
  const setupProblems = inSetup.filter(({ diagnostic }) => isProblem(diagnostic));
  const refusal =
    setupProblems.length > 0
      ? `Its setup doesn't check: ${setupProblems.map(({ line, diagnostic }) => `line ${line}, ${said(diagnostic)}`).join('; ')}`
      : refusalOf(diagnostics, example.error);
  return { diagnostics, refusal };
}

/** Why an example reporting `problems` doesn't do what its fence says (banner). */
function refusalOf(
  problems: readonly Diagnostic<Span, string>[],
  expected: number | undefined,
): string | undefined {
  const unexpected = problems.filter(({ code }) => code !== expected);
  if (unexpected.length > 0) {
    return unexpected.map(said).join('; ');
  }
  return expected === undefined || problems.some(isError)
    ? undefined
    : `It should be refused with error ${expected}, and isn't.`;
}

function said({ severity, code, message }: Diagnostic<Span, string>): string {
  return `${severity} ${code}: ${message}`;
}

/** A piece of code with the kind an editor shows it as. */
export interface HighlightedSpan {
  readonly span: Span;
  readonly type: SemanticType;
}

/** The pieces of `code` that have a kind, in order; what lies between them is space and punctuation. */
export function highlight(code: string): readonly HighlightedSpan[] {
  const source = createSourceText('code', code);
  return semanticTokensOf(parse(source, scan(source)));
}

/** The paths of the std modules a program may use, the prelude's included, which needs no import. */
export const publicStdModules: readonly string[] = Object.keys(stdModuleSources)
  .filter((name) => !isInternalModule(stdModuleId(name)))
  .map(stdModulePath);

/**
 * What the module at `path`, as an import writes it, offers its users: a std module, or, with the
 * `directory` of a package, any module that package may import.
 */
export function describeModule(path: string, directory?: string): DescribedModule {
  const importer: LocatedModule = {
    id: unnamedModuleId('documentation'),
    label: 'documentation',
    read: () => `from '${path}' import *\n`,
  };
  const program =
    directory === undefined
      ? buildProgram({ roots: [importer], ...stdEnvironment() })
      : loadProject(directory, [], { buffers: [importer] }).program;
  const module = importedModuleId(path, importer.id, program.mounts);
  if (module === undefined || !program.modules.has(module)) {
    throw new Error(`No module's path is '${path}'.`);
  }
  return describedModule(checkProgram(program), module);
}
