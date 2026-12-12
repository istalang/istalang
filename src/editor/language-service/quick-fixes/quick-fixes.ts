/**
 * Quick fixes, by diagnostic code: the one table every fix is listed in, and the one question an
 * editor asks of it, the fixes of the diagnostics a selection touches. A diagnostic offers a fix by
 * keeping what the fix needs in its arguments; the table maps its code to the fix, so adding one is
 * adding an entry, and the code-action path stays one.
 *
 * The diagnostics are the module's own (compile.ts `diagnoseModule`), not the ones a client sends
 * back, since only those keep their arguments.
 */

import { checkerDiagnostics } from '../../../compiler/checker/diagnostics/index.ts';
import { diagnoseModule } from '../../../compiler/compile.ts';
import { parserDiagnostics } from '../../../compiler/parser/diagnostics.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import type { Program } from '../../../compiler/program/program.ts';
import type { Span } from '../../../foundation/text/span.ts';
import { respellAlias } from './alias-calls.ts';
import type { Fix, QuickFix } from './quick-fix.ts';
import { declareConst } from './unchanged-variables.ts';
import { removeWrittenWords } from './written-words.ts';

const fixes = {
  [parserDiagnostics.repeatedParameterWord.code]: removeWrittenWords,
  [parserDiagnostics.misplacedParameterWords.code]: removeWrittenWords,
  [parserDiagnostics.referenceWords.code]: removeWrittenWords,
  [checkerDiagnostics.letNeverReassigned.code]: declareConst,
  [checkerDiagnostics.aliasSpelled.code]: respellAlias,
} as const satisfies Record<number, Fix>;

const fixOf = (code: number): Fix | undefined => (fixes as Partial<Record<number, Fix>>)[code];

/** The fixes of `module`'s diagnostics that touch `selection`, in the diagnostics' order. */
export function quickFixesAt(program: Program, module: ModuleId, selection: Span): QuickFix[] {
  const site = { program, module, tree: programModule(program, module).tree };
  return diagnoseModule(program, module).diagnostics.flatMap((diagnostic) => {
    const fix = fixOf(diagnostic.code);
    const { span } = diagnostic;
    const touches = span.start <= selection.end && selection.start <= span.end;
    return fix !== undefined && touches ? fix(diagnostic, site) : [];
  });
}
