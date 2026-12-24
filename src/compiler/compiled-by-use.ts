/**
 * A program compiled by what it uses (checker/surface/used-code.ts): lowered as its code is checked,
 * and refused where that code holds a mistake, with every diagnostic there. A mistake in code it
 * doesn't use, whoever wrote it, is `ista check`'s and the editor's to report.
 */

import type { Diagnostic } from '../foundation/diagnostics/diagnostic.ts';
import type { Span } from '../foundation/text/span.ts';
import type { UsedCode } from './checker/surface/used-code.ts';
import { LoweredMistake } from './lowering/declared-types.ts';
import {
  asInRelease,
  hasErrors,
  type ModuleDiagnostics,
  moduleDiagnostics,
  type ProgramDiagnostics,
} from './module-diagnostics.ts';
import type { ModuleId } from './program/module-ids.ts';
import type { Program } from './program/program.ts';

/** What compiling by use is given. */
interface UseOptions {
  /** The code used, which lowering adds to. */
  readonly used: UsedCode;
  /** Whether warnings a release build refuses count as errors (`asInRelease`). */
  readonly release: boolean;
  /** What the app's checks of a module's constants report. */
  readonly constantDiagnosticsOf: (module: ModuleId) => readonly Diagnostic<Span, ModuleId>[];
  /** What a check of the whole program reports. */
  readonly checkedWhole: () => ProgramDiagnostics;
}

/**
 * What `lower` makes of `program`, using `used`, or that some of that
 * code has errors; with every diagnostic there, as a release build counts them when `release` says.
 */
export function compiledByUse<Made extends { readonly kind: string }>(
  program: Program,
  { used, release, constantDiagnosticsOf, checkedWhole }: UseOptions,
  lower: () => Made,
): { readonly diagnostics: ProgramDiagnostics } & (Made | { readonly kind: 'failed' }) {
  const lowered = loweredUnlessMistaken(used, lower);
  const diagnosticsIn = (checked: ReturnType<UsedCode['diagnostics']>) =>
    usedDiagnostics(program, { used, constantDiagnosticsOf }, checked);
  const inUsed = diagnosticsIn(used.diagnostics());
  const diagnostics = release ? asInRelease(inUsed) : inUsed;
  if (hasErrors(diagnostics)) {
    return { kind: 'failed', diagnostics };
  }
  if ('made' in lowered) {
    return { ...lowered.made, diagnostics };
  }
  // A mistake no used item holds stopped lowering: one checking them read of code beside them.
  const beside = diagnosticsIn(used.diagnosticsBeside());
  if (hasErrors(beside)) {
    return { kind: 'failed', diagnostics: beside };
  }
  // Nothing says which mistake it was: reporting each is better than an internal error.
  const whole = checkedWhole();
  if (hasErrors(whole)) {
    return { kind: 'failed', diagnostics: whole };
  }
  throw lowered.error;
}

/** What `lower` gives, or the error a mistake in code it uses made it throw. */
function loweredUnlessMistaken<Made>(
  used: UsedCode,
  lower: () => Made,
): { readonly made: Made } | { readonly error: unknown } {
  try {
    return { made: lower() };
  } catch (error) {
    if (used.holdsMistake() || error instanceof LoweredMistake) {
      return { error };
    }
    throw error;
  }
}

/** Every module's diagnostics of the code `used` holds, beside `checked`, the checker's. */
function usedDiagnostics(
  program: Program,
  { used, constantDiagnosticsOf }: Pick<UseOptions, 'used' | 'constantDiagnosticsOf'>,
  checked: ReturnType<UsedCode['diagnostics']>,
): ProgramDiagnostics {
  return new Map(
    [...program.modules.keys()].map((id) => [
      id,
      diagnosticsUsedIn(program, id, { used, checked, inConstants: constantDiagnosticsOf(id) }),
    ]),
  );
}

/**
 * Module `id`'s diagnostics of the code `used` holds: those among `checked`, the checker's there,
 * and `inConstants`, what the app's checks of its constants report.
 */
export function diagnosticsUsedIn(
  program: Program,
  id: ModuleId,
  {
    used,
    checked,
    inConstants,
  }: {
    readonly used: Pick<UsedCode, 'covers'>;
    readonly checked: ReturnType<UsedCode['diagnostics']>;
    readonly inConstants: readonly Diagnostic<Span, ModuleId>[];
  },
): ModuleDiagnostics {
  return moduleDiagnostics(program, id, [...(checked.get(id) ?? []), ...inConstants], (span) =>
    used.covers(id, span),
  );
}
