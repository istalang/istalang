/**
 * One activation over a database reached through a network: what it needs is read before it runs,
 * and what it changed is written after.
 */

// part: remote
import { Host } from 'ista/host';
import { memoryStore } from 'ista/store';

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
  const host = new Host({
    programs: programs.map((each) => each.compiled),
    externs,
    // The table says when each is due, for whichever server looks next.
    elsewhere: () => true,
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
  await load(name);
  if (held.readSnapshot(name) !== undefined) {
    // It reads how the instances it waits for ended, and never changes them.
    await Promise.all((host.where(name).state.watching ?? []).map(load));
  }

  /** Activates it, again if it asked for an instance not loaded yet: nothing of that try is kept. */
  async function activated() {
    try {
      return await host.activate(name, { call });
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
      wake: wakeOf(host.where(each).state),
    })),
  );
  return ran;
}

/** When to activate an instance next: for its timer, or to see whether one it waits for has ended. */
function wakeOf({ kind, until, watching }) {
  if (kind !== 'waiting' || watching.length === 0) {
    return until;
  }
  const soon = BigInt(Date.now()) + 60_000n;
  return until !== undefined && until < soon ? until : soon;
}
// end
