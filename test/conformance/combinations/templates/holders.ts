/**
 * Contexts every case goes into (../templates.ts): one per feature a value passes through on its
 * way to its use, each named for that feature.
 */

import { type Context, forCase } from '../templates.ts';

export const contexts: readonly Context[] = [
  { name: 'direct', holding: ({ value }) => ({ body: [value] }) },
  {
    name: 'genericArgument',
    declarations: ['fn passedOn<V>(v: V) -> V: v'],
    holding: ({ value }) => ({ body: [`passedOn(${value})`] }),
  },
  {
    name: 'genericBody',
    holding: ({ name, type, value }) => ({
      body: [`inGeneric${forCase(name)}(0)`],
      declarations: [`fn inGeneric${forCase(name)}<V>(unused: V) -> ${type}: ${value}`],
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
      body: [`await computed${forCase(name)}()`],
      declarations: [`ista async fn computed${forCase(name)}() -> ${type}: ${value}`],
    }),
  },
  {
    name: 'matchArm',
    declarations: ['fn chosen() -> Int: 1'],
    holding: ({ value }) => ({
      body: ['match chosen():', `  case 1: ${value}`, '  case _: panic("unreached")'],
    }),
  },
  {
    name: 'fieldDefault',
    holding: ({ name, type, value }) => ({
      body: [`Defaulted${forCase(name)}{}.value`],
      declarations: [`struct Defaulted${forCase(name)} { value: ${type} = ${value} }`],
    }),
  },
  {
    name: 'comprehension',
    holding: ({ value }) => ({ body: [`[for _ in 0..1: ${value}][0]`] }),
  },
  {
    name: 'loopReturn',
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
        'cell->value',
      ],
    }),
  },
  {
    name: 'capturedLocal',
    holding: ({ value }) => ({
      body: [`const captured = ${value}`, 'const read = fn(): captured', 'read()'],
    }),
  },
  {
    name: 'unwrapped',
    fits: ({ optional }) => optional !== true,
    declarations: ['fn optionalOf<V>(v: V) -> V?: v'],
    holding: ({ value }) => ({ body: [`optionalOf(${value})!`] }),
  },
  {
    name: 'destructuredTuple',
    holding: ({ value }) => ({ body: [`const first, _ = (${value}, 0)`, 'first'] }),
  },
  {
    // §6.1: a default left out is computed where the call leaves it (P8 in research/bug-history.md).
    name: 'parameterDefault',
    holding: ({ name, type, value }) => ({
      body: [`defaulted${forCase(name)}()`],
      declarations: [`fn defaulted${forCase(name)}(given: ${type} = ${value}) -> ${type}: given`],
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
];
