/**
 * The lockfile as the package manager writes it and every build reads it (proposal 18, Lockfile):
 * any lock written as text reads back as the same lock, the text is already the formatter's, and a
 * lockfile whose values are wrong is reported where they are written. Locks are real files of a
 * project on disk, read as the toolchain reads them.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { diagnose } from '../../../compiler/compile.ts';
import { formatText } from '../../../formatter/format.ts';
import { reportedIn } from '../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { copyAt } from '../../../foundation/language/names/package-paths.ts';
import { compareOrdered } from '../../../foundation/language/values/order.ts';
import { lockFileName, rootLock } from '../../../project/package-root.ts';
import { readLock } from '../../../project/packages/manifests.ts';
import { tempProject } from '../../../project/project.test-kit.ts';
import { key } from '../../graph/packages.test-kit.ts';
import type { Lock, Locked, Pinned } from '../../lock.ts';
import { packageNameOf, versionOf } from '../../manifest.ts';
import { lockText } from './lock.ts';

const segment = fc.stringMatching(/^[A-Za-z0-9_-]{1,6}$/u);
const mount = fc
  .tuple(segment, segment)
  .map(
    ([root, name]) =>
      `/${root === 'std' || root === 'pkg' || root === 'ista' ? `x${root}` : root}/${name}`,
  );
const copy = fc
  .array(mount, { minLength: 1, maxLength: 3 })
  .map((mounts) => copyAt(key(mounts.join(':'))));
/** Any text a URL or a ref may hold, control characters and quotes included. */
const text = fc.string({ unit: 'binary', maxLength: 12 });
/** A folder in its normal form, as the codec admits one: segments of any text but `/`. */
const folder = fc
  .array(
    fc
      .string({ minLength: 1, maxLength: 4 })
      .filter((part) => !(['.', '..'].includes(part) || part.includes('/'))),
    { maxLength: 3 },
  )
  .map((parts) => parts.join('/'));
const hex = (length: number) =>
  fc.string({ unit: fc.constantFrom(...'0123456789abcdef'), minLength: length, maxLength: length });

const pinned: fc.Arbitrary<Pinned> = fc.oneof(
  fc.record({
    kind: fc.constant('git' as const),
    url: text,
    ref: text,
    dir: folder,
    commit: hex(40),
    hash: hex(64),
  }),
  fc.record({ kind: fc.constant('path' as const), dir: folder }),
);

const locked: fc.Arbitrary<Locked> = fc.record({
  name: fc
    .constantFrom('github.com/o/r', 'gitlab.example.org/a/b/sub')
    .map((name) => packageNameOf(name) ?? fail()),
  version: fc
    .constantFrom('1.4.2', '0.0.1-rc.1+build.5')
    .map((version) => versionOf(version) ?? fail()),
  source: pinned,
});

const locks: fc.Arbitrary<Lock> = fc
  .array(fc.tuple(copy, locked), { maxLength: 3 })
  .map((entries) => new Map(entries));

function fail(): never {
  throw new Error('the arbitrary builds an invalid value');
}

/** The lockfile `lockfile` read back from a project on disk. */
function readBack(lockfile: string) {
  const root = tempProject({ [lockFileName]: lockfile });
  return readLock(root);
}

describe('a lockfile', () => {
  it(
    'written from any lock reads back as that lock, already formatted',
    () => {
      fc.assert(
        fc.property(locks, (lock) => {
          const written = lockText(lock);
          expect(formatText(written)).toBe(written);
          const read = readBack(written);
          expect(read.kind).toBe('read');
          expect(read.kind === 'read' ? [...read.value] : []).toEqual(
            [...lock].sort(([first], [second]) => compareOrdered(first, second)),
          );
        }),
        { numRuns: 30 },
      );
      // Compiles a lockfile each run: program after program, the long limit's kind of work.
    },
    longTestTimeout,
  );

  it('reports a copy path, a name and a version that are wrong where they are written', () => {
    const lockfile = [
      "import Lock, Locked, Pinned from '/std/package'",
      '',
      'const lock = Lock:',
      '  packages:',
      '    "lib": Locked:',
      '      name: "github.com/o/r"',
      '      version: "1.0.0"',
      '      source: Pinned.Path(dir: "x")',
      '    "/lib/a": Locked:',
      '      name: "r"',
      '      version: "one"',
      '      source: Pinned.Path(dir: "x")',
      '',
    ].join('\n');
    const read = readBack(lockfile);
    expect(read.kind).toBe('invalid');
    const diagnosed = read.kind === 'invalid' ? diagnose(read.program).get(rootLock) : undefined;
    expect(diagnosed && reportedIn(diagnosed.source, diagnosed.diagnostics)).toEqual({
      codes: [6012, 6002, 6003],
      spanTexts: ['"lib"', '"r"', '"one"'],
    });
  });
  it('reports a folder, a commit and a hash that are wrong where they are written', () => {
    const lockfile = [
      "import Lock, Locked, Pinned from '/std/package'",
      '',
      'const lock = Lock:',
      '  packages:',
      '    "/lib/a": Locked:',
      '      name: "github.com/o/r"',
      '      version: "1.0.0"',
      '      source: Pinned.Git(url: "github.com/o/r", ref: "v1", dir: "../up", commit: "abc", hash: "xyz")',
      '    "/lib/b": Locked:',
      '      name: "github.com/o/s"',
      '      version: "1.0.0"',
      '      source: Pinned.Path(dir: "/abs")',
      '',
    ].join('\n');
    const read = readBack(lockfile);
    expect(read.kind).toBe('invalid');
    const diagnosed = read.kind === 'invalid' ? diagnose(read.program).get(rootLock) : undefined;
    expect(diagnosed && reportedIn(diagnosed.source, diagnosed.diagnostics)).toEqual({
      codes: [6021, 6022, 6023, 6021],
      spanTexts: ['"../up"', '"abc"', '"xyz"', '"/abs"'],
    });
  });
});
