/**
 * Every program the conformance tree holds a mistake in, built, of every start and of none: a build
 * never breaks on a mistake, whether it uses the code holding it or not, and reports no error a
 * check of the whole program doesn't. A day's run builds each chapter's sample, a night's all.
 */

import { describe, expect, it } from 'vitest';
import { sampledByChapter } from '../../test/conformance/harness/sample.ts';
import {
  conformanceModules,
  invalidPrograms,
  moduleKeyOf,
} from '../../test/conformance/harness/tree.ts';
import { isNightly } from '../../test/nightly.ts';
import { isError } from '../foundation/diagnostics/diagnostic.ts';
import { textOf } from '../foundation/text/span.ts';
import { testSideRunner } from '../runtime/host/side-program.test-kit.ts';
import { stdProgramOf } from './binder/bind.test-kit.ts';
import { compileProgram, diagnose, diagnoseModule } from './compile.ts';
import type { ProgramDiagnostics } from './module-diagnostics.ts';
import type { ModuleId } from './program/module-ids.ts';
import { programModule } from './program/modules.ts';
import { idOf } from './program/program.test-kit.ts';
import type { Program } from './program/program.ts';
import { spanIn } from './syntax/tree/positions.ts';
import { extentIn } from './syntax/tree/traversal.ts';

const mistaken = isNightly ? invalidPrograms : sampledByChapter(invalidPrograms);

const errorsIn = (diagnostics: ProgramDiagnostics) =>
  [...diagnostics].flatMap(([id, { diagnostics: each }]) =>
    each.filter(isError).map(({ code, span }) => `${id} ${span.start}-${span.end} ${code}`),
  );

/** The errors standing in `module`'s functions a host may start for certain: taking nothing, giving plain data. */
function errorsInStarts(program: Program, module: ModuleId): string[] {
  const { tree } = programModule(program, module);
  const starts = tree.root.items
    .filter(
      (item) =>
        item.kind === 'FunctionDeclaration' &&
        item.parameters.length === 0 &&
        item.typeParameters.length === 0 &&
        item.owner === undefined &&
        item.using === undefined &&
        item.returnType !== undefined &&
        plain.has(textOf(tree.source, spanIn(tree, item.returnType.span))),
    )
    .map((item) => extentIn(tree, item));
  const { source, diagnostics } = diagnoseModule(program, module);
  const within = diagnostics.filter(({ span }) =>
    starts.some(({ start, end }) => start <= span.start && span.end <= end),
  );
  return errorsIn(new Map([[module, { source, diagnostics: within }]]));
}

const plain = new Set(['Int', 'String', 'Bool', 'Float']);

const programOf = (key: string) =>
  stdProgramOf(conformanceModules, undefined, [key], testSideRunner);

describe('a build of a program with a mistake', () => {
  it.each(mistaken.map(({ name }) => moduleKeyOf(name)))(
    '%s reports a part of what a check does, or builds',
    (key) => {
      // Each build comes first to a program of its own, its checker having found nothing yet.
      const built = [undefined, []].map((starts) =>
        compileProgram(programOf(key), idOf(key), { starts }),
      );
      const program = programOf(key);
      const checked = errorsIn(diagnose(program));
      for (const { kind, diagnostics } of built) {
        const reported = errorsIn(diagnostics);
        expect(checked).toEqual(expect.arrayContaining(reported));
        expect(kind === 'failed').toBe(reported.length > 0);
      }
      const [everyStart] = built;
      expect(errorsIn(everyStart?.diagnostics ?? new Map())).toEqual(
        expect.arrayContaining(errorsInStarts(program, idOf(key))),
      );
    },
  );
});
