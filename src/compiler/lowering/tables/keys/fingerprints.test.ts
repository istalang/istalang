/**
 * What moves an instance's fingerprint (docs/work/stable-persistence/design.md §2): an edit to its
 * code, to a type it reaches or to the signature of a function it calls, and nothing else. Code
 * lowering built is fingerprinted as lowered, and instances sharing an entry each keep their own.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { validationIssues } from '../../../../definition/validation/index.ts';
import { formatTextWithin } from '../../../../formatter/format.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { optimize } from '../../../optimizer/index.ts';
import { persistedFingerprints } from '../instances/entry-keys.test-kit.ts';

const source = `
from '/std/runtime' import * as runtime

type Reason = String | Int

struct Address { street: String, zip: Int }
struct Customer { name: String, address: Address }
struct Order { id: String, total: Int = 0 }
struct Tag { label: String, why: Reason = 1 }
enum State:
  Open(tag: Tag)
  Closed

extern live async fn fetched(id: String, customer: Customer) -> Order

trait Priced { fn price(self: Self, times: Int) -> Int }
fn price(self: Order, times: Int) -> Int: self.total * times

fn unread(n: Int) -> Int: 1
fn half(n: Int) -> Int: n - 2
fn opened(state: State) -> Bool: state == State.Closed

ista async fn kept<T>(value: T) -> T:
  await runtime.commit()
  value

ista async fn handled(id: String, customer: Customer) -> Int:
  const order = await runtime.delegate fetched(id, customer)
  const doubled = [order.total].map(fn(n: Int) -> Int: n * 2)
  await runtime.commit()
  half(order.total) + doubled.length()

ista async fn quoted<T: Priced>(item: T) -> Int:
  await runtime.commit()
  item.price(2)

ista async fn summed(address: Address) -> Int:
  const same = await kept(address)
  const reason = await kept(Tag{label: "t"})
  same.zip + reason.label.length()

live async fn main() -> Int:
  const customer = Customer{name: "n", address: Address{street: "s", zip: 1}}
  await runtime.run(runtime.id()) handled("a", customer)
  await runtime.run(runtime.id()) summed(customer.address)
  await runtime.run(runtime.id()) quoted(Order{id: "a"})
  unread(1) + if opened(State.Open(Tag{label: "t"})): 1 else: 0
`;

const modulePrefix = /^.*?\/main\./u;

const compiled = (text: string) => compiledEncoded(text).definition;

const before = compiled(source);
const plain = persistedFingerprints(before);

/** The names of the entries of `source` whose instances' fingerprints `edited` moves. */
function movedBy(edited: string): ReadonlySet<string> {
  const after = persistedFingerprints(compiled(edited));
  const { functions, functionKeys, dictionaries, dictionaryKeys } = before;
  const names = new Map([
    ...functions.map((entry, at) => [functionKeys[at], entry.name] as const),
    ...dictionaries.map(
      (each, at) => [dictionaryKeys[at], functions[each.function]?.name ?? ''] as const,
    ),
  ]);
  return new Set(
    [...plain].flatMap(([key, fingerprint]) => {
      const now = after.get(key);
      const name = names.get(key) ?? '';
      return now === undefined || now === fingerprint ? [] : [name.replace(modulePrefix, '')];
    }),
  );
}

/** `source` with `from`, which it holds once, replaced by `to`. */
function replacing(from: string, to: string): string {
  if (source.split(from).length !== 2) {
    throw new Error(`The source doesn't hold ${from} once.`);
  }
  return source.replace(from, () => to);
}

