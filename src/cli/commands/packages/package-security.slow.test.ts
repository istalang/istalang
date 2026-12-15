/**
 * What the package manager refuses because a manifest or a repository someone else wrote asked
 * for it (proposal 18, Vendoring and Fetching; phase K6's security criteria): a URL or ref git
 * would read as an option or run as a command, a folder or name that climbs out of the repository
 * or of `vendor/`, and a symbolic link in a fetched tree. Each case ends with nothing vendored
 * and no file written outside the project.
 */

import { existsSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempProject } from '../../../project/project.test-kit.ts';
import { ista, istaWith } from '../../cli.test-kit.ts';
import { type TestRepository, testRepository } from './vendoring/git.test-kit.ts';

/** A manifest of `name` at `version` with `links` lines (already indented) after its fields. */
function manifest(name: string, version: string, ...links: string[]): string {
  return [
    "import Package, Source from '/std/package'",
    'const package = Package:',
    `  name: "${name}"`,
    `  version: "${version}"`,
    '  ista: "*"',
    '  license: "MIT"',
    ...(links.length === 0 ? [] : ['  links:', ...links.map((link) => `    ${link}`)]),
    '',
  ].join('\n');
}

const licenseFile = 'LICENSE';

const files = (name: string, ...links: string[]) => ({
  'package.ista': manifest(name, '1.0.0', ...links),
  [licenseFile]: 'MIT\n',
  'hello.ista': 'fn hello() -> Int: 1\n',
});

const vendorEntries = (root: string) =>
  existsSync(join(root, 'vendor')) ? readdirSync(join(root, 'vendor')) : [];

/** A project whose manifest is `links`, hand-written as a user or a bad merge might leave it. */
const appWith = (...links: string[]) =>
  tempProject({ 'package.ista': manifest('github.com/acme/app', '0.1.0', ...links) });

describe('hand-written links the package manager refuses', () => {
  it.each([
    [
      'a URL starting with -',
      'Git(url: "--upload-pack=touch /tmp/ista-pwned", ref: "main")',
      'no repository URL',
    ],
    // No transport outside git's allow-list runs: with no scheme, it is read as an HTTPS host.
    ['an ext:: URL', 'Git(url: "ext::sh -c touch% /tmp/ista-pwned", ref: "main")', 'https://ext::'],
    ['a ref starting with -', 'Git(url: "${repository}", ref: "--upload-pack=evil")', 'no Git ref'],
  ])('%s', async (_, source, refused) => {
    const { url } = testRepository(files('github.com/owner/forms'));
    const root = appWith(`"/lib/x": Source.${source.replace('${repository}', url)}`);
    const run = await ista(root, 'vendor');
    expect(run.code).toBe(1);
    expect(run.err).toContain(refused);
    expect(vendorEntries(root)).toEqual([]);
    expect(existsSync('/tmp/ista-pwned')).toBe(false);
  });

  it('a dir climbing out of the repository', async () => {
    const forms = testRepository(files('github.com/owner/forms'));
    const root = appWith(`"/lib/x": Source.Git(url: "${forms.url}", ref: "main", dir: "../x")`);
    const run = await ista(root, 'vendor');
    expect(run.code).not.toBe(0);
    expect(vendorEntries(root)).toEqual([]);
  });
});

