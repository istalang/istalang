/**
 * How the CLI shows a program's diagnostics: each rendered with its source excerpt, then one
 * summary line. Every command that compiles reports through here, so `check` and `run` read the
 * same, related locations included. `check` writes them as its output; `run` keeps its output for the outcome and writes them
 * to the error stream. A path the command line names that loads no module is reported here too,
 * with why, so every command words it alike.
 */

import { FormatError } from '../definition/formats/format.ts';
import { isError, isProblem } from '../foundation/diagnostics/diagnostic.ts';
import { type Diagnosed, renderDiagnostics } from '../foundation/diagnostics/render.ts';
import type { Unloadable } from '../project/project.ts';
import { Refusal } from '../runtime/refusal.ts';

/** Writes every problem of `results`, each module's by its id, through `write`; how many of them are errors. */
export function reportDiagnostics(
  results: ReadonlyMap<string, Diagnosed>,
  write: (text: string) => void,
): number {
  const reports = renderDiagnostics(results, isProblem);
  const all = [...results.values()].flatMap((result) => result.diagnostics).filter(isProblem);
  const errors = all.filter(isError).length;
  if (reports.length > 0) {
    write(`${reports.join('\n\n')}\n\n${summary(errors, all.length - errors)}\n`);
  }
  return errors;
}

/** Writes, through `writeError`, each path a command line named that loads no module, and why. */
export function reportUnloadable(
  paths: readonly Unloadable[],
  writeError: (text: string) => void,
): void {
  writeError(
    paths.map(({ path, reason }) => `ista: ${unloadableMessages[reason](path)}\n`).join(''),
  );
}

/**
 * What `action` gives, or what `refused` makes of the message of a refusal it raised
 * (runtime/refusal.ts), such as a Definition the runtime can't run or an outcome without a JSON
 * form. Anything else the runtime throws is a bug in the toolchain and propagates with its stack.
 */
export async function unlessRefused<Result, Refused>(
  action: () => Result | Promise<Result>,
  refused: (message: string) => Refused,
): Promise<Result | Refused> {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof Refusal || error instanceof FormatError)) {
      throw error;
    }
    return refused(error.message);
  }
}

const unloadableMessages = {
  missing: (path) => `no such file: ${path}`,
  outside: (path) => `${path} lies outside the project, so no import path names it`,
  lockfile: (path) => `${path} is the lockfile, which the toolchain reads but no program holds`,
  nested: (path) => `${path} belongs to a package of its own, whose folder holds a package.ista`,
  unvendored: (path) =>
    `${path} lies in a dependency's folder but isn't one of the files it vendors (run \`ista verify\`)`,
  unnamed: (path) =>
    `${path} is no module: a path segment holds letters, digits, '_', '-' and '.', never first or last`,
} satisfies Record<Unloadable['reason'], (path: string) => string>;

function summary(errors: number, warnings: number): string {
  const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
  return `${counted(errors, 'error')}, ${counted(warnings, 'warning')}.`;
}
