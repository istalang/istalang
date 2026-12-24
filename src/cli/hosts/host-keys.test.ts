/**
 * What `ista run` must still bind where a manifest's hosts go further than one linked package (§13.2,
 * §17.3): every shape an extern's key takes, a copy a linked package shares with the root, and a host of
 * a package the program doesn't import.
 */

import { describe, expect, it } from 'vitest';
import { folder, symlink } from '../../packages/graph/packages.test-kit.ts';
import { lockTextOf, pathLockedOf } from '../../project/packages/packages.test-kit.ts';
import { ista } from '../cli.test-kit.ts';
import { app, host, listing, ormLinks, ormLocks } from './linked-orm.test-kit.ts';

const orm = '/data/orm/host/db.mjs';
const shared = '/data/pool/host.mjs';

/** Externs of `orm` whose keys hold a generic, a static, a literal's text, tuples and anonymous fields. */
const shapes = {
  'packages/orm/shapes.ista': [
    "from '/std/json' import Decodable, Encodable",
    "from '/lib/pool/pool' import Pool",
    'struct Seat { id: Int }',
    'extern limit: Int',
    'extern fn Seat.make(id: Int) -> String',
    'extern fn pick<T: Encodable & Decodable>(items: Array<T>) -> T',
    'extern fn mode(mode: "a|b) (" | "\\"q\\"" | -1) -> String',
    'extern fn pack(one: (Pool,), two: (Int, Pool), unit: ()) -> String',
    'extern fn loose(fields: struct { pool: Pool, size: Int? }) -> String',
    'fn all() -> String:',
    '  const parts = [',
    '    limit.toString()',
    '    Seat.make(1)',
    '    pick(["p"])',
    '    mode(-1)',
    '    pack((Pool{size: 1},), (2, Pool{size: 3}), ())',
    '    loose(struct{pool: Pool{size: 4}, size: none})',
    '  ]',
    '  parts.join(" ")',
    '',
  ].join('\n'),
  'packages/orm/host/db.mjs': host({
    '/pkg/shapes.limit': '() => 9',
    '/pkg/shapes.Seat.make(Int)': '(id) => `seat:${id}`',
    '/pkg/shapes.pick(/std/prelude.Array<T>)': '(items) => items[0]',
    '/pkg/shapes.mode("\\\\"q\\\\"" | "a|b) (" | -1)': '(mode) => `mode:${mode}`',
    '/pkg/shapes.pack((/lib/pool/pool.Pool,), (Int, /lib/pool/pool.Pool), Unit)': "() => 'packed'",
    '/pkg/shapes.loose(struct { pool: /lib/pool/pool.Pool, size: /std/prelude.Optional<Int> })':
      "() => 'loose'",
  }),
  'main.ista': "from '/data/orm/shapes' import all\nlive async fn main() -> String: all()\n",
};

describe("a program's host keys", () => {
  it("are read under the root's mounts whatever their shape", async () => {
    const root = app({ main: { main: '/pkg/main', hosts: [orm] } }, shapes);
    expect(await ista(root, 'run')).toEqual({
      code: 0,
      out: '"9 seat:1 p mode:-1 packed loose"\n',
      err: '',
    });
  });

  it('name an extern constant no host of the program implements', async () => {
    const root = app(
      { main: { main: '/pkg/main', hosts: [] } },
      {
        'main.ista': 'extern limit: Int\nlive async fn main() -> Int: limit\n',
      },
    );
    expect(await ista(root, 'run')).toEqual({
      code: 1,
      out: '',
      err: 'ista: No native implements /pkg/main.limit.\n',
    });
  });

  it("are the package's own for a host of a copy a linked package shares with the root", async () => {
    const root = app(
      {},
      {
        'package.ista': listing(
          { main: { main: '/pkg/main', hosts: [shared] } },
          {
            ...ormLinks,
            '/data/pool': folder('packages/pool'),
            '/data/orm:/lib/pool': symlink('/data/pool'),
          },
        ),
        'package-lock.ista': lockTextOf([
          ...ormLocks.filter(([copy]) => copy !== '/data/orm:/lib/pool'),
          ['/data/pool', pathLockedOf('github.com/acme/pool', '1.0.0', 'packages/pool')],
        ]),
        'packages/pool/pool.ista':
          'struct Pool { size: Int }\nextern fn size(pool: Pool) -> String\n',
        'packages/pool/host.mjs': host({
          '/pkg/pool.size(/pkg/pool.Pool)': '({ size }) => `size:${size}`',
        }),
        'packages/orm/deep.ista': [
          "from '/lib/pool/pool' import Pool, size",
          'fn sized() -> String: size(Pool{size: 5})',
          '',
        ].join('\n'),
        'main.ista':
          "from '/data/orm/deep' import sized\nlive async fn main() -> String: sized()\n",
      },
    );
    expect(await ista(root, 'run')).toEqual({ code: 0, out: '"size:5"\n', err: '' });
  });

  it("of a linked package the program doesn't import leave it to start", async () => {
    const root = app({ report: { main: '/pkg/report', hosts: [orm] } });
    expect(await ista(root, 'run', 'report')).toEqual({ code: 0, out: '7\n', err: '' });
  });
});
