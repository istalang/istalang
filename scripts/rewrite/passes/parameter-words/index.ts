/**
 * The pass writing the parameter words a function's body asks for (proposal 25B, rule 4): `esc` on
 * a parameter a function keeps or calls after the call, and a `clone` where a lambda keeps a plain
 * parameter its function type says it doesn't. The checker decides, over the source checked as
 * `main.ista` beside the std modules, and the editor's table of fixes (quick-fixes.ts `fixesOf`)
 * gives each diagnostic's first fix, the one a person would pick.
 *
 * - **To a fixed point:** writing `esc` on one function can make a caller keep what it passes on,
 *   so the source is checked again after each round (pass.ts `editsToFixedPoint`).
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
import { fixesOf } from '../../../../src/editor/language-service/quick-fixes/quick-fixes.ts';
import type { Edit } from '../../../../src/foundation/text/edits.ts';
import { stdEnvironment } from '../../../../src/stdlib/stdlib-loader.ts';
import { editsToFixedPoint, type Pass } from '../../pass.ts';

/** The diagnostics whose first fix the pass makes: a keep the words don't say. */
const written: ReadonlySet<number> = new Set([
  checkerDiagnostics.keptPlainParameter.code,
  checkerDiagnostics.functionParameterEscapes.code,
  checkerDiagnostics.lambdaKeepsParameter.code,
]);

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
  const fixes = diagnoseModule(program, module)
    .diagnostics.filter(({ code }) => written.has(code))
    .flatMap((diagnostic) => fixesOf(diagnostic, site).slice(0, 1));
  return dedupedEdits(fixes.flatMap((fix) => (fix.kind === 'edits' ? fix.edits : [])));
}

/** `edits` once each, two at one span being one. */
function dedupedEdits(edits: readonly Edit[]): readonly Edit[] {
  return [...new Map(edits.map((edit) => [`${edit.span.start}:${edit.span.end}`, edit])).values()];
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
  return editsToFixedPoint(source.text, wordEditsOf, maxRounds).map((edit) => ({
    rule: 'parameter words',
    edits: [edit],
  }));
};
