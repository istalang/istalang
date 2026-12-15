/**
 * Validation refuses code stepping into a part its type doesn't have: a field, a variant or a
 * tuple's element, read, built, switched on or followed along a place's path (parts.ts).
 */

import { describe, expect, it } from 'vitest';
import { codeEntry, programOf } from '../../definition.test-kit.ts';
import type { Instruction } from '../../instructions/instruction.ts';
import type { DictionaryItem } from '../../tables/dictionaries.ts';
import type { TypeDefinition } from '../../tables/types.ts';
import { validationIssues } from '../index.ts';
import { partIssues } from './index.ts';

const int = { kind: 'primitive', name: 'Int' } as const;
const common = { arguments: [], disposable: false, heap: true };
const field = (name: string) => ({ name, type: int, annotations: [] });

const types: TypeDefinition[] = [
  { kind: 'struct', name: 'S', ...common, fields: [field('a'), field('b')] },
  {
    kind: 'enum',
    name: 'E',
    ...common,
    variants: [
      { name: 'A', fields: [field('x')] },
      { name: 'B', fields: [] },
    ],
  },
  { kind: 'extern', name: '_Cell<Int>', ...common, arguments: [int], role: 'cell' },
  { kind: 'struct', name: 'T', ...common, fields: [field('a')] },
  {
    kind: 'enum',
    name: 'Flag',
    ...common,
    heap: false,
    variants: [{ name: 'On', fields: [] }],
  },
  {
    kind: 'enum',
    name: 'L',
    ...common,
    heap: false,
    variants: [
      { name: '="a"', fields: [], literal: 'a' },
      { name: '="b"', fields: [], literal: 'b' },
    ],
  },
  {
    kind: 'enum',
    name: 'F',
    ...common,
    variants: [
      { name: 'N', fields: [] },
      { name: 'V', fields: [field('x')] },
    ],
  },
];

/** Registers: 0 an `S`, 1 an `E`, 2 an `(Int, Int)`, 3 an `Int`, 4 a cell of an `Int`, 5 an `L`. */
const registers = [
  { type: { kind: 'named', type: 0 }, borrowed: false },
  { type: { kind: 'named', type: 1 }, borrowed: false },
  { type: { kind: 'tuple', elements: [int, int] }, borrowed: false },
  { type: int, borrowed: false },
  { type: { kind: 'named', type: 2 }, borrowed: false },
  { type: { kind: 'named', type: 5 }, borrowed: false },
] as const satisfies Parameters<typeof codeEntry>[0];

const issuesOf = (instruction: Instruction, dictionaries: readonly DictionaryItem[][] = []) =>
  partIssues({ entry: codeEntry(registers, [instruction]), types, dictionaries }, () => 'here');

