/**
 * Validation (index.ts) refuses a Definition whose purpose names code its caller may not call
 * (foundation/language/call-rule.ts): a test's suites are what ista code calls. A host starts a
 * start by key, so a key names one start, `main`'s included. A slot read by pass reads a field
 * loop's item of the kind it expects, every pass of one counter's loop alike in count.
 */

import { describe, expect, it } from 'vitest';
import {
  definitionOf,
  programRunning,
  testDefinitionOf,
} from '../../../test/main-runs.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';
import {
  codeEntry,
  externEntry,
  keyedByPlace,
  programOf,
  withModeChanged,
} from '../definition.test-kit.ts';
import { encodeDefinition, readDefinition } from '../definition.ts';
import type { DictionaryItem } from '../tables/dictionaries.ts';
import type { Definition } from '../tables/index.ts';
import { validationIssues } from './index.ts';

/** What a `passes` item holds for one pass. */
type PassRead = Extract<DictionaryItem, { readonly kind: 'passes' }>['items'][number];

describe('the call rule over the purpose', () => {
  it("refuses a test's suite that ista code may not call", () => {
    const definition = testDefinitionOf(
      [
        "from '/std/testing' import Suite, Test, test",
        'fn passes() -> Unit: ()',
        '@Suite{"s"}',
        'fn suite() -> Array<Test>: [test("t", passes)]',
      ].join('\n'),
    );
    const encoded = encodeDefinition(definition);
    expect(() => readDefinition(encoded.bytes)).not.toThrow();
    const changed = withModeChanged(encoded, {
      name: '/pkg/main.test.suite',
      from: 'simple',
      to: 'live',
    });
    expect(() => readDefinition(changed.bytes)).toThrow(
      'suite s: ista code may not call /pkg/main.test.suite.',
    );
  });
});

describe('the starts', () => {
  const program = programOf([codeEntry([], [{ kind: 'unreachable' }])]);
  const start = (key: string) => ({
    key,
    function: 0,
    encode: { kind: 'entry', function: 0 } as const,
    target: { kind: 'entry', function: 0 } as const,
    runs: 'run' as const,
  });

  it('refuses two starts of one key', () => {
    const issues = validationIssues({ ...program, starts: [start('f()'), start('f()')] });
    expect(issues).toContain('start f(): another start has its key.');
  });

  it('refuses a start running no code entry', () => {
    const extern = { ...start('e()'), function: 1 };
    const functions = [...program.functions, externEntry];
    const issues = validationIssues({ ...program, functions, starts: [extern] });
    expect(issues).toContain('start e(): it runs no code entry.');
  });

  it('refuses a start targeting no code entry', () => {
    const extern = { ...start('e()'), target: { kind: 'entry', function: 1 } as const };
    const functions = [...program.functions, externEntry];
    const issues = validationIssues({ ...program, functions, starts: [extern] });
    expect(issues).toContain('start e(): its target is no code entry.');
  });

  /** `program` with a shared extern reading its result from slot 0, and one dictionary of it. */
  const sharingExtern = (items: DictionaryItem[]) =>
    validationIssues({
      ...program,
      functions: [...program.functions, { ...externEntry, result: { kind: 'slot', slot: 0 } }],
      functionKeys: [...program.functionKeys, BigInt(program.functions.length)],
      dictionaries: [...program.dictionaries, { function: program.functions.length, items }],
      dictionaryKeys: [...program.dictionaryKeys, BigInt(program.dictionaries.length)],
    });

  it("passes a shared extern's dictionary holding the type its signature reads", () => {
    const unit = { kind: 'primitive', name: 'Unit' } as const;
    expect(sharingExtern([{ kind: 'signatureType', type: unit }])).toEqual([]);
  });

  it("refuses a shared extern's dictionary lacking the type its signature reads", () => {
    const lacking = 'main.e reads slot 0 as a type, which it lacks';
    expect(sharingExtern([]).some((issue) => issue.includes(lacking))).toBe(true);
    const field = sharingExtern([{ kind: 'field', field: 0 }]);
    expect(field.some((issue) => issue.includes(lacking))).toBe(true);
  });

  it('refuses a main naming no start', () => {
    const issues = validationIssues({
      ...program,
      starts: [start('f()')],
      purpose: { kind: 'program', main: 'main()' },
    });
    expect(issues).toContain('main: no start has key main().');
  });

  it('passes a main naming a start', () => {
    const issues = validationIssues({
      ...program,
      starts: [start('main()')],
      purpose: { kind: 'program', main: 'main()' },
    });
    expect(issues).toEqual([]);
  });
});

