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

import { expect } from 'vitest';
import { testProgramOf } from '../../../src/cli/commands/test.ts';
import { checkProgram } from '../../../src/compiler/checker/check.ts';
import { compileTests, mainOf, suitesOf } from '../../../src/compiler/compile.ts';
import { lower, lowerTests } from '../../../src/compiler/lowering/lower.ts';
import { optimize } from '../../../src/compiler/optimizer/index.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { validationIssues } from '../../../src/definition/validation/index.ts';
import { outcomesOf, reportsOfDefinition } from '../../../src/runtime/testing/testing.test-kit.ts';
import { observeCompiled, suiteDirectory } from '../../golden/pipeline/index.ts';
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

/** How each test of `definition` ends, by title, on a manual clock (the runtime's test kit). */
async function outcomesOfTests(definition: Definition): Promise<readonly string[]> {
  return outcomesOf(await reportsOfDefinition(definition));
}

async function suiteAlike(_: undefined, { subject }: { readonly subject: SuiteSubject }) {
  const { program, unloadable } = testProgramOf(suiteDirectory(subject.project), subject.paths);
  const compiled = compileTests(program);
  if (unloadable.length > 0 || compiled.kind !== 'compiled') {
    throw new Error(`${subject.name} doesn't compile its tests: ${compiled.kind}`);
  }
  const checker = checkProgram(program);
  const unoptimized = lowerTests(checker, suitesOf(program, checker));
  const optimized = await outcomesOfTests(compiled.definition);
  expect(optimized.length).toBeGreaterThan(0);
  expect(await outcomesOfTests(unoptimized)).toEqual(optimized);
  return settledAndValid(compiled.definition);
}

export const optimizing: Check = {
  holds: { stating: programAlike, example: programAlike, suite: suiteAlike },
};
