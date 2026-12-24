/**
 * A project whose root links a package with externs of its own and a host module implementing them,
 * for the tests of who loads that module and how its keys are read: under `ista run`
 * (commands/run-program-hosts.test.ts) and under a host of one's own (mounted-externs.test.ts).
 */

import {
  folder,
  manifest as rootManifest,
  symlink,
} from '../../packages/graph/packages.test-kit.ts';
import type { Locked } from '../../packages/lock.ts';
import type { PackageProgram, Source } from '../../packages/manifest.ts';
import { manifestText } from '../../packages/schema/codec/manifest.ts';
import { lockTextOf, manifest, pathLockedOf } from '../../project/packages/packages.test-kit.ts';
import { tempProject } from '../../project/project.test-kit.ts';

const pathLink = (mount: string, dir: string) => `"${mount}": Source.Path(dir: "${dir}")`;

/** The root's manifest, listing `programs` by name beside its `links`. */
export function listing(
  programs: Readonly<Record<string, PackageProgram>>,
  links: Readonly<Record<string, Source>>,
): string {
  const root = rootManifest('github.com/acme/app', '1.0.0', links);
  return manifestText({ ...root, ista: '*', programs: new Map(Object.entries(programs)) });
}

/** A host module implementing `externs`, by key, which leaves a mark in its folder as it loads. */
export function host(externs: Readonly<Record<string, string>>): string {
  return [
    "import { writeFileSync } from 'node:fs';",
    "writeFileSync(new URL('./loaded', import.meta.url), '');",
    'export default {',
    ...Object.entries(externs).map(([key, body]) => `  '${key}': ${body},`),
    '};',
    '',
  ].join('\n');
}

/**
 * `orm`, whose externs take a type of its own, of `pool`, which it links, and of `forms`, which it
 * links and the root shares with its own copy; and a union of two, whose members sort another way
 * once the root's paths spell them.
 */
const orm = {
  'packages/orm/package.ista': manifest(
    'github.com/acme/orm',
    '1.0.0',
    pathLink('/lib/pool', '../pool'),
    pathLink('/lib/forms', '../forms'),
  ),
  'packages/orm/db.ista': [
    "from '/lib/forms/form' import Form",
    "from '/lib/pool/pool' import Pool",
    'struct Url { text: String }',
    'extern sendable struct Queue<T: Sendable>',
    'extern origin: String',
    'extern fn open(url: Url) -> String',
    'extern fn attach(pool: Pool) -> String',
    'extern fn fill(form: Form, times: Int) -> String',
    'extern fn queue() -> Queue<Form | Url>',
    'extern fn drain(queue: Queue<Form | Url>) -> String',
    'fn all() -> String:',
    '  const parts = [',
    '    origin',
    '    open(Url{text: "file"})',
    '    attach(Pool{size: 3})',
    '    fill(Form{title: "t"}, 2)',
    '    drain(queue())',
    '  ]',
    '  parts.join(" ")',
    '',
  ].join('\n'),
  'packages/orm/host/db.mjs': host({
    '/pkg/db.origin': "() => 'orm'",
    '/pkg/db.open(/pkg/db.Url)': '({ text }) => `open:${text}`',
    '/pkg/db.attach(/lib/pool/pool.Pool)': '({ size }) => `pool:${size}`',
    '/pkg/db.fill(/lib/forms/form.Form, Int)': '({ title }, times) => title.repeat(Number(times))',
    '/pkg/db.queue()': "() => 'q'",
    '/pkg/db.drain(/pkg/db.Queue</lib/forms/form.Form | /pkg/db.Url>)':
      '(queue) => `drained:${queue}`',
  }),
  'packages/pool/package.ista': manifest('github.com/acme/pool', '1.0.0'),
  'packages/pool/pool.ista': 'struct Pool { size: Int }\n',
  'packages/forms/package.ista': manifest('github.com/acme/forms', '1.0.0'),
  'packages/forms/form.ista': 'struct Form { title: String }\n',
};

export const ormLinks = {
  '/data/orm': folder('packages/orm'),
  '/ui/forms': folder('packages/forms'),
  '/data/orm:/lib/forms': symlink('/ui/forms'),
};

export const ormLocks: readonly (readonly [string, Locked])[] = [
  ['/data/orm', pathLockedOf('github.com/acme/orm', '1.0.0', 'packages/orm')],
  ['/data/orm:/lib/pool', pathLockedOf('github.com/acme/pool', '1.0.0', 'packages/pool')],
  ['/ui/forms', pathLockedOf('github.com/acme/forms', '1.0.0', 'packages/forms')],
];

export const usesOrm = "from '/data/orm/db' import all\nlive async fn main() -> String: all()\n";

/** The app linking `orm`, its manifest listing `programs`, with `files` beside. */
export function app(
  programs: Readonly<Record<string, PackageProgram>>,
  files: Readonly<Record<string, string>> = {},
): string {
  return tempProject({
    'package.ista': listing(programs, ormLinks),
    'package-lock.ista': lockTextOf(ormLocks),
    'main.ista': usesOrm,
    'report.ista': 'live async fn main() -> Int: 7\n',
    ...orm,
    ...files,
  });
}
