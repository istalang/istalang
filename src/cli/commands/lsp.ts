/**
 * `ista lsp`: the language server (editor/lsp/server.ts), speaking LSP over standard input and
 * output for the project of the editor that starts it.
 *
 * Standard input and output are its one transport; editors pass `--stdio` to say so, which it
 * accepts. It runs until the client closes its input. The client's `exit` ends the process at once,
 * as the protocol has it.
 */

import { finished } from 'node:stream/promises';
import { type CommandDefinition, exitCodes } from '../command.ts';
import { type ConstantFuelOption, loadedSideRunner, withConstantFuel } from '../compile-entry.ts';

export const defineLspCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  withConstantFuel(
    cli
      .command('lsp')
      .description('run the language server over standard input and output')
      .option('--stdio', 'use standard input and output, the only transport'),
  ).action(async ({ constantFuel }: ConstantFuelOption) => {
    const [
      { createConnection, StreamMessageReader, StreamMessageWriter },
      { serveLanguage },
      sideRunner,
    ] = await Promise.all([
      import('vscode-languageserver/node'),
      import('../../editor/lsp/server.ts'),
      loadedSideRunner(constantFuel),
    ]);
    const { input, output } = environment.stdio;
    serveLanguage(
      createConnection(new StreamMessageReader(input), new StreamMessageWriter(output)),
      environment.cwd,
      sideRunner,
    );
    await finished(input);
    exitWith(exitCodes.clean);
  });
};
