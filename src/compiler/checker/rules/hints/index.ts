/**
 * Diagnostic hints (§5.5): what a declaration's annotations say about the diagnostics it causes,
 * read once a module is checked, where its diagnostics leave the checker.
 *
 * - Hints are read after the module's check, never while a body is checked, so checking a use
 *   never demands its declaration's annotations, which may name the use itself; the entry reading
 *   them records the reads like any other.
 * - A use of a function marked `@Warn` is a warning only with the annotation, so its use is
 *   noted, and the warning made here.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import type { CheckerDiagnostic } from '../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { textField } from '../annotations/index.ts';

type AnnotatedUse = Extract<CheckerNote, { readonly kind: 'annotatedUse' }>;

export class Hints {
  readonly #checker: CheckerContext;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
  }

  /**
   * The diagnostics reported in `module` among `notes`, as they leave the checker, and the warning
   * of each use there of a function marked `@Warn`.
   */
  diagnosticsIn(
    module: ModuleId,
    notes: readonly CheckerNote[],
  ): readonly Diagnostic<AnchoredSpan, ModuleId>[] {
    return notes.flatMap((note): readonly Diagnostic<AnchoredSpan, ModuleId>[] => {
      if (note.module !== module) {
        return [];
      }
      switch (note.kind) {
        case 'diagnostic':
          return [plain(note.diagnostic)];
        case 'annotatedUse':
          return this.#warning(note);
        default:
          return [];
      }
    });
  }

  #warning({ span, declaration }: AnnotatedUse): readonly Diagnostic<AnchoredSpan>[] {
    const { annotations } = this.#checker;
    // Only invalid headers can survive here as aliases; reporting their own warning would cascade.
    const message =
      annotations.aliasOf(declaration) === undefined
        ? textField(annotations.namedOn(declaration, wellKnown.warn))
        : undefined;
    return message === undefined
      ? []
      : [checkerDiagnostics.warnedFunction(span, declaration.name.text, message)];
  }
}

/** `diagnostic` without what it is about, which nothing outside the checker reads. */
function plain({ about: _, ...diagnostic }: CheckerDiagnostic): Diagnostic<AnchoredSpan, ModuleId> {
  return diagnostic;
}
