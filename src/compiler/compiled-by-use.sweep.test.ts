/**
 * Every program the conformance tree holds a mistake in, built, of every start and of none: a build
 * never breaks on a mistake, whether it uses the code holding it or not, and reports no error a
 * check of the whole program doesn't.
 */

import { describe, expect, it } from 'vitest';
import {
  conformanceModules,
  invalidPrograms,
  moduleKeyOf,
} from '../../test/conformance/harness/tree.ts';
import { isError } from '../foundation/diagnostics/diagnostic.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { compileProgram, diagnose } from './compile.ts';
import type { ProgramDiagnostics } from './module-diagnostics.ts';
import { idOf } from './program/program.test-kit.ts';

const errorsIn = (diagnostics: ProgramDiagnostics) =>
  [...diagnostics].flatMap(([id, { diagnostics: each }]) =>
    each.filter(isError).map(({ code, span }) => `${id} ${span.start}-${span.end} ${code}`),
  );

describe('a build of a program with a mistake', () => {
  it.each(invalidPrograms.map(({ name }) => moduleKeyOf(name)))(
    '%s reports a part of what a check does, or builds',
    (key) => {
      const program = stdProgramOf(conformanceModules, undefined, [key]);
      const checked = errorsIn(diagnose(program));
      for (const starts of [undefined, []]) {
        const { kind, diagnostics } = compileProgram(program, idOf(key), { starts });
        const reported = errorsIn(diagnostics);
        expect(checked).toEqual(expect.arrayContaining(reported));
        expect(kind === 'failed').toBe(reported.length > 0);
      }
    },
  );
});
