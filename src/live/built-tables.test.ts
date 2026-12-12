/**
 * A built module carries its constants, dictionaries, signatures and arities in its code, so a
 * debug build and a release build (minified, its functions' parameters the arities) give what the
 * program gives by itself: every kind of constant, a constant a shared entry reads through its
 * dictionary, a closure over a generic instance and an extern with defaults, the host's values
 * coming back as the program's own.
 */

import { expect, it } from 'vitest';
import { slowTestTimeout } from '../../test/timeouts.ts';
import { builtModule, releaseModule } from '../codegen/build/built-module.ts';
import { compiledEncoded } from '../compiler/compile.test-kit.ts';
import type { HostCall } from '../runtime/host/boundary/host-natives.ts';
import { builtProgram } from './built-program.test-kit.ts';

const source = [
  "import * as json from '/std/json'",
  'struct Point { x: Int, y: Int }',
  'enum Shape { Dot, Circle(r: Float), Rect(w: Int, h: Int) }',
  'struct Box<T> { value: T }',
  'const origin = Point{x: 0, y: 0}',
  'const names = ["a", "b\\u{2028}c", "\u{1F600}"]',
  'const table = [1: "one", 2: "two"]',
  'const shapes = [Shape.Dot, Shape.Circle(r: 1.5), Shape.Rect(w: 2, h: 3)]',
  'fn specials() -> Array<Float>: [0.0 / 0.0, -0.0, 1.0 / 0.0]',
  'const nested = [[1, 2], [], [3]]',
  'const signed = [-0.0, 2.5]',
  'extern live async fn ask(a: Int, b: String = "d") -> String',
  'fn show<T: json.Encodable>(v: T) -> String: json.stringify(v)',
  'fn wrap<T>(v: T) -> Box<T>: Box{value: v}',
  'fn pick<T>(a: T, b: T, first: Bool) -> T:',
  '  if first:',
  '    a',
  '  else:',
  '    b',
  'fn ignores(a: Int, b: Int, c: Int) -> Int: 5',
  'fn apply(f: fn(Int, Int, Int) -> Int) -> Int: f(1, 2, 3)',
  'fn area(s: Shape) -> Int:',
  '  match s:',
  '    case Shape.Dot: 0',
  '    case Shape.Circle(r): 3',
  '    case Shape.Rect(w, h): w * h',
  'fn later<T: json.Encodable>(v: T) -> fn() -> String: fn() -> String: show(v)',
  'live async fn main() -> Array<String>:',
  '  const f = later(origin)',
  '  const g = later(names)',
  '  [',
  '    show(origin), show(names), show(table), show(shapes), show(nested),',
  '    String(specials()[0]), String(specials()[1]), String(specials()[2]), String(1.0 / signed[0]),',
  '    show(wrap(origin).value), show(wrap(names).value), show(pick(shapes, [], false)),',
  '    show(pick(origin, Point{x: 1, y: 2}, false)), String(area(shapes[2])), f(), g(),',
  '    String(wrap(shapes).value == shapes), String(apply(ignores) + ignores(1, 2, 3)), await ask(7),',
  '  ]',
  '',
].join('\n');

const { definition } = compiledEncoded(source);
const externs = {
  '/pkg/main.ask(Int, String)': (count: bigint, text: string, call: HostCall) =>
    Promise.resolve(
      JSON.stringify([[count, text], call], (_, each) =>
        typeof each === 'bigint' ? `${each}n` : each,
      ),
    ),
};

/** What `main` finishes with in the module `text`, or its failure. */
async function mainOf(text: string): Promise<string> {
  const program = await builtProgram(text);
  const ended = await program.start({ externs });
  if (ended.kind === 'finished') {
    return ended.text;
  }
  return ended.kind === 'panicked' ? `panicked: ${ended.message}` : ended.kind;
}

const origin = '{"x":0,"y":0}';
const names = '["a","b c","\u{1F600}"]';
const shapes = '[{"_type":"Dot"},{"_type":"Circle","r":1.5},{"_type":"Rect","h":3,"w":2}]';

/** What `main` gives, in order: the constants, the same through a shared entry, closures, the extern. */
const expected = [
  origin,
  names,
  '{"1":"one","2":"two"}',
  shapes,
  '[[1,2],[],[3]]',
  'NaN',
  '0.0',
  'Infinity',
  '-Infinity',
  origin,
  names,
  '[]',
  '{"x":1,"y":2}',
  '6',
  origin,
  names,
  'true',
  '10',
  '[["7n","d"],{"instance":"run"}]',
];

it('gives the same results from a debug and a release build, constants of every kind included', {
  timeout: slowTestTimeout,
}, async () => {
  const debug = await mainOf(builtModule(definition));
  expect(JSON.parse(debug)).toEqual(expected);
  expect(await mainOf(releaseModule(definition))).toBe(debug);
});
