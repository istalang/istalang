/**
 * A built module (built-module.ts) embeds the tables its run reads, the same for a debug and a
 * release build, holding no constants, dictionaries, signatures, names, spans or keys; a debug
 * build's code keeps its debug information and a release build's none.
 */

import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { embeddedTables, runTablesOf } from '../../definition/tables/run-tables.ts';
import { builtModule, releaseModule } from './built-module.ts';

const { definition } = compiledEncoded(
  [
    "import * as log from '/std/log'",
    'struct Foo { a: Int }',
    'struct Bar { b: Int }',
    'struct Box<T> { value: T }',
    'fn wrap<T>(value: T) -> Box<T>: Box{value: value}',
    'live async fn main() -> Int:',
    '  log.info("started")',
    '  wrap(Foo{a: 1}).value.a + wrap(Bar{b: 2}).value.b',
  ].join('\n'),
);

/** The string literal a module passes its tables in, `program`'s first argument, in either quote. */
const embeddedLiteral = /\((?<literal>(?<quote>["'])(?:\\.|(?!\k<quote>)[^\\])*\k<quote>)/u;

/** The text `module` embeds its tables as. */
function embedded(module: string): string {
  const literal = embeddedLiteral.exec(module)?.groups?.literal;
  return literal === undefined ? '' : String(runInNewContext(literal));
}

it('embeds the same run tables in a debug and a release build, as the run reads them', () => {
  const debug = embeddedTables(embedded(builtModule(definition)));
  const release = embeddedTables(embedded(releaseModule(definition)));
  expect(release).toEqual(debug);
  expect(debug.tables).toEqual(runTablesOf(definition));
  expect(definition.dictionaries).not.toEqual([]);
  expect(Object.keys(debug.tables)).toEqual(['modules', 'types', 'functions', 'starts', 'purpose']);
});

it('keeps instructions of only the entries that start an execution', () => {
  const { functions } = runTablesOf(definition);
  const framed = functions.flatMap((entry, index) =>
    entry.kind === 'code' && entry.frame !== undefined ? [index] : [],
  );
  const starting = definition.functions.flatMap((entry, index) =>
    entry.kind === 'code' && entry.mode !== 'simple' ? [index] : [],
  );
  expect(framed).toEqual(starting);
  expect(framed).not.toEqual([]);
});

it('keeps the debug information with a debug build alone', () => {
  expect(builtModule(definition)).toContain('debug:');
  expect(releaseModule(definition)).not.toContain('debug:');
});

it("keeps no label of a type: its name, its fields' annotations", () => {
  const { types } = embeddedTables(embedded(releaseModule(definition))).tables;
  const fields = types.flatMap((entry) => {
    if (entry.kind === 'struct') {
      return entry.fields;
    }
    return entry.kind === 'enum' ? entry.variants.flatMap((variant) => variant.fields) : [];
  });
  expect(types.filter((entry) => Object.hasOwn(entry, 'name'))).toEqual([]);
  expect(fields.filter((field) => Object.hasOwn(field, 'annotations'))).toEqual([]);
  expect(fields).not.toEqual([]);
});
