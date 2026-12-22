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
  const loaded = new Set();
  const missing = new Set();
  const load = async (each) => {
    loaded.add(each);
    const saved = await rows.read(each);
    if (saved !== undefined) {
      held.writeSnapshots(new Map([[each, saved]]));
    }
  };
  const runtime = createRuntime({
    natives: stdNatives,
    clock: realTime,
    seed: randomBytes(32),
    store: {
      ...held,
      readSnapshot: (each) => {
        if (!loaded.has(each)) {
          missing.add(each);
        }
        return held.readSnapshot(each);
      },
      writeSnapshots: (snapshots) => {
        held.writeSnapshots(snapshots);
        for (const each of snapshots.keys()) {
          changed.add(each);
        }
      },
    },
  });
  const newest = programs.map((each) => runtime.deploy(each.compiled)).at(-1);
  await load(name);
  const isNew = held.readSnapshot(name) === undefined;
  const program = isNew ? newest : runtime.programOf(name);
  if (!isNew) {
    // It reads how the instances it waits for ended, and never changes them.
    await Promise.all((runtime.inspect(name).state.watching ?? []).map(load));
  }

  /** Activates it, again if it asked for an instance not loaded yet: nothing of that try is kept. */
  async function activated() {
    try {
      return await program.activate(name, { externs, call });
    } catch (error) {
      if (missing.size === 0) {
        throw error;
      }
      const wanted = [...missing];
      missing.clear();
      await Promise.all(wanted.map(load));
      return activated();
    }
  }

  const ran = await activated();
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
