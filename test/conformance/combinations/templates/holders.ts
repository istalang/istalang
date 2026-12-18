/**
 * Contexts every case goes into (../templates.ts): one per feature a value passes through on its
 * way to its use, each named for that feature, and one per holder of ../holding.ts, read back.
 * Dense programs pass values through them too (../dense.ts), so each construct is spelled here once.
 */

import { capitalized } from '../generated.ts';
import { holderHelpers, holders } from '../holding.ts';
import type { Context } from '../templates.ts';

/** A context per holder, holding the value there and reading it back. */
const heldContexts = Object.entries(holders).map(
  ([name, holder]): Context => ({
    name: `held${capitalized(name)}`,
    declarations: holderHelpers,
    holding: ({ value }) => {
      const { lines, at } = holder(value, 'held');
      return { body: [...lines, at] };
    },
  }),
);

export const contexts: readonly Context[] = [
  ...heldContexts,
  { name: 'direct', holding: ({ value }) => ({ body: [value] }) },
  {
    name: 'genericArgument',
    declarations: ['fn passedOn<V>(v: V) -> V: v'],
    holding: ({ value }) => ({ body: [`passedOn(${value})`] }),
  },
  {
    name: 'genericBody',
    holding: ({ name, type, value }) => ({
      body: [`inGeneric${capitalized(name)}(0)`],
      declarations: [`fn inGeneric${capitalized(name)}<V>(unused: V) -> ${type}: ${value}`],
    }),
  },
  {
    name: 'closure',
    holding: ({ value }) => ({ body: [`const make = fn(): ${value}`, 'make()'] }),
  },
  {
    name: 'trailingLambda',
    declarations: ['fn applied<R>(f: fn() -> R) -> R: f()'],
    holding: ({ value }) => ({ body: [`applied { ${value} }`] }),
  },
  {
    name: 'acrossCommit',
    holding: ({ value }) => ({ body: [`const held = ${value}`, 'await runtime.commit()', 'held'] }),
  },
  {
    name: 'asyncCall',
    holding: ({ name, type, value }) => ({
      body: [`await computed${capitalized(name)}()`],
      declarations: [`ista async fn computed${capitalized(name)}() -> ${type}: ${value}`],
    }),
  },
  {
    name: 'matchArm',
    declarations: holderHelpers,
    holding: ({ value }) => ({
      body: ['match chosen():', `  case 1: ${value}`, '  case _: panic("unreached")'],
    }),
  },
  {
    name: 'fieldDefault',
    holding: ({ name, type, value }) => ({
      body: [`Defaulted${capitalized(name)}{}.value`],
      declarations: [`struct Defaulted${capitalized(name)} { value: ${type} = ${value} }`],
    }),
  },
  {
    name: 'comprehension',
    // Over a one-item array, so a value read from a constant is kept once, never once a turn (§7.2).
    holding: ({ value }) => ({ body: [`[for each in [${value}]: each][0]`] }),
  },
  {
    name: 'loopReturn',
    leaves: true,
    holding: ({ value }) => ({
      body: ['for i in 0..3:', `  if i == 1: return ${value}`, 'panic("unreached")'],
    }),
  },
  {
    name: 'sharedCell',
    holding: ({ type, value }) => ({
      body: [
        `const cell = new Shared<${type}>{value: ${value}}`,
        'await runtime.commit()',
        // A clone: a value read out of a handle and held on is a second holder (§7.2).
        'clone(cell->value)',
      ],
    }),
  },
  {
    name: 'unwrapped',
    // `!` can't tell an optional case's none from its own, nor a `Result` case's Err (§10.4).
    fits: ({ optional, type }) => optional !== true && !type.startsWith('Result<'),
    declarations: ['fn optionalOf<V>(v: V) -> V?: v'],
    holding: ({ value }) => ({ body: [`optionalOf(${value})!`] }),
  },
  {
    name: 'resultArm',
    declarations: ['fn okOf<V>(v: V) -> Result<V, String>: Ok(v)'],
    holding: ({ value }) => ({
      body: [`match okOf(${value}):`, '  case Ok(v): v', '  case Err(_): panic("unreached")'],
    }),
  },
  {
    // §6.1: a default left out is computed where the call leaves it (P8 in research/bug-history.md).
    name: 'parameterDefault',
    holding: ({ name, type, value }) => ({
      body: [`defaulted${capitalized(name)}()`],
      declarations: [
        `fn defaulted${capitalized(name)}(given: ${type} = ${value}) -> ${type}: given`,
      ],
    }),
  },
  {
    name: 'genericField',
    declarations: ['struct Wrapped<T> { inner: T }'],
    holding: ({ value }) => ({ body: [`Wrapped{inner: ${value}}.inner`] }),
  },
  {
    // §4.2: at an optional T, `T?` is T itself, and `??` gives the fallback for its none (P9).
    name: 'optionalFallback',
    declarations: ['fn orElse<T>(x: T?, fallback: T) -> T: x ?? fallback'],
    holding: ({ value }) => ({ body: [`orElse(${value}, ${value})`] }),
  },
  {
    name: 'unionWithStruct',
    declarations: ['struct Marker'],
    holding: ({ type, value }) => ({
      body: [
        `const either: ${type} | Marker = ${value}`,
        'match either:',
        '  case Marker: panic("unreached")',
        '  case v: v',
      ],
    }),
  },
  {
    name: 'restParameter',
    declarations: ['fn firstGiven<T>(...items: Array<T>) -> T: items[0]'],
    holding: ({ value }) => ({ body: [`firstGiven(${value})`] }),
  },
  {
    // §13.1: a value passes through code of another module, generic there, instantiated here.
    name: 'otherModule',
    declarations: ["import carriedThrough, Carried from './carrying'"],
    modules: {
      './carrying': [
        'struct Carried<T> { item: T }',
        'fn carriedThrough<V>(make: fn() -> V) -> V: Carried{item: make()}.item',
        '',
      ].join('\n'),
    },
    holding: ({ value }) => ({ body: [`carriedThrough(fn(): Carried{item: ${value}}.item)`] }),
  },
  {
    // §9.1: a case calls only unmarked code, so live code gives what ista code does.
    name: 'liveCode',
    mark: 'live',
    declarations: holderHelpers,
    holding: ({ value }) => ({ body: [`const held = ${value}`, 'await pauseLive()', 'held'] }),
  },
  {
    name: 'acrossAwait',
    declarations: holderHelpers,
    holding: ({ value }) => ({ body: [`const held = ${value}`, 'await pauseIsta()', 'held'] }),
  },
  {
    // §15.4: a case's value is what the winning call gives back of its argument, the losing call disposed.
    name: 'selectCase',
    declarations: [...holderHelpers, 'ista async fn givenNow<V>(v: V) -> V: v'],
    holding: ({ value }) => ({
      body: [
        'await select:',
        `  case givenNow(${value}) as v: v`,
        '  case neverFirst(): panic("unreached")',
      ],
    }),
  },
  {
    // §14: fresh ≡ persisted then resumed: each segment runs again from its last commit.
    name: 'persisted',
    persisted: true,
    holding: ({ value }) => ({
      body: [`const kept = ${value}`, 'await runtime.commit()', 'const again = kept', 'again'],
    }),
  },
];
