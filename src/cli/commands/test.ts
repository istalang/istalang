/**
 * `ista test [paths…]` (§18): compile the test modules under the given files and directories, or
 * under the project root without any, into one program, and run each test of every `@Suite`
 * function in a fresh instance on a fresh runtime (runtime/testing/). Nothing runs unless the
 * test modules and the code they use check clean; diagnostics go to the error stream as `check` renders them.
 *
 * The output is one line per test, its mark and full title, a failure followed by its message,
 * trace and the log records its instances committed, then a count. A test waiting on a timer waits
 * on real time, unless it mocked time.
 * Exit codes: 0 when every test that ran passed; 1 when a module has errors, a test fails or no
 * test was found; 2 when a path can't be read or the options don't fit.
 */

import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkerOf, compileTests } from '../../compiler/compile.ts';
import type { Program } from '../../compiler/program/program.ts';
import { encodeDefinition } from '../../definition/definition.ts';
import type { SideProgramRunner } from '../../definition/run/side-programs.ts';
import { testModuleSuffix } from '../../foundation/language/well-known/testing.ts';
import { packageRootOf } from '../../project/package-root.ts';
import { loadProject } from '../../project/project.ts';
import { findSources } from '../../project/sources.ts';
import { realTime } from '../../runtime/clock.ts';
import type { TestReport } from '../../runtime/testing/run-tests.ts';
import {
  type CliEnvironment,
  type CommandDefinition,
  type ExitCode,
  exitCodes,
} from '../command.ts';
import { type ConstantFuelOption, loadedSideRunner, withConstantFuel } from '../compile-entry.ts';
import { logLine } from '../log-lines.ts';
import { reportDiagnostics, reportUnloadable } from '../report.ts';

interface TestOptions extends ConstantFuelOption {
  readonly filter?: string;
  readonly timeout: string;
}

/** How long a test may run by default, in milliseconds (§18). */
const defaultTimeout = '5000';

/** A `--timeout`: a whole number of milliseconds. */
const milliseconds = /^\d+$/u;

const marks: Record<TestReport['outcome']['kind'], string> = {
  passed: '✓',
  failed: '✗',
  skipped: '-',
  failing: 'x',
};

export const defineTestCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  withConstantFuel(
    cli
      .command('test')
      .description("run the tests of the program's test modules")
      .argument('[paths...]', 'test modules, or directories to find them in (default: the project)')
      .option('--filter <text>', 'run only the tests whose full title contains this')
      .option('--timeout <ms>', 'how long one test may run', defaultTimeout),
  ).action(async (paths: string[], options: TestOptions) => {
    exitWith(await testModules(paths, options, environment));
  });
};

/** Runs the tests of the test modules `paths` name, as `ista test` does; its exit code. */
async function testModules(
  paths: readonly string[],
  options: TestOptions,
  environment: Pick<CliEnvironment, 'cwd' | 'write' | 'writeError' | 'snapshot'>,
): Promise<ExitCode> {
  const timeout = milliseconds.test(options.timeout) ? BigInt(options.timeout) : undefined;
  if (timeout === undefined || timeout === 0n) {
    environment.writeError(
      `ista: --timeout takes a number of milliseconds, not ${options.timeout}.\n`,
    );
    return exitCodes.couldNotRun;
  }
  const sideRunner = await loadedSideRunner(options.constantFuel);
  const { snapshot } = environment;
  const { program, unloadable } = testProgramOf(environment.cwd, paths, sideRunner, snapshot);
  if (unloadable.length > 0) {
    reportUnloadable(unloadable, environment.writeError);
    return exitCodes.couldNotRun;
  }
  if (snapshot !== undefined) {
    checkerOf(program, { previous: snapshot, tentative: true });
  }
  const compiled = compileTests(program);
  reportDiagnostics(compiled.diagnostics, environment.writeError);
  if (compiled.kind !== 'compiled') {
    if (compiled.kind === 'noTests') {
      environment.writeError('ista: no test found.\n');
    }
    return exitCodes.problems;
  }
  const [{ runTests }, { stdNatives }] = await Promise.all([
    import('../../runtime/testing/run-tests.ts'),
    import('../../stdlib/natives.ts'),
  ]);
  const counts = { passed: 0, failed: 0, skipped: 0, failing: 0 };
  for await (const report of runTests(encodeDefinition(compiled.definition), {
    natives: stdNatives,
    clock: realTime,
    timeout,
    ...(options.filter === undefined ? {} : { filter: options.filter }),
  })) {
    counts[report.outcome.kind] += 1;
    environment.write(reportOf(report));
  }
  const failing = counts.failing === 0 ? '' : `, ${counts.failing} failing as marked`;
  environment.write(
    `${counts.passed} passed, ${counts.failed} failed, ${counts.skipped} skipped${failing}.\n`,
  );
  return counts.failed > 0 || counts.passed + counts.failed + counts.failing === 0
    ? exitCodes.problems
    : exitCodes.clean;
}

/**
 * A test's lines: its mark and title, then a failure's message, trace and the log records its
 * instances committed, indented, or why a test marked failing is.
 */
function reportOf({ title, outcome }: TestReport): string {
  const line = `${marks[outcome.kind]} ${title}\n`;
  if (outcome.kind === 'failing') {
    return `${line}    ${outcome.reason}\n`;
  }
  if (outcome.kind !== 'failed') {
    return line;
  }
  const detail = [
    outcome.message,
    ...outcome.trace.split('\n'),
    ...outcome.logs.map(logLine),
  ].filter((each) => each !== '');
  return `${line}${detail.map((each) => `    ${each}\n`).join('')}`;
}

/**
 * The program of the test modules `paths` name in `cwd`, the package's own without any, as `ista
 * test` loads it, and what it couldn't load, a path naming nothing among them.
 */
export function testProgramOf(
  cwd: string,
  paths: readonly string[],
  sideRunner: SideProgramRunner,
  previous?: Program,
) {
  const found = testModulesOf(cwd, paths.length > 0 ? paths : [packageRootOf(cwd)]);
  const { program, unloadable } = loadProject(cwd, found.modules, { sideRunner, previous });
  const missing = found.missing.map((path) => ({ path, reason: 'missing' as const }));
  return { program, unloadable: [...missing, ...unloadable] };
}

/** The test modules `paths` name: each file as given, each directory's test modules. */
function testModulesOf(
  cwd: string,
  paths: readonly string[],
): { readonly modules: readonly string[]; readonly missing: readonly string[] } {
  const modules: string[] = [];
  const missing: string[] = [];
  for (const path of paths) {
    const stats = statSync(resolve(cwd, path), { throwIfNoEntry: false });
    if (stats?.isDirectory() === true) {
      modules.push(...findSources(resolve(cwd, path), testModuleSuffix));
    } else if (stats?.isFile() === true) {
      modules.push(path);
    } else {
      missing.push(path);
    }
  }
  return { modules, missing };
}
