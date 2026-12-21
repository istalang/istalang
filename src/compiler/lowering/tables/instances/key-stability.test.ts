/**
 * What a program persists by number keeps its key across edits that change none of it
 * (docs/work/stable-persistence/design.md §1): code inserted above, a comment, other layout. The
 * program holds every kind of entry a key names: a generic function with shared and unfolded
 * instances, a trait's dictionaries, a variant's constructor, a static, a field loop, an annotation
 * and a local function.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import type { Definition } from '../../../../definition/tables/index.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { persistedKeys } from './entry-keys.test-kit.ts';

const items = [
  'struct Box { n: Int }',
  'struct P { a: Int, b: Int }',
  'struct Note { text: String }',
  'trait Shown { fn show(self: Self) -> String }',
  'fn show(self: Box) -> String: "box"',
  'fn show(self: P) -> String: "p"',
  'enum Shape:\n  Rect(width: Int, height: Int)\n  Dot',
  'fn shown<T: Shown>(x: T) -> String: x.show()',
  'fn pick<T>(first: T, second: T) -> T: first',
  'fn sums(p: P) -> Array<Int>: [for k, v in ...p: v]',
  '@Note{"x"}\nfn noted() -> Int: 1',
  'fn locals() -> Int:\n  fn helper(n: Int) -> Int: n + 1\n  const same = fn(n: Int) -> Int: n\n  const other = fn(n: Int) -> Int: -n\n  helper(1) + same(2) + other(3)',
  [
    'live async fn main() -> Int:',
    '  const shape: Shape = Shape.Rect(1, 2)',
    '  const w = match shape:',
    '    case Rect(width, ...): width',
    '    case _: 0',
    '  const text = shown(Box{n: 1}) + shown(P{a: 1, b: 2}) + pick("a", "b")',
    '  text.length() + pick(1, 2) + sums(P{a: 1, b: 2}).length() + noted() + locals() + w',
  ].join('\n'),
] as const;

/** What gets inserted above an item: a comment, a function, a type, an overload of a generic. */
const insertions = [
  '# a note above',
  'fn extra() -> Int: 7',
  'struct Extra { s: String }',
  'fn pick(first: Bool, second: Bool) -> Bool: first',
  'enum Mood { Calm, Upset(why: String) }',
] as const;

/** `items` with each of `inserted` above the item it names. */
function programWith(inserted: readonly { readonly at: number; readonly code: string }[]): string {
  return items
    .map((item, at) =>
      [...inserted.filter((each) => each.at === at).map(({ code }) => `${code}\n`), item].join(''),
    )
    .join('\n\n');
}

/** The keys a program persists, entries' and types'. */
function keysOf(definition: Definition) {
  return { entries: persistedKeys(definition), types: new Set(definition.typeKeys) };
}

describe('persisted keys across edits that change none of them', () => {
  const before = keysOf(compiledEncoded(programWith([])).definition);

  it('hold, entries and types, when code is inserted above an item', {
    timeout: longTestTimeout,
  }, () => {
    const insertion = fc.record({
      at: fc.nat({ max: items.length - 1 }),
      code: fc.constantFrom(...insertions),
    });
    fc.assert(
      fc.property(
        fc.uniqueArray(insertion, { minLength: 1, maxLength: 3, selector: ({ code }) => code }),
        (inserted) => {
          const after = keysOf(compiledEncoded(programWith(inserted)).definition);
          for (const table of ['entries', 'types'] as const) {
            expect([...after[table]], table).toEqual(expect.arrayContaining([...before[table]]));
          }
        },
      ),
      { numRuns: 12 },
    );
  });

  it('are equal when only comments and layout change, tied lambdas included', {
    timeout: longTestTimeout,
  }, () => {
    const tied = (inside: string) =>
      [
        'live async fn main() -> Int:',
        '  const first = fn(n: Int) -> Int: n',
        `  const second = fn(n: Int) -> Int: -${inside}n`,
        '  const third = fn(n: Int) -> Int: -n',
        '  first(1) + second(2) + third(3)',
      ].join('\n');
    const plain = keysOf(compiledEncoded(tied('')).definition);
    const spread = keysOf(compiledEncoded(tied('  ')).definition);
    expect(spread).toEqual(plain);
  });

  it('are equal when the program is only reformatted', { timeout: longTestTimeout }, () => {
    const reformatted = items
      .map((item) => `# above\n${item.replaceAll('\n  ', '\n\n    ')}`)
      .join('\n\n\n');
    expect(keysOf(compiledEncoded(reformatted).definition)).toEqual(before);
  });
});
