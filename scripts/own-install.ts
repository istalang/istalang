/**
 * A checkout's install of its own. A git worktree nested in another checkout (`.work/<task>`) has no
 * `node_modules`, and everything still resolves: Node and npm walk up into the outer checkout's. But
 * the package's own name then resolves to the outer checkout, so an example or the site imports the
 * outer `dist`, npm scripts run the outer `ista`, and biome, which reads types only from an install
 * inside its project, checks no type-aware rule and reports nothing. A change only the worktree
 * holds would pass there untested.
 *
 * So what builds, type-checks, lints or tests refuses a checkout without one (`requireOwnInstall`),
 * and `npm run own-install` gives it one: the installed checkout's `node_modules`, the workspaces'
 * too, copied as clones where the file system makes them (APFS, Btrfs: seconds and no disk), since
 * the links in it are relative and so come to name the copy's checkout. With no other checkout to
 * copy, it is `npm ci`. A branch that changes its dependencies runs `npm install` afterwards, as in
 * any checkout.
 *
 * Rejected: giving the install while a refused command runs. A vitest that started from the outer
 * install would go on with two copies of itself, its own and the one tests import.
 * Rejected: a `node_modules` holding only a link to the package. Biome would still read no types.
 * Rejected: a link to the outer `node_modules`. The package's name would resolve to the outer
 * checkout, and biome follows no link out of its project.
 */

import { execFileSync } from 'node:child_process';
import { constants, cpSync, existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const installed = 'node_modules';

/** Caches of tools, which name the checkout that wrote them. */
const toolCaches = new Set(['.vite', '.cache']);

interface Manifest {
  readonly name: string;
  readonly workspaces?: readonly string[];
}

function manifestOf(checkout: string): Manifest {
  return JSON.parse(readFileSync(join(checkout, 'package.json'), 'utf8')) as Manifest;
}

/** Whether `checkout` has an install of its own, in which its package's name is `checkout`. */
export function ownsInstall(checkout: string): boolean {
  const install = join(checkout, installed);
  const self = join(install, manifestOf(checkout).name);
  return (
    lstatSync(install, { throwIfNoEntry: false })?.isDirectory() === true &&
    existsSync(self) &&
    realpathSync(self) === realpathSync(checkout)
  );
}

/** Throws, saying what to run, unless `checkout` has an install of its own. */
export function requireOwnInstall(checkout: string): void {
  if (!ownsInstall(checkout)) {
    throw new Error(
      `${checkout} has no install of its own, so it would build, lint and test another checkout's code: run 'npm run own-install' (scripts/own-install.ts).`,
    );
  }
}

/** Copies the install of `from`, its workspaces' too, into `into`, a checkout of the same repository. */
export function copyInstall(from: string, into: string): void {
  for (const folder of ['.', ...(manifestOf(from).workspaces ?? [])]) {
    const source = join(from, folder, installed);
    if (existsSync(source)) {
      cpSync(source, join(into, folder, installed), {
        recursive: true,
        mode: constants.COPYFILE_FICLONE,
        verbatimSymlinks: true,
        filter: (path) => !(dirname(path) === source && toolCaches.has(basename(path))),
      });
    }
  }
}

/** The repository's main checkout, which a worktree's `.git` names; undefined for that checkout itself. */
function mainCheckoutOf(checkout: string): string | undefined {
  const common = execFileSync(
    'git',
    ['-C', checkout, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
    { encoding: 'utf8' },
  ).trim();
  const main = dirname(common);
  return realpathSync(main) === realpathSync(checkout) ? undefined : main;
}

/** Gives `checkout` an install of its own, unless it has one. */
function giveOwnInstall(checkout: string): void {
  if (ownsInstall(checkout)) {
    return;
  }
  const main = mainCheckoutOf(checkout);
  if (main !== undefined && ownsInstall(main)) {
    copyInstall(main, checkout);
  } else {
    execFileSync('npm', ['ci'], { cwd: checkout, stdio: 'inherit' });
  }
  requireOwnInstall(checkout);
}

/** This checkout. */
export const thisCheckout = dirname(import.meta.dirname);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    try {
      requireOwnInstall(thisCheckout);
    } catch (error) {
      process.stderr.write(`${(error as Error).message}\n`);
      process.exitCode = 1;
    }
  } else {
    giveOwnInstall(thisCheckout);
  }
}
