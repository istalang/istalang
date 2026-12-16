/**
 * The programs the live benchmarks time (int-loop.bench.ts, form-builder.bench.ts), how each is
 * started, and what a browser receives for a start. Benchmarks never run in `npm run verify`, so
 * bench-programs.slow.test.ts runs each once, as its benchmark does: a key or a host that no longer
 * fits fails there, not unseen.
 *
 * Start keys are spelled as a host spells them (§17.3), the contract a test holds them to. The
 * supplier form's host is the example app's: its source mocks and the renderer's form keys.
 *
 * What a browser receives is measured as docs/work/bundle-shrink/research-raw/
 * stencil-measurements.md measured it, so later numbers compare with its: an entry's bytes are its
 * JavaScript function's, and a generic declaration's entries are those its instances and their
 * lambdas run, told by their names (`instanceOf`), overloads together, since no Definition table
 * names a declaration. Beside it stands what a browser is sent once a program is built for the
 * start alone and for release (`ista build --start --release`).
 */

import { readFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { minify } from '@swc/core';
import { formExternKeys } from '../../examples/FormBuilder/form-builder/renderer/form-session.ts';
import { supplierMocks } from '../../examples/FormBuilder/src/forms/supplier/supplier-mocks.ts';
import { library } from '../../examples/FormBuilder/src/library.ts';
import { sourceMocks } from '../../examples/FormBuilder/src/sources/mocks.ts';
import { formBuilder, sampleForm } from '../../test/form-builder.ts';
import { compiledAt } from '../../test/golden/pipeline/index.ts';
import { builtModule, releaseModule } from '../codegen/build/built-module.ts';
import { emittedFunction } from '../codegen/emit.ts';
import { compiledEncoded } from '../compiler/compile.test-kit.ts';
import { reachedFromStarts } from '../definition/analysis/reach/reached.test-kit.ts';
import type { Definition } from '../definition/tables/index.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import type { HostExterns } from '../runtime/host/boundary/host-natives.ts';
import type { LiveProgram } from './program.ts';

const iterations = 100_000;
/** A prime the loop's total stays below, so its arithmetic stays on small ints. */
const modulus = 1_000_003n;

/** An `Int` loop of `iterations`, compiled, and its start. */
export const intLoop = {
  iterations,
  compiled: compiledEncoded(
    [
      'fn mix(n: Int) -> Int:',
      '  let total = 0',
      '  let i = 0',
      '  while i < n:',
      `    total = (total + i * i) % ${modulus}`,
      '    i += 1',
      '  total',
      '',
      'live async fn main() -> Int: 0',
    ].join('\n'),
  ),
  start: { function: '/pkg/main.mix(Int)', arguments: [iterations] },
};

/** How many items each round of `holderChurn` builds and lets go of. */
const churnItems = 20_000;

/**
 * Rounds of building an array of composites and one of ints, taking parts of each through natives
 * (a range, an element read) and letting them go: what counting every heap value's holders costs
 * where values are built, shared and released in bulk (proposal 25B, rule 3).
 */
export const holderChurn = {
  items: churnItems,
  compiled: compiledEncoded(
    [
      'struct Item:',
      '  id: Int',
      '  tags: Array<Int>',
      '',
      'fn churn(n: Int) -> Int:',
      '  let total = 0',
      '  let round = 0',
      '  while round < 10:',
      '    let items: Array<Item> = []',
      '    let numbers: Array<Int> = []',
      '    let i = 0',
      '    while i < n:',
      '      items.push(Item{id: i, tags: [i, round]})',
      '      numbers.push(i)',
      '      i += 1',
      '    const middle = items[div(n, 4)..div(n, 2)]',
      '    const tail = numbers[div(n, 2)..]',
      `    total = (total + middle.length() + tail.length() + items[1].tags[0]) % ${modulus}`,
      '    round += 1',
      '  total',
      '',
      'live async fn main() -> Int: 0',
    ].join('\n'),
  ),
  start: { function: '/pkg/main.churn(Int)', arguments: [churnItems] },
  /** What the churn gives: each round, a quarter of the items, half the ints, the second item's id. */
  total: 10 * (churnItems / 4 + churnItems / 2 + 1),
};

/** The loop as written by hand over the same representation. */
export function mixByHand(n: bigint): bigint {
  let total = 0n;
  let i = 0n;
  while (i < n) {
    total = (total + i * i) % modulus;
    i += 1n;
  }
  return total;
}

/** The supplier demo's Definitions compiled in this process, by the starts they keep. */
const supplierDemos = new Map<string, Definition>();

/**
 * FormBuilder's supplier demo, compiled when asked, as only its benchmark and test need it: of
 * every start, or only those `starts` names, as `ista build --start` does. Each is compiled once
 * per process: a compile of the whole form takes most of what a test of it does.
 */
export function supplierDemo(starts?: readonly string[]): Definition {
  return memo(supplierDemos, JSON.stringify(starts ?? null), () => {
    const { demo } = sampleForm('supplier');
    const compiled = compiledAt(
      formBuilder,
      demo,
      readFileSync(`${formBuilder}${demo}`, 'utf8'),
      starts === undefined ? {} : { starts },
    );
    if ('problem' in compiled) {
      throw new Error(compiled.problem);
    }
    return compiled.definition;
  });
}

export const supplierForm =
  '/pkg/src/forms/supplier/supplier.gen.supplierForm(/pkg/src/forms/supplier/supplier.gen.SupplierParams, /pkg/form-builder/forms/form.User)';
const params = {
  region: 'eu',
  tier: 'gold',
  products: [{ sku: 'p1', name: 'Widget' }],
  owner: { id: 'o1', name: 'Olga' },
};
const user = { id: 'u1', name: 'Ann', lang: 'de', role: 'buyer', today: '2026-11-15' };

/** What makes a change of the form: once it shows its view again, the view it shows. */
type Change = (value: string) => Promise<unknown>;

/** A browser's host of the form: each change is an event `change` hands it. */
function browser(): { readonly externs: HostExterns; readonly change: Change } {
  let next: ((event: unknown) => void) | undefined;
  let shown: ((view: unknown) => void) | undefined;
  let view: unknown;
  const keys = formExternKeys(library);
  const externs: HostExterns = {
    ...sourceMocks,
    ...supplierMocks,
    [keys.nextEvent]: () =>
      new Promise((resolve) => {
        next = resolve;
        shown?.(view);
      }),
    [keys.show]: (tree: unknown) => {
      view = tree;
      return null;
    },
  };
  const change: Change = (value) => {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    shown = resolve;
    next?.({ _type: 'Set', key: 'n6', value: JSON.stringify(value) });
    return promise;
  };
  return { externs, change };
}

/**
 * Starts the supplier form in `built` as a browser runs it, through its first change, refused if
 * the form ends instead; what makes each further change.
 */
export async function startedForm(built: LiveProgram): Promise<Change> {
  const host = browser();
  const ended = built
    .start({ function: supplierForm, arguments: [params, user], externs: host.externs })
    .then((end) => {
      throw new Error(
        `The form ended: ${JSON.stringify(end, (_key, value: unknown) => String(value))}`,
      );
    });
  await Promise.race([host.change('Acme'), ended]);
  return host.change;
}

/** A text's size in bytes as written, and as a server sends it, brotli-compressed. */
interface Size {
  readonly raw: number;
  readonly brotli: number;
}

function sizeOf(text: string): Size {
  return { raw: Buffer.byteLength(text), brotli: brotliCompressSync(text).byteLength };
}

/** A generic declaration's entries a start reaches, and their JavaScript's bytes. */
interface GenericEntries {
  readonly declaration: string;
  readonly entries: number;
  readonly bytes: number;
}

/** What a browser receives for one start of a program. */
export interface Delivery {
  readonly entries: { readonly all: number; readonly reached: number; readonly code: number };
  /** The JavaScript of the code entries the start reaches, as emitted, and minified. */
  readonly code: { readonly raw: number; readonly minified: Size };
  /** The module `ista build` writes, every start's. */
  readonly built: Size;
  /** The module `ista build --start --release` writes for the start alone. */
  readonly release: Size;
  /** Each generic declaration's, most bytes first. */
  readonly generics: readonly GenericEntries[];
}

/**
 * The declaration an instance's entry name spells (`instanceName`, compiler/lowering/tables/
 * instances/instance-keys.ts): its qualified name, which starts at a module's `/`, then its type
 * arguments; a lambda's or a field loop's name goes on from its instance's. A `<` elsewhere, in a
 * conversion's or a union type's name, spells a type.
 */
const instanceOf = /^(?<declaration>\/[^<]*)</u;

/**
 * What a browser receives for the start keyed `start` of `definition`, and of `alone`, the program
 * built for that start alone.
 */
export async function deliveryOf(
  start: string,
  { definition, alone }: { readonly definition: Definition; readonly alone: Definition },
): Promise<Delivery> {
  const reached = [...reachedFromStarts(definition, [start]).functions];
  const code = reached.flatMap((index) => {
    const emitted = emittedFunction(definition, index, 'indexed');
    const name = definition.functions[index]?.name ?? '';
    return emitted === undefined ? [] : [{ name, text: `${emitted.lines.join('\n')}\n` }];
  });
  const text = code.map((each) => each.text).join('');
  const instances = Map.groupBy(
    code.flatMap(({ name, text: own }) => {
      const declaration = instanceOf.exec(name)?.groups?.declaration;
      return declaration === undefined ? [] : [{ declaration, text: own }];
    }),
    ({ declaration }) => declaration,
  );
  const minified = await minify(text, { compress: true, mangle: true });
  return {
    entries: { all: definition.functions.length, reached: reached.length, code: code.length },
    code: { raw: Buffer.byteLength(text), minified: sizeOf(minified.code) },
    built: sizeOf(builtModule(definition)),
    release: sizeOf(releaseModule(alone)),
    generics: [...instances]
      .map(([declaration, entries]) => ({
        declaration,
        entries: entries.length,
        bytes: Buffer.byteLength(entries.map((each) => each.text).join('')),
      }))
      .toSorted((a, b) => b.bytes - a.bytes),
  };
}

/** How many generic declarations a delivery report lists. */
const listedGenerics = 20;

/** `delivery` as lines a benchmark prints. */
export function deliveryReport(delivery: Delivery): string {
  const { entries, code, built, release, generics } = delivery;
  const instances = generics.reduce((sum, each) => sum + each.entries, 0);
  const instanceBytes = generics.reduce((sum, each) => sum + each.bytes, 0);
  return [
    `entries: ${entries.all}, reached ${entries.reached}, code ${entries.code}`,
    `reached JS: ${code.raw} B, minified ${code.minified.raw} B, brotli ${code.minified.brotli} B`,
    `built module: ${built.raw} B, brotli ${built.brotli} B`,
    `release module of the start alone: ${release.raw} B, brotli ${release.brotli} B`,
    `generic declarations: ${generics.length}, their reached code entries ${instances}, ${instanceBytes} B`,
    ...generics
      .slice(0, listedGenerics)
      .map((each) => `  ${each.declaration}: ${each.entries} entries, ${each.bytes} B`),
  ].join('\n');
}