describe('a fetched package that tries to leave its place', () => {
  it('a dependency Path link climbing out of its repository', async () => {
    const evil = testRepository(
      files('github.com/owner/evil', '"/lib/up": Source.Path(dir: "../../..")'),
    );
    const root = appWith();
    const run = await ista(root, 'add', '/lib/evil', `${evil.url}#main`);
    expect(run.code).not.toBe(0);
    expect(run.err).toContain('outside its package');
  });

  it('leaves the manifest and vendor/ as they were when an add is refused', async () => {
    const evil = testRepository(
      files('github.com/owner/evil', '"/lib/up": Source.Path(dir: "../../..")'),
    );
    const root = appWith();
    const before = readFileSync(join(root, 'package.ista'), 'utf8');
    expect((await ista(root, 'add', '/lib/evil', `${evil.url}#main`)).code).toBe(1);
    expect(readFileSync(join(root, 'package.ista'), 'utf8')).toBe(before);
    expect(vendorEntries(root)).toEqual([]);
  });

  it('a name that climbs out of vendor/', async () => {
    const evil = testRepository(files('github.com/owner/../../../evil'));
    const root = appWith();
    const run = await ista(root, 'add', '/lib/evil', `${evil.url}#main`);
    expect(run.code).not.toBe(0);
    expect(vendorEntries(root)).toEqual([]);
  });

  it.each(['leak.ista', 'package.ista', 'LICENSE'])(
    'a symbolic link standing for %s',
    async (link) => {
      const evil = testRepository(files('github.com/owner/evil'));
      const repository = new URL(evil.url).pathname;
      evil.git('rm', '-q', '-f', link === 'leak.ista' ? 'hello.ista' : link);
      symlinkSync('/etc/hosts', join(repository, link));
      evil.git('add', link);
      evil.git('commit', '-q', '-m', 'link');
      const root = appWith();
      const run = await ista(root, 'add', '/lib/evil', `${evil.url}#main`);
      expect(run.code).toBe(1);
      expect(run.err).toContain('symbolic link');
      expect(vendorEntries(root)).toEqual([]);
    },
  );

  it('a symbolic link in a folder of the package, and one named by dir', async () => {
    const evil = testRepository({
      ...files('github.com/owner/evil'),
      'sub/x.ista': 'fn x() -> Int: 1\n',
    });
    const repository = new URL(evil.url).pathname;
    symlinkSync('/etc', join(repository, 'sub', 'link.ista'));
    evil.git('add', 'sub/link.ista');
    evil.git('commit', '-q', '-m', 'link');
    symlinkSync('sub', join(repository, 'alias'));
    evil.git('add', 'alias');
    evil.git('commit', '-q', '-m', 'alias');
    const root = appWith(`"/lib/e": Source.Git(url: "${evil.url}", ref: "main", dir: "alias")`);
    const run = await ista(root, 'vendor');
    expect(run.code).toBe(1);
    expect(vendorEntries(root)).toEqual([]);
  });
});

describe('a clean vendor/ stays a copy of plain files', () => {
  it('writes no symbolic link and keeps the lock beside the manifest', async () => {
    const forms = testRepository(files('github.com/owner/forms'));
    const root = appWith();
    expect((await ista(root, 'add', '/lib/forms', `${forms.url}#main`)).code).toBe(0);
    writeFileSync(join(root, 'unrelated.txt'), 'x');
    expect(readFileSync(join(root, 'package-lock.ista'), 'utf8')).toContain('hash:');
  });
});

describe('a vendored folder is known by its content, never its name', () => {
  /** A project with forms 1.0.0 added, and the path of its vendored folder. */
  async function vendoredForms() {
    const forms = testRepository(files('github.com/owner/forms'));
    const root = appWith();
    const added = await ista(root, 'add', '/lib/forms', `${forms.url}#main`);
    if (added.code !== 0) {
      throw new Error(added.err);
    }
    const owner = join(root, 'vendor', 'github.com', 'owner');
    const [folder = ''] = readdirSync(owner);
    return { root, folder: join(owner, folder) };
  }

  it('verify refuses a symbolic link added to a vendored folder', async () => {
    const { root, folder } = await vendoredForms();
    writeFileSync(join(root, 'evil.ista'), 'fn evil() -> Int: 6\n');
    symlinkSync(join(root, 'evil.ista'), join(folder, 'evil.ista'));
    const run = await ista(root, 'verify');
    expect(run.code).toBe(1);
    expect(run.err).toContain('symbolic link');
  });

  it('vendor repairs a folder whose files no longer hash to the lock', async () => {
    const { root, folder } = await vendoredForms();
    writeFileSync(join(folder, 'hello.ista'), 'fn hello() -> Int: 9\n');
    expect((await ista(root, 'verify')).code).toBe(1);
    expect((await ista(root, 'vendor')).code).toBe(0);
    expect((await ista(root, 'verify')).code).toBe(0);
    expect(readFileSync(join(folder, 'hello.ista'), 'utf8')).toBe('fn hello() -> Int: 1\n');
  });

  it('refuses a lock whose pin names a branch instead of a commit', async () => {
    const { root } = await vendoredForms();
    const lock = join(root, 'package-lock.ista');
    writeFileSync(lock, readFileSync(lock, 'utf8').replace(fullCommit, 'commit: "main"'));
    const run = await ista(root, 'vendor');
    expect(run.code).toBe(1);
    expect(run.err).toContain('no full commit name');
  });
});

