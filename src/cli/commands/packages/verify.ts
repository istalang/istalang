/**
 * `ista verify`: check the root package's `vendor/` against its lock (proposal 18, Vendoring),
 * typically in CI, so a hand edit to a vendored file is caught: every fetched copy's folder is
 * there, its vendored files (the one walk, project/vendor/package-files.ts, which also refuses a
 * symbolic link) hash to the lock's hash, and its manifest names the lock's name and version. A
 * package folder no entry names is reported too, since `ista vendor` would prune it.
 *
 * Exit codes: 0 when `vendor/` matches the lock; 1 when it doesn't, or the lock doesn't read.
 */

import type { CopyPath } from '../../../foundation/language/names/package-paths.ts';
import { contentHash, packageFolderOf } from '../../../packages/hash.ts';
import type { Locked } from '../../../packages/lock.ts';
import { lockFileName, packageRootOf } from '../../../project/package-root.ts';
import { readLock, readManifest } from '../../../project/packages/manifests.ts';
import { folderPathOf, isVendored } from '../../../project/vendor/vendored.ts';
import {
  type CliEnvironment,
  type CommandDefinition,
  type ExitCode,
  exitCodes,
} from '../../command.ts';
import { PackageError, reportingPackageErrors } from './vendoring/package-error.ts';
import { plainPackageFilesIn } from './vendoring/staged-package.ts';
import { vendoredFolders } from './vendoring/vendor-folders.ts';

export const defineVerifyCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  cli
    .command('verify')
    .description('check vendor/ against package-lock.ista')
    .action(() => {
      exitWith(reportingPackageErrors(environment, () => verify(environment)));
    });
};

function verify(environment: CliEnvironment): ExitCode {
  const root = packageRootOf(environment.cwd);
  const lock = readLock(root);
  if (lock.kind === 'invalid') {
    throw new PackageError(`${lockFileName} has errors.`, { program: lock.program });
  }
  const fetched = [...(lock.kind === 'read' ? lock.value : [])].flatMap(([copy, locked]) =>
    locked.source.kind === 'git' ? [{ copy, locked, hash: locked.source.hash }] : [],
  );
  const folders = new Set(fetched.map(({ locked }) => packageFolderOf(locked)));
  const problems = [
    ...fetched.flatMap((entry) => problemsOf(root, entry)),
    ...vendoredFolders(root)
      .filter((folder) => !folders.has(folder))
      .map((folder) => `${folder} is vendored but locked by no entry; \`ista vendor\` prunes it.`),
  ];
  if (problems.length > 0) {
    throw new PackageError(problems.join('\n'));
  }
  environment.write(`Verified ${folders.size} vendored package${folders.size === 1 ? '' : 's'}.\n`);
  return exitCodes.clean;
}

/** What is wrong with the folder a fetched copy is vendored in, against its entry and hash. */
function problemsOf(
  root: string,
  {
    copy,
    locked,
    hash,
  }: { readonly copy: CopyPath; readonly locked: Locked; readonly hash: string },
): readonly string[] {
  const folder = packageFolderOf(locked);
  if (!isVendored(root, folder)) {
    return [`${copy}: ${folder} is missing; \`ista vendor\` fetches it.`];
  }
  try {
    const path = folderPathOf(root, folder);
    const files = plainPackageFilesIn(path);
    const manifest = readManifest(path);
    const named =
      manifest.kind === 'read' &&
      manifest.value.name === locked.name &&
      manifest.value.version === locked.version;
    return [
      ...(contentHash(files) === hash
        ? []
        : [`${copy}: ${folder} differs from what was vendored.`]),
      ...(named
        ? []
        : [`${copy}: ${folder} isn't ${locked.name} ${locked.version} as the lock says.`]),
    ];
  } catch (error) {
    if (error instanceof PackageError) {
      return [`${copy}: ${error.message}`];
    }
    throw error;
  }
}
