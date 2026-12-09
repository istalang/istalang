/**
 * A release build's Definition (release.ts) holds no names, spans, line starts or function keys,
 * reads back from its bytes as written, validation accepting it, and keeps everything else, folded
 * entries' dictionaries and slot operands among it.
 */

import { expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { encodeDefinition, readDefinition } from '../../definition/definition.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { releaseDefinition } from './release.ts';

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

const released = releaseDefinition(definition);

it('holds no names, spans, line starts or function keys', () => {
  expect(released.functionKeys).toBeUndefined();
  expect(released.modules.filter((module) => module.lineStarts !== undefined)).toEqual([]);
  expect(
    released.functions.filter((entry) => entry.name !== undefined || entry.span !== undefined),
  ).toEqual([]);
  expect(
    released.functions.flatMap((entry) =>
      entry.kind === 'code' ? entry.instructions.filter((each) => each.span !== undefined) : [],
    ),
  ).toEqual([]);
});

it('reads back from its bytes as written', () => {
  expect(readDefinition(encodeDefinition(released).bytes).definition).toEqual(released);
});

/** A Definition's functions without what a release drops of them: names and spans. */
const runRead = ({ functions }: Definition) =>
  functions.map(({ name: _name, span: _span, ...entry }) =>
    entry.kind === 'code'
      ? { ...entry, instructions: entry.instructions.map(({ span: _at, ...rest }) => rest) }
      : entry,
  );

it('keeps every table the run reads, folded entries and their dictionaries among them', () => {
  const { types, constants, starts, purpose, dictionaries } = definition;
  expect(dictionaries).not.toEqual([]);
  expect(released).toMatchObject({ types, constants, starts, purpose, dictionaries });
  expect(runRead(released)).toEqual(runRead(definition));
});