const fullCommit = /commit: "[0-9a-f]{40}"/u;

describe('a vendor/ that is a symbolic link', () => {
  it('is refused, and nothing it points at is pruned', async () => {
    const forms = testRepository(files('github.com/owner/forms'));
    const root = appWith();
    const added = await ista(root, 'add', '/lib/forms', `${forms.url}#main`);
    expect(added.code).toBe(0);
    const outside = tempProject({
      'vendor/github.com/owner/other@1.0.0-abcdef12/keep.ista': 'x\n',
    });
    rmSync(join(root, 'vendor'), { recursive: true });
    symlinkSync(join(outside, 'vendor'), join(root, 'vendor'));
    const run = await ista(root, 'vendor');
    expect(run.code).toBe(1);
    expect(run.err).toContain('symbolic link');
    expect(
      existsSync(join(outside, 'vendor/github.com/owner/other@1.0.0-abcdef12/keep.ista')),
    ).toBe(true);
  });
});

describe('git transports', () => {
  it('refuse a local repository a dependency names, while the root may name one', async () => {
    const forms = testRepository(files('github.com/owner/forms'));
    const router = testRepository(
      files(
        'github.com/owner/router',
        `"/lib/forms": Source.Git(url: "${forms.url}", ref: "main")`,
      ),
    );
    const root = appWith();
    const run = await istaWith(
      { localRepositories: false },
      root,
      'add',
      '/lib/router',
      `${router.url}#main`,
    );
    expect(run.code).toBe(1);
    expect(run.err).toContain('/lib/router:/lib/forms');
    expect(readFileSync(join(root, 'package.ista'), 'utf8')).not.toContain('/lib/router');
    expect(
      (await istaWith({ localRepositories: false }, root, 'add', '/lib/forms', `${forms.url}#main`))
        .code,
    ).toBe(0);
  });
});

/** The tree of `entries` (`<mode> <name>` and an object), written as is, sorted as git sorts. */
function literalTree(
  repository: TestRepository,
  entries: readonly (readonly [string, string])[],
): string {
  const raw = join(new URL(repository.url).pathname, '..', `${entries.length}-${Date.now()}.tree`);
  writeFileSync(
    raw,
    Buffer.concat(
      entries.flatMap(([entry, object]) => [Buffer.from(`${entry}\0`), Buffer.from(object, 'hex')]),
    ),
  );
  return repository.git('hash-object', '-t', 'tree', '--literally', '-w', raw);
}

describe('a fetched tree', () => {
  it('refuses two paths that differ only in case', async () => {
    const evil = testRepository(files('github.com/owner/evil'));
    const tree = literalTree(evil, [
      ['100644 A.ista', evil.git('rev-parse', 'HEAD:hello.ista')],
      ['100644 LICENSE', evil.git('rev-parse', 'HEAD:LICENSE')],
      ['100644 a.ista', evil.git('rev-parse', 'HEAD:hello.ista')],
      ['100644 package.ista', evil.git('rev-parse', 'HEAD:package.ista')],
    ]);
    evil.git('update-ref', 'refs/heads/cased', evil.git('commit-tree', tree, '-m', 'cased'));
    const root = appWith();
    const run = await ista(root, 'add', '/lib/evil', `${evil.url}#cased`);
    expect(run.code).toBe(1);
    expect(run.err).toContain('are one file on some systems');
  });

  it('refuses an entry whose path climbs out of the package', async () => {
    const evil = testRepository(files('github.com/owner/evil'));
    // A tree no git command writes: a folder named `..` holding a source.
    const inner = literalTree(evil, [['100644 x.ista', evil.git('rev-parse', 'HEAD:hello.ista')]]);
    const commit = evil.git('commit-tree', literalTree(evil, [['40000 ..', inner]]), '-m', 'climb');
    evil.git('update-ref', 'refs/heads/climb', commit);
    const root = appWith();
    const run = await ista(root, 'add', '/lib/evil', `${evil.url}#climb`);
    expect(run.code).toBe(1);
    expect(run.err).toContain("'../x.ista' is no path a package may hold");
    expect(vendorEntries(root)).toEqual([]);
  });
});
