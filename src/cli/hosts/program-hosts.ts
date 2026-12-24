/**
 * The externs `ista run` binds a program's to (§17.3): those of the host modules its manifest lists
 * for it, or of the one `--host` names in their place, a file's path from the working directory
 * whose keys are the root's.
 *
 * - **Only what is listed is loaded**, and only here: no other command, and no other program of the
 *   manifest, runs a line of a package's JavaScript, and an extern no listed module implements stops
 *   the start, named (runtime/run/externs.ts).
 * - A module of a linked package keys its externs as that package sees them
 *   (runtime/host/boundary/mounted-externs.ts); one of the root as every key is spelled.
 * - Two modules implementing one extern are a mistake of the manifest, reported there. It is known
 *   only once both are loaded, so running alone reports it.
 */

import { resolve } from 'node:path';
import { constantReadingOf } from '../../compiler/compile.ts';
import { heldPackages } from '../../compiler/program/held-packages.ts';
import { programModule } from '../../compiler/program/modules.ts';
import { rootCopy } from '../../foundation/language/names/package-paths.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { manifestConstant, programHostPath } from '../../packages/schema/codec/manifest.ts';
import { packageDiagnostics } from '../../packages/schema/diagnostics.ts';
import { rootManifest } from '../../project/package-root.ts';
import { hostFileOf } from '../../project/packages/host-files.ts';
import { diskFiles } from '../../project/project-files.ts';
import type { HostExterns } from '../../runtime/host/boundary/host-natives.ts';
import { mountedExterns } from '../../runtime/host/boundary/mounted-externs.ts';
import { Refusal } from '../../runtime/refusal.ts';
import { type CliEnvironment, type ExitCode, exitCodes } from '../command.ts';
import type { LoadedEntry } from '../compile-entry.ts';
import { reportDiagnostics } from '../report.ts';
import { loadHostModule } from './host-module.ts';

type ProgramExterns = { readonly externs: HostExterns } | { readonly exit: ExitCode };

/**
 * The externs of `entry`'s program: its hosts', or those of the module at `replacement`, where one is
 * given; or the exit code for why there are none, reported.
 */
export async function hostExternsOf(
  entry: LoadedEntry,
  replacement: string | undefined,
  environment: CliEnvironment,
): Promise<ProgramExterns> {
  if (replacement !== undefined) {
    const loaded = await loadHostModule(resolve(environment.cwd, replacement));
    return loaded.kind === 'loaded' ? loaded : unfit(loaded.problem, environment);
  }
  const hosts = entry.listed?.hosts ?? [];
  const loads = await Promise.all(hosts.map((host) => listedExterns(entry, host)));
  const externs: Record<string, HostExterns[string]> = {};
  const implementing = new Map<string, string>();
  for (const [index, host] of hosts.entries()) {
    const loaded = loads[index] ?? unreachable('Every host listed was loaded.');
    if (typeof loaded === 'string') {
      return unfit(loaded, environment);
    }
    for (const [key, extern] of Object.entries(loaded)) {
      const other = implementing.get(key);
      if (other !== undefined) {
        return repeated(entry, { index, host, other, key }, environment);
      }
      implementing.set(key, host);
      externs[key] = extern;
    }
  }
  return { externs };
}

/** The externs of `host`, as the manifest of `entry`'s package names it, keyed as the program's are; or why it has none. */
async function listedExterns(
  { program, place }: LoadedEntry,
  host: string,
): Promise<HostExterns | string> {
  const found = hostFileOf(host, place, diskFiles);
  if (typeof found === 'string') {
    return unreachable(`The manifest's check let '${host}' pass, which is a ${found}.`);
  }
  const loaded = await loadHostModule(found.file);
  if (loaded.kind === 'unfit') {
    return loaded.problem;
  }
  if (found.copy === rootCopy) {
    return loaded.externs;
  }
  try {
    return mountedExterns(loaded.externs, found.copy, heldPackages(program));
  } catch (error) {
    if (error instanceof Refusal) {
      return `${found.file}: ${error.message}`;
    }
    throw error;
  }
}

function unfit(problem: string, environment: CliEnvironment): ProgramExterns {
  environment.writeError(`ista: ${problem}\n`);
  return { exit: exitCodes.couldNotRun };
}

/** An extern two of a program's hosts implement: the later one, its place in the list, and the earlier. */
interface Repeated {
  readonly index: number;
  readonly host: string;
  readonly other: string;
  readonly key: string;
}

/** Reports at the manifest of `entry`'s package that two hosts implement one extern. */
function repeated(
  { program, listed }: LoadedEntry,
  { index, host, other, key }: Repeated,
  environment: CliEnvironment,
): ProgramExterns {
  const { value } = constantReadingOf(program, rootManifest, manifestConstant);
  if (value.kind !== 'computed' || listed === undefined) {
    return unreachable('A manifest listing hosts was read.');
  }
  const span = value.spanOf(programHostPath(listed.name, index));
  const { source } = programModule(program, rootManifest).tree;
  const diagnostics = [packageDiagnostics.repeatedExtern(span, host, other, key)];
  reportDiagnostics(new Map([[rootManifest, { source, diagnostics }]]), environment.writeError);
  return { exit: exitCodes.problems };
}
