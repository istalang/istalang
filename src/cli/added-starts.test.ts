/**
 * The starts a build adds to those it is named (§17.3): each function `runtime.keyOf` takes the key
 * of where lowering knows it, in every build, so a host framework's generic code finds its views'
 * keys whatever names the build's starts; each instance a top-level constant holds, in a whole
 * build; and every instance of one generic function apart, folded or not.
 */

import { describe, expect, it } from 'vitest';
import { runtimeImport } from '../../test/main-runs.test-kit.ts';
import { built } from './program-interface.test-kit.ts';
import { framework, openKey, renderKey, startedGives, startKeys } from './starts.test-kit.ts';

const drawn = { props: { name: 'Sara' }, render: renderKey };

describe("a framework's pages and views in one build", () => {
  it('lists the page a constant names and the view its code keys, and draws it', async () => {
    // A build exporting a constant keeps every start besides (§17.3), `main` among them.
    expect(await startKeys({ 'main.ista': framework }, '--const', 'home')).toEqual([
      renderKey,
      '/pkg/main.main()',
      openKey,
    ]);
    expect(await startedGives(framework, { constants: ['home'] }, openKey, ['Sara'])).toEqual(
      drawn,
    );
  });

  it("lists a whole build's constants' instances beside its functions, and runs main", async () => {
    expect(await startKeys({ 'main.ista': framework })).toEqual(
      expect.arrayContaining(['/pkg/main.main()', renderKey, openKey]),
    );
    expect(await startedGives(framework, {}, '/pkg/main.main()', [])).toEqual(drawn);
  });

  it('tells a host of a start keyOf adds as of any other', async () => {
    const written = await built({ 'main.ista': framework }, '--const', 'home');
    const render =
      'starts' in written ? written.starts.find(({ key }) => key === renderKey) : undefined;
    expect(render).toMatchObject({
      key: renderKey,
      parameters: [{ name: 'self' }, { name: 's' }],
      result: { schema: expect.any(Object) },
    });
  });
});

const keyed = `${runtimeImport}
struct Approval { requester: String }
fn Approval.render(props: Approval) -> String: props.requester
fn same<T>(t: T) -> T: t
fn chained<T>(t: T) -> String?: runtime.keyOf(same<T>)
fn takesAll<T>(f: fn() -> T) -> T: f()
struct Runner { run: fn(fn() -> Int) -> Int }
const runner = Runner{run: takesAll<Int>}
live async fn main() -> Array<String?>: [runtime.keyOf(Approval.render), runtime.keyOf(chained<Int>)]
`;

describe('the starts keyOf adds', () => {
  it("adds what a named start's code keys, and what those starts' code keys in turn", async () => {
    expect(await startKeys({ 'main.ista': keyed }, '--start', 'main')).toEqual([
      '/pkg/main.Approval.render(/pkg/main.Approval)',
      '/pkg/main.chained<Int>(Int)',
      '/pkg/main.main()',
      '/pkg/main.same<Int>(Int)',
    ]);
  });

  it('adds nothing for a variable, whose function only a run knows, a local function changing it', async () => {
    const main = `${runtimeImport}
fn same<T>(t: T) -> T: t
live async fn main() -> String?:
  let f = same<Int>
  fn change():
    f = same<Int>
  change()
  runtime.keyOf(f)
`;
    expect(await startKeys({ 'main.ista': main }, '--start', 'main')).toEqual(['/pkg/main.main()']);
  });

  it("refuses a build where a start keyOf adds shares another's key", async () => {
    const files = {
      'main.ista': `from '/pkg/main.Approval' import * as other\n${keyed}\nfn otherKey() -> String?: runtime.keyOf(other.render)`,
      'main.Approval.ista':
        "from '/pkg/main' import Approval\nfn render(props: Approval) -> String: props.requester",
    };
    expect(await startKeys(files, '--start', 'Approval.render', '--start', 'otherKey')).toContain(
      "both keyed '/pkg/main.Approval.render(/pkg/main.Approval)'",
    );
  });
});

describe("a whole build's constants", () => {
  it("names a lambda's start by its key, whatever its place in the constant holds", async () => {
    const files = {
      'main.ista': 'const byName = ["f<(": fn(n: Int) -> Int: n]\nlive async fn main(): ()\n',
    };
    const key = '/pkg/main.byName["f<("](Int)';
    expect(await startKeys(files)).toContain(key);
    expect(await startKeys(files, '--start', key)).toEqual([key]);
  });

  it('skips a function a constant holds that no host can start, which --const refuses', async () => {
    const keys = await startKeys({ 'main.ista': keyed });
    expect(keys).not.toContainEqual(expect.stringContaining('takesAll'));
    expect(await startKeys({ 'main.ista': keyed }, '--const', 'runner')).toContain(
      'a function in an exported constant needs a start key',
    );
  });
});

