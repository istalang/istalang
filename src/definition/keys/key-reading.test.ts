/**
 * An extern's key read back and spelled anew: every key a signature gives reads back as itself, and
 * renaming what it names gives the key the renamed signature would, its unordered parts sorted
 * again.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { externKey, type KeyParameter, type KeyType, keyTypeText } from './extern-key.ts';
import { respelledKey } from './key-reading.ts';

const moduleName = fc.constantFrom('/pkg/a', '/pkg/z/order.gen', '/lib/x/y', '/lib/x:/lib/b/deep');
const typeName = fc
  .tuple(moduleName, fc.constantFrom('Order', 'Größe', '_Kept'))
  .map(([module, name]) => `${module}.${name}`);
const fieldName = fc.constantFrom('id', '_at', 'größe');

/** Types as keys spell them, each union's and meet's parts of another kind, as the checker builds them. */
const { type: keyTypes } = fc.letrec<{ type: KeyType; named: KeyType }>((tie) => {
  const types = fc.array(tie('type'), { maxLength: 3 });
  const several = (operator: KeyType['kind']) =>
    fc.array(
      tie('type').filter(({ kind }) => kind !== operator),
      { minLength: 2, maxLength: 3 },
    );
  return {
    named: fc.record({
      kind: fc.constant('named' as const),
      name: typeName,
      arguments: fc.oneof({ maxDepth: 2 }, fc.constant([]), types),
    }),
    type: fc.oneof(
      { maxDepth: 3, withCrossShrink: true },
      fc.constantFrom<KeyType>(
        { kind: 'primitive', name: 'Int' },
        { kind: 'parameter', name: 'T' },
        { kind: 'literal', text: '-1' },
        { kind: 'literal', text: '1.5' },
      ),
      fc.string().map((text): KeyType => ({ kind: 'literal', text: JSON.stringify(text) })),
      tie('named'),
      types.map((elements): KeyType => ({ kind: 'tuple', elements })),
      fc
        .array(fc.record({ name: fieldName, type: tie('type') }), { minLength: 1, maxLength: 3 })
        .map((fields): KeyType => ({ kind: 'anonymous', fields })),
      fc.record({
        kind: fc.constant('function' as const),
        persistence: fc.constantFrom(undefined, 'live' as const, 'ista' as const),
        parameters: types,
        result: tie('type'),
      }),
      fc
        .array(tie('named'), { minLength: 1, maxLength: 2 })
        .map((traits): KeyType => ({ kind: 'any', traits })),
      several('union').map((members): KeyType => ({ kind: 'union', members })),
      several('meet').map((parts): KeyType => ({ kind: 'meet', parts })),
      fc.record({
        kind: fc.constant('difference' as const),
        of: tie('type'),
        minus: tie('type'),
      }),
    ),
  };
});

const signatures = fc.record({
  module: moduleName,
  name: fc.constantFrom('charge', 'Slot.create'),
  parameters: fc.array(
    fc.record<KeyParameter>({
      type: keyTypes,
      passing: fc.constantFrom('value', 'reference', 'rest'),
    }),
    { maxLength: 3 },
  ),
});

/** `type`, every name in it given by `rename`. */
function renamed(type: KeyType, rename: (name: string) => string): KeyType {
  const part = (each: KeyType): KeyType => renamed(each, rename);
  switch (type.kind) {
    case 'named':
      return { ...type, name: rename(type.name), arguments: type.arguments.map(part) };
    case 'tuple':
      return { ...type, elements: type.elements.map(part) };
    case 'anonymous':
      return {
        ...type,
        fields: type.fields.map((field) => ({ ...field, type: part(field.type) })),
      };
    case 'function':
      return { ...type, parameters: type.parameters.map(part), result: part(type.result) };
    case 'any':
      return { ...type, traits: type.traits.map(part) };
    case 'union':
      return { ...type, members: type.members.map(part) };
    case 'meet':
      return { ...type, parts: type.parts.map(part) };
    case 'difference':
      return { ...type, of: part(type.of), minus: part(type.minus) };
    default:
      return type;
  }
}

/** Swaps which of two modules sorts first. */
const moved = (name: string) =>
  name.startsWith('/pkg/a.') ? name.replace('/pkg/a.', '/zoo/z/a.') : name;

describe("an extern's key", () => {
  it('reads back as itself, whatever its signature', () => {
    fc.assert(
      fc.property(signatures, (signature) => {
        const key = externKey(signature);
        expect(respelledKey(key, (name) => name)).toBe(key);
      }),
    );
  });

  it("is spelled anew as its signature's, once its names are", () => {
    fc.assert(
      fc.property(signatures, ({ module, name, parameters }) => {
        const key = externKey({ module, name, parameters });
        const expected = externKey({
          module: module === '/pkg/a' ? '/zoo/z/a' : module,
          name,
          parameters: parameters.map((parameter) => ({
            ...parameter,
            type: renamed(parameter.type, moved),
          })),
        });
        expect(respelledKey(key, moved)).toBe(expected);
      }),
    );
  });

  it('tells a function giving a union from a function beside what the union holds', () => {
    const fn = (result: KeyType): KeyType => ({ kind: 'function', parameters: [], result });
    const [a, b] = ['/pkg/a.A', '/pkg/a.B'].map(
      (name): KeyType => ({ kind: 'named', name, arguments: [] }),
    ) as [KeyType, KeyType];
    const texts = [
      fn({ kind: 'union', members: [a, b] }),
      { kind: 'union', members: [fn(a), b] } as const,
      { kind: 'any', traits: [a, b] } as const,
      { kind: 'meet', parts: [{ kind: 'any', traits: [a] }, b] } as const,
    ].map(keyTypeText);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("is a constant's name alone", () => {
    expect(respelledKey('/pkg/a.limit', moved)).toBe('/zoo/z/a.limit');
  });

  it.each([
    'charge(String)',
    '/pkg/a.charge(String',
    '/pkg/a.charge(String) ',
    '/pkg/a.charge(String,Int)',
    '/pkg/a.charge("open)',
    '/pkg/a.charge(struct { id })',
    '',
  ])('is no key: %s', (text) => {
    expect(respelledKey(text, (name) => name)).toBeUndefined();
  });

  it('has no spelling once one of its names has none', () => {
    const only = (name: string) => (name.startsWith('/pkg/') ? name : undefined);
    expect(respelledKey('/pkg/a.f(/lib/x/y.T)', only)).toBeUndefined();
  });
});
