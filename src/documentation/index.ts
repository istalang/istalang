/**
 * Istalang code in documentation, `istalang/documentation`: what anyone writing about the language
 * asks of the compiler, so a page never shows code nobody checked, colours it by a guess, or
 * describes a module by hand.
 *
 * - `examplesOf` reads a document's examples, `checkExamples` really checks them, each on what
 *   the ones before it declare and on a setup, a constant's call run as a build runs it, and
 *   `checkDocument` a file's on the setup beside it. An example is refused unless it does what its
 *   fence says: checks without a problem, a warning included, since a reader copying it would meet
 *   that warning, or, under `error <code>`, is refused with that code and no other, so a typo can't
 *   pass for the lesson. `reportOf` shows what it reports as `ista check` does.
 * - `highlight` classifies code from its syntax alone, as an editor on `ista lsp` shows it.
 * - `describeModule` describes any module a package can import, a std one or a dependency's, by the
 *   units a hover uses, `describeModules` several as one program, and `describeStd` every std module.
 *
 * What a caller got wrong, a fence's unknown word or a path naming no module, throws.
 */

import { checkerOf } from '../compiler/compile.ts';
import { parseSource } from '../compiler/parser/parse.ts';
import { importedModuleId, unnamedModuleId } from '../compiler/program/module-ids.ts';
import { buildProgram, type LocatedModule, type Program } from '../compiler/program/program.ts';
import {
  type ClassifiedSpan,
  semanticTokensOf,
} from '../editor/language-service/semantic-tokens/semantic-tokens.ts';
import { type Diagnostic, isError, isProblem } from '../foundation/diagnostics/diagnostic.ts';
import { renderDiagnostics } from '../foundation/diagnostics/render.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import { createSourceText } from '../foundation/text/source-text.ts';
import type { Span } from '../foundation/text/span.ts';
import { loadProject } from '../project/project.ts';
import { diskFiles } from '../project/project-files.ts';
import { sideProgramRunner } from '../runtime/host/side-program.ts';
import { stdNatives } from '../stdlib/natives.ts';
import { publicStdModules, stdEnvironment } from '../stdlib/stdlib-loader.ts';
import { exampleModule, type Ground, groundAfter, reportedOf, setupGround } from './checking.ts';
import { type DescribedModule, describedModule } from './declarations.ts';
import { type Example, readExamples } from './examples.ts';

/** The path of the file holding the setup of the document at `path`, beside it. */
export function setupPathOf(path: string): string {
  return path.replace(extension, setupSuffix);
}

const extension = /\.[^./]+$/u;
const setupSuffix = '.setup.ista';

/** An example, and what checking it gave. */
export interface CheckedExample {
  readonly example: Example;
  /**
   * What the compiler reports in the example, at offsets of its code: what an `error` example shows,
   * and for any other what refuses it.
   */
  readonly diagnostics: readonly Diagnostic<Span, string>[];
  /** Why the example doesn't do what its fence says; undefined for one that does. */
  readonly refusal: string | undefined;
}

/** The examples of `text`, a document or a docstring; `document` names it in what this throws. */
export function examplesOf(text: string, document = 'document'): readonly Example[] {
  return readExamples(text, document);
}

/** Every example of the document at `path`, checked on the setup beside it, if it has one. */
export function checkDocument(path: string): readonly CheckedExample[] {
  const setupPath = setupPathOf(path);
  const setup = diskFiles.isFile(setupPath) ? diskFiles.read(setupPath) : '';
  return checkExamples(diskFiles.read(path), setup, path);
}

/**
 * Every example of `text`, checked in order on what the earlier ones declare and on `setup`, the text
 * declaring what the document uses without showing; `document` names it in what this throws.
 */
export function checkExamples(
  text: string,
  setup = '',
  document?: string,
): readonly CheckedExample[] {
  let ground = setupGround(setup);
  return examplesOf(text, document).map((example) => {
    const { checked, kept } = checkedOn(ground, example);
    ground = groundAfter(checked, ground, kept);
    return checked;
  });
}

/**
 * What runs an example's constant calls, as a build's side runner does (runtime/host/
 * side-program.ts): this entry is the composition root of whoever checks a document, so it names
 * the runner itself, one a process, and a caller has none to forget.
 */
const sideRunner = sideProgramRunner(stdNatives);

/** `example` checked on `ground`, and what is left of that beside it. */
function checkedOn(
  ground: Ground,
  example: Example,
): { readonly checked: CheckedExample; readonly kept: Ground } {
  if (example.form === 'fragment') {
    const refusal = 'Nothing checks a fragment, so only the spec shows one.';
    return { checked: { example, diagnostics: [], refusal }, kept: ground };
  }
  const { inExample, inGround, kept } = reportedOf(example, ground, sideRunner);
  const diagnostics = inExample.filter(isProblem);
  const groundProblems = inGround.filter(({ diagnostic }) => isProblem(diagnostic));
  const refusal =
    groundProblems.length > 0
      ? `What it stands on doesn't check: ${groundProblems.map(({ line, diagnostic }) => `${line}, ${said(diagnostic)}`).join('; ')}`
      : refusalOf(diagnostics, example.error);
  return { checked: { example, diagnostics, refusal }, kept };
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

/** What `ista check` prints of a checked example, a file named as its title says; empty for no problem. */
export function reportOf({ example, diagnostics }: CheckedExample): string {
  const source = createSourceText(example.title ?? exampleModule.path, example.code);
  return renderDiagnostics(new Map([[exampleModule.id, { source, diagnostics }]])).join('\n\n');
}

/** The pieces of `code` that have a kind, in order; what lies between them is space and punctuation. */
export function highlight(code: string): readonly ClassifiedSpan[] {
  return semanticTokensOf(parseSource(createSourceText('code', code)));
}

/**
 * What the module at `path`, as an import writes it, offers its users: a std module, or, with the
 * `directory` of a package, any module that package may import.
 */
export function describeModule(path: string, directory?: string): DescribedModule {
  const [described] = describeModules([path], directory);
  return described ?? unreachable('A module asked for is described or throws.');
}

/** `describeModule` of each of `paths`, checked as one program. */
export function describeModules(
  paths: readonly string[],
  directory?: string,
): readonly DescribedModule[] {
  const importer = importerOf(paths);
  const program =
    directory === undefined
      ? buildProgram({ roots: [importer], ...stdEnvironment() })
      : loadProject(directory, [], { buffers: [importer], sideRunner: undefined }).program;
  return paths.map((path) => describedAt(program, path));
}

/** What each std module a program may use offers its users, the prelude included. */
export function describeStd(): readonly DescribedModule[] {
  return describeModules(publicStdModules);
}

const importerId = unnamedModuleId('documentation');

/** A module importing those at `paths`, so a program of it loads them. */
function importerOf(paths: readonly string[]): LocatedModule {
  return {
    id: importerId,
    label: 'documentation',
    read: () => paths.map((path) => `from '${path}' import *\n`).join(''),
  };
}

function describedAt(program: Program, path: string): DescribedModule {
  const module = importedModuleId(path, importerId, program.mounts);
  if (module === undefined || !program.modules.has(module)) {
    throw new Error(`No module's path is '${path}'.`);
  }
  return describedModule(checkerOf(program), module);
}
