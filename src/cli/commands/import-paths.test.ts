/**
 * Import paths (§13.1) as a user meets them, through `ista check` and `ista fmt` on real projects:
 * what names a module and what names none, that the compiler reads every spelling of one path
 * alike, and that the formatter simplifies a path without changing the module it names or turning
 * it relative or absolute.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareOrdered } from '../../foundation/language/values/order.ts';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';

const clean = { code: 0, out: '', err: '' };

/**
 * An import of `path`, quoted by JSON so that `scripts/rewrite`'s import-paths pass, which moves
 * every bare path in a written import to its root, leaves a path these tests mean as written.
 */
function importOf(path: string, name = 'm'): string {
  return `import * as ${name} from ${JSON.stringify(path)}\n`;
}

/** A project whose `billing/invoice` module imports `paths`, each a namespace of its own. */
function invoiceProject(paths: readonly string[]) {
  const imports = paths.map((path, index) => importOf(path, `m${index}`)).join('');
  return project({
    'billing/invoice.ista': imports,
    'billing/tax.ista': 'fn rate() -> Int: 1\n',
    'main.ista': 'fn main(): 1\n',
    'folder/inner.ista': '',
  });
}

describe('which paths name a module', () => {
  it.each([
    ['a bare std name', 'json'],
    ['a bare project name', 'main'],
    ['a project path with no root', 'billing/tax'],
    ['a climb out of the project root', '../../main'],
    ['a climb out of the root, hidden behind a root', '/pkg/../../main'],
    ['a path under /ista, which the toolchain holds', '/ista/anything'],
    ['a path under no root', '/elsewhere/tax'],
    ['a root alone', '/pkg'],
    ['an empty segment', '/pkg//main'],
    ['a nested mount', '/pkg/billing:/pkg/tax'],
  ])('refuses %s', async (_name, path) => {
    const root = project({
      'billing/invoice.ista': importOf(path),
      'main.ista': '',
    });
    const run = await ista(root, 'check');
    expect(run.code).toBe(1);
    expect(run.out + run.err).toContain(path);
  });

  it('refuses a climb out of the root written at the root', async () => {
    const root = project({ 'main.ista': "import * as m from '../x'\n" });
    expect((await ista(root, 'check')).code).toBe(1);
  });

  it('does not let a project file stand in for a std module', async () => {
    const root = project({
      'main.ista': "import * as m from '/std/mine'\n",
      'mine.ista': '',
    });
    expect((await ista(root, 'check')).code).toBe(1);
  });

  it('accepts every spelling of one module unformatted', async () => {
    const root = invoiceProject([
      '../billing/tax',
      './tax',
      './../billing/tax',
      '/pkg/billing/tax',
      '/pkg/billing/../billing/tax',
      '/pkg/./billing/tax/',
      '/pkg/../std/json',
      '/std/json/',
      '../main',
    ]);
    expect(await ista(root, 'check')).toEqual(clean);
  });

  it('resolves a test module imported by a relative path through a sibling folder', async () => {
    const root = project({
      'suite/a.test.ista': "import * as shared from '../testing/shared.test'\n",
      'testing/shared.test.ista': 'fn shared() -> Int: 1\n',
    });
    expect(await ista(root, 'check')).toEqual(clean);
  });

  it('keeps the std library apart from the project: /pkg inside std is std, not the project', async () => {
    const root = project({
      'main.ista': "import * as s from '/std/strings'\n",
      'strings.ista': 'fn projectOnly() -> Int: 1\n',
    });
    expect(await ista(root, 'check')).toEqual(clean);
  });
});

describe('formatting paths', () => {
  const written = [
    "import * as a from '../billing/tax'",
    "import * as b from '/pkg/../std/json'",
    "import * as c from '/pkg/billing/tax'",
    "import * as d from './../billing/tax'",
    "import * as e from '../main/'",
    "import * as f from '/pkg/./folder/../main'",
  ];

  async function formatted(extra: Record<string, string> = {}) {
    const root = project({
      'billing/invoice.ista': `${written.join('\n')}\n`,
      'billing/tax.ista': '',
      'main.ista': '',
      'folder/inner.ista': '',
      ...extra,
    });
    const fmt = await ista(root, 'fmt', 'billing/invoice.ista');
    return { root, fmt, text: readFileSync(join(root, 'billing/invoice.ista'), 'utf8') };
  }

  it('shortens a relative path from the module’s folder and leaves an absolute /pkg path as written', async () => {
    const { fmt, text } = await formatted();
    expect(fmt).toEqual({ code: 0, out: '', err: '' });
    expect(text).toContain("'/std/json'");
    expect(text).toContain("'/pkg/billing/tax'");
    expect(text).toContain("'/pkg/main'");
    expect(text).toContain("'./tax'");
    expect(text).not.toContain('../billing/tax');
    expect(text).not.toContain('/pkg/../');
    expect(text).not.toContain("main/'");
  });

  it('never turns a relative path absolute or an absolute one relative', async () => {
    const { text } = await formatted();
    const paths = [...text.matchAll(/from '(?<path>[^']*)'/gu)].map(
      (match) => match.groups?.path ?? '',
    );
    expect(paths.toSorted(compareOrdered)).toEqual(
      ['../main', './tax', '/pkg/billing/tax', '/pkg/main', '/std/json'].toSorted(compareOrdered),
    );
  });

  it('is idempotent, and the formatted module checks as the written one did', async () => {
    const before = await formatted();
    const once = before.text;
    expect(await ista(before.root, 'fmt', '--check')).toEqual({ code: 0, out: '', err: '' });
    expect(await ista(before.root, 'fmt', 'billing/invoice.ista')).toEqual({
      code: 0,
      out: '',
      err: '',
    });
    expect(readFileSync(join(before.root, 'billing/invoice.ista'), 'utf8')).toBe(once);
    expect(await ista(before.root, 'check')).toEqual(clean);
  });

  it('leaves a path that names no module as written', async () => {
    const root = project({
      'a/b.ista': `${importOf('json')}${importOf('../../out', 'n')}`,
    });
    await ista(root, 'fmt', 'a/b.ista');
    const text = readFileSync(join(root, 'a/b.ista'), 'utf8');
    expect(text).toContain('"json"');
    expect(text).toContain('"../../out"');
  });
});
