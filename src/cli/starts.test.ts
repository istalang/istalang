/**
 * What a host may start of a program (§17.3), as `ista build` lists it: static functions on the
 * terms top-level ones are, and a generic function at the instance a host names, keyed by its type
 * arguments, through `--start` or an exported constant.
 */

import { describe, expect, it } from 'vitest';
import { runtimeImport } from '../../test/main-runs.test-kit.ts';
import { built } from './program-interface.test-kit.ts';
import { startedGives, startKeys } from './starts.test-kit.ts';

const views = `import Encodable, Decodable from '/std/json'

trait View:
  fn Self.render(props: Self, comment: Comment) -> String

struct Comment { text: String }

struct Approval { requester: String }

struct Box<T> { value: T }

fn Approval.render(props: Approval, comment: Comment) -> String: props.requester + comment.text
fn Box.of(value: Int) -> Box<Int>: Box{value: value}
fn wrap<T: Encodable & Decodable>(value: T) -> T: value
fn widen<T = Int>(value: T) -> Array<T>: [value]
`;

describe('static functions as starts', () => {
  it('starts a static named by its owner, qualified or not', async () => {
    const keys = '/pkg/main.Approval.render(/pkg/main.Approval, /pkg/main.Comment)';
    expect(await startKeys({ 'main.ista': views }, '--start', 'Approval.render')).toEqual([keys]);
    expect(await startKeys({ 'main.ista': views }, '--start', '/pkg/main.Approval.render')).toEqual(
      [keys],
    );
  });

  it('starts a static of a generic type, which declares no type parameter of its own', async () => {
    expect(await startKeys({ 'main.ista': views }, '--start', 'Box.of')).toEqual([
      '/pkg/main.Box.of(Int)',
    ]);
  });
});

