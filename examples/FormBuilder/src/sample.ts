/**
 * What the app serves a sample form with. A sample's program is built with its browser function as
 * its one start (`npm run build:forms`), so the start is derived from the program, never spelled.
 */

import type { LiveProgram } from 'istalang/live';
import type { FormStart, Sources } from '../form-builder/renderer/form-session.ts';

export interface Sample {
  readonly title: string;
  readonly program: LiveProgram;
  /** Its params and user, as its demo starts it. */
  readonly arguments: readonly unknown[];
  readonly sources: Sources;
}

/** How `sample` starts: its program's one start. */
export function startOf(sample: Sample): FormStart {
  const [start, ...others] = sample.program.starts;
  if (start === undefined || others.length > 0) {
    throw new Error(
      `${sample.title} is built with ${sample.program.starts.length} starts, not one`,
    );
  }
  return { function: start, arguments: sample.arguments, sources: sample.sources };
}
