/**
 * What moves an ista instance's fingerprint (docs/work/stable-persistence/design.md §2): an edit to
 * its code, to a type it reaches or to the signature of a function it calls, and nothing else; and
 * that while it holds, a frame keeps what it kept. Code lowering built is fingerprinted as lowered,
 * and instances sharing an entry each have their own.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contextRun, liveMain, runtimeImport } from '../../../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import type { Definition } from '../../../../definition/tables/index.ts';
import { validationIssues } from '../../../../definition/validation/index.ts';
import { formatTextWithin } from '../../../../formatter/format.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { optimize } from '../../../optimizer/index.ts';
import { keptByInstance, persistedFingerprints } from '../instances/entry-keys.test-kit.ts';

const source = `
${runtimeImport}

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
  ${contextRun('handled("a", customer)')}
  ${contextRun('summed(customer.address)')}
  ${contextRun('quoted(Order{id: "a"})')}
  const state = State.Open(Tag{label: "t"})
  ${contextRun('opened(state)')}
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

/** What surrounds `job` and the others with none of their text: each fact decided there, on or off. */
interface Surroundings {
  /** Inferred results and constants swap their types. */
  readonly results: boolean;
  /** The aliases typing a struct's fields swap. */
  readonly aliases: boolean;
  /** The variable a lambda captures is copied, not in a cell. */
  readonly copied: boolean;
  /** A `dispose` takes a shared struct. */
  readonly disposed: boolean;
  /** A function called needs its caller's context. */
  readonly contextual: boolean;
}

const either = [false, true];
const surroundings: readonly Surroundings[] = either.flatMap((results) =>
  either.flatMap((aliases) =>
    either.flatMap((copied) =>
      either.flatMap((disposed) =>
        either.map((contextual) => ({ results, aliases, copied, disposed, contextual })),
      ),
    ),
  ),
);

const plainSurroundings: Surroundings = {
  results: false,
  aliases: false,
  copied: false,
  disposed: false,
  contextual: false,
};

function surrounded({ results, aliases, copied, disposed, contextual }: Surroundings): string {
  const [first, second] = results ? ['"s"', '1'] : ['1', '"s"'];
  const [one, two] = aliases ? ['String', 'Int'] : ['Int', 'String'];
  const built = aliases ? 'Pair{a: "p", b: 2}' : 'Pair{a: 2, b: "p"}';
  return `
${runtimeImport}
type One = ${one}
type Two = ${two}
struct Pair { a: One, b: Two }
fn first(): ${first}
fn second(): ${second}
const third = ${first}
const fourth = ${second}
fn counts() -> Int: 1
fn asked() -> Bool: ${contextual ? '__caller != none' : 'true'}
shared struct Lease { id: Int }
${disposed ? 'fn dispose(self: Lease): ()' : ''}
ista async fn job(pair: Pair) -> Int:
  const x = first()
  const y = second()
  const a = pair.a
  await runtime.commit()
  \`\${x} \${y} \${a}\`.length()
ista async fn asking() -> Bool:
  const asked1 = asked()
  await runtime.commit()
  asked1 == asked()
ista async fn leased() -> Int:
  const lease = new Lease{id: 1}
  const n = lease->id
  await runtime.commit()
  n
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
  ${contextRun('counted()')}
  ${contextRun('read()')}
  ${contextRun('asking()')}
  ${contextRun('leased()')}
  const pair = ${built}
  ${contextRun('holding(pair)')}
  ${contextRun('job(pair)')}
`;
}

/** The instances of `one` whose fingerprints hold in `other` while their parks keep otherwise. */
function wronglyHeld(one: Definition, other: Definition): readonly string[] {
  const names = namesOf(one);
  const now = persistedFingerprints(other);
  const kept = keptByInstance(one);
  const keptNow = keptByInstance(other);
  return [...persistedFingerprints(one)].flatMap(([key, fingerprint]) =>
    now.get(key) === fingerprint && `${keptNow.get(key)}` !== `${kept.get(key)}`
      ? [names.get(key) ?? '']
      : [],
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

  // Known issue (TODO.md, "a fingerprint covers an `implements` clause"): a clause is checked and gives
  // the type nothing (§8.2), so it should refuse no snapshot. Once fixed, this test goes red: make it a
  // plain `it`, and compare fingerprints in test/implements-clauses.sweep.test.ts again.
  it('holds with a union it reaches spelled in another order elsewhere', () => {
    const alone = `
${runtimeImport}

ista async fn late(value: Int | String) -> Int:
  await runtime.commit()
  match value:
    case Int as n: n
    case String: 0

live async fn main() -> Int:
  ${contextRun('late(1)')}
  1
`;
    const early = `ista async fn early(value: String | Int) -> Int:
  await runtime.commit()
  2

live async fn main() -> Int:
  ${contextRun('early(1)')}
`;
    const fingerprintOfLate = (text: string) => {
      const definition = compiled(text);
      const [key] = [...namesOf(definition)].find(([, name]) => name === 'late') ?? [];
      return key === undefined ? undefined : persistedFingerprints(definition).get(key);
    };
    const held = fingerprintOfLate(alone);
    expect(held).toBeDefined();
    expect(fingerprintOfLate(alone.replace('live async fn main() -> Int:\n', early))).toBe(held);
  });

  it.fails('holds with an `implements` clause on a type it reaches', () => {
    const clause = replacing('struct Address {', 'struct Address implements Sendable {');
    expect(movedBy(clause)).toEqual(new Set());
  });

  it('moves with a type it only holds, whose fields swap their types', () => {
    const [one, other] = [false, true].map((aliases) => {
      const definition = compiled(surrounded({ ...plainSurroundings, aliases }));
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
${runtimeImport}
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
  ${contextRun('named()')}
  ${contextRun('passed(new Lease{id: 2})')}
  1
`;
    const disposing = compiled(leasing('fn dispose(self: Lease): ()'));
    expect(wronglyHeld(compiled(leasing('')), disposing)).toEqual([]);
  });

  it('moves with the context a function it calls comes to need', () => {
    const calling = (body: string) =>
      compiled(`
${runtimeImport}
fn asked() -> Bool: ${body}
ista async fn job() -> Bool:
  const before = asked()
  await runtime.commit()
  before == asked()
${liveMain('Bool', { call: 'job()' })}
`);
    const plainly = calling('true');
    const reading = calling('__caller != none');
    expect(wronglyHeld(plainly, reading)).toEqual([]);
    const names = namesOf(plainly);
    const now = persistedFingerprints(reading);
    const job = [...persistedFingerprints(plainly)].filter(([key]) => names.get(key) === 'job');
    expect(job).toHaveLength(1);
    expect(job.filter(([key, fingerprint]) => now.get(key) === fingerprint)).toEqual([]);
  });

  it('while it holds, tells that a frame keeps what it kept, of the types it had', {
    timeout: longTestTimeout,
  }, () => {
    const versions = surroundings.map((each) => compiled(surrounded(each)));
    for (const one of versions) {
      for (const other of versions) {
        expect(wronglyHeld(one, other)).toEqual([]);
      }
    }
    const kept = versions.map((each) => JSON.stringify([...keptByInstance(each).values()]));
    expect(new Set(kept).size).toBeGreaterThan(1);
  });
});