describe('generic functions as starts', () => {
  it('starts the instance a name writes the type arguments of', async () => {
    expect(await startKeys({ 'main.ista': views }, '--start', 'wrap<Int>')).toEqual([
      '/pkg/main.wrap<Int>(Int)',
    ]);
    expect(await startKeys({ 'main.ista': views }, '--start', 'wrap<Approval>')).toEqual([
      '/pkg/main.wrap</pkg/main.Approval>(/pkg/main.Approval)',
    ]);
  });

  it('starts a generic function its defaults decide, with no type arguments named', async () => {
    expect(await startKeys({ 'main.ista': views }, '--start', 'widen')).toEqual([
      '/pkg/main.widen<Int>(Int)',
    ]);
  });

  it('starts a function generic over its mark as live code', async () => {
    const main = `${views}
K async fn tick<K in Persistence>() -> Int: 1
`;
    expect(await startKeys({ 'main.ista': main }, '--start', 'tick')).toEqual([
      '/pkg/main.tick</std/prelude.Live>()',
    ]);
  });

  it('lists no generic function in a whole build', async () => {
    const main = `${views}
K async fn tick<K in Persistence>() -> Int: 1
live async fn main() -> Int: 1
`;
    expect(await startKeys({ 'main.ista': main })).toEqual([
      '/pkg/main.Approval.render(/pkg/main.Approval, /pkg/main.Comment)',
      '/pkg/main.Box.of(Int)',
      '/pkg/main.main()',
    ]);
  });

  it('refuses a name whose type arguments are left open, misnamed or too many, with why', async () => {
    const refusals = {
      wrap: "Can't infer 'T' for 'wrap'",
      'wrap<Nope>': "'Nope' is not declared.",
      'wrap<View>': "'View' is not a type.",
      'wrap<Int, Int>': "'wrap' takes 1 type argument, found 2.",
      'wrap<fn() -> Int>': 'Encodable',
      'wrap<Int> x>': 'writes no type arguments a host can read',
      'wrap<Int Int>': 'Expected',
      'wrap<Int': "has no function a host may start named 'wrap<Int'",
    };
    const refused = await Promise.all(
      Object.keys(refusals).map((name) => startKeys({ 'main.ista': views }, '--start', name)),
    );
    for (const [index, [name, reason]] of Object.entries(refusals).entries()) {
      expect(refused[index]).toContain(`has no function a host may start named '${name}'`);
      expect(refused[index]).toContain(reason);
    }
  });

  it("refuses a type argument breaking a nested type's condition, as a use in source is", async () => {
    const main = `${views}
trait Tag:
  fn label(self: Self) -> String
struct Tagged<T: Tag> { value: Int }
`;
    const refused = await startKeys({ 'main.ista': main }, '--start', 'wrap<Tagged<Int>>');
    expect(refused).toContain("has no function a host may start named 'wrap<Tagged<Int>>'");
    expect(refused).toContain("Int doesn't satisfy Tag");
  });

  it("reads a name's type arguments as source, which qualifies no type by its module", async () => {
    expect(
      await startKeys({ 'main.ista': views }, '--start', 'wrap</pkg/main.Approval>'),
    ).toContain("has no function a host may start named 'wrap</pkg/main.Approval>'");
  });

  it('refuses a build two of whose starts share a key', async () => {
    const files = {
      'main.ista': `import * as other from '/pkg/main.Approval'\n${views}`,
      'main.Approval.ista':
        "import Approval, Comment from '/pkg/main'\nfn render(props: Approval, comment: Comment) -> String: comment.text",
    };
    const refused = await startKeys(
      files,
      '--start',
      'Approval.render',
      '--start',
      '/pkg/main.Approval.render',
    );
    expect(refused).toContain(
      "both keyed '/pkg/main.Approval.render(/pkg/main.Approval, /pkg/main.Comment)'",
    );
  });

  it('starts the instance an exported constant references, keyed by its type arguments', async () => {
    const main = `${views}
struct Wiring { wrap: fn(Int) -> Int, render: fn(Approval, Comment) -> String }

const wiring = Wiring{wrap: wrap<Int>, render: Approval.render}
`;
    const written = await built({ 'main.ista': main }, '--const', 'wiring');
    expect(written).toMatchObject({
      constants: {
        '/pkg/main.wiring': {
          value: {
            wrap: '/pkg/main.wrap<Int>(Int)',
            render: '/pkg/main.Approval.render(/pkg/main.Approval, /pkg/main.Comment)',
          },
        },
      },
    });
    // A build exporting a constant keeps every start besides (§17.3): `Box.of`, a whole build's.
    expect('starts' in written ? written.starts.map(({ key }) => key) : written).toEqual([
      '/pkg/main.Approval.render(/pkg/main.Approval, /pkg/main.Comment)',
      '/pkg/main.Box.of(Int)',
      '/pkg/main.wrap<Int>(Int)',
    ]);
  });

  it('starts the witness a field default names through a type parameter, at the instance built', async () => {
    const main = `trait Loads { live async fn Self.load(id: Int) -> Self }
struct Home { n: Int }
live async fn Home.load(id: Int) -> Home: Home{n: id}
fn pageHome(h: Home) -> String: "home"
struct Page<P: Loads> { view: fn(P) -> String, load: live async fn(Int) -> P = P.load }

const app = Page{view: pageHome}
`;
    const written = await built({ 'main.ista': main }, '--const', 'app');
    expect(written).toMatchObject({
      constants: {
        '/pkg/main.app': {
          value: { view: '/pkg/main.pageHome(/pkg/main.Home)', load: '/pkg/main.Home.load(Int)' },
        },
      },
    });
    expect('starts' in written ? written.starts.map(({ key }) => key) : written).toEqual([
      '/pkg/main.Home.load(Int)',
      '/pkg/main.pageHome(/pkg/main.Home)',
    ]);
  });

  it('starts a plain witness of an async requirement a field default names, as itself', async () => {
    const main = `trait Loads { live async fn Self.load(id: Int) -> Self }
struct Home { n: Int }
live fn Home.load(id: Int) -> Home: Home{n: id}
struct Page<P: Loads> { load: live async fn(Int) -> P = P.load }

const app = Page<Home>{}
`;
    const written = await built({ 'main.ista': main }, '--const', 'app');
    expect(written).toMatchObject({
      constants: { '/pkg/main.app': { value: { load: '/pkg/main.Home.load(Int)' } } },
    });
    expect(
      'starts' in written ? written.starts.map(({ key, async }) => ({ key, async })) : written,
    ).toEqual([{ key: '/pkg/main.Home.load(Int)', async: false }]);
  });
});

