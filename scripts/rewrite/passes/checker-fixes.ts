/**
 * A pass making the editor's fix of some checker diagnostics wherever a source has them: the
 * checker decides, over the source checked as `main.ista` beside the std modules, and the editor's
 * table of fixes (quick-fixes.ts `fixesOf`) gives each diagnostic's first fix, the one a person
 * would pick. Every pass migrating sources to what a checker rule asks is one of these.
 *
 * - **To a fixed point:** a fix can make more due (a word on one function asks for one on its
 *   callers), so the source is checked again after each round (pass.ts `editsToFixedPoint`).
 * - **Left alone:** the sources under the prefixes a pass names, such as the std's own modules,
 *   which are the std, not a program beside it, the example projects, whose modules import one
 *   another, so only the project checks them, and tests writing the diagnostics on purpose.
 */

import { diagnoseModule } from '../../../src/compiler/compile.ts';
import type { ModuleId } from '../../../src/compiler/program/module-ids.ts';
import { programModule } from '../../../src/compiler/program/modules.ts';
import {
  idOf,
  type ProgramOfOptions,
  programOf,
} from '../../../src/compiler/program/program.test-kit.ts';
import type { Program } from '../../../src/compiler/program/program.ts';
import { fixesOf } from '../../../src/editor/language-service/quick-fixes/quick-fixes.ts';
import type { Edit } from '../../../src/foundation/text/edits.ts';
import { stdEnvironment } from '../../../src/stdlib/stdlib-loader.ts';
import { editsToFixedPoint, type Pass } from '../pass.ts';

/** What a pass fixes, where, and how it names its rewrites. */
export interface CheckerFixes {
  readonly rule: string;
  /** The codes of the diagnostics whose first fix the pass makes. */
  readonly codes: ReadonlySet<number>;
  /** The path prefixes of the sources left alone (the banner). */
  readonly leftAlone: readonly string[];
  /** How many times a source is checked again at most. */
  readonly rounds: number;
}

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

/** The edits fixing `text`'s diagnostics with one of `codes`, in `text`'s offsets. */
function fixEditsOf(text: string, codes: ReadonlySet<number>): readonly Edit[] {
  const { program, module } = programWith(text);
  const site = { program, module, tree: programModule(program, module).tree };
  const fixes = diagnoseModule(program, module)
    .diagnostics.filter(({ code }) => codes.has(code))
    .flatMap((diagnostic) => fixesOf(diagnostic, site).slice(0, 1));
  return dedupedEdits(fixes.flatMap((fix) => (fix.kind === 'edits' ? fix.edits : [])));
}

/** `edits` once each, two at one span being one. */
function dedupedEdits(edits: readonly Edit[]): readonly Edit[] {
  return [...new Map(edits.map((edit) => [`${edit.span.start}:${edit.span.end}`, edit])).values()];
}

/** The pass making `fixes` (the banner). */
export function checkerFixesPass({ rule, codes, leftAlone, rounds }: CheckerFixes): Pass {
  return ({ source }) => {
    if (leftAlone.some((prefix) => source.path.startsWith(prefix))) {
      return [];
    }
    return editsToFixedPoint(source.text, (text) => fixEditsOf(text, codes), rounds).map(
      (edit) => ({ rule, edits: [edit] }),
    );
  };
}
