/**
 * What the optimizer (src/compiler/optimizer/) does to every program and suite of the corpus:
 * - **Shows the same:** a program lowered and left unoptimized shows the output, panic, trace and
 *   disposals in order its optimized one does; a suite's tests (the std's, FormBuilder's, the
 *   runtime's rules) end the same way run unoptimized and optimized. The one place code runs as
 *   lowering wrote it; every other test runs what the compiler gives, optimized.
 * - **Settles:** optimizing what it gave changes nothing, over every Definition, not one program's.
 *   The order entries come in changes nothing by construction (each is optimized alone); the
 *   std-reuse row lowers a program's entries in another order and compares the optimized hash.
 * - **Is valid:** the verifier finds nothing in any Definition it gives, suites' too.
 */

import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import { checkProgram } from '../../../src/compiler/checker/check.ts';
import { compileTests, mainOf, suitesOf } from '../../../src/compiler/compile.ts';
import { lower, lowerTests } from '../../../src/compiler/lowering/lower.ts';
import { optimize } from '../../../src/compiler/optimizer/index.ts';
import { encodeDefinition } from '../../../src/definition/definition.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { validationIssues } from '../../../src/definition/validation/index.ts';
import { testModuleSuffix } from '../../../src/foundation/language/well-known/testing.ts';
import { tempProject } from '../../../src/project/project.test-kit.ts';
import { loadProject } from '../../../src/project/project.ts';
import { findSources } from '../../../src/project/sources.ts';
import { ManualClock } from '../../../src/runtime/clock.ts';
import { runTests } from '../../../src/runtime/testing/run-tests.ts';
import { stdNatives } from '../../../src/stdlib/natives.ts';
import { observeCompiled } from '../../golden/pipeline/index.ts';
import type { ProgramSubject, SuiteSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf, observedOf } from '../swept.ts';

/** Holds that `definition` is verified and optimized already. */
function settledAndValid(definition: Definition): number {
  expect(validationIssues(definition)).toEqual([]);
  expect(optimize(definition)).toEqual(definition);
  return definition.functions.length;
}

async function programAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { program, entry, definition } = compiledOf(subject);
  const main = mainOf(program, entry);
  if (main === undefined) {
    throw new Error(`${subject.name} has no main.`);
  }
  const unoptimized = lower(checkProgram(program), main);
  expect(await observeCompiled(unoptimized, subject)).toEqual(await observedOf(subject));
  return settledAndValid(definition);
}

/** How each test of `definition` ends, by title, on a manual clock jumping to each wait. */
async function outcomesOf(definition: Definition): Promise<readonly string[]> {
  const clock = new ManualClock(1_000_000n);
  const found: string[] = [];
  for await (const { title, outcome } of runTests(encodeDefinition(definition), {
    natives: stdNatives,
    clock: { now: () => clock.now(), until: clock.until },
    timeout: 5000n,
  })) {
    found.push(
      `${title}: ${outcome.kind === 'failed' ? `failed: ${outcome.message}` : outcome.kind}`,
    );
  }
  return found;
}

async function suiteAlike(_: undefined, { subject }: { readonly subject: SuiteSubject }) {
  const { project, paths } = subject;
  const directory = 'files' in project ? tempProject(project.files) : project.directory;
  const modules = (paths.length > 0 ? paths : ['.']).flatMap((path) =>
    findSources(resolve(directory, path), testModuleSuffix).map((found) => join(found)),
  );
  const { program } = loadProject(directory, modules);
  const compiled = compileTests(program);
  if (compiled.kind !== 'compiled') {
    throw new Error(`${subject.name} doesn't compile its tests: ${compiled.kind}`);
  }
  const checker = checkProgram(program);
  const unoptimized = lowerTests(checker, suitesOf(program, checker));
  const optimized = await outcomesOf(compiled.definition);
  expect(optimized.length).toBeGreaterThan(0);
  expect(await outcomesOf(unoptimized)).toEqual(optimized);
  return settledAndValid(compiled.definition);
}

export const optimizing: Check = {
  holds: { stating: programAlike, example: programAlike, suite: suiteAlike },
};
