/** Diagnostics by module, as the coordinator gives them to apps, and what a build makes of them. */

import { type Diagnostic, isError } from '../foundation/diagnostics/diagnostic.ts';
import type { SourceText } from '../foundation/text/source-text.ts';
import type { Span } from '../foundation/text/span.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';
import type { ModuleId } from './program/module-ids.ts';

export interface ModuleDiagnostics {
  readonly source: SourceText;
  /** Sorted by position; a related location may stand in another module. */
  readonly diagnostics: readonly Diagnostic<Span, ModuleId>[];
}

/** Every module's diagnostics, in load order. */
export type ProgramDiagnostics = ReadonlyMap<ModuleId, ModuleDiagnostics>;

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
