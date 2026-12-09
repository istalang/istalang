/**
 * A program lowered with folding off shows what it shows folded (src/compiler/lowering/tables/
 * folding/): each instance compiled concretely is the oracle for the shared entry it folds into.
 * Both claims folding rests on are held here, over every program: the foldable operands are all
 * an instance's code differs in that it reads, and nothing else reads a register's type beyond its
 * representation.
 *
 * A panic's frame is held by where it stands, not by its name: a shared entry's name spells `_`
 * where its instances' differ.
 */

import { expect } from 'vitest';
import { checkProgram } from '../../../src/compiler/checker/check.ts';
import { mainOf } from '../../../src/compiler/compile.ts';
import { lower } from '../../../src/compiler/lowering/lower.ts';
import type { Observation } from '../../golden/observation.ts';
import { observeCompiled } from '../../golden/pipeline/index.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf, observedOf } from '../swept.ts';

async function unfoldedAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { program, entry } = compiledOf(subject);
  const main = mainOf(program, entry);
  if (main === undefined) {
    throw new Error(`${subject.name} has no main.`);
  }
  const unfolded = lower(checkProgram(program), main, { fold: false });
  const shown = await observeCompiled(unfolded, subject);
  expect(placed(shown)).toEqual(placed(await observedOf(subject)));
  return 1;
}

/** `observation` with a panic's frame by its place alone. */
function placed(observation: Observation): Observation {
  const { ending } = observation;
  if (!('panic' in ending)) {
    return observation;
  }
  const { frame } = ending;
  return { ...observation, ending: { ...ending, frame: frame.slice(frame.lastIndexOf(' (')) } };
}

export const folding: Check = { holds: { stating: unfoldedAlike, example: unfoldedAlike } };