describe('naming a start by its key (§17.3)', () => {
  const generic = `${views}
fn Box.make<T: Encodable & Decodable>(value: T) -> Box<T>: Box{value: value}
K async fn tick<K in Persistence>() -> Int: 1
K async fn carry<T, K in Persistence>(value: T) -> T: value
async fn later() -> Int: 1
`;

  it.each([
    '/pkg/main.Approval.render(/pkg/main.Approval, /pkg/main.Comment)',
    '/pkg/main.wrap<Int>(Int)',
    '/pkg/main.wrap</pkg/main.Approval>(/pkg/main.Approval)',
    '/pkg/main.Box.make<Int>(Int)',
    '/pkg/main.tick</std/prelude.Live>()',
    '/pkg/main.later</std/prelude.Live>()',
  ])('starts what the key %s names, as a build lists it', async (key) => {
    expect(await startKeys({ 'main.ista': generic }, '--start', key)).toEqual([key]);
  });

  it('starts a generic static and a function generic over a type and its mark, at the types written', async () => {
    expect(await startKeys({ 'main.ista': generic }, '--start', 'Box.make<Int>')).toEqual([
      '/pkg/main.Box.make<Int>(Int)',
    ]);
    expect(await startKeys({ 'main.ista': generic }, '--start', 'carry<Int, Live>')).toEqual([
      '/pkg/main.carry<Int, /std/prelude.Live>(Int)',
    ]);
    expect(await startKeys({ 'main.ista': generic }, '--start', 'Box.make')).toContain(
      "Can't infer 'T' for 'Box.make'",
    );
  });
});

describe('a host starting a static or an instance', () => {
  const keyed = `${views}
${runtimeImport}
fn keyOfRender<V: View>() -> String?: runtime.keyOf(V.render)
fn keys() -> Array<String?>: [keyOfRender<Approval>(), runtime.keyOf(wrap<Int>), runtime.keyOf(wrap<String>)]
`;

  it('runs a static, and an instance, given their arguments as JSON', async () => {
    const names = ['Approval.render', 'wrap<Int>'];
    expect(
      await startedGives(
        keyed,
        { names },
        '/pkg/main.Approval.render(/pkg/main.Approval, /pkg/main.Comment)',
        [{ requester: 'Ann' }, { text: ' asks' }],
      ),
    ).toBe('Ann asks');
    expect(await startedGives(keyed, { names }, '/pkg/main.wrap<Int>(Int)', [5n])).toBe(5n);
  });

  it('keys a static named through a type parameter, and each instance keyOf names, a start so', async () => {
    expect(
      await startedGives(
        keyed,
        { names: ['Approval.render', 'wrap<Int>', 'keys'] },
        '/pkg/main.keys()',
        [],
      ),
    ).toEqual([
      '/pkg/main.Approval.render(/pkg/main.Approval, /pkg/main.Comment)',
      '/pkg/main.wrap<Int>(Int)',
      '/pkg/main.wrap<String>(String)',
    ]);
  });
});

describe('an unmarked async fn as a start', () => {
  const pages = `${runtimeImport}
struct Viewer { name: String }
struct Home { left: Int }
async fn Home.load(viewer: Viewer) -> Home: Home{left: viewer.name.length()}
struct Page { load: live async fn(Viewer) -> Home }
const app = Page{load: Home.load}
fn loadKey() -> String?: runtime.keyOf(app.load)
`;
  const loadKey = '/pkg/main.Home.load</std/prelude.Live>(/pkg/main.Viewer)';

  it('starts at Live, keyed by its implicit mark, which no name can write', async () => {
    expect(await startKeys({ 'main.ista': pages }, '--start', 'Home.load')).toEqual([loadKey]);
    expect(await startKeys({ 'main.ista': pages }, '--start', 'Home.load<Live>')).toContain(
      "'Home.load' takes 0 type arguments, found 1.",
    );
  });

  it('starts by its key, which spells the implicit mark, at the mark it spells', async () => {
    expect(await startKeys({ 'main.ista': pages }, '--start', loadKey)).toEqual([loadKey]);
    const istaKey = '/pkg/main.Home.load</std/prelude.Ista>(/pkg/main.Viewer)';
    expect(await startKeys({ 'main.ista': pages }, '--start', istaKey)).toEqual([istaKey]);
  });

  it('runs, and runtime.keyOf gives its key', async () => {
    const names = ['Home.load', 'loadKey'];
    expect(await startedGives(pages, { names }, loadKey, [{ name: 'Ann' }])).toEqual({ left: 3n });
    expect(await startedGives(pages, { names }, '/pkg/main.loadKey()', [])).toBe(loadKey);
  });
});
