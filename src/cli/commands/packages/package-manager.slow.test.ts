/**
 * The package manager as `ista` users meet it (proposal 18, Commands and Vendoring), against Git
 * repositories on disk reached by `file://` URLs: what `add` pins, what moves only on `update`,
 * how `vendor/` is laid out and pruned, what `verify` catches, the sharing `add` writes and the
 * renames it prints, and what is refused because a manifest someone else wrote asked for it.
 *
 * Each test runs the package manager over Git repositories, command after command: long-limit work
 * (test/timeouts.ts).
 */

import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../test/timeouts.ts';
import { tempProject } from '../../../project/project.test-kit.ts';
import { ista } from '../../cli.test-kit.ts';
import { testRepository } from './vendoring/git.test-kit.ts';

/** A manifest of `name` at `version`, with link lines (already indented) after its fields. */
function manifest(name: string, version: string, ...links: string[]): string {
  return [
    "import Package from '/std/package'",
    'const package = Package:',
    `  name: "${name}"`,
    `  version: "${version}"`,
    '  ista: "*"',
    '  license: "MIT"',
    ...(links.length === 0 ? [] : ['  links:', ...links.map((link) => `    ${link}`)]),
    '',
  ].join('\n');
}

/** A package's files: its manifest, a license and one module. */
function packageFiles(name: string, version: string, module = 'fn hello() -> Int: 1\n') {
  return {
    'package.ista': manifest(name, version),
    [licenseFile]: 'MIT\n',
    'hello.ista': module,
  };
}

const licenseFile = 'LICENSE';
const hashSuffix = /-[0-9a-f]{8}$/u;

/** The vendor folder of forms 1.5.0, its hash whatever it is. */
const forms150Folder = /^github.com\/owner\/forms@1.5.0-[0-9a-f]{8}$/u;

const app = () => tempProject({ 'package.ista': manifest('github.com/acme/app', '0.1.0') });

const lockOf = (root: string) => readFileSync(join(root, 'package-lock.ista'), 'utf8');

/** The package folders under `root`'s vendor/, relative to it. */
function vendored(root: string): readonly string[] {
  if (!existsSync(join(root, 'vendor'))) {
    return [];
  }
  return readdirSync(join(root, 'vendor'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.includes('@'))
    .map((entry) => join(entry.parentPath, entry.name).slice(join(root, 'vendor').length + 1))
    .sort();
}

describe('ista add', { timeout: slowTestTimeout }, () => {
  it('pins the latest semver tag when no ref is given, and writes it to the manifest', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.4.0'));
    forms.tag('v1.4.0');
    const latest = forms.commit({ 'package.ista': manifest('github.com/owner/forms', '1.5.0') });
    forms.tag('v1.5.0');
    forms.commit({ 'package.ista': manifest('github.com/owner/forms', '2.0.0-dev') });
    const root = app();
    const run = await ista(root, 'add', '/lib/forms', forms.url);
    expect(run.err).toBe('');
    expect(run.code).toBe(0);
    const written = readFileSync(join(root, 'package.ista'), 'utf8');
    expect(written).toContain(`url: "${forms.url}"`);
    expect(written).toContain('ref: "v1.5.0"');
    expect(lockOf(root)).toContain(`commit: "${latest}"`);
    expect(vendored(root)).toEqual([expect.stringMatching(forms150Folder)]);
  });

  it('takes the default branch when the repository has no semver tag', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    forms.tag('release-1');
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', forms.url)).code).toBe(0);
    expect(readFileSync(join(root, 'package.ista'), 'utf8')).toContain('ref: "main"');
  });

  it('refuses a ref the repository lacks and leaves the manifest as it was', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const root = app();
    const before = readFileSync(join(root, 'package.ista'), 'utf8');
    const run = await ista(root, 'add', '/lib/forms', `${forms.url}#nope`);
    expect(run.code).toBe(1);
    expect(readFileSync(join(root, 'package.ista'), 'utf8')).toBe(before);
  });

  it('pins a branch or a commit as asked', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const first = forms.commit({ 'extra.ista': 'fn extra() -> Int: 2\n' });
    forms.commit({ 'extra.ista': 'fn extra() -> Int: 3\n' });
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    expect((await ista(root, 'add', '/lib/old', `${forms.url}#${first}`)).code).toBe(0);
    expect(lockOf(root)).toContain(`commit: "${first}"`);
  });

  it('refuses a ref that git would read as an option', async () => {
    const root = app();
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const ref = await ista(root, 'add', '/lib/x', `${forms.url}#--upload-pack=evil`);
    expect(ref.code).toBe(1);
    expect(ref.err).toContain('no Git ref');
  });

  it('refuses a package whose sources are symbolic links', async () => {
    const evil = testRepository(packageFiles('github.com/owner/evil', '1.0.0'));
    const repository = new URL(evil.url).pathname;
    symlinkSync('/etc/hosts', join(repository, 'leak.ista'));
    evil.git('add', 'leak.ista');
    evil.git('commit', '-q', '-m', 'link');
    const root = app();
    const run = await ista(root, 'add', '/lib/evil', `${evil.url}#main`);
    expect(run.code).toBe(1);
    expect(run.err).toContain('symbolic link');
  });

  it('lists the externs a new package declares', async () => {
    const host = testRepository(
      packageFiles('github.com/owner/host', '1.0.0', 'extern fn charge(card: String) -> Int\n'),
    );
    const root = app();
    const run = await ista(root, 'add', '/lib/host', `${host.url}#main`);
    expect(run.out).toContain('/lib/host declares what its host must provide');
    expect(run.out).toContain('hello: extern fn charge(card: String) -> Int');
  });

  it('shares compatible deep copies with the root mount and prints the renames', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.4.0'));
    forms.tag('v1.4.0');
    forms.commit({ 'package.ista': manifest('github.com/owner/forms', '1.7.0') });
    forms.tag('v1.7.0');
    const router = testRepository({
      ...packageFiles('github.com/owner/router', '2.0.0'),
      'package.ista': manifest(
        'github.com/owner/router',
        '2.0.0',
        `"/lib/forms": Git(url: "${forms.url}", ref: "v1.4.0")`,
      ),
    });
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#v1.7.0`)).code).toBe(0);
    const run = await ista(root, 'add', '/lib/router', `${router.url}#main`);
    expect(run.code).toBe(0);
    expect(run.err).toContain('/lib/router:/lib/forms is shared as /lib/forms');
    expect(readFileSync(join(root, 'package.ista'), 'utf8')).toContain(
      '"/lib/router:/lib/forms": Symlink(path: "/lib/forms")',
    );
    expect(vendored(root)).toHaveLength(2);
  });
});

