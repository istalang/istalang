/**
 * The programs the live benchmarks time (int-loop.bench.ts, form-builder.bench.ts), and how each
 * is started. Benchmarks never run in `npm run verify`, so bench-programs.test.ts runs each once,
 * as its benchmark does: a key or a host that no longer fits fails there, not unseen.
 *
 * Start and extern keys are spelled as a host spells them (§17.3), the contract a test holds them
 * to.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compiledAt } from '../../test/golden/pipeline/index.ts';
import { compiledEncoded } from '../compiler/compile.test-kit.ts';
import { type EncodedDefinition, encodeDefinition } from '../definition/definition.ts';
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

const formBuilder = fileURLToPath(new URL('../../examples/FormBuilder/', import.meta.url));

/** FormBuilder's supplier demo, compiled when asked, as only its benchmark and test need it. */
export function supplierDemo(): EncodedDefinition {
  const compiled = compiledAt(
    formBuilder,
    'supplier-demo.ista',
    readFileSync(`${formBuilder}supplier-demo.ista`, 'utf8'),
  );
  if ('problem' in compiled) {
    throw new Error(compiled.problem);
  }
  return encodeDefinition(compiled.definition);
}

const supplierForm =
  '/pkg/supplier.gen.supplierForm(/pkg/supplier.gen.SupplierParams, /pkg/forms/form.User)';
const params = {
  region: 'eu',
  tier: 'gold',
  products: [{ sku: 'p1', name: 'Widget' }],
  owner: { id: 'o1', name: 'Olga' },
};
const user = { id: 'u1', name: 'Ann', lang: 'de', role: 'buyer', today: '2026-11-15' };

/** A browser's host of the form: each change is an event `change` hands it. */
function browser(): {
  readonly externs: HostExterns;
  readonly change: (value: string) => Promise<void>;
} {
  let next: ((event: unknown) => void) | undefined;
  let shown: (() => void) | undefined;
  const externs: HostExterns = {
    '/pkg/forms/form.nextEvent()': () =>
      new Promise((resolve) => {
        next = resolve;
        shown?.();
      }),
    '/pkg/forms/form.show(/pkg/forms/tree.Node)': () => null,
    '/pkg/geo.countries(String)': () => [{ id: 'de', name: 'Germany' }],
    '/pkg/geo.cities(String)': () => [{ id: 'ber', name: 'Berlin' }],
    '/pkg/geo.regions()': () => [{ code: 'eu', name: 'Europe' }],
    '/pkg/crm.users(String)': () => [],
    '/pkg/crm.user(String)': () => null,
    '/pkg/crm.creditLimit(String)': () => null,
    '/pkg/crm.orders(String)': () => [],
    '/pkg/forms-catalog.list(String)': () => [],
    '/pkg/forms-catalog.get(String)': () => null,
    '/pkg/approvals.ask(String, String)': () => true,
  };
  const change = (value: string): Promise<void> => {
    const { promise, resolve } = Promise.withResolvers<void>();
    shown = resolve;
    next?.({ _type: 'Set', key: 'n6', value: JSON.stringify(value) });
    return promise;
  };
  return { externs, change };
}

/**
 * Starts the supplier form in `built` as a browser runs it, through its first change, refused if
 * the form ends instead; what makes each further change, resolved once the form shows its view.
 */
export async function startedForm(built: LiveProgram): Promise<(value: string) => Promise<void>> {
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
