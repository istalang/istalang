/**
 * `ista add <mount> <url>[#ref]`: link a dependency at a mount of the root package (proposal 18,
 * Commands), vendor it and what it reaches, and write the sharing symlinks. Without a ref, the
 * link takes the repository's latest semver tag, or its default branch when it has none, and that
 * ref is what the manifest says from then on.
 *
 * Exit codes: 0 when the package is linked and vendored; 1 when it can't be fetched or resolved;
 * 2 when the manifest can't be used as asked.
 */

import type { Source } from '../../../packages/manifest.ts';
import type { CliEnvironment, CommandDefinition } from '../../command.ts';
import { defaultRefOf } from './vendoring/git.ts';
import { PackageError } from './vendoring/package-error.ts';
import { copiesAt, mountKeyOf, syncPackages } from './vendoring/sync.ts';

export const defineAddCommand: CommandDefinition = (cli, { environment, exitWith }) => {
  cli
    .command('add')
    .description('link a dependency at a mount, then vendor it')
    .argument('<mount>', 'where the package is mounted, such as /lib/forms')
    .argument('<url>', 'its Git repository, with #ref for a tag, branch or commit')
    .action((mount: string, url: string) => {
      const key = mountKeyOf(mount);
      exitWith(
        syncPackages(environment, {
          links: (manifest) => {
            if (key === undefined) {
              throw new PackageError(
                `'${mount}' is no mount: write /<root>/<name>, such as /lib/forms.`,
              );
            }
            if (manifest.links.has(key)) {
              throw new PackageError(
                `${key} is linked already: \`ista update ${key}\` moves it, \`ista remove ${key}\` drops it.`,
              );
            }
            return { remove: new Set(), add: new Map([[key, gitSourceOf(url, environment)]]) };
          },
          refreshed: key === undefined ? () => false : copiesAt(key),
          share: true,
        }),
      );
    });
};

/** The Git source `url` names, its ref after `#` or the repository's default one. */
function gitSourceOf(url: string, environment: CliEnvironment): Source {
  const hash = url.lastIndexOf('#');
  const repository = hash < 0 ? url : url.slice(0, hash);
  const remote = {
    url: repository,
    namedByRoot: true,
    localRepositories: environment.localRepositories,
  };
  const ref = hash < 0 ? defaultRefOf(remote) : url.slice(hash + 1);
  return { kind: 'git', url: repository, ref, dir: '' };
}
