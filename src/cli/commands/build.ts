/**
 * `ista build [entry] --out <file> [--start <function>]… [--release]`: compile the program `entry`
 * names, a program of the package or a file's path (compile-entry.ts), to one JavaScript ES module,
 * which imports the runtime library as `istalang/live` and default-exports the program a host
 * starts (live/program.ts): its Definition's text and the code compiled from it, so starting it
 * compiles nothing. It runs in a browser or Node, its ista code too, the contexts it calls kept in
 * memory for the run.
 *
 * - `--start`, repeatable, keeps only the starts it names (§17.3): a key, or a function's name,
 *   which names its overloads; `main` is one only if named. Lowering then reaches only what they
 *   reach.
 * - `--release` builds for release (codegen/built-module.ts): no names, source locations or
 *   function keys, minified; its traces are empty (§12).
 *
 * Nothing is written unless the whole program checks clean. Diagnostics, warnings included, go to
 * the error stream as `check` renders them.
 * Exit codes: 0 when the module is written; 1 when the program has errors, declares no `main`, or
 * has no start a `--start` names; 2 when the entry can't be read or the module can't be written.
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { builtModule, releaseModule } from '../../codegen/built-module.ts';
import { encodeDefinition } from '../../definition/definition.ts';
import {
  type CliEnvironment,
  type CommandDefinition,
  type ExitCode,
  exitCodes,
} from '../command.ts';
import { compiledEntry } from '../compile-entry.ts';

interface BuildOptions {
  readonly out: string;
  readonly start: readonly string[];
  readonly release?: true;
}

/** `--start`'s names so far, with `name`. */
const collected = (name: string, names: readonly string[]): readonly string[] => [...names, name];

export const defineBuildCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  cli
    .command('build')
    .description("compile a program's live and simple code to a JavaScript module")
    .argument('[entry]', "a program of the package (default: main), or a file's path")
    .requiredOption('--out <file>', 'the JavaScript module to write')
    .option(
      '--start <function>',
      'keep only this start, by key or name; repeatable (default: every start)',
      collected,
      [],
    )
    .option('--release', 'leave out names and source locations, and minify')
    .action((entry: string | undefined, options: BuildOptions) => {
      exitWith(build(entry, options, environment));
    });
};

function build(
  entry: string | undefined,
  options: BuildOptions,
  environment: CliEnvironment,
): ExitCode {
  const compiled = compiledEntry(
    environment,
    entry,
    options.start.length === 0 ? undefined : options.start,
  );
  if ('exit' in compiled) {
    return compiled.exit;
  }
  const { definition } = compiled;
  const text =
    options.release === true
      ? releaseModule(definition)
      : builtModule(encodeDefinition(definition));
  const out = resolve(environment.cwd, options.out);
  try {
    writeFileSync(out, text);
  } catch (error) {
    environment.writeError(`ista: can't write ${out}: ${String(error)}\n`);
    return exitCodes.couldNotRun;
  }
  return exitCodes.clean;
}
