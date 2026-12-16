/**
 * The combination space as whole programs, for the corpus sweep (../../golden/subjects.ts), so every
 * run mode it holds programs to holds generated ones too (docs/work/language-coverage/design.md §3,
 * §4): crashing at every await, copying every write, the ownership verifier's mutants, optimized
 * against unoptimized, the formatter's round trip.
 *
 * Each is a combined module (generated.ts) of slow's share of a generation's runs ending with a
 * value, a generation's compiled as one batch. A sweep subject is one module's text, which its checks
 * compile and format again, so a run needing modules beside its own stays out: the runner holds it
 * in base mode alone.
 */

import { combinable, combinedModules, outcomeOf } from './generated.ts';
import { generationsAt } from './generators.ts';

/** A combined program: its name, its text, and the outcome its run must end with. */
export interface CombinedProgram {
  readonly name: string;
  readonly text: string;
  readonly outcome: string;
}

/** A generation's combined programs, under its name. */
export interface CombinedGeneration {
  readonly name: string;
  readonly programs: readonly CombinedProgram[];
}

/** Every generation's runs ending with a value, at slow's share, as combined programs. */
export async function combinedGenerations(): Promise<readonly CombinedGeneration[]> {
  const generations = await generationsAt('slow');
  return generations.map(({ name, runs }) => ({
    name,
    programs: combinedModules(
      runs.filter((run) => combinable(run) && Object.keys(run.modules ?? {}).length === 0),
    ).map(({ text, order }, at) => ({
      name: `${name} #${at + 1}`,
      text,
      outcome: outcomeOf(order),
    })),
  }));
}
