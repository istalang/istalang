/**
 * `ista vendor`: make the root package's lock and `vendor/` match its manifests (proposal 18,
 * Vendoring), after a manifest is edited by hand or a fresh clone lacks a folder. A copy keeps its
 * pinned commit while its link still writes the same source, so nothing moves that `ista update`
 * didn't move; what is new or changed is fetched, and folders no entry names are pruned.
 *
 * Exit codes: 0 when the lock and `vendor/` match; 1 when the packages can't be fetched or
 * resolved; 2 when the manifest can't be read.
 */

import type { CommandDefinition } from '../../command.ts';
import { syncPackages } from './vendoring/sync.ts';

export const defineVendorCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  cli
    .command('vendor')
    .description('make package-lock.ista and vendor/ match the manifests')
    .action(() => {
      exitWith(syncPackages(environment, { refreshed: () => false, share: false }));
    });
};
