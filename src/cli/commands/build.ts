/**
 * `ista build [entry] --out <file> [--start <function>]… [--release] [--interface <file>
 * [--const <name>]…]`: compile the program `entry` names, a program of the package or a file's path
 * (compile-entry.ts), to one JavaScript ES module, which imports the runtime library as
 * `istalang/live` and default-exports the program a host starts (live/program.ts): the code compiled
 * from its Definition and the run tables it reads, so starting it compiles nothing. It runs in a
 * browser or Node, its ista code too, the contexts it calls kept in memory for the run.
 *
 * - `--start`, repeatable, keeps only the starts it names (§17.3): a key, or a function's name,
 *   which names its overloads; `main` is one only if named. Lowering then reaches only what they
 *   reach.
 * - `--release` builds for release (codegen/build/built-module.ts): no names, source locations or
 *   function keys, minified; its traces are empty (§12). A use of a function marked
 *   `@BlocksRelease` (`todo()`), packages included, is reported as an error and builds nothing.
 * - `--interface` also writes the program's interface (program-interface.ts), of the module written
 *   beside it, from the same compilation; `--const`, repeatable, exports a top-level constant's
 *   value in it, by its qualified name or its name, every function it holds kept as a start, so a
 *   host's build of its wiring needs no `main`; with no `--start`, every start is kept besides.
 *
 * Nothing is written unless the whole program checks clean. Diagnostics, warnings included, go to
 * the error stream as `check` renders them.
 * A host starts what it builds by key, so a build needs no `main`.
 * Exit codes: 0 when the module is written; 1 when the program has errors, has no start a `--start`
 * names or constant a `--const` names, or a constant can't be exported; 2 when the entry can't be read or a file can't
 * be written.
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { InvalidArgumentError } from 'commander';
import { builtModule, releaseModule } from '../../codegen/build/built-module.ts';
import { interfaceFormat } from '../../definition/formats/interface.ts';
import type { Definition } from '../../definition/tables/index.ts';
import {
  type CliEnvironment,
  type CommandDefinition,
  type ExitCode,
  exitCodes,
} from '../command.ts';
import { compiledEntry } from '../compile-entry.ts';
import { programInterface } from '../program-interface.ts';
import { loadedSideRunner } from '../side-runner.ts';

interface BuildOptions {
  readonly out: string;
  readonly start: readonly string[];
  readonly release?: true;
  readonly interface?: string;
  readonly const: readonly string[];
  readonly constantFuel?: number;
}

/** `--constant-fuel`'s units, a whole number; refused otherwise. */
function fuelUnits(text: string): number {
  const units = Number(text);
  if (!Number.isSafeInteger(units) || units < 0) {
    throw new InvalidArgumentError('a whole number of fuel units');
  }
  return units;
}

/** A repeatable option's names so far, with `name`. */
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
    .option('--interface <file>', "also write the program's interface as JSON")
    .option(
      '--const <name>',
      "export this top-level constant's value in the interface; repeatable",
      collected,
      [],
    )
    .option(
      '--constant-fuel <units>',
      "the fuel each constant's call may spend as it is computed (default: 50000000)",
      fuelUnits,
    )
    .action(async (entry: string | undefined, options: BuildOptions) => {
      exitWith(await build(entry, options, environment));
    });
};

async function build(
  entry: string | undefined,
  options: BuildOptions,
  environment: CliEnvironment,
): Promise<ExitCode> {
  const starts = options.start.length === 0 ? undefined : options.start;
  if (options.interface === undefined && options.const.length > 0) {
    environment.writeError(
      'ista: --const exports a constant into --interface, which is missing.\n',
    );
    return exitCodes.problems;
  }
  const describe = options.interface === undefined ? undefined : { constants: options.const };
  const sideRunner = await loadedSideRunner(options.constantFuel);
  const compiled = compiledEntry(environment, entry, sideRunner, {
    starts,
    describe,
    release: options.release === true,
  });
  if ('exit' in compiled) {
    return compiled.exit;
  }
  const { definition, described } = compiled;
  if (described === undefined || options.interface === undefined) {
    return written(definition, options, environment);
  }
  const outcome = programInterface(described, sideRunner);
  if (outcome.kind === 'problems') {
    for (const { location, message } of outcome.problems) {
      environment.writeError(`ista: ${location}: ${message}.\n`);
    }
    return exitCodes.problems;
  }
  const module = written(definition, options, environment);
  return module === exitCodes.clean
    ? writtenFile(options.interface, interfaceFormat.write(outcome.value), environment)
    : module;
}

/** Writes `definition`'s module as `options` asks; the exit code. */
function written(
  definition: Definition,
  options: BuildOptions,
  environment: CliEnvironment,
): ExitCode {
  const text = options.release === true ? releaseModule(definition) : builtModule(definition);
  return writtenFile(options.out, text, environment);
}

/** Writes `text` to `file`, from the working folder; the exit code. */
function writtenFile(file: string, text: string, environment: CliEnvironment): ExitCode {
  const path = resolve(environment.cwd, file);
  try {
    writeFileSync(path, text);
  } catch (error) {
    environment.writeError(`ista: can't write ${path}: ${String(error)}\n`);
    return exitCodes.couldNotRun;
  }
  return exitCodes.clean;
}
