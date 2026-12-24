/**
 * The `ista` command line: commander, with one module per subcommand listed in `commands`.
 *
 * Commander parses arguments and writes help and usage errors; it is configured never to exit
 * the process, so `runCli` always returns the exit code. A subcommand reports its own code. Exit
 * code 2 means the command couldn't run as asked: a usage error from commander (unknown command,
 * missing argument), or a file the system refused to read. Any other exception is a bug in the
 * toolchain and propagates with its stack.
 *
 * Every command's module is imported for every command, for its definition, so a subsystem
 * checking never loads (the language server, the runtime, the std natives) is imported in the
 * actions that run it: `ista check` loads no more than checking needs.
 */

import { Command, CommanderError } from 'commander';
import { isSystemError } from '../project/errno.ts';
import { toolchainVersion } from '../project/toolchain-version.ts';
import {
  type CliEnvironment,
  type CommandDefinition,
  type ExitCode,
  exitCodes,
} from './command.ts';
import { defineBuildCommand } from './commands/build.ts';
import { defineCheckCommand } from './commands/check.ts';
import { defineFmtCommand } from './commands/fmt.ts';
import { defineInitCommand } from './commands/init.ts';
import { defineLspCommand } from './commands/lsp.ts';
import { defineAddCommand } from './commands/packages/add.ts';
import { defineRemoveCommand } from './commands/packages/remove.ts';
import { defineUpdateCommand } from './commands/packages/update.ts';
import { defineVendorCommand } from './commands/packages/vendor.ts';
import { defineVerifyCommand } from './commands/packages/verify.ts';
import { defineRunCommand } from './commands/run.ts';
import { defineTestCommand } from './commands/test.ts';

const commands: readonly CommandDefinition[] = [
  defineAddCommand,
  defineBuildCommand,
  defineCheckCommand,
  defineFmtCommand,
  defineInitCommand,
  defineLspCommand,
  defineRemoveCommand,
  defineRunCommand,
  defineTestCommand,
  defineUpdateCommand,
  defineVendorCommand,
  defineVerifyCommand,
];

/** Runs `ista` with `args` (without the node and script paths); resolves to the exit code. */
export async function runCli(
  args: readonly string[],
  environment: CliEnvironment,
): Promise<ExitCode> {
  let exitCode: ExitCode = exitCodes.clean;
  const cli = new Command('ista')
    .description('Toolchain for Istalang')
    .version(toolchainVersion())
    .exitOverride()
    .configureOutput({
      writeOut: (text) => environment.write(text),
      writeErr: (text) => environment.writeError(text),
    });
  const dashes = args.indexOf('--');
  const context = {
    environment,
    afterDashes: dashes < 0 ? [] : args.slice(dashes + 1),
    exitWith: (code: ExitCode) => {
      exitCode = code;
    },
  };
  for (const define of commands) {
    define(cli, context);
  }
  try {
    await cli.parseAsync([...args], { from: 'user' });
  } catch (error) {
    if (error instanceof CommanderError) {
      return error.exitCode === exitCodes.clean ? exitCodes.clean : exitCodes.couldNotRun;
    }
    if (!isSystemError(error)) {
      throw error;
    }
    environment.writeError(`ista: ${error.message}\n`);
    return exitCodes.couldNotRun;
  }
  return exitCode;
}
