/**
 * A generic extern folds (docs/work/bundle-shrink/plan.md § P4): its instances share one entry
 * whatever their types, the types its signature differs in read from each call's dictionary, so
 * every instance's native sees its own signature. A test build keeps every extern rebindable, and a
 * host's extern binds by its key alone, so neither folds.
 */

import { describe, expect, it } from 'vitest';
import { definitionOf, mainGives, programRunning } from '../../../../../test/main-runs.test-kit.ts';
import {
  externSignatureOf,
  signatureTypeIn,
} from '../../../../definition/tables/extern-signature.ts';
import type { Definition } from '../../../../definition/tables/index.ts';
import { testModule } from '../../../../runtime/testing/testing.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { compileTests } from '../../../compile.ts';
import { lines } from '../../../parser/parse.test-kit.ts';

/** Structs held alike and unlike, to push, pop and encode through one generic extern. */
const declarations = lines(
  "import * as json from '/std/json'",
  'struct Foo { a: Int }',
  'struct Bar { b: Int }',
);

const pushes = lines(
  'let foos: Array<Foo> = []',
  'let bars: Array<Bar> = []',
  'let ints: Array<Int> = []',
  'let texts: Array<String> = []',
  'let maybe: Array<Int?> = []',
  'foos.push(Foo{a: 1})',
  'bars.push(Bar{b: 2})',
  'ints.push(3)',
  'texts.push("four")',
  'maybe.push(5)',
  'maybe.push(none)',
);

/** The extern entries of `definition` keyed `key` (a prefix of the declaring module's key). */
function externsKeyed(definition: Definition, key: string) {
  return definition.functions.flatMap((entry) =>
    entry.kind === 'extern' && entry.key.startsWith(key) ? [entry] : [],
  );
}

describe('a generic extern', () => {
  it('has one entry for every instance of it a program reaches', () => {
    const definition = definitionOf(
      programRunning('Int', `${pushes}\nints.length()`, declarations),
    );
    const pushed = externsKeyed(definition, '/std/prelude.push(');
    expect(pushed.length).toBe(1);
    const keys = definition.functions.flatMap((entry) =>
      entry.kind === 'extern' ? [entry.key] : [],
    );
    expect(keys.filter((key, at) => keys.indexOf(key) !== at)).toEqual([]);
  });

  it('completes its signature per instance from the dictionary its call passes', () => {
    const definition = definitionOf(
      programRunning('Int', `${pushes}\nints.length()`, declarations),
    );
    const [entry] = externsKeyed(definition, '/std/prelude.push(');
    expect(entry).toBeDefined();
    if (entry === undefined) {
      return;
    }
    const shared = definition.dictionaries.filter(
      ({ function: of }) => definition.functions[of] === entry,
    );
    const signatures = shared.map(({ items }) =>
      JSON.stringify(externSignatureOf(entry, signatureTypeIn(items)).parameters.at(1)),
    );
    // One dictionary per instance, each naming its own element type, Foo and Bar alike in
    // representation and apart in identity.
    expect(new Set(signatures).size).toBe(shared.length);
  });

  it('gives each instance its own types in what it builds, reads and encodes', async () => {
    const body = lines(
      pushes,
      'foos.push(Foo{a: 10})',
      'const popped = foos.pop()',
      'const last = maybe.pop()',
      '(foos.length(), bars[0], ints[0], texts[0], popped, last, json.stringify(foos), json.stringify(maybe))',
    );
    expect(
      await mainGives('(Int, Bar, Int, String, Foo?, Int??, String, String)', body, declarations),
    ).toEqual([1, { b: 2 }, 3, 'four', { a: 10 }, null, '[{"a":1}]', '[5]']);
  });

  it('keeps a map’s generic externs right across key and value types of one representation', async () => {
    const body = lines(
      'const foo = Foo{a: 1}',
      'const bar = Bar{b: 2}',
      'let byFoo: Map<Foo, Bar> = [foo: bar]',
      'let byInt: Map<Int, String> = [1: "one"]',
      '(byFoo.get(foo), byFoo.get(Foo{a: 9}), byInt.get(1), byInt.size())',
    );
    expect(await mainGives('(Bar?, Bar?, String?, Int)', body, declarations)).toEqual([
      { b: 2 },
      null,
      'one',
      1,
    ]);
  });

  it('stays an entry per instance in a test build, where a test may rebind any extern', () => {
    const program = stdProgramOf({
      'main.test.ista': lines(
        testModule(''),
        'struct Foo { a: Int }',
        'ista async fn pushes():',
        '  let foos: Array<Foo> = []',
        '  let ints: Array<Int> = []',
        '  foos.push(Foo{a: 1})',
        '  ints.push(1)',
        '@Suite{"pushes"}',
        'fn pushesSuite() -> Array<Test>: [test("pushes", pushes)]',
      ),
    });
    const compiled = compileTests(program);
    expect(compiled.kind).toBe('compiled');
    if (compiled.kind !== 'compiled') {
      return;
    }
    const folded = definitionOf(
      programRunning('Int', 'let ints: Array<Int> = []\nints.push(1)\nints.length()', declarations),
    );
    expect(externsKeyed(compiled.definition, '/std/prelude.push(').length).toBeGreaterThan(
      externsKeyed(folded, '/std/prelude.push(').length,
    );
    const keys = compiled.definition.functions.flatMap((entry) =>
      entry.kind === 'extern' && entry.key.startsWith('/std/prelude.push(') ? [entry.key] : [],
    );
    expect(new Set(keys).size).toBe(1);
  });
});
