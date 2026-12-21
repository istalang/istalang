/**
 * A built module (built-module.ts) embeds the tables its run reads, the same for a debug and a
 * release build, holding no constants, dictionaries, signatures, names, spans or keys; a debug
 * build's code keeps its debug information and a release build's none.
 */

import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { FormatError } from '../../definition/formats/format.ts';
import {
  type EmbeddedTables,
  embeddedTables,
  runTablesOf,
} from '../../definition/tables/run-tables.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { builtModule, releaseModule } from './built-module.ts';

const { definition } = compiledEncoded(
  [
    "from '/std/log' import * as log",
    'struct Foo { a: Int }',
    'struct Bar { b: Int }',
    'struct Box<T> { value: T }',
    'fn wrap<T>(value: T) -> Box<T>: Box{value: value}',
    'live async fn main() -> Int:',
    '  log.info("started")',
    '  wrap(Foo{a: 1}).value.a + wrap(Bar{b: 2}).value.b',
  ].join('\n'),
);

/** The import of `istalang/live`'s `program`, under whatever local name minifying gave it. */
const programImport =
  /import\s*\{\s*program(?:\s+as\s+(?<local>[\w$]+))?\s*\}\s*from\s*["']istalang\/live["'];?/u;

const defaultExport = /export\s+default\s+/u;

/** The run tables `module` passes `program`: the module run with `program` giving them back. */
function embedded(module: string): EmbeddedTables {
  const imported = programImport.exec(module);
  const context: { embedded?: EmbeddedTables } = {
    [imported?.groups?.local ?? 'program']: (tables: EmbeddedTables) => tables,
  };
  runInNewContext(
    module.replace(imported?.[0] ?? '', '').replace(defaultExport, 'embedded = '),
    context,
  );
  return context.embedded ?? unreachable('The module passes program no tables.');
}

it('embeds the same run tables in a debug and a release build, as the run reads them', () => {
  const debug = embeddedTables(embedded(builtModule(definition)));
  const release = embeddedTables(embedded(releaseModule(definition)));
  expect(release).toEqual(debug);
  expect(debug.tables).toEqual(runTablesOf(definition));
  expect(definition.dictionaries).not.toEqual([]);
  expect(Object.keys(debug.tables)).toEqual([
    'modules',
    'types',
    'functions',
    'starts',
    'purpose',
    'functionKeys',
    'typeKeys',
    'dictionaryKeys',
  ]);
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

it('keeps no type entry name and no field annotations', () => {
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

it('refuses run tables embedded in another version of their format', () => {
  const tables = embedded(releaseModule(definition));
  expect(() => embeddedTables({ ...tables, version: tables.version - 1 })).toThrow(FormatError);
});
