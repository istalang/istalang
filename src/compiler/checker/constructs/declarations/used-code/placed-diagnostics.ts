/** Diagnostics as they leave the checker: at text positions, in one order, each once. */

import {
  compareDiagnostics,
  type Diagnostic,
} from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { Span } from '../../../../../foundation/text/span.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { programModule } from '../../../../program/modules.ts';
import type { Program } from '../../../../program/program.ts';
import { type AnchoredSpan, diagnosticIn } from '../../../../syntax/tree/positions.ts';

/**
 * `module`'s `diagnostics`, at text positions in its tree and in those of the modules its related
 * locations stand in, by position, then code and message; one made again at the same place, as each
 * pass of a field loop checks its body's text again (§11.2), once.
 */
export function placedDiagnostics(
  program: Program,
  module: ModuleId,
  diagnostics: readonly Diagnostic<AnchoredSpan, ModuleId>[],
): readonly Diagnostic<Span, ModuleId>[] {
  const treeOf = (id: ModuleId) => programModule(program, id).tree;
  return diagnostics
    .map((diagnostic) => diagnosticIn(treeOf(module), diagnostic, treeOf))
    .sort(compareDiagnostics)
    .filter((diagnostic, index, sorted) => {
      const before = sorted[index - 1];
      return before === undefined || compareDiagnostics(before, diagnostic) !== 0;
    });
}
