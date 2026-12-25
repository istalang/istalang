/**
 * Where a check and a build report an endless instantiation (§8.1), as one list each, so a test
 * holds the two to the same places.
 */

import { compileProgram } from '../../../../compile.ts';
import type { ProgramDiagnostics } from '../../../../module-diagnostics.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import type { Program } from '../../../../program/program.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

/** Where `diagnostics` report an endless instantiation: each one's module and text. */
export function endlessIn(diagnostics: ProgramDiagnostics): readonly string[] {
  return [...diagnostics]
    .flatMap(([module, { source, diagnostics: each }]) =>
      each
        .filter(({ code }) => code === checkerDiagnostics.expandingInstantiation.code)
        .map(({ span }) => `${module} ${span.start}: ${source.text.slice(span.start, span.end)}`),
    )
    .sort();
}

/** Where a build of `program` from `main` reports an endless instantiation; none when it builds. */
export function endlessBuilding(program: Program): readonly string[] {
  const built = compileProgram(program, idOf('main'));
  return built.kind === 'failed' ? endlessIn(built.diagnostics) : [];
}
