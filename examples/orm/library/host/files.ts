/**
 * The externs of migrations/files.ista, for the `migrate` program `ista run` starts: the files of its package and what
 * it prints. A module is laid out by the toolchain's own formatter, so `ista fmt` finds nothing to change in it.
 */

import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { formatText } from 'istalang/formatter';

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
  '/pkg/migrations/files.writeModule(String, String)': (path: string, text: string): null => {
    const written = formatText(text);
    if (written === undefined) {
      throw new Error(`${path} would hold a syntax error:\n${text}`);
    }
    writeFileSync(resolve(packageRoot(), path), written);
    return null;
  },
  '/pkg/migrations/files.print(String)': (line: string): null => {
    process.stdout.write(`${line}\n`);
    return null;
  },
};
