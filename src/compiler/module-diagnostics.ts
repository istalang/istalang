/** Diagnostics by module, as the coordinator gives them to apps, and what a build makes of them. */

import {
  compareDiagnostics,
  type Diagnostic,
  isError,
} from '../foundation/diagnostics/diagnostic.ts';
import type { SourceText } from '../foundation/text/source-text.ts';
import type { Span } from '../foundation/text/span.ts';
import { bindProgram } from './binder/bind.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';
import type { ModuleId } from './program/module-ids.ts';
import { programModule } from './program/modules.ts';
import type { Program } from './program/program.ts';
import { literalDiagnostics } from './program/std-literals.ts';

export interface ModuleDiagnostics {
  readonly source: SourceText;
  /** Sorted by position; a related location may stand in another module. */
  readonly diagnostics: readonly Diagnostic<Span, ModuleId>[];
}

/** Every module's diagnostics, in load order. */
export type ProgramDiagnostics = ReadonlyMap<ModuleId, ModuleDiagnostics>;

/**
 * Module `id`'s diagnostics from every phase, in their order: `checked`, what the checker and the
 * app's checks of its constants report, beside what is written there. A module that doesn't parse,
 * or imports what isn't there, is reported whole, since nothing says what it holds; what stands in
 * an item, only where `covers` holds its span.
 */
export function moduleDiagnostics(
  program: Program,
  id: ModuleId,
  checked: readonly Diagnostic<Span, ModuleId>[],
  covers: (span: Span) => boolean = () => true,
): ModuleDiagnostics {
  const { tree, diagnostics } = programModule(program, id);
  const inItems = [
    ...literalDiagnostics(tree, program.stdLiterals),
    ...bindProgram(program).diagnosticsOf(id),
  ].filter(({ span }) => covers(span));
  return {
    source: tree.source,
    diagnostics: [...tree.diagnostics, ...diagnostics, ...inItems, ...checked].sort(
      compareDiagnostics,
    ),
  };
}

/**
 * `modules` as a release build reports them (§17.3): the warning at each use of a function marked
 * `@BlocksRelease` an error, so nothing is built; the checker's own stay the same in every mode.
 */
export function asInRelease(modules: ProgramDiagnostics): ProgramDiagnostics {
  return new Map(
    [...modules].map(([id, { source, diagnostics }]) => [
      id,
      { source, diagnostics: diagnostics.map(refusedInRelease) },
    ]),
  );
}

function refusedInRelease(diagnostic: Diagnostic<Span, ModuleId>): Diagnostic<Span, ModuleId> {
  const [, , blocksRelease] = checkerDiagnostics.warnedFunction.argumentsOf(diagnostic) ?? [];
  return blocksRelease === true ? { ...diagnostic, severity: 'error' } : diagnostic;
}

/** Whether any of `modules` has an error. */
export function hasErrors(modules: ProgramDiagnostics): boolean {
  return [...modules.values()].some(({ diagnostics }) => diagnostics.some(isError));
}
