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
  const held = memoryStore();
  const changed = new Set();
  const load = async (each) => {
    const saved = await rows.read(each);
    if (saved !== undefined) {
      held.writeSnapshots(new Map([[each, saved]]));
    }
    return saved !== undefined;
  };
  const runtime = createRuntime({
    natives: stdNatives,
    clock: realTime,
    seed: randomBytes(32),
    store: {
      ...held,
      writeSnapshots: (snapshots) => {
        held.writeSnapshots(snapshots);
        for (const each of snapshots.keys()) {
          changed.add(each);
        }
      },
    },
  });
  let program = programs.map((each) => runtime.deploy(each.compiled)).at(-1);
  if (await load(name)) {
    program = runtime.programOf(name);
    // It reads how the instances it waits for ended, and never changes them.
    const { state } = runtime.inspect(name);
    await Promise.all((state.watching ?? []).map(load));
  }
  const ran = await program.activate(name, { externs, call });
  await rows.write(
    [...changed].map((each) => ({
      name: each,
      saved: held.readSnapshot(each),
      wake: wakeOf(runtime.inspect(each).state),
    })),
  );
  return ran;
}

/** When to activate an instance next: for its timer, or to see whether one it waits for has ended. */
function wakeOf({ kind, until, watching }) {
  if (kind !== 'waiting' || watching.length === 0) {
    return until;
  }
  const soon = realTime.now() + 60_000n;
  return until !== undefined && until < soon ? until : soon;
}
// end
