/**
 * An instance is named one way wherever the tables, instructions and snapshots name one: an entry no
 * instances share, or a dictionary (which already names its entry), never both, so two namings can't
 * disagree; and every operand instances may differ in is a fixed form or one tagged slot read.
 */

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { codeEntry, programOf } from './definition.test-kit.ts';
import { encodeDefinition } from './definition.ts';
import { instruction } from './instructions/instruction.ts';
import { dictionary, isSlot, orSlot } from './tables/dictionaries.ts';
import { tables } from './tables/index.ts';
import { typeDefinition } from './tables/types.ts';
import { validationIssues } from './validation/index.ts';

const entry = { kind: 'entry', function: 0 };
const shared = { kind: 'instance', dictionary: 0 };
/** Namings that hold an entry and a dictionary at once, tagged either way or not at all. */
const both = [
  { function: 0, dictionary: 0 },
  { kind: 'entry', function: 0, dictionary: 0 },
  { kind: 'instance', function: 0, dictionary: 0 },
];

const valid = programOf([
  codeEntry(
    [{ type: { kind: 'primitive', name: 'Unit' }, borrowed: false }],
    [
      { kind: 'constant', dst: 0, constant: 0 },
      { kind: 'return', value: 0, releasing: [] },
    ],
  ),
]);

const functionOutside = /function 7 is outside/u;
const dictionaryOutside = /dictionary 7 is outside/u;

const common = { name: 'T', arguments: [], disposable: false, heap: false };

/** Each place a table names an instance, as a schema parse of a value holding `instance` there. */
const holders: readonly [string, (instance: unknown) => boolean][] = [
  [
    "a start's encoder",
    (encode) =>
      tables.shape.starts.safeParse([
        { key: 'f()', function: 0, encode, target: { kind: 'entry', function: 0 }, runs: 'run' },
      ]).success,
  ],
  [
    "a start's target",
    (target) =>
      tables.shape.starts.safeParse([
        { key: 'f()', function: 0, encode: target, target, runs: 'run' },
      ]).success,
  ],
  [
    "a shared struct's dispose",
    (dispose) => typeDefinition.safeParse({ kind: 'shared', ...common, value: 0, dispose }).success,
  ],
  [
    "an extern type's encoder",
    (encoder) => typeDefinition.safeParse({ kind: 'extern', ...common, encoder }).success,
  ],
  [
    "a dictionary's instance item",
    (instance) =>
      dictionary.safeParse({
        function: 0,
        items: [{ kind: 'instance', instance }],
        fingerprint: 0n,
      }).success,
  ],
  [
    'a call',
    (callee) => instruction.safeParse({ kind: 'call', dst: 0, callee, arguments: [] }).success,
  ],
];

describe('an instance reference', () => {
  it.each(holders)('is accepted by %s as an entry or as a dictionary', (_, accepts) => {
    expect(accepts(entry)).toBe(true);
    expect(accepts(shared)).toBe(true);
  });

  it.each(holders)('is refused by %s naming an entry and a dictionary at once', (_, accepts) => {
    for (const named of both) {
      expect(accepts(named)).toBe(false);
    }
  });

  it('is refused by validation where its dictionary or its entry is outside the tables', () => {
    const named = (instance: unknown) => ({
      ...valid,
      starts: [
        { key: 'f()', function: 0, encode: instance, target: { kind: 'entry', function: 0 } },
      ],
    });
    expect(validationIssues(named(entry) as never)).toEqual([]);
    expect(validationIssues(named({ kind: 'entry', function: 7 }) as never).join('\n')).toMatch(
      functionOutside,
    );
    expect(
      validationIssues(named({ kind: 'instance', dictionary: 7 }) as never).join('\n'),
    ).toMatch(dictionaryOutside);
  });

  it('is never written for an unrepresentable naming', () => {
    expect(() =>
      encodeDefinition({
        ...valid,
        starts: [
          {
            key: 'f()',
            function: 0,
            encode: both[0] as never,
            target: { kind: 'entry', function: 0 },
            runs: 'run',
          },
        ],
      }),
    ).toThrow();
  });
});

describe('an operand instances may differ in', () => {
  const slot = { kind: 'slot', slot: 0 };
  const untagged = { slot: 0 };

  /** Each instruction operand that is its fixed form or a slot read, built with `operand` there. */
  const operands: readonly [string, (operand: unknown) => unknown][] = [
    ['a constant', (constant) => ({ kind: 'constant', dst: 0, constant })],
    ['a variant index', (variant) => ({ kind: 'variant', dst: 0, variant, fields: [] })],
    ['a union placement', (placement) => ({ kind: 'intoUnion', dst: 0, src: 1, placement })],
    ['a struct field', (field) => ({ kind: 'structField', dst: 0, src: 1, field })],
    ['a call', (callee) => ({ kind: 'call', dst: 0, callee, arguments: [] })],
    [
      "a place's field step",
      (field) => ({
        kind: 'load',
        dst: 0,
        place: { root: { kind: 'register', register: 1 }, path: [{ kind: 'field', field }] },
      }),
    ],
  ];

  it.each(operands)('%s reads a slot as one tagged read, never an untagged one', (_, build) => {
    expect(instruction.safeParse(build(slot)).success).toBe(true);
    expect(instruction.safeParse(build(untagged)).success).toBe(false);
  });

  it('refuses, as its schema is made, an operand whose fixed form is tagged as a slot read', () => {
    expect(() => orSlot(z.strictObject({ kind: z.literal('slot') }))).toThrow(TypeError);
  });

  it('is told a slot read from a fixed form by one test', () => {
    expect(isSlot(slot)).toBe(true);
    expect(isSlot({ ...slot, pass: 1 })).toBe(true);
    for (const fixed of [0, 3, { kind: 'itself' }, { kind: 'member', variant: 0 }, entry, shared]) {
      expect(isSlot(fixed as never)).toBe(false);
    }
  });
});