describe('ista update and vendor', { timeout: slowTestTimeout }, () => {
  it('reports a link the graph refuses at its file and line', async () => {
    const router = testRepository(packageFiles('github.com/owner/router', '1.0.0'));
    const root = tempProject({
      'package.ista': manifest(
        'github.com/acme/app',
        '0.1.0',
        `"/lib/router": Git(url: "${router.url}", ref: "main")`,
        '"/lib/router:/lib/forms": Symlink(path: "/lib/router")',
      ),
    });
    const run = await ista(root, 'vendor');
    expect(run.code).toBe(1);
    expect(run.err).toContain('package.ista:9:5: error 6014');
  });

  it('refuses a hand-written symlink to an incompatible copy', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.4.0'));
    forms.tag('v1.4.0');
    forms.commit({ 'package.ista': manifest('github.com/owner/forms', '2.0.0') });
    forms.tag('v2.0.0');
    const router = testRepository({
      ...packageFiles('github.com/owner/router', '1.0.0'),
      'package.ista': manifest(
        'github.com/owner/router',
        '1.0.0',
        `"/lib/forms": Git(url: "${forms.url}", ref: "v1.4.0")`,
      ),
    });
    const root = tempProject({
      'package.ista': manifest(
        'github.com/acme/app',
        '0.1.0',
        `"/lib/forms": Git(url: "${forms.url}", ref: "v2.0.0")`,
        `"/lib/router": Git(url: "${router.url}", ref: "main")`,
        '"/lib/router:/lib/forms": Symlink(path: "/lib/forms")',
      ),
    });
    const run = await ista(root, 'vendor');
    expect(run.code).toBe(1);
    expect(run.err).toContain('incompatible version');
    expect(existsSync(join(root, 'package-lock.ista'))).toBe(false);
  });

  it('moves a branch on update, and only then', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const root = app();
    const first = forms.commit({ 'extra.ista': 'fn extra() -> Int: 2\n' });
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    const second = forms.commit({ 'extra.ista': 'fn extra() -> Int: 3\n' });
    expect((await ista(root, 'vendor')).code).toBe(0);
    expect(lockOf(root)).toContain(`commit: "${first}"`);
    expect((await ista(root, 'update', '/lib/forms')).code).toBe(0);
    expect(lockOf(root)).toContain(`commit: "${second}"`);
    expect(vendored(root)).toHaveLength(1);
  });

  it('gives two forks at one version two folders', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const fork = testRepository(
      packageFiles('github.com/owner/forms', '1.0.0', 'fn hello() -> Int: 2\n'),
    );
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    expect((await ista(root, 'add', '/lib/fork', `${fork.url}#main`)).code).toBe(0);
    expect(vendored(root)).toHaveLength(2);
  });

  it('fetches a locked package missing from vendor/ at its pinned commit', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const root = app();
    const pinned = forms.commit({ 'extra.ista': 'fn extra() -> Int: 2\n' });
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    forms.commit({ 'extra.ista': 'fn extra() -> Int: 3\n' });
    rmSync(join(root, 'vendor'), { recursive: true });
    expect((await ista(root, 'vendor')).code).toBe(0);
    expect(lockOf(root)).toContain(`commit: "${pinned}"`);
    expect((await ista(root, 'verify')).code).toBe(0);
  });
});

describe('ista remove', { timeout: slowTestTimeout }, () => {
  it('unlinks a mount and prunes its folder', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    expect((await ista(root, 'remove', '/lib/forms')).code).toBe(0);
    expect(readFileSync(join(root, 'package.ista'), 'utf8')).not.toContain('/lib/forms');
    expect(vendored(root)).toEqual([]);
  });
});