describe("validation of code's parts", () => {
  it.each<[string, Instruction]>([
    ['a struct of its fields', { kind: 'struct', dst: 0, fields: [3, 3] }],
    ['a variant of its fields', { kind: 'variant', dst: 1, variant: 0, fields: [3] }],
    ["a struct's field", { kind: 'structField', dst: 3, src: 0, field: 1 }],
    ["a variant's field", { kind: 'variantField', dst: 3, src: 1, variant: 0, field: 0 }],
    ["a tuple's element", { kind: 'tupleItem', dst: 3, src: 2, index: 1 }],
    ['a switch over every variant', { kind: 'switch', value: 1, targets: [0, 0] }],
    [
      'a switch over some, with otherwise',
      { kind: 'switch', value: 1, targets: [0], otherwise: 0 },
    ],
    [
      'a value into its member',
      { kind: 'intoUnion', dst: 1, src: 3, placement: { kind: 'member', variant: 0 } },
    ],
    ['a union into itself', { kind: 'intoUnion', dst: 1, src: 1, placement: { kind: 'itself' } }],
    [
      'a union into another, member by member',
      {
        kind: 'intoUnion',
        dst: 1,
        src: 5,
        placement: { kind: 'members', variants: [{ literalIn: 0 }, null] },
      },
    ],
    ['the literal of a union of literals', { kind: 'literalOf', dst: 3, src: 5 }],
    [
      "a cell's content",
      { kind: 'load', dst: 3, place: { root: { kind: 'cell', register: 4 }, path: [] } },
    ],
    [
      "a path into a struct's field",
      {
        kind: 'store',
        value: 3,
        place: { root: { kind: 'register', register: 0 }, path: [{ kind: 'field', field: 1 }] },
      },
    ],
  ])('passes %s', (_, instruction) => {
    expect(issuesOf(instruction)).toEqual([]);
  });

  it.each<[string, Instruction, string]>([
    [
      'a struct of too many fields',
      { kind: 'struct', dst: 0, fields: [3, 3, 3] },
      "its 3 fields aren't S's 2.",
    ],
    [
      'a struct of an enum',
      { kind: 'struct', dst: 1, fields: [3, 3] },
      'it builds a struct in register 1, of no struct.',
    ],
    [
      'a variant of a struct',
      { kind: 'variant', dst: 0, variant: 1, fields: [] },
      'it builds a variant in register 0, of no enum.',
    ],
    [
      'a variant past its enum',
      { kind: 'variant', dst: 1, variant: 2, fields: [] },
      "variant 2 is outside the E's 2.",
    ],
    [
      'a variant of too many fields',
      { kind: 'variant', dst: 1, variant: 1, fields: [3] },
      "its 1 fields aren't E.B's 0.",
    ],
    [
      'a value into a member holding nothing',
      { kind: 'intoUnion', dst: 1, src: 3, placement: { kind: 'member', variant: 1 } },
      "its 1 fields aren't E.B's 0.",
    ],
    [
      'a value into a struct',
      { kind: 'intoUnion', dst: 0, src: 3, placement: { kind: 'member', variant: 0 } },
      'it builds a union in register 0, of no enum.',
    ],
    [
      'a member into a variant past the union',
      { kind: 'intoUnion', dst: 1, src: 5, placement: { kind: 'members', variants: [2, 0] } },
      "variant 2 is outside the E's 2.",
    ],
    [
      'a union into another, its placements fewer than its variants',
      { kind: 'intoUnion', dst: 1, src: 5, placement: { kind: 'members', variants: [null] } },
      "its 1 placements aren't L's 2 variants.",
    ],
    [
      'a literal into a valued variant as its same member',
      { kind: 'intoUnion', dst: 1, src: 5, placement: { kind: 'members', variants: [0, null] } },
      `="a"'s 0 fields aren't E.A's 1.`,
    ],
    [
      'a valued member into its base as a literal',
      {
        kind: 'intoUnion',
        dst: 1,
        src: 1,
        placement: { kind: 'members', variants: [{ literalIn: 0 }, null] },
      },
      "variant A goes into E.A as a literal, which it isn't.",
    ],
    [
      'the literal of a union of no literals',
      { kind: 'literalOf', dst: 3, src: 1 },
      'it reads the literal of register 1, of no union of literals.',
    ],
    [
      "a struct's field past its fields",
      { kind: 'structField', dst: 3, src: 0, field: 2 },
      "field 2 is outside the S's 2.",
    ],
    [
      "a variant's field past its fields",
      { kind: 'variantField', dst: 3, src: 1, variant: 0, field: 1 },
      "field 1 is outside the E.A's 1.",
    ],
    [
      "a tuple's element past its elements",
      { kind: 'tupleItem', dst: 3, src: 2, index: 2 },
      "element 2 is outside the tuple's 2.",
    ],
    [
      'an element of a struct',
      { kind: 'tupleItem', dst: 3, src: 0, index: 0 },
      'it steps into element 0 of no tuple.',
    ],
    [
      'a switch leaving out a variant',
      { kind: 'switch', value: 1, targets: [0] },
      "its 1 targets don't cover E's 2 variants with no otherwise.",
    ],
    [
      'a switch past its variants',
      { kind: 'switch', value: 1, targets: [0, 0, 0], otherwise: 0 },
      "its 3 targets don't cover E's 2 variants.",
    ],
    [
      'a switch on an Int',
      { kind: 'switch', value: 3, targets: [0] },
      'it switches on register 3, of no enum.',
    ],
    [
      'a cell root holding no cell',
      { kind: 'load', dst: 3, place: { root: { kind: 'cell', register: 0 }, path: [] } },
      'register 0 holds no cell.',
    ],
    [
      "a path past a field's type",
      {
        kind: 'store',
        value: 3,
        place: {
          root: { kind: 'register', register: 0 },
          path: [
            { kind: 'field', field: 0 },
            { kind: 'tuple', index: 0 },
          ],
        },
      },
      'it steps into element 0 of no tuple.',
    ],
  ])('refuses %s', (_, instruction, issue) => {
    expect(issuesOf(instruction)).toEqual([`here: ${issue}`]);
  });

  describe('in a shared entry, once per dictionary', () => {
    const typed = (type: number): DictionaryItem => ({ kind: 'type', type });
    const sharedStruct: Instruction = {
      kind: 'struct',
      dst: 0,
      type: { kind: 'slot', slot: 0 },
      fields: [3, 3],
    };

    it('passes a value built as the type its slot names, held alike, of its parts', () => {
      expect(issuesOf(sharedStruct, [[typed(0)], [typed(0)]])).toEqual([]);
    });

    it('passes a union put into the union its slot names, from a source its register states for another instance', () => {
      const intoShared: Instruction = {
        kind: 'intoUnion',
        dst: 1,
        src: 1,
        placement: { kind: 'members', variants: [0, 1] },
        type: { kind: 'slot', slot: 0 },
      };
      expect(issuesOf(intoShared, [[typed(1)], [typed(6)]])).toEqual([]);
    });

    it.each<[string, Instruction, DictionaryItem[][], string]>([
      [
        'a struct whose slot names a type of other fields',
        sharedStruct,
        [[typed(0)], [typed(3)]],
        "its 2 fields aren't T's 1.",
      ],
      [
        'a struct whose slot names a type held unlike its register',
        sharedStruct,
        [[typed(4)]],
        'it builds Flag in register 0, held unlike its type.',
      ],
      [
        'a cell whose slot names a type held unlike its register',
        { kind: 'newCell', dst: 0, value: 3, type: { kind: 'slot', slot: 0 } },
        [[typed(4)]],
        'it builds Flag in register 0, held unlike its type.',
      ],
      [
        'a variant whose slot is past its enum',
        { kind: 'variant', dst: 1, variant: { kind: 'slot', slot: 0 }, fields: [] },
        [[{ kind: 'variant', variant: 5 }]],
        "variant 5 is outside the E's 2.",
      ],
      [
        'a switch whose order lands outside its targets',
        { kind: 'switch', value: 1, targets: [0, 0], order: { kind: 'slot', slot: 0 } },
        [[{ kind: 'targets', targets: [1, 2] }]],
        'its order [1,2] lands outside its 2 targets.',
      ],
    ])('refuses %s', (_, instruction, dictionaries, issue) => {
      expect(issuesOf(instruction, dictionaries)).toEqual([`here: ${issue}`]);
    });
  });

  it('refuses a Definition whose code steps outside a part, naming where', () => {
    const entry = codeEntry(registers, [{ kind: 'structField', dst: 3, src: 0, field: 2 }]);
    expect(validationIssues({ ...programOf([entry]), types })).toContain(
      "function 0 (main.f) at 0 (structField): field 2 is outside the S's 2.",
    );
  });
});

