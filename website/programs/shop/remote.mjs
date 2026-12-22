/**
 * One activation over a database reached through a network: what it needs is read before it runs,
 * and what it changed is written after.
 */

// part: remote
import { randomBytes } from 'node:crypto';
import { realTime } from 'istalang/clock';
import { createRuntime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import { memoryStore } from 'istalang/store';

/** `rows` reads and writes saved instances inside one transaction, holding a lock on `name`. */
export async function activateFrom(rows, name, { programs, externs, call }) {
  const store = memoryStore();
  const load = async (each) => {
    const saved = await rows.read(each);
    if (saved !== undefined) {
      store.writeSnapshots(new Map([[each, saved]]));
    }
    return saved !== undefined;
  };
  const runtime = createRuntime({
    natives: stdNatives,
    clock: realTime,
    seed: randomBytes(32),
    store,
  });
  let program = programs.map((each) => runtime.deploy(each.compiled)).at(-1);
  if (await load(name)) {
    program = runtime.programOf(name);
    const { state } = runtime.inspect(name);
    await Promise.all((state.watching ?? []).map(load));
  }
  const ran = await program.activate(name, { externs, call });
  await rows.write(store.instances().map((each) => [each, store.readSnapshot(each)]));
  return ran;
}
// end
