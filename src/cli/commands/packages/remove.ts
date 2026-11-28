/**
 * `ista remove <mount>`: unlink a dependency of the root package (proposal 18, Commands), with
 * every link of the root that leads into it, the chained overrides through it and the symlinks to
 * it, then make the lock and `vendor/` match, pruning what nothing reaches now.
 *
 * Exit codes: 0 when the link is gone and the rest vendored; 1 when the packages left can't be
 * resolved; 2 when the manifest can't be used as asked.
 */

import { copyAt, type LinkKey } from '../../../foundation/language/names/package-paths.ts';
import type { CommandDefinition } from '../../command.ts';
import { PackageError } from './vendoring/package-error.ts';
import { copiesAt, mountKeyOf, syncPackages } from './vendoring/sync.ts';

export const defineRemoveCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  cli
    .command('remove')
    .description('unlink a dependency, then prune what nothing reaches')
    .argument('<mount>', 'the mount to unlink, such as /lib/forms')
    .action((mount: string) => {
      const key = mountKeyOf(mount);
      exitWith(
        syncPackages(environment, {
          links: (manifest) => {
            if (key === undefined || !manifest.links.has(key)) {
              throw new PackageError(`'${mount}' is no link of this package.`);
            }
            const reached = copiesAt(key);
            const leadsInto = (written: LinkKey) => reached(copyAt(written));
            const removed = [...manifest.links].filter(
              ([written, source]) =>
                leadsInto(written) || (source.kind === 'symlink' && leadsInto(source.path)),
            );
            return { remove: new Set(removed.map(([written]) => written)), add: new Map() };
          },
          refreshed: () => false,
          share: false,
        }),
      );
    });
};
