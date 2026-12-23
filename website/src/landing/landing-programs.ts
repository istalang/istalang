/**
 * The programs the landing shows, each a part of a file under `programs/`, coloured by the
 * compiler. Its package is checked and tested whole, so nothing here can be out of date.
 */

import { programPart } from '../docs/program-parts.ts';
import { coloredLines } from './code/colored-lines.ts';
import type { Lines } from './code/lines.ts';

const files: Readonly<Record<string, string>> = import.meta.glob('../../programs/*/*', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The part `name` of `file`, a path under `programs/`. */
export function landingProgram(file: string, name: string): string {
  const text = files[`../../programs/${file}`];
  if (text === undefined) {
    throw new Error(`There is no program ${file}.`);
  }
  return programPart(text, name);
}

export const landingLines = (file: string, name: string): Lines =>
  coloredLines(landingProgram(file, name));
