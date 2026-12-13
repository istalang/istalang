/**
 * What a quick fix is, for every diagnostic that offers one: edits to the module's text, or why the
 * fix can't be made where it was asked. A fix reads only the diagnostic (its span and the arguments
 * its factory kept, never its wording) and the module it stands in, so the same fix serves the
 * editor and a rewrite script alike.
 *
 * A fix is listed with the factory whose diagnostics it fixes, so its arguments are typed by that
 * factory and always present: the code a fix is found by and the arguments it reads can't disagree.
 */

import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import type { Program } from '../../../compiler/program/program.ts';
import type { SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Edit } from '../../../foundation/text/edits.ts';
import type { Span } from '../../../foundation/text/span.ts';

export type QuickFix =
  | { readonly kind: 'edits'; readonly title: string; readonly edits: readonly Edit[] }
  | { readonly kind: 'refused'; readonly title: string; readonly reason: string };

/** The module a diagnostic stands in, as a fix reads it. */
export interface FixSite {
  readonly program: Program;
  readonly module: ModuleId;
  readonly tree: SyntaxTree;
}

/** The fixes a diagnostic made from `args` offers, none where no edit removes it. */
export type Fix<Args extends readonly unknown[]> = (
  args: Args,
  diagnostic: Diagnostic<Span, string>,
  site: FixSite,
) => readonly QuickFix[];

/** A diagnostic factory, as far as a fix reads it (foundation/diagnostics/catalog.ts). */
interface Factory<Args extends readonly unknown[]> {
  readonly code: number;
  readonly argumentsOf: (diagnostic: Diagnostic<unknown, string>) => Args | undefined;
}

/** A fix of any listed diagnostic, found by its code. */
export type ListedFix = (
  diagnostic: Diagnostic<Span, string>,
  site: FixSite,
) => readonly QuickFix[];

/** `fix` listed under `factory`'s code, reading the arguments that factory made each diagnostic with. */
export function fixing<Args extends readonly unknown[]>(
  factory: Factory<Args>,
  fix: Fix<Args>,
): readonly [number, ListedFix] {
  return [
    factory.code,
    (diagnostic, site) =>
      fix(
        factory.argumentsOf(diagnostic) ??
          unreachable(`A fix of ${factory.code} was asked of ${diagnostic.code}.`),
        diagnostic,
        site,
      ),
  ];
}
