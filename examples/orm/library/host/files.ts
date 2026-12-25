/**
 * The externs of migrations/files.ista, for the `migrate` program `ista run` starts: the files of its package and what
 * it prints.
 */

import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';

/** The root of the package the program runs in: the nearest folder at or above this one with a manifest. */
function packageRoot(from: string = process.cwd()): string {
  if (existsSync(join(from, 'package.ista'))) {
    return from;
  }
  const above = dirname(from);
  if (above === from) {
    throw new Error(`No package.ista stands at or above ${process.cwd()}.`);
  }
  return packageRoot(above);
}

export default {
  '/pkg/migrations/files.filesIn(String)': (folder: string): readonly string[] => {
    const path = resolve(packageRoot(), folder);
    return existsSync(path) ? readdirSync(path) : [];
  },
  '/pkg/migrations/files.print(String)': (line: string): null => {
    process.stdout.write(`${line}\n`);
    return null;
  },
};
