/**
 * Quick fixes, by diagnostic code: the one table every fix is listed in, and the one question an
 * editor asks of it, the fixes of the diagnostics a selection touches. A diagnostic offers a fix by
 * keeping what the fix needs in its arguments; the table lists the fix with the diagnostic's
 * factory (quick-fix.ts `fixing`), so adding one is adding an entry, and the code-action path stays
 * one.
 *
 * The diagnostics are the module's own (compile.ts `diagnoseModule`), not the ones a client sends
 * back, since only those keep their arguments. Several diagnostics may offer one same fix (each name
 * of a destructuring `let`, which the fix declares `const` together), so it is offered once.
 */

import { checkerDiagnostics } from '../../../compiler/checker/diagnostics/index.ts';
import { diagnoseModule } from '../../../compiler/compile.ts';
import { parserDiagnostics } from '../../../compiler/parser/diagnostics.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import type { Program } from '../../../compiler/program/program.ts';
import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type { Span } from '../../../foundation/text/span.ts';
import { respellAlias } from './alias-calls.ts';
import { dropClone, rebindClone, writeClone } from './clones.ts';
import { declareMissingMembers } from './missing-members.ts';
import { cloneKept, dropWord, escOrClone, writeConfined, writeEsc } from './parameter-words.ts';
import { type FixSite, fixing, type ListedFix, type QuickFix } from './quick-fix.ts';
import { declareConst } from './unchanged-variables.ts';
import { removeWrittenWords } from './written-words.ts';

const fixes: ReadonlyMap<number, ListedFix> = new Map([
  fixing(parserDiagnostics.repeatedParameterWord, removeWrittenWords),
  fixing(parserDiagnostics.misplacedParameterWords, removeWrittenWords),
  fixing(parserDiagnostics.referenceWords, removeWrittenWords),
  fixing(checkerDiagnostics.letNeverReassigned, declareConst),
  fixing(checkerDiagnostics.aliasSpelled, respellAlias),
  fixing(checkerDiagnostics.keptPlainParameter, escOrClone),
  fixing(checkerDiagnostics.lambdaKeepsParameter, cloneKept),
  fixing(checkerDiagnostics.restParameterKept, cloneKept),
  fixing(checkerDiagnostics.functionParameterEscapes, writeEsc),
  fixing(checkerDiagnostics.escNeverKept, dropWord('esc')),
  fixing(checkerDiagnostics.mutNeverChanged, dropWord('mut')),
  fixing(checkerDiagnostics.unconfinedWitness, writeConfined),
  fixing(checkerDiagnostics.notConforming, declareMissingMembers),
  fixing(checkerDiagnostics.unmetCondition, declareMissingMembers),
  fixing(checkerDiagnostics.extraHolder, writeClone),
  fixing(checkerDiagnostics.keptTwice, writeClone),
  fixing(checkerDiagnostics.uncausedCopy, rebindClone),
  fixing(checkerDiagnostics.unneededClone, dropClone),
  fixing(checkerDiagnostics.wordOnType, ([word], diagnostic, site) =>
    dropWord(word)([], diagnostic, site),
  ),
]);

/** The fixes the table lists for `diagnostic`, of a module at `site`, the preferred first. */
export function fixesOf(diagnostic: Diagnostic<Span, string>, site: FixSite): readonly QuickFix[] {
  return fixes.get(diagnostic.code)?.(diagnostic, site) ?? [];
}

/** The fixes of `module`'s diagnostics that touch `selection`, in the diagnostics' order, each once. */
export function quickFixesAt(program: Program, module: ModuleId, selection: Span): QuickFix[] {
  const site = { program, module, tree: programModule(program, module).tree };
  const offered = diagnoseModule(program, module).diagnostics.flatMap((diagnostic) => {
    const { span } = diagnostic;
    const touches = span.start <= selection.end && selection.start <= span.end;
    return touches ? fixesOf(diagnostic, site) : [];
  });
  return [...new Map(offered.map((fix) => [JSON.stringify(fix), fix])).values()];
}
