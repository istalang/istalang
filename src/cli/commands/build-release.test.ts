/**
 * `ista build --release` refuses a program using a function marked `@BlocksRelease` (§17.3): each
 * use, in the program's own modules or a dependency's, through an alias too, is reported as an
 * error and nothing is written, while a debug build warns of it and builds. A `@Warn` alone never
 * blocks. Nothing runs what a build writes, so no built runtime is needed and this tier is quick.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  gitLink,
  manifest,
  project as projectWith,
  type Vendored,
} from '../../project/packages/packages.test-kit.ts';
import { tempProject as project } from '../../project/project.test-kit.ts';
import { ista } from '../cli.test-kit.ts';

/** The dependency's `todo()`, reported as an error. */
const refusedInDependency = /api\.ista:1:25: error 5915/u;

const unfinished = 'live async fn main() -> Int: todo()\n';

/** A dependency whose `unfinished` is a `todo()`. */
const sketchy: Vendored = {
  copy: '/lib/sketchy',
  name: 'github.com/o/sketchy',
  version: '1.0.0',
  hash: 'c',
  files: { 'api.ista': 'fn unfinished() -> Int: todo()\n' },
};

/** The outcome of building `root`'s `main.ista`, for release when `release` says. */
async function built(root: string, release: boolean) {
  const out = join(root, release ? 'release.mjs' : 'debug.mjs');
  const run = await ista(
    root,
    'build',
    'main.ista',
    '--out',
    out,
    ...(release ? ['--release'] : []),
  );
  return { code: run.code, err: run.err, written: existsSync(out) };
}

describe('ista build --release', () => {
  it('refuses a todo() a debug build warns of and builds, writing nothing', async () => {
    const root = project({ 'main.ista': unfinished });
    const debug = await built(root, false);
    expect(debug).toMatchObject({ code: 0, written: true });
    expect(debug.err).toContain(
      'main.ista:1:30: warning 5915: not implemented yet (@BlocksRelease: a release build refuses it)',
    );
    const release = await built(root, true);
    expect(release).toMatchObject({ code: 1, written: false });
    expect(release.err).toContain('main.ista:1:30: error 5915');
  });

  it("refuses a dependency's use, naming where it stands", async () => {
    const root = projectWith(
      {
        manifest: manifest(
          'github.com/acme/app',
          '1.0.0',
          gitLink('/lib/sketchy', 'github.com/o/sketchy'),
        ),
        files: {
          'main.ista':
            "import unfinished from '/lib/sketchy/api'\nlive async fn main() -> Int: unfinished()\n",
        },
      },
      [sketchy],
    );
    const release = await built(root, true);
    expect(release).toMatchObject({ code: 1, written: false });
    expect(release.err).toMatch(refusedInDependency);
  });

  it('refuses a use through an alias, and builds a use only @Warn marks', async () => {
    const warned = [
      '@Warn{"debug only"} @BlocksRelease',
      'fn trace(n: Int) -> Int: n',
      '@AliasFor{"trace"} fn show(n: Int) -> Int',
      '@Warn{"old"} fn legacy() -> Int: 1',
    ].join('\n');
    const throughAlias = project({
      'main.ista': `${warned}\nlive async fn main() -> Int: show(1)\n`,
    });
    expect(await built(throughAlias, true)).toMatchObject({ code: 1, written: false });
    const onlyWarned = project({
      'main.ista': `${warned}\nlive async fn main() -> Int: legacy()\n`,
    });
    expect(await built(onlyWarned, true)).toMatchObject({ code: 0, written: true });
  });
});
