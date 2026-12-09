/**
 * A built module embeds its run tables as a literal of its code (definition/tables/run-tables.ts
 * `embeddedOf`), so text that is awkward in a literal or in a script (quotes, backslashes, line
 * separators, `</script>`, astral characters) in the tables, a union's literal members among them,
 * must come back unchanged from a debug and a release build, minified or not.
 */

import { expect, it } from 'vitest';
import { slowTestTimeout } from '../../test/timeouts.ts';
import { builtModule, releaseModule } from '../codegen/build/built-module.ts';
import { compiledEncoded } from '../compiler/compile.test-kit.ts';
import { builtProgram } from './built-program.test-kit.ts';

const source = [
  "import * as json from '/std/json'",
  'type Awkward = "q\\"uote" | "back\\\\slash" | "sep\\u{2028}\\u{2029}x" | "</script><!--" | "\u{1F600}" | "nl\\nx\'y"',
  'live async fn main() -> String:',
  '  const all: Array<Awkward> = ["q\\"uote", "back\\\\slash", "sep\\u{2028}\\u{2029}x", "</script><!--", "\u{1F600}", "nl\\nx\'y"]',
  '  json.stringify(all)',
  '',
].join('\n');

const expected = [
  'q"uote',
  'back\\slash',
  'sep\u2028\u2029x',
  '</script><!--',
  '\u{1F600}',
  "nl\nx'y",
];

const { definition } = compiledEncoded(source);

/** What `main` finishes with in the module `text`, or its failure. */
async function mainOf(text: string): Promise<string> {
  const ended = await (await builtProgram(text)).start({ externs: {} });
  return ended.kind === 'finished' ? ended.text : `${ended.kind}: ${JSON.stringify(ended)}`;
}

it.each([
  ['debug', builtModule(definition)],
  ['release', releaseModule(definition)],
])(
  'runs, and gives its awkward text back, from a %s build',
  {
    timeout: slowTestTimeout,
  },
  async (_build, text) => {
    // `main` returns a String holding JSON, which the run's text encodes once more.
    expect(JSON.parse(JSON.parse(await mainOf(text)) as string)).toEqual(expected);
  },
);
