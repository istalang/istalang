/**
 * The `InstanceStore` seam: where a runtime persists what outlives a process (§14). It keeps bytes
 * and texts, never objects, in the forms definition/formats/ writes, so a store needs no knowledge
 * of their contents.
 *
 * - A Definition is kept once, as its bytes, by the program's identity, which every instance names.
 * - A program's legend is kept by its identity too, a built module's as well: what its instances'
 *   snapshots mean, by which another program goes on with them once it can't run.
 * - An instance's snapshot is kept by the instance's name: a context's key (§17.1), or the name the
 *   runtime gave one spawned. Writing replaces the previous snapshot: a commit is one write of one
 *   snapshot, so a store whose writes are atomic keeps every instance at a committed state. An
 *   activation writes what its instances committed as one batch (host/entries/activation.ts), which
 *   a store writing batches atomically keeps whole or not at all. A store lists the names it keeps,
 *   so a runtime opened over it resumes them all.
 */

export interface InstanceStore {
  readonly readDefinition: (hash: string) => Uint8Array | undefined;
  readonly writeDefinition: (hash: string, bytes: Uint8Array) => void;
  readonly readLegend: (hash: string) => string | undefined;
  readonly writeLegend: (hash: string, text: string) => void;
  readonly readSnapshot: (instance: string) => string | undefined;
  /** Writes each snapshot by its instance's name: atomically, as a batch, where the store can. */
  readonly writeSnapshots: (snapshots: ReadonlyMap<string, string>) => void;
  /** The names of the instances it keeps a snapshot of, in no particular order. */
  readonly instances: () => readonly string[];
}

/** A store a host lets go of instances from, which the runtime itself never does. */
export interface RemovableStore extends InstanceStore {
  /** Drops `instance`'s snapshot. */
  readonly remove: (instance: string) => void;
}

/** A store in memory, for tests and for runs that don't outlive their process. */
export function memoryStore(): RemovableStore {
  const definitions = new Map<string, Uint8Array>();
  const legends = new Map<string, string>();
  const snapshots = new Map<string, string>();
  return {
    readDefinition: (hash) => definitions.get(hash),
    writeDefinition: (hash, bytes) => {
      definitions.set(hash, bytes);
    },
    readLegend: (hash) => legends.get(hash),
    writeLegend: (hash, text) => {
      legends.set(hash, text);
    },
    readSnapshot: (instance) => snapshots.get(instance),
    writeSnapshots: (written) => {
      for (const [instance, text] of written) {
        snapshots.set(instance, text);
      }
    },
    instances: () => [...snapshots.keys()],
    remove: (instance) => {
      snapshots.delete(instance);
    },
  };
}