describe('ista verify', { timeout: slowTestTimeout }, () => {
  it('passes a fresh vendor/, and catches a one-byte edit and a version the lock misstates', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    expect((await ista(root, 'verify')).code).toBe(0);
    const [folder = ''] = vendored(root);
    const module = join(root, 'vendor', folder, 'hello.ista');
    const text = readFileSync(module, 'utf8');
    writeFileSync(module, text.replace('1', '2'));
    const edited = await ista(root, 'verify');
    expect(edited.code).toBe(1);
    expect(edited.err).toContain('differs from what was vendored');
    writeFileSync(module, text);
    const lock = join(root, 'package-lock.ista');
    writeFileSync(lock, lockOf(root).replace('version: "1.0.0"', 'version: "1.0.1"'));
    const misstated = await ista(root, 'verify');
    expect(misstated.code).toBe(1);
  });
});

describe('ista update scope', { timeout: slowTestTimeout }, () => {
  it('moves the named mount only, then every mount without one', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const other = testRepository(packageFiles('github.com/owner/other', '1.0.0'));
    const root = app();
    const formsFirst = forms.commit({ 'extra.ista': 'fn extra() -> Int: 2\n' });
    const otherFirst = other.commit({ 'extra.ista': 'fn extra() -> Int: 2\n' });
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    expect((await ista(root, 'add', '/lib/other', `${other.url}#main`)).code).toBe(0);
    const formsSecond = forms.commit({ 'extra.ista': 'fn extra() -> Int: 3\n' });
    const otherSecond = other.commit({ 'extra.ista': 'fn extra() -> Int: 3\n' });
    expect((await ista(root, 'update', '/lib/forms')).code).toBe(0);
    expect(lockOf(root)).toContain(formsSecond);
    expect(lockOf(root)).toContain(otherFirst);
    expect(lockOf(root)).not.toContain(otherSecond);
    expect((await ista(root, 'update')).code).toBe(0);
    expect(lockOf(root)).toContain(otherSecond);
    expect(lockOf(root)).not.toContain(formsFirst);
  });

  it('keeps a tag at its commit when update runs and the tag has not moved', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    forms.tag('v1.0.0');
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#v1.0.0`)).code).toBe(0);
    const before = lockOf(root);
    forms.commit({ 'extra.ista': 'fn extra() -> Int: 3\n' });
    expect((await ista(root, 'update')).code).toBe(0);
    expect(lockOf(root)).toBe(before);
  });
});

describe('ista verify agreement with the manifest', { timeout: slowTestTimeout }, () => {
  it('catches a lock version the vendored manifest contradicts, even in a renamed folder', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    const [folder = ''] = vendored(root);
    renameSync(
      join(root, 'vendor', folder),
      join(root, 'vendor', folder.replace('@1.0.0-', '@1.0.1-')),
    );
    writeFileSync(
      join(root, 'package-lock.ista'),
      lockOf(root).replace('version: "1.0.0"', 'version: "1.0.1"'),
    );
    const run = await ista(root, 'verify');
    expect(run.code).toBe(1);
    expect(run.err).toContain("isn't github.com/owner/forms 1.0.1");
  });

  it('reports a package folder no lock entry names', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.0.0'));
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    const [folder = ''] = vendored(root);
    cpSync(
      join(root, 'vendor', folder),
      join(root, 'vendor', 'github.com/owner/stray@9.9.9-deadbeef'),
      {
        recursive: true,
      },
    );
    const run = await ista(root, 'verify');
    expect(run.code).toBe(1);
    expect(run.err).toContain('locked by no entry');
  });
});

describe('ista remove with sharing', { timeout: slowTestTimeout }, () => {
  it('drops the symlinks to the removed mount and prunes what only it reached', async () => {
    const forms = testRepository(packageFiles('github.com/owner/forms', '1.4.0'));
    forms.tag('v1.4.0');
    forms.commit({ 'package.ista': manifest('github.com/owner/forms', '1.7.0') });
    forms.tag('v1.7.0');
    const router = testRepository({
      ...packageFiles('github.com/owner/router', '2.0.0'),
      'package.ista': manifest(
        'github.com/owner/router',
        '2.0.0',
        `"/lib/forms": Git(url: "${forms.url}", ref: "v1.4.0")`,
      ),
    });
    const root = app();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#v1.7.0`)).code).toBe(0);
    expect((await ista(root, 'add', '/lib/router', `${router.url}#main`)).code).toBe(0);
    expect((await ista(root, 'remove', '/lib/forms')).code).toBe(0);
    const written = readFileSync(join(root, 'package.ista'), 'utf8');
    expect(written).not.toContain('Symlink');
    expect(written).toContain('/lib/router');
    expect(vendored(root).map((folder) => folder.replace(hashSuffix, ''))).toEqual([
      'github.com/owner/forms@1.4.0',
      'github.com/owner/router@2.0.0',
    ]);
    expect((await ista(root, 'verify')).code).toBe(0);
  });
});
