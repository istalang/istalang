/**
 * What moves an ista instance's fingerprint (docs/work/stable-persistence/design.md §2): an edit to
 * its code, to a type it reaches or to the signature of a function it calls, and nothing else; and
 * that while it holds, a frame keeps what it kept. Code lowering built is fingerprinted as lowered,
 * and instances sharing an entry each have their own.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import type { Definition } from '../../../../definition/tables/index.ts';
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

ista async fn opened(state: State) -> Bool:
  await runtime.commit()
  state == State.Closed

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
  const state = State.Open(Tag{label: "t"})
  await runtime.run(runtime.id()) opened(state)
  unread(1)
`;

const compiled = (text: string) => compiledEncoded(text).definition;

const before = compiled(source);
const plain = persistedFingerprints(before);

/** Each ista instance's name, its module's left out, by its key. */
function namesOf({ functions, functionKeys, dictionaries, dictionaryKeys }: Definition) {
  const named = (entry: number) => functions[entry]?.name.replace(modulePrefix, '') ?? '';
  return new Map([
    ...functionKeys.map((key, at) => [key, named(at)] as const),
    ...dictionaryKeys.map((key, at) => [key, named(dictionaries[at]?.function ?? -1)] as const),
  ]);
}

const modulePrefix = /^.*?\/main\./u;
const quotedInstance = /^quoted</u;

