/**
 * `ista fmt` end to end: which files it formats, what `--check` reports, and its exit codes. What
 * the canonical format is belongs to formatter/'s tests; here a module is either formatted or not.
 */

import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sourceExtension } from '../../foundation/language/names/source-files.ts';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { toolchainFile } from '../../project/toolchain-files.ts';
import { stdModuleSources } from '../../stdlib/std-sources.ts';
import { ista } from '../cli.test-kit.ts';

const formatted = 'fn main(): 1\n';
const unformatted = 'fn main():\n    1\n';
const broken = 'fn main(:\n  1\n';

describe('ista fmt', () => {
  it('rewrites every module under the project in place, quietly', async () => {
    const root = project({ 'a.ista': unformatted, 'lib/b.ista': unformatted, 'c.ista': formatted });
    const run = await ista(root, 'fmt');
    expect(run).toEqual({ code: 0, out: '', err: '' });
    for (const file of ['a.ista', 'lib/b.ista', 'c.ista']) {
      expect(readFileSync(join(root, file), 'utf8')).toBe(formatted);
    }
  });

  it('formats only the files it is given', async () => {
    const root = project({ 'a.ista': unformatted, 'b.ista': unformatted });
    expect((await ista(root, 'fmt', 'a.ista')).code).toBe(0);
    expect(readFileSync(join(root, 'a.ista'), 'utf8')).toBe(formatted);
    expect(readFileSync(join(root, 'b.ista'), 'utf8')).toBe(unformatted);
  });

  it('with --check, lists the files that would change, writes nothing, and fails', async () => {
    const root = project({ 'a.ista': unformatted, 'c.ista': formatted });
    const run = await ista(root, 'fmt', '--check');
    expect(run).toEqual({ code: 1, out: 'a.ista\n', err: '' });
    expect(readFileSync(join(root, 'a.ista'), 'utf8')).toBe(unformatted);
  });

  it('with --check, passes when every file is formatted', async () => {
    const root = project({ 'c.ista': formatted });
    expect(await ista(root, 'fmt', '--check')).toEqual({ code: 0, out: '', err: '' });
  });

  it('reports a file with syntax errors and leaves it as it is, formatting the rest', async () => {
    const root = project({ 'a.ista': unformatted, 'bad.ista': broken });
    const run = await ista(root, 'fmt');
    expect(run.code).toBe(1);
    expect(run.err).toContain('bad.ista');
    expect(readFileSync(join(root, 'bad.ista'), 'utf8')).toBe(broken);
    expect(readFileSync(join(root, 'a.ista'), 'utf8')).toBe(formatted);
  });

  it('leaves a module whose banner disables formatting as written, broken or not', async () => {
    const disabled = `# a layout kept as written\n# disable-ista-formatter\n\n${unformatted}`;
    const root = project({ 'a.ista': disabled, 'bad.ista': `# disable-ista-formatter\n${broken}` });
    expect(await ista(root, 'fmt', '--check')).toEqual({ code: 0, out: '', err: '' });
    expect(await ista(root, 'fmt')).toEqual({ code: 0, out: '', err: '' });
    expect(readFileSync(join(root, 'a.ista'), 'utf8')).toBe(disabled);
  });

  it('formats a module whose directive stands after its first item', async () => {
    const root = project({ 'a.ista': `${unformatted}# disable-ista-formatter\n` });
    expect((await ista(root, 'fmt', '--check')).out).toBe('a.ista\n');
  });

  it('names a file with syntax errors by its path in the project', async () => {
    const root = project({ 'lib/bad.ista': broken });
    const run = await ista(root, 'fmt');
    expect(run.err).toContain('lib/bad.ista');
    expect(run.err).not.toContain(root);
  });

  it.each(['missing.ista', './missing.ista', 'lib', 'a.ista/sub.ista'])(
    'reports %s, which names no file, as ista check does',
    async (path) => {
      const root = project({ 'a.ista': unformatted, 'lib/b.ista': formatted });
      expect(await ista(root, 'fmt', path)).toEqual(await ista(root, 'check', path));
    },
  );

  describe('respelling the bare `any` and `keyof` call-like (§4.2, §8.3)', () => {
    const traits = 'trait X { fn x(self: Self) -> Int }\ntrait Y { fn y(self: Self) -> Int }\n';

    it.each([
      ['fn f(v: any X): ()', 'fn f(v: any(X)): ()'],
      ['fn f(v: any X & Y): ()', 'fn f(v: any(X & Y)): ()'],
      ['fn f<T>(v: any X & T?): ()', 'fn f<T>(v: (any(X) & T)?): ()'],
      ['fn f<T>(v: any X & T - Int): ()', 'fn f<T>(v: (any(X) & T) - Int): ()'],
      ['fn f<T>(v: Array<any X & Y & T>): ()', 'fn f<T>(v: Array<any(X & Y) & T>): ()'],
      ['fn f<S: {}>(s: keyof S[Int]?): ()', 'fn f<S: {}>(s: keyof(S[Int]?)): ()'],
    ])('rewrites %s as %s', async (written, respelled) => {
      const root = project({ 'a.ista': `${traits}${written}\n` });
      expect((await ista(root, 'fmt')).code).toBe(0);
      expect(readFileSync(join(root, 'a.ista'), 'utf8')).toBe(`${traits}${respelled}\n`);
    });

    it('leaves a bare `any` whose names resolve to nothing as written', async () => {
      const written = 'fn f(v: any X & Missing): ()\n';
      const root = project({ 'a.ista': `${traits}${written}` });
      expect((await ista(root, 'fmt')).code).toBe(0);
      expect(readFileSync(join(root, 'a.ista'), 'utf8')).toBe(`${traits}${written}`);
    });
  });

  it('names a std source by its file, and finds every source of the std formatted', async () => {
    // A std module's source is `std:<name>`, which is no file: a std developer formats the file.
    // Its tests stand beside it, files of the project like any other.
    const sources = globSync(`src/stdlib/**/*${sourceExtension}`, { cwd: toolchainFile('') });
    expect(sources.length).toBeGreaterThan(Object.keys(stdModuleSources).length);
    expect(await ista(toolchainFile(''), 'fmt', '--check', ...sources)).toEqual({
      code: 0,
      out: '',
      err: '',
    });
  });

  it('writes nothing when a named file is missing', async () => {
    const root = project({ 'a.ista': unformatted });
    const run = await ista(root, 'fmt', 'a.ista', 'missing.ista');
    expect(run).toEqual({ code: 2, out: '', err: 'ista: no such file: missing.ista\n' });
    expect(readFileSync(join(root, 'a.ista'), 'utf8')).toBe(unformatted);
  });
});

it('formats the standard Array alias and its argument label idempotently', async () => {
  const text = 'fn f(xs: Array<Int>): xs.any(predicate: fn n: n == 2)\n';
  const root = project({ 'main.ista': text });
  expect((await ista(root, 'fmt', '--check')).code).toBe(1);
  expect((await ista(root, 'fmt')).code).toBe(0);
  expect(readFileSync(join(root, 'main.ista'), 'utf8')).toBe(
    text.replace('any(predicate:', 'some(test:'),
  );
  expect((await ista(root, 'fmt', '--check')).code).toBe(0);
});
