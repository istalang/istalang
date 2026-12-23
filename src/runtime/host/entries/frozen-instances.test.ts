/**
 * A frozen instance stays as its failed segment left it (§12), whatever reaches it before its
 * operator does: a later call hears the panic and changes nothing the store keeps of it, so a retry
 * runs the segment that failed and a termination disposes what the instance held then.
 */

import { describe, expect, it } from 'vitest';
import { runtimeImport } from '../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import { testRuntime } from '../../runtime.test-kit.ts';
import { call } from './host-contexts.test-kit.ts';

/** An order that ships once it is paid, and panics with no shelf to ship from. */
const orders = [
  runtimeImport,
  "from '/std/inbox' import Inbox",
  'extern fn hasShelf() -> Bool',
  'extern fn note(text: String)',
  'ista const payments = Inbox.create<Int>()',
  'ista fn paid(euros: Int): payments.send(euros)',
  'ista async fn place():',
  '  const leaving = onExit note("released")',
  '  let due = 40',
  '  while due > 0: due -= await payments.receive()',
  '  if not hasShelf(): panic("no shelf")',
  '  note(`shipped, ${due} due`)',
  'live async fn main(): return',
];

/** A delegated job, which has every activation of the program serve jobs. */
const delegating = [
  'extern live async fn print() -> Int',
  'ista async fn printed() -> Int: await runtime.delegate print()',
];

const plain = compiledEncoded(lines(...orders));
const withJobs = compiledEncoded(lines(...orders, ...delegating));

/** An order of `program` frozen by the payment that completes it, and what its host noted. */
async function frozen(program: typeof plain, crashEveryAwait = false) {
  const notes: string[] = [];
  let shelved = false;
  const test = testRuntime({
    externs: {
      '/pkg/main.hasShelf()': () => shelved,
      '/pkg/main.note(String)': (text: string) => {
        notes.push(text);
      },
      '/pkg/main.print()': () => Promise.resolve(1),
    },
  });
  const deployed = test.runtime.deploy(program);
  const pay = (id: string, euros: number) =>
    deployed.activate('order', { call: call(id, 'paid(Int)', [euros], false) });
  await deployed.activate('order', { call: { ...call('o', 'place()'), crashEveryAwait } });
  const failed = await pay('all', 40);
  if (failed.state.kind !== 'panicked' || failed.state.message !== 'no shelf') {
    throw new Error(`The order isn't frozen for want of a shelf: ${failed.state.kind}.`);
  }
  return {
    ...test,
    notes,
    pay,
    addShelf: () => {
      shelved = true;
    },
    saved: () => test.store.readSnapshot('order'),
  };
}

describe.each([
  { of: 'a program', program: plain, crashEveryAwait: false },
  { of: 'a program that delegates jobs', program: withJobs, crashEveryAwait: false },
  { of: 'a context crashing at every await', program: withJobs, crashEveryAwait: true },
])('a frozen instance of $of', ({ program, crashEveryAwait }) => {
  it('runs the call that froze it again on a retry', async () => {
    const order = await frozen(program, crashEveryAwait);
    order.addShelf();
    expect((await order.runtime.retry('order')).state.kind).toBe('waiting');
    expect(order.notes).toContain('shipped, 0 due');
  });

  it('is kept as it was by a later call, which hears the panic', async () => {
    const order = await frozen(program, crashEveryAwait);
    const before = order.saved();
    const later = await order.pay('more', 5);
    expect(later.answers).toEqual([
      expect.objectContaining({ call: 'more', kind: 'panicked', message: 'no shelf' }),
    ]);
    expect(later.ended).toEqual([]);
    expect(order.saved()).toBe(before);
    order.addShelf();
    await order.runtime.retry('order');
    expect(order.notes).toContain('shipped, 0 due');
  });

  it('releases what it held as it is terminated after a later call, and stays terminated', async () => {
    const order = await frozen(program, crashEveryAwait);
    await order.pay('more', 5);
    expect(order.notes).toEqual([]);
    await order.runtime.terminate('order');
    expect(order.notes).toEqual(['released']);
    const later = await order.pay('late', 5);
    expect(later.answers).toEqual([expect.objectContaining({ call: 'late', kind: 'panicked' })]);
    expect(order.runtime.inspect('order').state.kind).toBe('terminated');
  });
});
