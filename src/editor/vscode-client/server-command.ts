/**
 * How the extension starts the language server: `ista lsp --stdio`, run in the workspace's first
 * folder, because the server serves the project of the directory it starts in.
 *
 * The executable is the `ista.server.path` setting when one is set. Otherwise it is the workspace's
 * own toolchain (`node_modules/.bin/ista`), so a project is checked by the version it depends on,
 * and failing that, `ista` from the PATH. A relative setting is spawned from the folder, so it
 * names a path inside it.
 *
 * On Windows the toolchain's executable is a `.cmd` script, which Node starts only through a shell,
 * so there the command runs through one, quoted, since a setting's path may hold spaces.
 *
 * Nothing here imports `vscode`, so a test can start what this returns without an editor.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import type { Executable } from 'vscode-languageclient/node';

/** The `ista lsp` process for a workspace whose first folder is `folder`, given the setting. */
export function serverExecutable(
  setting: string,
  folder: string | undefined,
  platform: NodeJS.Platform = process.platform,
): Executable {
  const command = istaCommand(setting, folder, platform);
  const cwd = folder === undefined ? {} : { cwd: folder };
  return platform === 'win32'
    ? { command: `"${command}"`, args: ['lsp', '--stdio'], options: { ...cwd, shell: true } }
    : { command, args: ['lsp', '--stdio'], options: cwd };
}

function istaCommand(setting: string, folder: string | undefined, platform: NodeJS.Platform) {
  if (setting !== '') {
    return setting;
  }
  const executable = platform === 'win32' ? 'ista.cmd' : 'ista';
  const local = folder === undefined ? undefined : join(folder, 'node_modules', '.bin', executable);
  return local !== undefined && existsSync(local) ? local : 'ista';
}
