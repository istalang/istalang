/**
 * The pass writing the parameter words a function's body asks for (proposal 25B, rule 4): `esc` on
 * a parameter a function keeps or calls after the call, and a `clone` where a lambda keeps a plain
 * parameter its function type says it doesn't. The checker decides, as the editor's quick fixes
 * apply it (editor/language-service/quick-fixes/parameter-words.ts), over the source checked as
 * `main.ista` beside the std modules.
 *
 * - **To a fixed point:** writing `esc` on one function can make a caller keep what it passes on,
 *   so the source is checked again after each round, its edits kept in the source's own offsets.
 * - **Only these:** a word the body never needs, or one its type takes none of, is a warning or an
 *   error a person decides, since a test may write it on purpose.
 * - **Left alone:** the std's own modules, which are the std, not a program beside it; the example
 *   projects, whose modules import one another, so only the project checks them; and the tests of
 *   the words and their fixes, which write a keep without its word on purpose.
 */

import { checkerDiagnostics } from '../../../../src/compiler/checker/diagnostics/index.ts';
import { diagnoseModule } from '../../../../src/compiler/compile.ts';
import type { ModuleId } from '../../../../src/compiler/program/module-ids.ts';
import { programModule } from '../../../../src/compiler/program/modules.ts';
import {
  idOf,
  type ProgramOfOptions,
  programOf,
} from '../../../../src/compiler/program/program.test-kit.ts';
import type { Program } from '../../../../src/compiler/program/program.ts';
import {
  cloneKept,
  writeEsc,
} from '../../../../src/editor/language-service/quick-fixes/parameter-words.ts';
import type { QuickFix } from '../../../../src/editor/language-service/quick-fixes/quick-fix.ts';
import type { Diagnostic } from '../../../../src/foundation/diagnostics/diagnostic.ts';
import { applyEdits, type Edit, inTextOrder } from '../../../../src/foundation/text/edits.ts';
import type { Span } from '../../../../src/foundation/text/span.ts';
import { stdEnvironment } from '../../../../src/stdlib/stdlib-loader.ts';
import type { Pass } from '../../pass.ts';

/** How many times a source is checked again at most: the depth of a chain of keeping callers. */
const maxRounds = 8;

const options: ProgramOfOptions = stdEnvironment();
let base: Program | undefined;

/** `text` as `main.ista` beside the std modules, which every source checked reuses. */
function programWith(text: string): { readonly program: Program; readonly module: ModuleId } {
  base ??= programOf({ 'std-only.ista': '' }, options);
  return {
    program: programOf({ 'main.ista': text }, { ...options, previous: base }),
    module: idOf('main.ista'),
  };
}

/** The edits that write what `text`'s diagnostics ask for, in `text`'s offsets. */
function wordEditsOf(text: string): readonly Edit[] {
  const { program, module } = programWith(text);
  const site = { program, module, tree: programModule(program, module).tree };
  const fixes = diagnoseModule(program, module).diagnostics.flatMap((diagnostic) =>
    fixesOf(diagnostic, site),
  );
  return dedupedEdits(fixes.flatMap((fix) => (fix.kind === 'edits' ? fix.edits : [])));
}

function fixesOf(
  diagnostic: Diagnostic<Span, string>,
  site: Parameters<typeof writeEsc>[2],
): readonly QuickFix[] {
  const kept = checkerDiagnostics.keptPlainParameter.argumentsOf(diagnostic);
  if (kept !== undefined) {
    return writeEsc(kept, diagnostic, site);
  }
  const called = checkerDiagnostics.functionParameterEscapes.argumentsOf(diagnostic);
  if (called !== undefined) {
    return writeEsc(called, diagnostic, site);
  }
  const lambda = checkerDiagnostics.lambdaKeepsParameter.argumentsOf(diagnostic);
  return lambda === undefined ? [] : cloneKept(lambda, diagnostic, site);
}

/**
 * `wordEditsOf(text)`, or none where checking `text` throws: a fragment of a test, broken on
 * purpose, can reach a checker invariant no whole program does, and is a person's to rewrite.
 */
function checkedEditsOf(text: string): readonly Edit[] {
  try {
    return wordEditsOf(text);
  } catch {
    return [];
  }
}

/** `edits` once each, two at one span being one. */
function dedupedEdits(edits: readonly Edit[]): readonly Edit[] {
  return [...new Map(edits.map((edit) => [`${edit.span.start}:${edit.span.end}`, edit])).values()];
}

/** Where offset `at` of the text `edits` made stood before them; inserted text, at its edit. */
function before(at: number, edits: readonly Edit[]): number {
  let delta = 0;
  for (const { span, text } of inTextOrder(edits)) {
    const made = span.start + delta;
    if (at < made) {
      break;
    }
    if (at < made + text.length) {
      return span.start;
    }
    delta += text.length - (span.end - span.start);
  }
  return at - delta;
}

/** `edit`, made in the text `rounds` made, in the offsets of the text before them all. */
function inSourceOffsets(edit: Edit, rounds: readonly (readonly Edit[])[]): Edit {
  const back = (offset: number) =>
    rounds.reduceRight((inner, edits) => before(inner, edits), offset);
  return { span: { start: back(edit.span.start), end: back(edit.span.end) }, text: edit.text };
}

/** Where sources are left alone (the banner). */
const leftAlone = [
  'src/stdlib/',
  'examples/',
  'src/compiler/checker/rules/words/',
  'src/editor/language-service/quick-fixes/',
];

export const parameterWords: Pass = ({ source }) => {
  if (leftAlone.some((prefix) => source.path.startsWith(prefix))) {
    return [];
  }
  let { text } = source;
  const made: (readonly Edit[])[] = [];
  for (let round = 0; round < maxRounds; round += 1) {
    const edits = checkedEditsOf(text);
    if (edits.length === 0) {
      break;
    }
    made.push(edits);
    text = applyEdits(text, edits);
  }
  return made.flatMap((edits, index) =>
    edits.map((edit) => ({
      rule: 'parameter words',
      edits: [inSourceOffsets(edit, made.slice(0, index))],
    })),
  );
};
