/**
 * What the compiler does to a program beyond lowering it plainly changes nothing it shows. Every
 * program and suite of the corpus runs once more as lowering alone writes it, neither step taken:
 *
 * - **Optimized** (src/compiler/optimizer/): the program shows the output, panic, trace and
 *   disposals in order its plain build does; a suite's tests (the std's, FormBuilder's, the
 *   runtime's rules) end the same way run unoptimized and optimized.
 * - **Folded** (src/compiler/lowering/tables/folding/): each instance compiled concretely is the
 *   oracle for the shared entry it folds into. Both claims folding rests on are held here, over
 *   every program: the foldable operands are all an instance's code differs in that it reads, and
 *   nothing else reads a register's type beyond its representation.
 *
 * One plain build stands against both, since a program showing the same without either shows no
 * difference of one; a failure says which alone shows it. Code runs as lowering wrote it here and in
 * other-build.ts alone; every other test runs what the compiler gives. A panic's frame is held without the instance it
 * names: a shared entry's name spells `_` where its instances' differ.
 *
 * The optimizer's own promises are held beside it: optimizing what it gave changes nothing, over
 * every Definition, not one program's, and the verifier finds nothing in any Definition it gives,
 * suites' too. The order entries come in changes nothing by construction (each is optimized alone);
 * compile-order.ts lowers a program's entries in another order and compares the optimized bytes.
 */

import { isDeepStrictEqual } from 'node:util';
import { expect } from 'vitest';
import { checkProgram } from '../../../src/compiler/checker/wiring/program/program-checking.ts';
import { suitesOf } from '../../../src/compiler/compile.ts';
import { lowerStarts, lowerTests } from '../../../src/compiler/lowering/lower.ts';
import { optimize } from '../../../src/compiler/optimizer/index.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { validationIssues } from '../../../src/definition/validation/index.ts';
import { reportsOfDefinition } from '../../../src/runtime/testing/testing.test-kit.ts';
import type { Observation } from '../../golden/observation.ts';
import type { ProgramSubject, SuiteSubject } from '../../golden/subjects.ts';
import { outcomesOf } from '../../main-runs.test-kit.ts';
import {
  type Check,
  definitionHeld,
  observedOf,
  observedWith,
  oncePerDefinition,
  type Relowering,
  suiteCompiledOf,
} from '../swept.ts';

/** Holds that `definition` is verified and optimized already. */
const settledAndValid = oncePerDefinition((definition) => {
  expect(validationIssues(definition)).toEqual([]);
  expect(optimize(definition)).toEqual(definition);
  return definition.functions.length;
});

/** A program as lowering alone writes it; one function, so the sweep lowers each program so once (`reloweredOf`). */
export const plainly: Relowering = (checker, main) =>
  lowerStarts(checker, main, { fold: false }).definition;

/** The compiler's steps `plainly` leaves out, each left out alone. */
const without: Readonly<Record<string, Relowering>> = {
  optimizing: (checker, main) => lowerStarts(checker, main).definition,
  folding: (checker, main) => optimize(lowerStarts(checker, main, { fold: false }).definition),
};

async function programAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const shown = unnamed(await observedOf(subject));
  const differs = async (relowering: Relowering) =>
    !isDeepStrictEqual(unnamed(await observedWith(subject, { relowering })), shown);
  if (await differs(plainly)) {
    const steps = Object.entries(without);
    const changing = await Promise.all(steps.map(([, relowering]) => differs(relowering)));
    const named = steps.flatMap(([step], at) => (changing[at] === true ? [step] : []));
    expect(
      unnamed(await observedWith(subject, { relowering: plainly })),
      `changed by ${named.join(' and ') || 'optimizing and folding only together'}`,
    ).toEqual(shown);
  }
  return definitionHeld(subject, settledAndValid);
}

/** The type arguments and dictionary an instance's name spells (the banner). */
const instance = /<.*>/u;

/** `observation`, a panic's frame without the instance it names. */
function unnamed(observation: Observation): Observation {
  const { ending } = observation;
  return 'frame' in ending
    ? { ...observation, ending: { ...ending, frame: ending.frame.replace(instance, '') } }
    : observation;
}

/** How each test of `definition` ends, by title, on a manual clock (the runtime's test kit). */
async function outcomesOfTests(definition: Definition): Promise<readonly string[]> {
  return outcomesOf(await reportsOfDefinition(definition));
}

async function suiteAlike(_: undefined, { subject }: { readonly subject: SuiteSubject }) {
  const { program, definition } = suiteCompiledOf(subject);
  const checker = checkProgram(program);
  const unoptimized = lowerTests(checker, suitesOf(program, checker));
  const optimized = await outcomesOfTests(definition);
  expect(optimized.length).toBeGreaterThan(0);
  expect(await outcomesOfTests(unoptimized)).toEqual(optimized);
  return settledAndValid(definition);
}

export const plainBuild: Check = {
  holds: { stating: programAlike, example: programAlike, suite: suiteAlike },
};
