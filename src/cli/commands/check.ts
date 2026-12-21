/**
 * `ista check [files…]`: report every problem the compiler finds in the given modules and in
 * everything they import, without running anything.
 *
 * With no files, every `.ista` file under the project root is a root (§13.1). Exit codes: 0 when
 * there are no errors (warnings alone don't fail a check), 1 when there are, and 2 when a named
 * file can't be read, which is a mistake in the command line rather than in the code.
 */

import { diagnose } from '../../compiler/compile.ts';
import { loadProject } from '../../project/project.ts';
import { findProjectSources } from '../../project/sources.ts';
import {
  type CliEnvironment,
  type CommandDefinition,
  type ExitCode,
  exitCodes,
} from '../command.ts';
import { type ConstantFuelOption, loadedSideRunner, withConstantFuel } from '../compile-entry.ts';
import { reportDiagnostics, reportUnloadable } from '../report.ts';

export const defineCheckCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  withConstantFuel(
    cli
      .command('check')
      .description('report problems in modules and everything they import')
      .argument('[files...]', 'modules to check (default: every .ista file in the project)'),
  ).action(async (files: string[], options: ConstantFuelOption) => {
    exitWith(await check(files, options, environment));
  });
};

async function check(
  files: readonly string[],
  { constantFuel }: ConstantFuelOption,
  environment: CliEnvironment,
): Promise<ExitCode> {
  const { cwd } = environment;
  const { program, unloadable } = loadProject(
    cwd,
    files.length > 0 ? files : findProjectSources(cwd),
    { sideRunner: await loadedSideRunner(constantFuel) },
  );
  if (unloadable.length > 0) {
    reportUnloadable(unloadable, environment.writeError);
    return exitCodes.couldNotRun;
  }
  return reportDiagnostics(diagnose(program), environment.write) > 0
    ? exitCodes.problems
    : exitCodes.clean;
}
