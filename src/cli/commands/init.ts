/**
 * `ista init`: make the directory `ista` runs in a package (proposal 18) by writing its manifest,
 * `package.ista`: named by the Git remote `origin` when it has one, versioned `0.1.0`, building
 * with the running toolchain's caret range, and `license` to fill in. A name the remote can't give
 * is a placeholder under `example.com`, so the manifest checks clean until it is edited. Inside
 * another package it still writes one, as asked, and warns that the folder leaves that package:
 * a folder holding its own manifest is a package of its own (project/package-root.ts).
 *
 * Exit codes: 0 when the manifest is written; 2 when there is one already, or it can't be written.
 */

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { packageNameOf, versionOf } from '../../packages/manifest.ts';
import { packageNameOfRemote } from '../../packages/remote-urls.ts';
import { manifestText } from '../../packages/schema/codec/manifest.ts';
import { isSystemError } from '../../project/errno.ts';
import { manifestFileName, packageRootOf } from '../../project/package-root.ts';
import { toolchainVersion } from '../../project/toolchain-version.ts';
import {
  type CliEnvironment,
  type CommandDefinition,
  type ExitCode,
  exitCodes,
} from '../command.ts';

export const defineInitCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  cli
    .command('init')
    .description('make this directory a package by writing its package.ista')
    .action(() => {
      exitWith(init(environment));
    });
};

function init(environment: CliEnvironment): ExitCode {
  const { cwd } = environment;
  const file = join(cwd, manifestFileName);
  const enclosing = packageRootOf(cwd);
  try {
    writeFileSync(file, starterManifest(environment.cwd), { flag: 'wx' });
  } catch (error) {
    environment.writeError(
      isSystemError(error) && error.code === 'EEXIST'
        ? `ista: ${manifestFileName} is here already.\n`
        : `ista: can't write ${file}: ${String(error)}\n`,
    );
    return exitCodes.couldNotRun;
  }
  if (enclosing !== resolve(cwd)) {
    environment.writeError(
      `ista: warning: this folder lay in the package at ${enclosing}; it is a package of its own now, so that package leaves it out.\n`,
    );
  }
  environment.write(`Wrote ${manifestFileName}.\n`);
  return exitCodes.clean;
}

/** The manifest `ista init` writes for the package at `directory`, formatted. */
function starterManifest(directory: string): string {
  const [major, minor] = toolchainVersion().split('.');
  return manifestText({
    name: packageNameOf(nameOf(directory)) ?? unreachable('A starter name is a package name.'),
    version: versionOf('0.1.0') ?? unreachable('0.1.0 is a version.'),
    ista: `^${major}.${minor}`,
    license: 'UNLICENSED',
    description: '',
    authors: [],
    keywords: [],
    homepage: undefined,
    programs: new Map(),
    links: new Map(),
  });
}

/** The package's name: its Git remote's, else a placeholder from the directory's name. */
function nameOf(directory: string): string {
  return packageNameOfRemote(originOf(directory) ?? '') ?? placeholderName(directory);
}

/** The URL of the Git remote `origin` of `directory`'s repository; undefined without one. */
function originOf(directory: string): string | undefined {
  try {
    return execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: directory,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return undefined;
  }
}

/** A run of characters no name segment holds, and dashes leading a segment. */
const unnamed = /[^A-Za-z0-9_-]+/gu;
const leadingDashes = /^-+/u;

/** `example.com/your-name/<directory>`, the directory's name made a path segment. */
function placeholderName(directory: string): string {
  const segment = basename(directory).replaceAll(unnamed, '-').replace(leadingDashes, '');
  return `example.com/your-name/${segment === '' ? 'package' : segment}`;
}
