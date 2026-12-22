/** What a build lists as starts, and what a host gets starting one, for tests of §17.3. */

import { runtimeImport } from '../../test/main-runs.test-kit.ts';
import { stdProgramOf } from '../compiler/binder/bind.test-kit.ts';
import { compileProgram } from '../compiler/compile.ts';
import { idOf } from '../compiler/program/program.test-kit.ts';
import { keyedTablesOf } from '../definition/run/program-identity.ts';
import { ManualClock } from '../runtime/clock.ts';
import { startLive } from '../runtime/program.ts';
import { compiledInProcess } from '../runtime/run/compiled/in-process.ts';
import { testSeed } from '../runtime/runtime.test-kit.ts';
import { stdNatives } from '../stdlib/natives.ts';
import { built } from './program-interface.test-kit.ts';

/** The keys of the starts `ista build` lists for `files` with `args`; its failure's text otherwise. */
export async function startKeys(
  files: Readonly<Record<string, string>>,
  ...args: string[]
): Promise<readonly string[] | string> {
  const written = await built(files, ...args);
  return 'starts' in written ? written.starts.map(({ key }) => key) : written.err;
}

/** What names a build's starts: `--start`'s names, `--const`'s constants; a whole build with neither. */
export interface BuildNames {
  readonly names?: readonly string[];
  readonly constants?: readonly string[];
}

/** What a host gets starting `key` with `args`, of `main` built as `build` names its starts. */
export async function startedGives(
  main: string,
  { names, constants }: BuildNames,
  key: string,
  args: readonly unknown[],
): Promise<unknown> {
  const describe = constants === undefined ? undefined : { constants };
  const compiled = compileProgram(stdProgramOf({ main }), idOf('main'), {
    starts: names,
    describe,
  });
  if (compiled.kind !== 'compiled') {
    throw new Error(`not compiled: ${compiled.kind}`);
  }
  const { definition } = compiled;
  const binding = { natives: stdNatives, clock: new ManualClock(), seed: testSeed };
  const { end } = await startLive(
    keyedTablesOf({ definition }),
    binding,
    { key, arguments: args },
    { code: compiledInProcess(definition) },
  );
  return end.kind === 'finished' ? end.encoded?.outcome : end;
}

/** A framework's wiring: pages whose `open` draws a view, keying its render through `V`. */
export const framework = `from '/std/json' import * as json, Decodable, Encodable
${runtimeImport}

enum Node<E>:
  Text(s: String)
  Button(label: String, value: E)

trait View:
  type State: Encodable & Decodable
  type Responds: Encodable
  fn Self.render(self: Self, s: Self.State) -> Node<Self.Responds>

trait Loads:
  async fn Self.load(by: String) -> Self

struct Drawn { render: String, props: json.Json }
fn draw<V: View & Encodable>(v: V) -> Drawn:
  Drawn{render: runtime.keyOf(V.render) ?? panic("not a start"), props: json.encode(v)}

enum Did { Ok, No }
struct HomeState { n: Int }
struct Home:
  name: String
  type State = HomeState
  type Responds = Did
fn Home.render(self: Home, s: HomeState) -> Node<Did>: Node.Button(\`\${self.name} \${s.n}\`, Did.Ok)
async fn Home.load(by: String) -> Home: Home{name: by}

live async fn open<V: View & Loads & Encodable>(by: String) -> Drawn: draw(await V.load(by))

struct Page { title: String, open: live async fn(String) -> Drawn }
const home = Page{title: "Home", open: open<Home>}

live async fn main() -> Drawn: await home.open("Sara")
`;

/** The keys of `framework`'s view render and its page's instance. */
export const renderKey = '/pkg/main.Home.render(/pkg/main.Home, /pkg/main.HomeState)';
export const openKey = '/pkg/main.open</pkg/main.Home>(String)';
