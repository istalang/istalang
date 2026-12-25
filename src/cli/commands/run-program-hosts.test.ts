/**
 * The host modules a manifest lists for its programs (§13.2 `Program.hosts`, §17.3), as `ista run`
 * binds them: a linked package's by the keys that package spells, whatever mount and symlink the
 * root sees its types at; only the program run's; each mistake in the list at its place in the
 * manifest; and none of them loaded by anything but `ista run` of a program listing it.
 */

import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Run } from '../../../test/built-modules.test-kit.ts';
import { git } from '../../packages/graph/packages.test-kit.ts';
import { packageFolderOf } from '../../packages/hash.ts';
import { lockedOf, lockTextOf, manifest } from '../../project/packages/packages.test-kit.ts';
import { ista } from '../cli.test-kit.ts';
import { app, host, listing, ormLinks, ormLocks, usesOrm } from '../hosts/linked-orm.test-kit.ts';

const main = { main: '/pkg/main', hosts: ['/data/orm/host/db.mjs'] };
const report = { main: '/pkg/report', hosts: [] };
const ormResult: Run = { code: 0, out: '"orm open:file pool:3 tt drained:q"\n', err: '' };

describe("a program's hosts", () => {
  it("implement a linked package's externs by the keys that package spells", async () => {
    expect(await ista(app({ main }), 'run')).toEqual(ormResult);
  });

  it('may be several, of the root package too, and TypeScript', async () => {
    const root = app(
      {
        main: { main: '/pkg/both', hosts: ['/data/orm/host/db.mjs', '/pkg/host/own.ts'] },
      },
      {
        'both.ista': [
          "from '/data/orm/db' import all, Url",
          'extern fn named(url: Url) -> String',
          'live async fn main() -> String: named(Url{text: "u"}) + " " + all()',
          '',
        ].join('\n'),
        'host/own.ts':
          "export default { '/pkg/both.named(/data/orm/db.Url)': (url: { text: string }) => url.text };\n",
      },
    );
    expect(await ista(root, 'run')).toMatchObject({
      code: 0,
      out: '"u orm open:file pool:3 tt drained:q"\n',
    });
  });

  it("are the program's alone: another reaching their externs doesn't start, naming them", async () => {
    const root = app({ main, other: { main: '/pkg/main', hosts: [] }, report });
    const other = await ista(root, 'run', 'other');
    expect(other).toMatchObject({ code: 1, out: '' });
    expect(other.err).toContain('/data/orm/db.open(/data/orm/db.Url)');
    expect((await ista(root, 'run', './main')).err).toContain('/data/orm/db.origin');
    expect(await ista(root, 'run', 'report')).toEqual({ code: 0, out: '7\n', err: '' });
  });

  it.each([
    ['ista check', ['check']],
    ['ista test', ['test']],
    ['ista build', ['build', '--out', 'app.mjs']],
    ['a run of another program', ['run', 'report']],
  ])('are not loaded by %s', async (_case, args) => {
    const root = app({ main, report });
    const mark = join(root, 'packages/orm/host/loaded');
    writeFileSync(
      join(root, 'main.test.ista'),
      'from \'/std/testing\' import assertEq, Suite, Test, test\n@Suite{"s"}\nfn _t() -> Array<Test>: [test("t", fn(): assertEq(1, 1))]\n',
    );
    expect(await ista(root, ...args)).toMatchObject({ code: 0 });
    expect(existsSync(mark)).toBe(false);
    await ista(root, 'run');
    expect(existsSync(mark)).toBe(true);
  });

  it('are not loaded where the program has errors', async () => {
    const root = app({ main }, { 'main.ista': usesOrm.replace('all()', 'all() - 1') });
    expect(await ista(root, 'run')).toMatchObject({ code: 1 });
    expect(existsSync(join(root, 'packages/orm/host/loaded'))).toBe(false);
  });

  it("are replaced by --host, whose keys are the root's", async () => {
    const root = app(
      { main },
      {
        'mock.mjs': host({
          '/data/orm/db.origin': "() => 'mock'",
          '/data/orm/db.open(/data/orm/db.Url)': "() => 'a'",
          '/data/orm/db.attach(/data/orm:/lib/pool/pool.Pool)': "() => 'b'",
          '/data/orm/db.fill(/ui/forms/form.Form, Int)': "() => 'c'",
          '/data/orm/db.queue()': "() => 'q'",
          '/data/orm/db.drain(/data/orm/db.Queue</data/orm/db.Url | /ui/forms/form.Form>)':
            "() => 'd'",
        }),
      },
    );
    expect(await ista(root, 'run', '--host', 'mock.mjs')).toEqual({
      code: 0,
      out: '"mock a b c d"\n',
      err: '',
    });
    expect(existsSync(join(root, 'packages/orm/host/loaded'))).toBe(false);
  });

  it('that name what their package does not link are refused, by the key', async () => {
    const root = app(
      { main },
      { 'packages/orm/host/db.mjs': host({ '/pkg/db.open(/ui/forms/form.Form)': "() => ''" }) },
    );
    const run = await ista(root, 'run');
    expect(run).toMatchObject({ code: 2, out: '' });
    expect(run.err).toContain("'/pkg/db.open(/ui/forms/form.Form)'");
  });
});

