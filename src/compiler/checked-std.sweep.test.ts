/**
 * A program taking over what is checked already of the std (`overCheckedStd`) reports, and compiles
 * to, what it does checked from nothing: what lets a day's tests check the std once per worker. A
 * program in memory, a project of several modules and a std module's own suite, whose module is the
 * one taken over, each load another way.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sampledByChapter } from '../../test/conformance/harness/sample.ts';
import { invalidPrograms, runPrograms } from '../../test/conformance/harness/tree.ts';
import { formBuilder, sampleForms } from '../../test/form-builder.ts';
import { loadedApart, loadedAt } from '../../test/golden/pipeline/index.ts';
import { longTestTimeout } from '../../test/timeouts.ts';
import { testProgramOf } from '../cli/commands/test.ts';
import { encodeDefinition } from '../definition/definition.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import { toolchainFile } from '../project/toolchain-files.ts';
import { testSideRunner } from '../runtime/host/side-program.test-kit.ts';
import { overCheckedStd, stdProgramApart, stdProgramOf } from './binder/bind.test-kit.ts';
import { compileProgram, compileTests, diagnose } from './compile.ts';
import { idOf } from './program/program.test-kit.ts';
import type { Program } from './program/program.ts';

/** What `program` reports in every module, the std's too, and the Definition `compile` gives. */
function resultsOf(
  program: Program,
  compile: (program: Program) => ReturnType<typeof compileProgram | typeof compileTests>,
) {
  const compiled = compile(program);
  return {
    diagnostics: [...diagnose(program)].map(([id, { diagnostics }]) => [id, diagnostics]),
    compiled: compiled.kind === 'compiled' ? encodeDefinition(compiled.definition) : compiled,
  };
}

const main = (program: Program) => compileProgram(program, idOf('main'));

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
      expect(resultsOf(stdProgramOf(...given), main)).toEqual(
        resultsOf(stdProgramApart(...given), main),
      );
    },
  );

  it('reports and compiles as one checked from nothing: a form of FormBuilder', {
    timeout: longTestTimeout,
  }, () => {
    const [form] = sampleForms();
    const path = form?.demo ?? unreachable('FormBuilder samples no form.');
    const given = [formBuilder, path, readFileSync(`${formBuilder}${path}`, 'utf8')] as const;
    const [over, apart] = [loadedAt(...given), loadedApart(...given)];
    const demo = (program: Program) => compileProgram(program, over.id);
    expect(resultsOf(over.program, demo)).toEqual(resultsOf(apart.program, demo));
  });

  it('reports and compiles as one checked from nothing: the suite of std:regex', {
    timeout: longTestTimeout,
  }, () => {
    const suite = (std?: Program) =>
      testProgramOf(toolchainFile('src/stdlib/'), ['regex'], testSideRunner, std);
    const { program } = overCheckedStd(testSideRunner, suite);
    const results = resultsOf(program, compileTests);
    expect(results.compiled).toHaveProperty('hash');
    expect(results).toEqual(resultsOf(suite().program, compileTests));
  });
});
