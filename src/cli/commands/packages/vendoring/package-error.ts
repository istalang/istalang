/**
 * The package manager's one error channel: every refusal or failure, from a `git` call to a
 * manifest that can't be edited, is a `PackageError` thrown where it is found and reported once, at
 * the command's edge (`reportingPackageErrors`), with the exit code it carries.
 *
 * Its text often holds what someone else wrote, a dependency's URL or ref or `git`'s own output,
 * so control characters are stripped where it is written, and no terminal sequence a manifest
 * hides reaches the user's terminal.
 */

import { diagnose } from '../../../../compiler/compile.ts';
import type { Program } from '../../../../compiler/program/program.ts';
import { isControlCharacter } from '../../../../foundation/text/code-points.ts';
import { type CliEnvironment, type ExitCode, exitCodes } from '../../../command.ts';
import { reportDiagnostics } from '../../../report.ts';

/** What stopped a package command: its message, exit code, and a program whose diagnostics say more. */
export class PackageError extends Error {
  readonly exitCode: ExitCode;
  readonly program: Program | undefined;

  constructor(
    message: string,
    { exitCode = exitCodes.problems, program, cause }: PackageErrorOptions = {},
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.exitCode = exitCode;
    this.program = program;
  }
}

interface PackageErrorOptions {
  readonly exitCode?: ExitCode;
  /** A program whose diagnostics are the error's detail: a manifest or lock that doesn't read. */
  readonly program?: Program | undefined;
  readonly cause?: unknown;
}

/** `text` without the control characters a terminal could act on, its line breaks and tabs kept. */
function printable(text: string): string {
  return [...text]
    .filter(
      (character) => character === '\n' || character === '\t' || !isControlCharacter(character),
    )
    .join('');
}

/** Runs a package command, reporting the `PackageError` it throws; its exit code. */
export function reportingPackageErrors(
  environment: CliEnvironment,
  command: () => ExitCode,
): ExitCode {
  try {
    return command();
  } catch (error) {
    if (!(error instanceof PackageError)) {
      throw error;
    }
    if (error.program !== undefined) {
      reportDiagnostics(diagnose(error.program), environment.writeError);
    }
    const lines = printable(error.message).split('\n');
    environment.writeError(lines.map((line) => `ista: ${line}\n`).join(''));
    return error.exitCode;
  }
}