/** What each diagnostic of `written` underlines. */
function underlined(written: string): readonly string[] {
  const lines = written.split('\n');
  return lines.flatMap((line, index) =>
    line.includes('^')
      ? [(lines[index - 1] ?? '').slice(line.indexOf('^'), line.lastIndexOf('^') + 1)]
      : [],
  );
}

describe("a mistake in a program's hosts", () => {
  const router = {
    copy: '/lib/router',
    name: 'github.com/o/router',
    version: '1.0.0',
    hash: 'e',
  };

  const vendored = packageFolderOf(lockedOf(router));

  /** An app listing the host at `path` after `orm`'s, which links `router` from Git. */
  function listingHost(path: string): string {
    return app(
      {},
      {
        'package.ista': listing(
          { main: { main: '/pkg/main', hosts: ['/data/orm/host/db.mjs', path] } },
          { ...ormLinks, '/lib/router': git('github.com/o/router', 'v1') },
        ),
        'package-lock.ista': lockTextOf([...ormLocks, ['/lib/router', lockedOf(router)]]),
        [`${vendored}/package.ista`]: manifest(router.name, router.version),
        [`${vendored}/client.ista`]: 'fn f() -> Int: 1\n',
        [`${vendored}/host.mjs`]: host({}),
      },
    );
  }

  it.each([
    ['naming no file', '/data/orm/host/gone.mjs', 6027],
    ['naming no path', 'host.mjs', 6027],
    ['named relative to the manifest', './packages/orm/host/db.mjs', 6027],
    ["of another package's folder", '/pkg/packages/orm/host/db.mjs', 6031],
    ['of a vendored folder', `/pkg/${vendored}/host.mjs`, 6027],
    ['in a package not linked', '/lib/gone/host.mjs', 6028],
    ['in a package linked from Git', '/lib/router/host.mjs', 6029],
  ])('is reported at one %s', async (_case, path, problem) => {
    const root = listingHost(path);
    const { code, out } = await ista(root, 'check');
    expect(code).toBe(1);
    expect(existsSync(join(root, vendored, 'loaded'))).toBe(false);
    expect(out).toMatch(new RegExp(`error ${problem}: [^\n]*'${path}'`, 'u'));
    expect(underlined(out)).toEqual([`"${path}"`]);
  });

  it('is reported by a run at the later of two implementing one extern, starting nothing', async () => {
    const root = app(
      {
        main: { main: '/pkg/main', hosts: ['/data/orm/host/db.mjs', '/pkg/again.mjs'] },
      },
      {
        'again.mjs': host({ '/data/orm/db.attach(/data/orm:/lib/pool/pool.Pool)': "() => ''" }),
      },
    );
    const run = await ista(root, 'run');
    expect(run).toMatchObject({ code: 1, out: '' });
    expect(run.err).toContain(
      "error 6030: '/pkg/again.mjs' implements /data/orm/db.attach(/data/orm:/lib/pool/pool.Pool), which '/data/orm/host/db.mjs' does too.",
    );
    expect(underlined(run.err)).toEqual(['"/pkg/again.mjs"']);
  });
});