/** The names of `source`'s instances whose fingerprints `edited` moves. */
function movedBy(edited: string): ReadonlySet<string> {
  const after = persistedFingerprints(compiled(edited));
  const names = namesOf(before);
  return new Set(
    [...plain].flatMap(([key, fingerprint]) => {
      const now = after.get(key);
      return now === undefined || now === fingerprint ? [] : [names.get(key) ?? ''];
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

/** Two ways each of what surrounds `job` and `counted`'s lambda, both mentioning the same things. */
const surroundings = [false, true].flatMap((results) =>
  [false, true].flatMap((aliases) => [false, true].map((copied) => ({ results, aliases, copied }))),
);

function surrounded({ results, aliases, copied }: (typeof surroundings)[number]): string {
  const [first, second] = results ? ['"s"', '1'] : ['1', '"s"'];
  const [one, two] = aliases ? ['String', 'Int'] : ['Int', 'String'];
  const built = aliases ? 'Pair{a: "p", b: 2}' : 'Pair{a: 2, b: "p"}';
  return `
from '/std/runtime' import * as runtime
type One = ${one}
type Two = ${two}
struct Pair { a: One, b: Two }
fn first(): ${first}
fn second(): ${second}
const third = ${first}
const fourth = ${second}
fn counts() -> Int: 1
ista async fn job(pair: Pair) -> Int:
  const x = first()
  const y = second()
  const a = pair.a
  await runtime.commit()
  \`\${x} \${y} \${a}\`.length()
ista async fn holding(pair: Pair) -> Pair:
  await runtime.commit()
  pair
ista async fn read() -> Int:
  const x = third
  const y = fourth
  await runtime.commit()
  \`\${x} \${y}\`.length()
ista async fn counted() -> Int:
  ${copied ? 'const n = counts()' : 'let n = counts()\n  n = counts()'}
  let m = 1
  m = 2
  const later = ista async fn() -> Int: { await runtime.commit(); n + m }
  await later()
live async fn main() -> Int:
  await runtime.run(runtime.id()) counted()
  await runtime.run(runtime.id()) read()
  const pair = ${built}
  await runtime.run(runtime.id()) holding(pair)
  await runtime.run(runtime.id()) job(pair)
`;
}

/** What each ista entry's parks keep, by the entry's key: each keep, and its type spelled by keys. */
function keptTypes({ functions, functionKeys, typeKeys }: Definition) {
  const byKey = (_: string, part: unknown) =>
    typeof part === 'object' && part !== null && 'type' in part && typeof part.type === 'number'
      ? { ...part, type: String(typeKeys[part.type]) }
      : part;
  return new Map(
    functions.flatMap((entry, at) => {
      const key = functionKeys[at];
      if (entry.kind !== 'code' || entry.mode !== 'ista' || key === undefined) {
        return [];
      }
      const kept = entry.instructions.flatMap((each) =>
        each.kind === 'park'
          ? each.keeps.map(({ register, key: keep }) =>
              [each.site, keep, JSON.stringify(entry.registers[register], byKey)].join(' '),
            )
          : [],
      );
      return [[key, kept.toSorted()] as const];
    }),
  );
}

describe('an ista instance’s fingerprint', () => {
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
        const formatted = compiled(formatTextWithin(source, width) ?? '');
        expect(persistedFingerprints(formatted)).toEqual(plain);
      }),
      { numRuns: 4 },
    );
  });

  it('holds with comments inside bodies and types, and code written elsewhere', () => {
    const commented = source
      .replaceAll(/^(?<indent> +)(?<head>const|await) /gmu, '$<indent># why\n\n$<indent>$<head> ')
      .replace('\n  Closed', '\n  # none left\n  Closed');
    expect(persistedFingerprints(compiled(commented))).toEqual(plain);
    const beside = replacing(
      '\nstruct Order',
      '\nstruct Extra { n: Int }\nfn extra(n: Int) -> Extra: Extra{n: n}\nstruct Order',
    );
    expect(persistedFingerprints(compiled(beside))).toEqual(plain);
  });

  it('moves with its own body, a lambda’s inside it, and no callee’s', () => {
    const own = [...movedBy(replacing('item.price(2)', 'item.price(3)'))];
    expect(own).toHaveLength(1);
    expect(own[0]).toMatch(quotedInstance);
    expect(movedBy(replacing('n * 2)', 'n * 3)'))).toEqual(new Set(['handled']));
    expect(movedBy(replacing('n - 2', 'n - 3'))).toEqual(new Set());
  });

  it('moves with the signature of a function it calls, a trait’s included', () => {
    const moved = movedBy(
      replacing('fn half(n: Int) -> Int', 'fn half(n: Int, by: Int = 2) -> Int'),
    );
    expect(moved).toEqual(new Set(['handled']));
    const required = movedBy(
      source
        .replace('fn price(self: Self, times: Int)', 'fn price(self: Self, count: Int)')
        .replace('fn price(self: Order, times: Int)', 'fn price(self: Order, count: Int)')
        .replace('self.total * times', 'self.total * count'),
    );
    expect(required.size).toBe(1);
    expect([...required][0]).toMatch(quotedInstance);
  });

  it('moves with a type it reaches, through fields, variants and an alias', () => {
    const throughFields = movedBy(replacing('zip: Int }', 'zip: Int, city: String = "" }'));
    expect(throughFields).toContain('handled');
    expect(throughFields).toContain('summed');
    expect(throughFields).not.toContain('opened');
    const throughVariants = movedBy(
      replacing('why: Reason = 1 }', 'why: Reason = 1, hue: Int = 0 }'),
    );
    expect(throughVariants).toContain('opened');
    expect(throughVariants).not.toContain('handled');
    const throughAlias = movedBy(replacing('String | Int', 'String | Int | Bool'));
    expect(throughAlias).toContain('opened');
    expect(throughAlias).not.toContain('handled');
  });

  it('moves with a type it only holds, whose fields swap their types', () => {
    const [one, other] = [false, true].map((aliases) => {
      const definition = compiled(surrounded({ results: false, aliases, copied: false }));
      const names = namesOf(definition);
      return [...persistedFingerprints(definition)].find(([key]) => names.get(key) === 'holding');
    });
    expect(other?.[0]).toBe(one?.[0]);
    expect(other?.[1]).not.toBe(one?.[1]);
  });

  it('is each instance’s own where instances share an entry', () => {
    const shared = before.functions.findIndex(
      (entry, at) =>
        entry.name.includes('kept<') && before.dictionaries.some((each) => each.function === at),
    );
    const keys = before.dictionaryKeys.filter(
      (_, at) => before.dictionaries[at]?.function === shared,
    );
    const own = keys.map((key) => plain.get(key));
    expect(new Set(own).size).toBe(2);
    const after = persistedFingerprints(
      compiled(replacing('why: Reason = 1 }', 'why: Reason = 1, hue: Int = 0 }')),
    );
    expect(keys.filter((key) => after.get(key) === plain.get(key))).toHaveLength(1);
  });

  it('moves, for code lowering built, with a type it reaches, never with an unrelated conversion', () => {
    const wrapped = replacing(
      'const order = await runtime.delegate fetched(id, customer)',
      'const make: ista fn(String) -> Future<Order, Ista> = fn(at: String) -> Order: Order{id: at}\n  const order = await make(id)',
    );
    const built = (text: string) => {
      const definition = compiled(text);
      const names = namesOf(definition);
      return new Map(
        [...persistedFingerprints(definition)].filter(([key]) => names.get(key)?.includes('->')),
      );
    };
    const plainly = built(wrapped);
    expect(plainly.size).toBeGreaterThan(0);
    const converting = wrapped
      .replace('fn unread(n: Int) -> Int: 1', 'fn unread(x: any Priced) -> Int: 1')
      .replace('unread(1)', 'unread(Order{id: "b"})');
    expect(built(converting)).toEqual(plainly);
    expect(built(wrapped.replace('total: Int = 0 }', 'total: Int = 0, n: Int = 0 }'))).not.toEqual(
      plainly,
    );
  });

  it('moves, where its parks do, with a dispose declared for a type it holds', () => {
    // §16: `dispose` makes a shared struct disposable, so what holds one is kept to its block's end.
    const leasing = (dispose: string) => `
from '/std/runtime' import * as runtime
shared struct Lease { id: Int }
${dispose}
ista async fn named() -> Int:
  const lease = new Lease{id: 1}
  const n = lease->id
  await runtime.commit()
  n
ista async fn passed<T>(value: T) -> Int:
  if true:
    const held = value
    await runtime.commit()
  await runtime.commit()
  1
live async fn main() -> Int:
  await runtime.run(runtime.id()) named()
  await runtime.run(runtime.id()) passed(new Lease{id: 2})
  1
`;
    const plainly = compiled(leasing(''));
    const disposing = compiled(leasing('fn dispose(self: Lease): ()'));
    const names = namesOf(plainly);
    const now = persistedFingerprints(disposing);
    const kept = keptTypes(plainly);
    const keptNow = keptTypes(disposing);
    const wronglyHeld = [...persistedFingerprints(plainly)].flatMap(([key, fingerprint]) =>
      now.get(key) === fingerprint && `${keptNow.get(key)}` !== `${kept.get(key)}`
        ? [names.get(key)]
        : [],
    );
    expect(wronglyHeld, 'fingerprint held though the parks keep otherwise').toEqual([]);
  });

  it('while it holds, tells that a frame keeps what it kept, of the types it had', {
    timeout: longTestTimeout,
  }, () => {
    const versions = surroundings.map((each) => {
      const definition = compiled(surrounded(each));
      return { fingerprints: persistedFingerprints(definition), kept: keptTypes(definition) };
    });
    const pairs = versions.flatMap((one) =>
      versions.flatMap((other) =>
        [...one.fingerprints].map(([key, fingerprint]) => ({
          before: one.kept.get(key),
          after: other.kept.get(key),
          holds: other.fingerprints.get(key) === fingerprint,
        })),
      ),
    );
    for (const { before: was, after: is } of pairs.filter(({ holds }) => holds)) {
      expect(is).toEqual(was);
    }
    expect(pairs.some(({ before: was, after: is }) => `${was}` !== `${is}`)).toBe(true);
  });
});
