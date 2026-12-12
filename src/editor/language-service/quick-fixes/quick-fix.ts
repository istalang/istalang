/**
 * What a quick fix is, for every diagnostic that offers one: edits to the module's text, or why the
 * fix can't be made where it was asked. A fix reads only the diagnostic (its span and the arguments
 * its factory kept, never its wording) and the module it stands in, so the same fix serves the
 * editor and a rewrite script alike.
 */

import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import type { Program } from '../../../compiler/program/program.ts';
import type { SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type { Edit } from '../../../foundation/text/edits.ts';
import type { Span } from '../../../foundation/text/span.ts';

export type QuickFix =
  | { readonly kind: 'edits'; readonly title: string; readonly edits: readonly Edit[] }
  | { readonly kind: 'refused'; readonly title: string; readonly reason: string };

/** The module a diagnostic stands in, as a fix reads it. */
interface FixSite {
  readonly program: Program;
  readonly module: ModuleId;
  readonly tree: SyntaxTree;
}

/** The fixes `diagnostic` offers, none where its arguments say no edit removes it. */
export type Fix = (diagnostic: Diagnostic<Span, string>, site: FixSite) => readonly QuickFix[];
