/**
 * `ista update [mount]`: resolve the root package's refs afresh (proposal 18, Commands), every
 * one or the one mount's and what it reaches, so a branch moves now and only now; then vendor,
 * write the sharing symlinks and print the renames they make.
 *
 * Exit codes: 0 when the packages are resolved and vendored; 1 when they can't be fetched or
 * resolved; 2 when the manifest can't be used as asked.
 */

import type { CommandDefinition } from '../../command.ts';
import { PackageError } from './vendoring/package-error.ts';
import { copiesAt, mountKeyOf, syncPackages } from './vendoring/sync.ts';

export const defineUpdateCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  cli
    .command('update')
    .description("resolve refs afresh, every link's or one mount's, then vendor")
    .argument('[mount]', 'the mount to update (default: every link)')
    .action((mount: string | undefined) => {
      const key = mount === undefined ? undefined : mountKeyOf(mount);
      exitWith(
        syncPackages(environment, {
          links: (manifest) => {
            if (mount !== undefined && (key === undefined || !manifest.links.has(key))) {
              throw new PackageError(`'${mount}' is no link of this package.`);
            }
            return { remove: new Set(), add: new Map() };
          },
          refreshed: key === undefined ? () => true : copiesAt(key),
          share: true,
        }),
      );
    });
};
