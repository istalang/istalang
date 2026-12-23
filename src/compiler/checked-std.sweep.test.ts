/**
 * A program taking over what is checked already of the std (`stdProgramOf`) reports, and compiles
 * to, what it does checked from nothing: what lets a day's tests check the std once per worker.
 */

import { describe, expect, it } from 'vitest';
import { sampledByChapter } from '../../test/conformance/harness/sample.ts';
import { invalidPrograms, runPrograms } from '../../test/conformance/harness/tree.ts';
import { longTestTimeout } from '../../test/timeouts.ts';
import { encodeDefinition } from '../definition/definition.ts';
import { testSideRunner } from '../runtime/host/side-program.test-kit.ts';
import { stdProgramApart, stdProgramOf } from './binder/bind.test-kit.ts';
import { compileProgram, diagnose } from './compile.ts';
import { idOf } from './program/program.test-kit.ts';
import type { Program } from './program/program.ts';

/** What `program` reports in every module, the std's too, and the Definition it compiles to. */
function resultsOf(program: Program) {
  const compiled = compileProgram(program, idOf('main'));
  return {
    diagnostics: [...diagnose(program)].map(([id, { diagnostics }]) => [id, diagnostics]),
    compiled: compiled.kind === 'compiled' ? encodeDefinition(compiled.definition) : compiled,
  };
}

describe('a program taking over the checked std', () => {
  // The mistaken ones are those whose diagnostics tests assert.
  const alone = [...runPrograms, ...invalidPrograms].filter(
    ({ text }) => !text.includes("from '."),
  );
  // Dealt between the side runners, each of a shared std of its own.
  const programs = sampledByChapter(alone).map(({ name, text }, index) => ({
    name,
    text,
    runner: index % 2 === 0 ? undefined : testSideRunner,
  }));

  it.each(programs)(
    'reports and compiles as one checked from nothing: $name',
    {
      timeout: longTestTimeout,
    },
    ({ text, runner }) => {
      const files = { main: text };
      const given = [files, undefined, undefined, runner] as const;
      expect(resultsOf(stdProgramOf(...given))).toEqual(resultsOf(stdProgramApart(...given)));
    },
  );
});
