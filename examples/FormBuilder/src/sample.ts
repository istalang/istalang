/**
 * What the app serves a sample form with. A sample's program is built from its demo with the demo's
 * `served` as its one start (`npm run FormBuilder:prepare`): the form's browser function with the
 * demo's params and user, giving the submitted value as JSON. So a sample states neither, and its start is
 * derived from the program, never spelled.
 */

import type { LiveProgram } from 'istalang/live';
import type { LucideIcon } from 'lucide-react';
import type { FormStart, Sources } from '../form-builder/renderer/form-session.ts';
import { library } from './library.ts';

export interface Sample {
  readonly title: string;
  /** What the form shows off, a line under its title in the picker. */
  readonly summary: string;
  readonly icon: LucideIcon;
  readonly program: LiveProgram;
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
  return { function: start, arguments: [], sources: sample.sources, library };
}