describe('a code entry', () => {
  it('refuses an entry with no instruction to run', () => {
    expect(validationIssues(programOf([codeEntry([], [])]))).toContainEqual(
      expect.stringContaining('it has no instruction to run.'),
    );
  });

  it('refuses spans of other instructions than its own', () => {
    const entry = codeEntry([], [{ kind: 'unreachable' }]);
    const issues = validationIssues(programOf([{ ...entry, spans: [] }]));
    expect(issues).toContain('function 0 (main.f): 0 spans for 1 instructions.');
  });
});

describe('a slot read by pass', () => {
  /** A program whose `total` runs its field loop at run time, folded over two field counts. */
  const looping = definitionOf(
    programRunning(
      'Int',
      'total(struct{x: 1, y: 2}) + total(struct{x: 1, y: 2, z: 3})',
      lines(
        'fn total<S: {[_]: Int}>(self: S) -> Int:',
        '  let n = 0',
        '  for _, v in ...self: n = n + v',
        '  n',
      ),
    ),
  );
  /** `looping` with each `passes` item of each of its dictionaries changed. */
  const changedPasses = (
    change: (items: readonly PassRead[]) => readonly PassRead[],
  ): Definition => ({
    ...looping,
    dictionaries: looping.dictionaries.map((dictionary) => ({
      ...dictionary,
      items: dictionary.items.map((item) =>
        item.kind === 'passes' ? { ...item, items: [...change(item.items)] } : item,
      ),
    })),
  });

  it('passes the items a loop run at run time reads', () => {
    expect(validationIssues(looping)).toEqual([]);
  });

  it('refuses a passes item of another kind than the read expects', () => {
    const issues = validationIssues(
      changedPasses((items) => items.map((): PassRead => ({ kind: 'variant', variant: 0 }))),
    );
    expect(issues.some((issue) => issue.includes("per pass, which it doesn't hold"))).toBe(true);
  });

  it("refuses passes items of one counter's loop unequal in count", () => {
    const issues = validationIssues(
      changedPasses((items) => (items[0]?.kind === 'field' ? [...items, items[0]] : items)),
    );
    expect(issues.some((issue) => issue.includes('its counter for'))).toBe(true);
  });
});

describe('keys', () => {
  const twoTypes = keyedByPlace({
    ...programOf([codeEntry([], [{ kind: 'unreachable' }])]),
    types: ['A', 'B'].map((name) => ({
      kind: 'struct' as const,
      name,
      arguments: [],
      disposable: false,
      heap: false,
      fields: [],
    })),
  });

  it('passes each table keyed apart, a key per entry', () => {
    expect(validationIssues(twoTypes)).toEqual([]);
  });

  it.each<[string, Partial<Definition>, string]>([
    ['types keyed alike', { typeKeys: [1n, 1n] }, 'two types are keyed 1'],
    ['a type with no key', { typeKeys: [0n] }, '1 keys for 2 type entries'],
    ['a dictionary with no key', { dictionaryKeys: [0n] }, '1 keys for 0 dictionary entries'],
    ['functions keyed alike', { functionKeys: [0n, 0n] }, '2 keys for 1 function entries'],
  ])('refuses %s', (_, keys, issue) => {
    expect(validationIssues({ ...twoTypes, ...keys }).join('\n')).toContain(issue);
  });
});