describe('an instance’s fingerprint', () => {
  it('is one per instance, optimized or not', () => {
    expect(validationIssues(before)).toEqual([]);
    const optimized = persistedFingerprints(optimize(before));
    expect(optimized.size).toBeGreaterThan(0);
    for (const [key, fingerprint] of optimized) {
      expect(fingerprint).toBe(plain.get(key));
    }
  });

  it('holds however the module is formatted', { timeout: longTestTimeout }, () => {
    fc.assert(
      fc.property(fc.integer({ min: 20, max: 140 }), (width) => {
        expect(persistedFingerprints(compiled(formatTextWithin(source, width) ?? ''))).toEqual(
          plain,
        );
      }),
      { numRuns: 4 },
    );
  });

  it('holds with comments inside bodies and types, and code written elsewhere', () => {
    const commented = source
      .replaceAll(/^(?<indent> +)(?<head>const|await) /gmu, '$<indent># why\n\n$<indent>$<head> ')
      .replace('\n  Closed', '\n  # none left\n  Closed');
    expect(movedBy(commented)).toEqual(new Set());
    const beside = source.replace(
      '\nstruct Order',
      '\nstruct Extra { n: Int }\nfn extra(n: Int) -> Extra: Extra{n: n}\nstruct Order',
    );
    expect(movedBy(beside)).toEqual(new Set());
  });

  it('moves with its own body, a lambda’s inside it, and no caller’s', () => {
    expect(movedBy(replacing('n - 2', 'n - 3'))).toEqual(new Set(['half']));
    const lambda = movedBy(replacing('n * 2)', 'n * 3)'));
    expect(lambda).toContain('handled');
    expect(lambda).not.toContain('main');
  });

  it('moves with the signature of a function it calls', () => {
    const moved = movedBy(
      replacing('fn half(n: Int) -> Int', 'fn half(n: Int, by: Int = 2) -> Int'),
    );
    expect(moved).toContain('handled');
    expect(moved).not.toContain('summed');
    const required = movedBy(
      source
        .replace('fn price(self: Self, times: Int)', 'fn price(self: Self, count: Int)')
        .replace('fn price(self: Order, times: Int)', 'fn price(self: Order, count: Int)')
        .replace('self.total * times', 'self.total * count'),
    );
    expect([...required].some((name) => name.startsWith('quoted'))).toBe(true);
  });

  it('moves with a type it reaches, through fields, variants and an alias', () => {
    const throughFields = movedBy(replacing('zip: Int }', 'zip: Int, city: String = "" }'));
    expect(throughFields).toContain('handled');
    expect(throughFields).toContain('summed');
    expect(throughFields).not.toContain('half');
    const throughVariants = movedBy(
      replacing('why: Reason = 1 }', 'why: Reason = 1, hue: Int = 0 }'),
    );
    expect(throughVariants).toContain('opened');
    expect(throughVariants).not.toContain('handled');
    const throughAlias = movedBy(replacing('String | Int', 'String | Int | Bool'));
    expect(throughAlias).toContain('opened');
    expect(throughAlias).not.toContain('handled');
  });

  it('is each instance’s own where instances share an entry', () => {
    const shared = before.functions.findIndex(
      (entry, at) =>
        entry.name.includes('kept<') && before.dictionaries.some((each) => each.function === at),
    );
    const own = before.dictionaries.filter((each) => each.function === shared);
    expect(new Set(own.map(({ fingerprint }) => fingerprint)).size).toBe(2);
    const after = persistedFingerprints(
      compiled(replacing('why: Reason = 1 }', 'why: Reason = 1, hue: Int = 0 }')),
    );
    const kept = before.dictionaries.flatMap((each, at) =>
      each.function === shared ? [after.get(before.dictionaryKeys[at] ?? 0n)] : [],
    );
    expect(own.filter(({ fingerprint }) => kept.includes(fingerprint))).toHaveLength(1);
  });

  it('moves, for code lowering built, with a type it reaches, never with an unrelated conversion', () => {
    const wrapper = (moved: ReadonlySet<string>) => moved.has('fetched');
    expect(wrapper(movedBy(replacing('zip: Int }', 'zip: Int, city: String = "" }')))).toBe(true);
    const conversion = replacing(
      '\nfn unread',
      '\ntrait Any\nfn any(x: any Priced) -> Int: 1\nfn unread',
    );
    expect(movedBy(conversion.replace('unread(1)', 'any(Order{id: "b"}) + unread(1)'))).toEqual(
      new Set(['main']),
    );
  });
});
