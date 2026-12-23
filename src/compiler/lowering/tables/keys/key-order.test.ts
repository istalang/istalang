/**
 * A Definition numbered by its keys (docs/arch/definition.md, "Names"): each table, functions,
 * types and dictionaries alike, lands in the order of its keys' spellings, and carries the keys'
 * numbers beside it. Two keys of one kind with one number refuse the program, whichever kind.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { codeEntry, programOf } from '../../../../definition/definition.test-kit.ts';
import { keyNumberOf } from '../../../../definition/keys/key-numbers.ts';
import type { CodeFunction } from '../../../../definition/tables/functions.ts';
import type { UnnumberedDefinition } from '../../../../definition/tables/index.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { orderedByKeys } from './key-order.ts';

/** A function or a type named `name`, so where it lands shows by its name. */
const named = (name: string): CodeFunction => ({
  ...codeEntry([], [{ kind: 'unreachable' }]),
  name,
});
const typeNamed = (name: string): UnnumberedDefinition['types'][number] => ({
  kind: 'struct',
  name,
  arguments: [],
  disposable: false,
  heap: false,
  fields: [],
});

/** The program whose functions, types and dictionaries are each named `names`. */
function programNamed(names: readonly string[]): UnnumberedDefinition {
  const { modules, constants, starts, purpose } = programOf([]);
  return {
    modules,
    constants,
    starts,
    purpose,
    functions: names.map(named),
    types: names.map(typeNamed),
    dictionaries: names.map((_, function_) => ({ function: function_, items: [] })),
  };
}

const distinctNames = fc.uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), {
  minLength: 1,
  maxLength: 8,
});

describe('numbering by key', () => {
  it('puts each table in its keys’ spelled order, each entry beside its key', () => {
    fc.assert(
      fc.property(distinctNames, (names) => {
        const spelled = { functions: names, types: names, dictionaries: names };
        const numbered = orderedByKeys(programNamed(names), spelled);
        const ranked = names.toSorted(compareOrdered);
        const keys = ranked.map(keyNumberOf);
        expect(numbered.functionKeys).toEqual(keys);
        expect(numbered.typeKeys).toEqual(keys);
        expect(numbered.dictionaryKeys).toEqual(keys);
        expect(numbered.functions.map(({ name }) => name)).toEqual(ranked);
        expect(numbered.types.map(({ name }) => name)).toEqual(ranked);
        // A dictionary refers to its function by the number that function landed on.
        expect(
          numbered.dictionaries.map(({ function: at }) => numbered.functions[at]?.name),
        ).toEqual(ranked);
      }),
    );
  });

  it.each([['Functions'], ['Types'], ['Dictionaries']] as const)(
    'refuses two %s of one key’s number',
    (kind) => {
      const names = ['same', 'same'];
      const unspelled = { functions: ['a', 'b'], types: ['a', 'b'], dictionaries: ['a', 'b'] };
      const spelled = { ...unspelled, [kind.toLowerCase()]: names };
      expect(() => orderedByKeys(programNamed(['a', 'b']), spelled)).toThrow(
        new RegExp(`${kind} same and same have one key's number`, 'u'),
      );
    },
  );
});