describe("validation of an element's place", () => {
  const string = { kind: 'primitive', name: 'String' } as const;
  const collections: TypeDefinition[] = [
    { kind: 'extern', name: 'Array<Int>', ...common, arguments: [int], role: 'array' },
    { kind: 'extern', name: 'Map<String, Int>', ...common, arguments: [string, int], role: 'map' },
    {
      kind: 'extern',
      name: '_Cell<Array<Int>>',
      ...common,
      arguments: [{ kind: 'named', type: 0 }],
      role: 'cell',
    },
  ];
  /** Registers: 0 an `Array<Int>`, 1 a `Map<String, Int>`, 2 an `Int`, 3 a `String`, 4 a cell of the array. */
  const held = [
    { type: { kind: 'named', type: 0 }, borrowed: false },
    { type: { kind: 'named', type: 1 }, borrowed: false },
    { type: int, borrowed: false },
    { type: string, borrowed: false },
    { type: { kind: 'named', type: 2 }, borrowed: false },
  ] as const satisfies Parameters<typeof codeEntry>[0];
  const issuesAt = (instruction: Instruction) =>
    partIssues(
      { entry: codeEntry(held, [instruction]), types: collections, dictionaries: [] },
      () => 'here',
    );
  const element = (key: number) => ({ kind: 'element', key }) as const;

  it.each<[string, Instruction]>([
    [
      "an array's element by an Int",
      {
        kind: 'load',
        dst: 2,
        place: { root: { kind: 'register', register: 0 }, path: [element(2)] },
      },
    ],
    [
      "a map's element by its key",
      {
        kind: 'store',
        value: 2,
        place: { root: { kind: 'register', register: 1 }, path: [element(3)] },
      },
    ],
    [
      "a lend of a cell's element",
      { kind: 'lend', into: 2, place: { root: { kind: 'cell', register: 4 }, path: [element(2)] } },
    ],
  ])('passes %s', (_, instruction) => {
    expect(issuesAt(instruction)).toEqual([]);
  });

  it.each<[string, Instruction, string]>([
    [
      'a reference into an element',
      {
        kind: 'reference',
        dst: 2,
        place: { root: { kind: 'cell', register: 4 }, path: [element(2)] },
      },
      'it refers into an element, which only a lend may.',
    ],
    [
      'an element of an Int',
      {
        kind: 'load',
        dst: 2,
        place: { root: { kind: 'register', register: 2 }, path: [element(2)] },
      },
      'it steps into an element of no array or map.',
    ],
    [
      'a lend rooted at a register',
      {
        kind: 'lend',
        into: 2,
        place: { root: { kind: 'register', register: 0 }, path: [element(2)] },
      },
      'it lends a place rooted at a register, which no reference refers into.',
    ],
    [
      'a lend of no element',
      { kind: 'lend', into: 2, place: { root: { kind: 'cell', register: 4 }, path: [] } },
      'it lends a place that steps into no element.',
    ],
  ])('refuses %s', (_, instruction, issue) => {
    expect(issuesAt(instruction)).toEqual([`here: ${issue}`]);
  });
});