/** Two instances of one generic function as starts, each a program's `page<A>` and `page<B>`. */
const twoInstances = {
  encoded: `from '/std/json' import * as json, Encodable
struct A { a: Int }
struct B { b: Int }
fn page<V: Encodable>(v: V) -> json.Json: json.encode(v)
const a = page<A>
const b = page<B>
`,
  liveEncoded: `from '/std/json' import * as json, Encodable
struct A { a: Int }
struct B { b: Int }
live async fn page<V: Encodable>(v: V) -> json.Json: json.encode(v)
const a = page<A>
const b = page<B>
`,
  loaded: `from '/std/json' import * as json, Encodable
struct A { a: Int }
struct B { b: Int }
trait Loads:
  fn Self.load(x: Int) -> Self
fn A.load(x: Int) -> A: A{a: x}
fn B.load(x: Int) -> B: B{b: x}
fn page<V: Loads & Encodable>(x: Int) -> json.Json: json.encode(V.load(x))
const a = page<A>
const b = page<B>
`,
} as const;

describe('two instances of one generic function as starts', () => {
  const instance = (letter: string) => `/pkg/main.page</pkg/main.${letter}>(/pkg/main.${letter})`;
  const builds = { constants: { constants: ['a', 'b'] }, names: { names: ['page<A>', 'page<B>'] } };

  it.each([
    ['a sync', 'constants', 'encoded'],
    ['a sync', 'names', 'encoded'],
    ['a live async', 'names', 'liveEncoded'],
    ['a live async', 'constants', 'liveEncoded'],
  ] as const)(
    'builds each instance of %s one apart, by %s, and runs each as itself',
    async (_, build, main) => {
      const given = { source: twoInstances[main], build: builds[build] };
      expect(await startedGives(given.source, given.build, instance('A'), [{ a: 1n }])).toEqual({
        a: 1n,
      });
      expect(await startedGives(given.source, given.build, instance('B'), [{ b: 2n }])).toEqual({
        b: 2n,
      });
    },
  );

  it('runs each instance of one calling a static through its type parameter', async () => {
    const key = (letter: string) => `/pkg/main.page</pkg/main.${letter}>(Int)`;
    const build = { constants: ['a', 'b'] };
    expect(await startedGives(twoInstances.loaded, build, key('A'), [1n])).toEqual({ a: 1n });
    expect(await startedGives(twoInstances.loaded, build, key('B'), [2n])).toEqual({ b: 2n });
  });
});

describe('what a whole build finds of a constant, and only a whole build', () => {
  const held = `${runtimeImport}
fn w<T>(t: T) -> T: t
enum Choice { Fn(f: fn(Int) -> Int), Nothing }
struct Wiring:
  list: Array<fn(Int) -> Int>
  byName: Map<String, fn(Bool) -> Bool>
  maybe: (fn(String) -> String)?
  pair: (Int, fn(Float) -> Float)
  choice: Choice
const wiring = Wiring{list: [w<Int>], byName: ["k": w<Bool>], maybe: w<String>, pair: (1, w<Float>), choice: Choice.Fn(w<Int>)}
fn mk<T>() -> fn() -> String?: fn() -> String?: runtime.keyOf(w<T>)
fn byDefault<T>(key: String? = runtime.keyOf(w<T>)) -> String?: key
live async fn main() -> Array<String?>: [mk<Int>()(), byDefault<Bool>()]
`;
  const instance = (type: string) => `/pkg/main.w<${type}>(${type})`;

  it('finds a function in an array, a map, an optional, a tuple and a variant', async () => {
    const keys = await startKeys({ 'main.ista': held });
    expect(keys).toEqual(expect.arrayContaining(['Bool', 'Float', 'Int', 'String'].map(instance)));
  });

  it("adds a constant's functions to no build that names its starts", async () => {
    expect(await startKeys({ 'main.ista': held }, '--start', 'main')).toEqual([
      '/pkg/main.main()',
      instance('Bool'),
      instance('Int'),
    ]);
  });

  it('knows the instance of a keyOf in a lambda and in a default of a generic function', async () => {
    expect(await startedGives(held, { names: ['main'] }, '/pkg/main.main()', [])).toEqual([
      instance('Int'),
      instance('Bool'),
    ]);
  });

  it.each([
    ['named by the constant', { constants: ['both'] }],
    ['in a whole build', {}],
  ])(
    'runs each instance of a live async function over a trait, held by one constant, %s',
    async (_, build) => {
      const source = `from '/std/json' import * as json, Encodable
struct A { a: Int }
struct B { b: Int }
trait Loads:
  live async fn Self.load(x: Int) -> Self
live async fn A.load(x: Int) -> A: A{a: x}
live async fn B.load(x: Int) -> B: B{b: x}
live async fn page<V: Loads & Encodable>(x: Int) -> json.Json: json.encode(await V.load(x))
struct Pages { x: live async fn(Int) -> json.Json, y: live async fn(Int) -> json.Json }
const both = Pages{x: page<A>, y: page<B>}
live async fn main() -> Int: 1
`;
      const key = (letter: string) => `/pkg/main.page</pkg/main.${letter}>(Int)`;
      expect(await startedGives(source, build, key('A'), [3n])).toEqual({ a: 3n });
      expect(await startedGives(source, build, key('B'), [4n])).toEqual({ b: 4n });
    },
  );
});
